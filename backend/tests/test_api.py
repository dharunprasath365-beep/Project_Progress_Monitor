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
    os.environ["JWT_SECRET"] = "test-secret-key-for-hackpulse-hs256-32bytes-ok"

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

    database_mod.init_schema()

    with TestClient(main_mod.app) as c:
        yield c

    database_mod.engine.dispose()
    try:
        os.unlink(tmp_path)
    except OSError:
        pass


def _register_user(
    client: TestClient,
    name: str,
    email: str,
    password: str = "password123",
    role_title: str = "Builder",
) -> tuple[dict[str, str], int]:
    res = client.post(
        "/api/auth/register",
        json={
            "name": name,
            "email": email,
            "password": password,
            "role_title": role_title,
        },
    )
    assert res.status_code == 201, res.text
    body = res.json()
    return {"Authorization": f"Bearer {body['access_token']}"}, body["user"]["id"]


def test_neon_url_normalizer():
    from app.config import describe_database, normalize_database_url

    raw = "postgres://user:pw@ep-autumn-bird-123.us-east-2.aws.neon.tech/neondb"
    normalized = normalize_database_url(raw)
    assert normalized.startswith("postgresql+psycopg://")
    assert "sslmode=require" in normalized
    assert describe_database(raw)["provider"] == "neon"


def test_health_starts_clean_and_no_demo_route(client: TestClient):
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"

    assert client.get("/api/demo-accounts").status_code == 404

    headers, _uid = _register_user(client, "Sam Patel", "sam@example.com")
    ov = client.get("/api/dashboard/overview", headers=headers)
    assert ov.status_code == 200
    body = ov.json()
    assert body["active_events_count"] == 0
    assert body["total_updates"] == 0
    assert body["praise_count"] == 0
    assert len(body["leaderboard"]) == 1


def test_event_update_reaction_praise_comment_flow(client: TestClient):
    alice_h, alice_id = _register_user(client, "Alice Tan", "alice@team.dev", role_title="Lead")
    bob_h, _bob_id = _register_user(client, "Bob Das", "bob@team.dev", role_title="Backend")

    ev_res = client.post(
        "/api/events",
        headers=alice_h,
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
        headers=alice_h,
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
        headers=bob_h,
        json={"emoji": "🔥"},
    )
    assert rx_on.status_code == 200
    assert rx_on.json()["reactions"][0]["count"] == 1
    assert rx_on.json()["reactions"][0]["reacted_by_me"] is True

    rx_off = client.post(
        f"/api/updates/{update_id}/reactions",
        headers=bob_h,
        json={"emoji": "🔥"},
    )
    assert rx_off.status_code == 200
    assert rx_off.json()["reactions"] == []

    # Comment
    cm = client.post(
        f"/api/updates/{update_id}/comments",
        headers=bob_h,
        json={"content": "Slide flow looks awesome!"},
    )
    assert cm.status_code == 201

    # Praise
    pr = client.post(
        "/api/praises",
        headers=bob_h,
        json={
            "to_user_id": alice_id,
            "event_id": event_id,
            "update_id": update_id,
            "badge": "PPT Wizard",
            "message": "Super clean structure!",
        },
    )
    assert pr.status_code == 201
    assert pr.json()["badge"] == "PPT Wizard"


def test_deliverable_completion_posts_update_and_smart_reminders(client: TestClient):
    headers, _uid = _register_user(client, "Elena Roy", "elena@team.dev")
    ev = client.post(
        "/api/events",
        headers=headers,
        json={
            "title": "Campus Buildathon",
            "event_type": "hackathon",
            "submission_deadline": (datetime.now(timezone.utc) + timedelta(days=2)).isoformat(),
            "add_starter_checklist": True,
        },
    ).json()
    event_id = ev["id"]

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

    # Create + snooze manual reminder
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


