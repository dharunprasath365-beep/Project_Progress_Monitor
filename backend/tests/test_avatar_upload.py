from __future__ import annotations

import base64
import io
import os
import tempfile

import pytest
from fastapi.testclient import TestClient
from PIL import Image


@pytest.fixture()
def client():
    tmp = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
    tmp_path = tmp.name
    tmp.close()

    os.environ["DATABASE_URL"] = f"sqlite:///{tmp_path}"
    os.environ["JWT_SECRET"] = "test-secret-key-for-hackpulse-avatar-32b"

    from app.config import get_settings

    get_settings.cache_clear()

    import app.database as database_mod
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker

    database_mod.engine = create_engine(
        os.environ["DATABASE_URL"],
        future=True,
        connect_args={"check_same_thread": False},
    )
    database_mod.SessionLocal = sessionmaker(
        bind=database_mod.engine, autoflush=False, autocommit=False, future=True
    )

    import app.main as main_mod
    from app.security import reset_rate_limits

    reset_rate_limits()
    database_mod.init_schema()

    with TestClient(main_mod.app) as c:
        yield c

    database_mod.engine.dispose()
    try:
        os.unlink(tmp_path)
    except OSError:
        pass


def _make_png_data_url(width: int = 400, height: int = 200) -> str:
    buf = io.BytesIO()
    img = Image.new("RGB", (width, height), color=(79, 70, 229))
    img.save(buf, format="PNG")
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode("ascii")


def test_safe_avatar_upload_sanitizes_serves_and_blocks_unsafe(client: TestClient):
    reg = client.post(
        "/api/auth/register",
        json={"name": "Photo User", "email": "photo@team.dev", "password": "password123"},
    )
    assert reg.status_code == 201
    token = reg.json()["access_token"]
    uid = reg.json()["user"]["id"]
    headers = {"Authorization": f"Bearer {token}"}

    # 1. Valid PNG uploads, gets resized to 256x256 WebP, served with nosniff + sandbox CSP
    up = client.post("/api/auth/me/avatar", headers=headers, json={"data": _make_png_data_url()})
    assert up.status_code == 200, up.text
    avatar_url = up.json()["avatar_url"]
    assert avatar_url.startswith(f"/api/users/{uid}/avatar?v=")

    # Updating other profile fields keeps relative /api/users/{uid}/avatar intact
    patch_res = client.patch(
        "/api/auth/me",
        headers=headers,
        json={"name": "Photo User Pro", "avatar_url": avatar_url},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["avatar_url"] == avatar_url

    img_res = client.get(avatar_url)
    assert img_res.status_code == 200
    assert img_res.headers["content-type"] == "image/webp"
    assert img_res.headers["x-content-type-options"] == "nosniff"
    assert "sandbox" in img_res.headers["content-security-policy"]
    loaded = Image.open(io.BytesIO(img_res.content))
    assert loaded.size == (256, 256)
    assert loaded.format == "WEBP"

    # 2. SVG upload (XSS risk) explicitly rejected
    svg_b64 = base64.b64encode(b"<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>").decode()
    assert (
        client.post(
            "/api/auth/me/avatar",
            headers=headers,
            json={"data": f"data:image/svg+xml;base64,{svg_b64}"},
        ).status_code
        == 400
    )

    # 3. Spoofed MIME header hiding HTML/script bytes rejected via magic-byte check
    fake_b64 = base64.b64encode(b"<html><script>alert(1)</script></html>").decode()
    assert (
        client.post(
            "/api/auth/me/avatar",
            headers=headers,
            json={"data": f"data:image/png;base64,{fake_b64}"},
        ).status_code
        == 400
    )

    # 4. Oversized (> 2 MB decoded) payload rejected with 413
    too_big_b64 = base64.b64encode(b"\x89PNG\r\n\x1a\n" + b"0" * (2 * 1024 * 1024 + 50)).decode()
    assert (
        client.post(
            "/api/auth/me/avatar",
            headers=headers,
            json={"data": f"data:image/png;base64,{too_big_b64}"},
        ).status_code
        == 413
    )

    # 5. Delete removes avatar cleanly
    del_res = client.delete("/api/auth/me/avatar", headers=headers)
    assert del_res.status_code == 200
    assert del_res.json()["avatar_url"] == ""
    assert client.get(f"/api/users/{uid}/avatar").status_code == 404
