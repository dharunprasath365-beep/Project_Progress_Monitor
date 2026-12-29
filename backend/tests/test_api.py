from __future__ import annotations

import os
import tempfile
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient


@pytest.fixture()
def client():
    tmp = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
    tmp_path = tmp.name
    tmp.close()

    os.environ["DATABASE_URL"] = f"sqlite:///{tmp_path}"
    os.environ["SEED_DEMO_DATA"] = "true"
    os.environ["JWT_SECRET"] = "test-secret-key-for-hackpulse-hs256-32bytes-ok"

    from app.config import get_settings

    get_settings.cache_clear()

    # Re-create engine and tables bound to isolated temp DB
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

    main_mod.SessionLocal = database_mod.SessionLocal
    database_mod.init_schema()
    with database_mod.SessionLocal() as db:
        from app.seed import seed_if_empty

        seed_if_empty(db)

    with TestClient(main_mod.app) as c:
        yield c

    database_mod.engine.dispose()
    try:
        os.unlink(tmp_path)
    except OSError:
        pass


def _auth_header(client: TestClient, email: str = "maya@hackpulse.dev") -> dict[str, str]:
    res = client.post("/api/auth/login", json={"email": email, "password": "demo1234"})
    assert res.status_code == 200, res.text
    token = res.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_neon_url_normalizer():
    from app.config import describe_database, normalize_database_url

    raw = "postgres://user:pw@ep-autumn-bird-123.us-east-2.aws.neon.tech/neondb"
    normalized = normalize_database_url(raw)
    assert normalized.startswith("postgresql+psycopg://")
    assert "sslmode=require" in normalized
    assert describe_database(raw)["provider"] == "neon"


def test_health_and_demo_accounts(client: TestClient):
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"

    demos = client.get("/api/demo-accounts")
    assert demos.status_code == 200
    assert len(demos.json()) == 4


def test_register_login_and_overview(client: TestClient):
    reg = client.post(
        "/api/auth/register",
        json={
            "name": "Sam Patel",
            "email": "sam@example.com",
            "password": "password123",
            "role_title": "DevOps",
        },
    )
    assert reg.status_code == 201
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    ov = client.get("/api/dashboard/overview", headers=headers)
    assert ov.status_code == 200
    body = ov.json()
    assert body["active_events_count"] == 3
    assert body["total_updates"] >= 7
    assert body["praise_count"] >= 4
    assert len(body["leaderboard"]) >= 5


def test_event_update_reaction_praise_comment_flow(client: TestClient):
    maya_h = _auth_header(client, "maya@hackpulse.dev")
    arjun_h = _auth_header(client, "arjun@hackpulse.dev")

    ev_res = client.post(
        "/api/events",
        headers=maya_h,
        json={
            "title": "AI Health Sprint",
            "event_type": "hackathon",
            "organizer": "BioHack",
            "submission_deadline": (datetime.now(timezone.utc) + timedelta(days=3)).isoformat(),
            "add_starter_checklist": True,
        },
    )
    assert ev_res.status_code == 201
    event_id = ev_res.json()["id"]
    assert ev_res.json()["deliverables_total"] == 7

    up_res = client.post(
        "/api/updates",
        headers=maya_h,
        json={
            "event_id": event_id,
            "category": "ppt",
            "status_tag": "done",
            "content": "Initial PPT outline ready for feedback!",
        },
    )
    assert up_res.status_code == 201
    update_id = up_res.json()["id"]

    # Toggle reaction on then off
    rx_on = client.post(
        f"/api/updates/{update_id}/reactions",
        headers=arjun_h,
        json={"emoji": "🔥"},
    )
    assert rx_on.status_code == 200
    assert rx_on.json()["reactions"][0]["count"] == 1
    assert rx_on.json()["reactions"][0]["reacted_by_me"] is True

    rx_off = client.post(
        f"/api/updates/{update_id}/reactions",
        headers=arjun_h,
        json={"emoji": "🔥"},
    )
    assert rx_off.status_code == 200
    assert rx_off.json()["reactions"] == []

    # Comment
    cm = client.post(
        f"/api/updates/{update_id}/comments",
        headers=arjun_h,
        json={"content": "Slide flow looks awesome!"},
    )
    assert cm.status_code == 201

    # Praise
    maya_id = client.get("/api/auth/me", headers=maya_h).json()["id"]
    pr = client.post(
        "/api/praises",
        headers=arjun_h,
        json={
            "to_user_id": maya_id,
            "event_id": event_id,
            "update_id": update_id,
            "badge": "PPT Wizard",
            "message": "Super clean structure!",
        },
    )
    assert pr.status_code == 201
    assert pr.json()["badge"] == "PPT Wizard"