def test_oauth_providers_invite_flow_profile_and_github_parser(client: TestClient):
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

    lead_h, _lead_id = _register_user(client, "Rohan Sen", "rohan@team.dev", role_title="Lead")
    ev_id = client.post(
        "/api/events",
        headers=lead_h,
        json={"title": "Research Symposium", "event_type": "paper"},
    ).json()["id"]

    inv_res = client.post(
        "/api/invites",
        headers=lead_h,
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
            "bio": "Presenting paper slides.",
            "invite_code": code,
        },
    )
    assert reg.status_code == 201
    ev_detail = client.get(f"/api/events/{ev_id}", headers=lead_h).json()
    assert any(m["user"]["email"] == "newbie@team.dev" for m in ev_detail["members"])
    assert client.get(f"/api/invites/preview/{code}").status_code == 410

    # Profile update
    nia_h = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    updated = client.patch(
        "/api/auth/me",
        headers=nia_h,
        json={
            "name": "Nia Rao",
            "role_title": "Design & Pitch Lead",
            "bio": "Designing clean decks and demo flows.",
            "github_username": "@niarao",
            "whatsapp_number": "+91 98765-43210",
            "avatar_color": "#0D9488",
            "avatar_url": "https://example.com/nia.png",
        },
    )
    assert updated.status_code == 200
    body = updated.json()
    assert body["role_title"] == "Design & Pitch Lead"
    assert body["github_username"] == "niarao"
    assert body["whatsapp_number"] == "+919876543210"
    assert body["bio"] == "Designing clean decks and demo flows."
    assert body["avatar_url"] == "https://example.com/nia.png"

    bad_wa = client.patch("/api/auth/me", headers=nia_h, json={"whatsapp_number": "123"})
    assert bad_wa.status_code == 400


def test_assistant_answers_from_live_workspace_and_guides(client: TestClient):
    status_res = client.get("/api/assistant/status")
    assert status_res.status_code == 200
    assert status_res.json()["mode"] in {"llm", "workspace"}

    lead_h, _lead_id = _register_user(client, "Dev Patel", "dev@team.dev", role_title="Lead")

    # Empty workspace summary
    empty_reply = client.post(
        "/api/assistant/chat",
        headers=lead_h,
        json={"message": "Summarize my workspace"},
    )
    assert empty_reply.status_code == 200
    assert "0" in empty_reply.json()["reply"]

    # Create event + deliverable + overdue reminder
    ev = client.post(
        "/api/events",
        headers=lead_h,
        json={
            "title": "Cloud AI Hackathon",
            "event_type": "hackathon",
            "submission_deadline": (datetime.now(timezone.utc) + timedelta(days=2)).isoformat(),
            "add_starter_checklist": True,
        },
    ).json()
    ev_id = ev["id"]

    client.post(
        "/api/reminders",
        headers=lead_h,
        json={
            "event_id": ev_id,
            "title": "Submit architecture PPT",
            "due_at": (datetime.now(timezone.utc) - timedelta(hours=2)).isoformat(),
            "priority": "critical",
        },
    )

    # Event-aware route context
    ev_reply = client.post(
        "/api/assistant/chat",
        headers=lead_h,
        json={
            "message": "What deliverables are left here?",
            "current_path": f"/events/{ev_id}",
        },
    )
    assert ev_reply.status_code == 200
    assert "Cloud AI Hackathon" in ev_reply.json()["reply"]

    # Overdue reminders check
    rem_reply = client.post(
        "/api/assistant/chat",
        headers=lead_h,
        json={"message": "Any overdue reminders?"},
    )
    assert rem_reply.status_code == 200
    assert "Submit architecture PPT" in rem_reply.json()["reply"]
    assert "OVERDUE" in rem_reply.json()["reply"]

    # Website how-to question
    guide_reply = client.post(
        "/api/assistant/chat",
        headers=lead_h,
        json={"message": "How do I invite teammates?"},
    )
    assert guide_reply.status_code == 200
    assert "Team & Connect" in guide_reply.json()["reply"]
    assert any(s["path"] == "/team" for s in guide_reply.json()["sources"])


def test_remove_event_member_and_delete_user(client: TestClient):
    lead_h, _lead_id = _register_user(client, "Admin Lead", "admin@team.dev")
    member_h, member_id = _register_user(client, "Temp Member", "temp@team.dev")

    ev = client.post(
        "/api/events",
        headers=lead_h,
        json={"title": "Sprint Event", "event_type": "hackathon"},
    ).json()
    ev_id = ev["id"]

    added = client.post(
        f"/api/events/{ev_id}/members",
        headers=lead_h,
        json={"user_id": member_id, "event_role": "Builder"},
    )
    assert added.status_code == 200
    assert any(m["user"]["id"] == member_id for m in added.json()["members"])

    # Remove from event only — user still exists in DB
    removed = client.delete(f"/api/events/{ev_id}/members/{member_id}", headers=lead_h)
    assert removed.status_code == 200
    assert not any(m["user"]["id"] == member_id for m in removed.json()["members"])
    assert client.get("/api/auth/me", headers=member_h).status_code == 200

    # Permanently delete user from DB
    del_res = client.delete(f"/api/users/{member_id}", headers=lead_h)
    assert del_res.status_code == 204
    assert client.delete(f"/api/users/{member_id}", headers=lead_h).status_code == 404
    assert client.get("/api/auth/me", headers=member_h).status_code == 401
    # Event itself stays preserved
    assert client.get(f"/api/events/{ev_id}", headers=lead_h).status_code == 200
