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
    bob_h, bob_id = _register_user(client, "Bob Das", "bob@team.dev", role_title="Backend")

    ev_res = client.post(
        "/api/events",
        headers=alice_h,
        json={
            "title": "AI Health Sprint",
            "event_type": "hackathon",
            "organizer": "BioHack",
            "member_ids": [alice_id, bob_id],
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

    # 5-star rating (Praise)
    pr = client.post(
        "/api/praises",
        headers=bob_h,
        json={
            "to_user_id": alice_id,
            "event_id": event_id,
            "update_id": update_id,
            "rating": 4,
            "badge": "PPT Wizard",
            "message": "Super clean structure!",
        },
    )
    assert pr.status_code == 201
    assert pr.json()["badge"] == "PPT Wizard"
    assert pr.json()["rating"] == 4

    # Self-rating & out-of-range ratings are blocked
    assert (
        client.post(
            "/api/praises",
            headers=alice_h,
            json={"to_user_id": alice_id, "rating": 5, "message": "Self 5 stars"},
        ).status_code
        == 400
    )
    assert (
        client.post(
            "/api/praises",
            headers=bob_h,
            json={"to_user_id": alice_id, "rating": 6, "message": "Too high"},
        ).status_code
        == 422
    )

    lb = client.get("/api/leaderboard", headers=alice_h).json()
    alice_row = next(r for r in lb if r["user"]["id"] == alice_id)
    assert alice_row["avg_rating"] == 4.0
    assert alice_row["rating_count"] == 1
    assert alice_row["total_stars"] == 4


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


def test_meetings_schedule_email_builder_and_dispatch(client: TestClient):
    from app.mailer import build_meeting_reminder_email

    host_h, _host_id = _register_user(client, "Host Lead", "host@team.dev")
    _guest_h, guest_id = _register_user(client, "Guest Dev", "guest@team.dev")

    meta = client.get("/api/meetings/meta", headers=host_h)
    assert meta.status_code == 200
    assert "smtp_enabled" in meta.json()
    assert "google_calendar_connected" in meta.json()

    start_at = datetime.now(timezone.utc) + timedelta(minutes=10)
    created = client.post(
        "/api/meetings",
        headers=host_h,
        json={
            "title": "PPT Dry Run",
            "agenda": "Walk through slides 1-14",
            "scheduled_at": start_at.isoformat(),
            "duration_minutes": 45,
            "meet_url": "https://meet.google.com/abc-defg-hij",
            "reminder_minutes_before": 15,
            "attendee_ids": [guest_id],
            "add_in_app_reminder": True,
        },
    )
    assert created.status_code == 201, created.text
    mid = created.json()["id"]
    assert len(created.json()["attendees"]) == 2
    assert created.json()["meet_url"] == "https://meet.google.com/abc-defg-hij"

    # Linked in-app reminder should exist
    rems = client.get("/api/reminders", headers=host_h).json()
    assert any("PPT Dry Run" in r["title"] for r in rems)

    # Email HTML & plain text formatting check
    subj, txt, html_body = build_meeting_reminder_email(
        title="PPT Dry Run",
        scheduled_at=start_at,
        duration_minutes=45,
        meet_url="https://meet.google.com/abc-defg-hij",
        agenda="Walk through slides 1-14",
        event_title="AI Hack",
        organizer_name="Host Lead",
        app_url="https://example.com",
    )
    assert "PPT Dry Run" in subj
    assert "https://meet.google.com/abc-defg-hij" in txt
    assert "Join Google Meet" in html_body

    # Manual send & dispatch gracefully report SMTP status when unconfigured
    send_res = client.post(f"/api/meetings/{mid}/send-reminder", headers=host_h)
    assert send_res.status_code == 200
    assert send_res.json()["smtp_enabled"] is False

    disp_res = client.post("/api/meetings/dispatch-reminders", headers=host_h)
    assert disp_res.status_code == 200
    assert disp_res.json()["triggered_count"] == 1

    # Unauthenticated cron dispatch must be blocked
    assert client.post("/api/meetings/dispatch-reminders").status_code == 401

    # Complete & delete
    assert client.patch(f"/api/meetings/{mid}", headers=host_h, json={"status": "completed"}).status_code == 200
    assert client.delete(f"/api/meetings/{mid}", headers=host_h).status_code == 204


def test_security_hardening_authz_urls_revocation_headers_and_ratelimit(client: TestClient):
    # First registered user is admin; second is standard member
    admin_h, _admin_id = _register_user(client, "Owner Admin", "owner@team.dev")
    member_h, member_id = _register_user(client, "Regular Member", "member@team.dev")
    other_h, other_id = _register_user(client, "Other Member", "other@team.dev")

    assert client.get("/api/auth/me", headers=admin_h).json()["is_admin"] is True
    assert client.get("/api/auth/me", headers=member_h).json()["is_admin"] is False

    # Security headers present
    h_res = client.get("/api/health")
    assert h_res.headers.get("x-content-type-options") == "nosniff"
    assert h_res.headers.get("x-frame-options") == "DENY"

    # Authorization: non-admin cannot delete another user
    assert client.delete(f"/api/users/{other_id}", headers=member_h).status_code == 403

    # Authorization: non-owner/non-admin cannot delete event, update, invite, or meeting
    ev_id = client.post(
        "/api/events",
        headers=admin_h,
        json={"title": "Secured Track", "event_type": "hackathon"},
    ).json()["id"]
    assert client.delete(f"/api/events/{ev_id}", headers=member_h).status_code == 403

    up_id = client.post(
        "/api/updates",
        headers=admin_h,
        json={"event_id": ev_id, "category": "ppt", "status_tag": "done", "content": "Locked slide deck"},
    ).json()["id"]
    assert client.patch(f"/api/updates/{up_id}", headers=member_h, json={"content": "tampered"}).status_code == 403
    assert client.delete(f"/api/updates/{up_id}", headers=member_h).status_code == 403

    inv_id = client.post("/api/invites", headers=admin_h, json={"event_id": ev_id}).json()["id"]
    assert client.delete(f"/api/invites/{inv_id}", headers=member_h).status_code == 403

    meet_id = client.post(
        "/api/meetings",
        headers=admin_h,
        json={
            "event_id": ev_id,
            "title": "Private Sync",
            "scheduled_at": (datetime.now(timezone.utc) + timedelta(hours=2)).isoformat(),
        },
    ).json()["id"]
    assert client.delete(f"/api/meetings/{meet_id}", headers=member_h).status_code == 403

    # Reject javascript: / data: URLs everywhere
    assert (
        client.post(
            "/api/events",
            headers=admin_h,
            json={"title": "Bad Repo", "repo_url": "javascript:alert(1)"},
        ).status_code
        == 400
    )
    assert (
        client.post(
            "/api/updates",
            headers=admin_h,
            json={"event_id": ev_id, "content": "Bad link", "link_url": "javascript:alert(1)"},
        ).status_code
        == 400
    )
    assert (
        client.post(
            "/api/meetings",
            headers=admin_h,
            json={
                "title": "Bad Meet",
                "scheduled_at": (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat(),
                "meet_url": "data:text/html,<script>alert(1)</script>",
            },
        ).status_code
        == 400
    )

    # Token revocation via logout-all
    assert client.post("/api/auth/logout-all", headers=other_h).status_code == 204
    assert client.get("/api/auth/me", headers=other_h).status_code == 401

    # Admin CAN delete non-admin user
    assert client.delete(f"/api/users/{member_id}", headers=admin_h).status_code == 204

    # Rate limit on login endpoint (12 allowed per 60s, 13th returns 429)
    from app.security import reset_rate_limits

    reset_rate_limits()
    statuses = [
        client.post("/api/auth/login", json={"email": "nobody@team.dev", "password": "wrong"}).status_code
        for _ in range(13)
    ]
    assert statuses[-1] == 429