def test_deliverable_completion_posts_update_and_smart_reminders(client: TestClient):
    headers = _auth_header(client, "maya@hackpulse.dev")
    events = client.get("/api/events", headers=headers).json()
    event_id = events[0]["id"]

    delivs = client.get(f"/api/deliverables?event_id={event_id}&status=todo", headers=headers).json()
    assert len(delivs) >= 1
    target = delivs[0]

    done_res = client.patch(
        f"/api/deliverables/{target['id']}",
        headers=headers,
        json={"status": "done", "post_update": True},
    )
    assert done_res.status_code == 200
    assert done_res.json()["completed_at"] is not None

    # Smart reminder engine should run idempotently
    s1 = client.post("/api/reminders/generate-smart", headers=headers)
    assert s1.status_code == 200
    assert s1.json()["created_count"] >= 0

    s2 = client.post("/api/reminders/generate-smart", headers=headers)
    assert s2.status_code == 200
    assert s2.json()["created_count"] == 0

    # Create + snooze + complete manual reminder
    rem = client.post(
        "/api/reminders",
        headers=headers,
        json={
            "event_id": event_id,
            "title": "Rehearse pitch timing",
            "due_at": (datetime.now(timezone.utc) + timedelta(hours=3)).isoformat(),
            "priority": "high",
        },
    )
    assert rem.status_code == 201
    rid = rem.json()["id"]

    snoozed = client.patch(
        f"/api/reminders/{rid}", headers=headers, json={"snooze_minutes": 120}
    )
    assert snoozed.status_code == 200
    assert snoozed.json()["status"] == "snoozed"

    dig = client.get(f"/api/digest?event_id={event_id}", headers=headers)
    assert dig.status_code == 200
    assert "READINESS SNAPSHOT" in dig.json()["plain_text"]


def test_oauth_providers_invite_flow_and_github_parser(client: TestClient):
    from app.services import parse_github_repo
    from app.auth import decrypt_secret, encrypt_secret

    assert parse_github_repo("https://github.com/team-pulse/smart-campus-ai") == (
        "team-pulse",
        "smart-campus-ai",
    )
    assert parse_github_repo("https://github.com/org/repo.git") == ("org", "repo")
    assert parse_github_repo("https://gitlab.com/org/repo") is None

    cipher = encrypt_secret("gho_secret_token_123")
    assert cipher != "gho_secret_token_123"
    assert decrypt_secret(cipher) == "gho_secret_token_123"

    prov = client.get("/api/auth/oauth/providers")
    assert prov.status_code == 200
    assert set(prov.json().keys()) == {"google", "github"}

    # Invite link creation + preview + register auto-enrolls into event
    maya_h = _auth_header(client, "maya@hackpulse.dev")
    ev_id = client.get("/api/events", headers=maya_h).json()[0]["id"]

    inv_res = client.post(
        "/api/invites",
        headers=maya_h,
        json={"event_id": ev_id, "email": "newbie@team.dev", "role_suggestion": "Presenter"},
    )
    assert inv_res.status_code == 201
    code = inv_res.json()["code"]

    prev = client.get(f"/api/invites/preview/{code}")
    assert prev.status_code == 200
    assert prev.json()["role_suggestion"] == "Presenter"

    reg = client.post(
        "/api/auth/register",
        json={
            "name": "Nia Rao",
            "email": "newbie@team.dev",
            "password": "password123",
            "role_title": "Presenter",
            "invite_code": code,
        },
    )
    assert reg.status_code == 201
    ev_detail = client.get(f"/api/events/{ev_id}", headers=maya_h).json()
    assert any(m["user"]["email"] == "newbie@team.dev" for m in ev_detail["members"])
    assert client.get(f"/api/invites/preview/{code}").status_code == 410

    # Profile update (bio, github_username, avatar_url, avatar_color)
    nia_h = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    updated = client.patch(
        "/api/auth/me",
        headers=nia_h,
        json={
            "name": "Nia Rao",
            "role_title": "Design & Pitch Lead",
            "bio": "Designing clean decks and demo flows.",
            "github_username": "@niarao",
            "avatar_color": "#0D9488",
            "avatar_url": "https://example.com/nia.png",
        },
    )
    assert updated.status_code == 200
    body = updated.json()
    assert body["role_title"] == "Design & Pitch Lead"
    assert body["github_username"] == "niarao"
    assert body["bio"] == "Designing clean decks and demo flows."
    assert body["avatar_url"] == "https://example.com/nia.png"
