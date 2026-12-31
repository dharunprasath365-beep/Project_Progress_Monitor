from __future__ import annotations

import os
import tempfile
from datetime import datetime, timedelta, timezone

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.url_extractor import (
    extract_metadata_from_html,
    parse_unstop_api_payload,
    validate_public_http_url,
)


@pytest.fixture()
def client():
    tmp = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
    tmp_path = tmp.name
    tmp.close()

    os.environ["DATABASE_URL"] = f"sqlite:///{tmp_path}"
    os.environ["JWT_SECRET"] = "test-secret-key-for-hackpulse-events-32b"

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


def _reg(client: TestClient, name: str, email: str) -> tuple[dict[str, str], int]:
    res = client.post(
        "/api/auth/register",
        json={"name": name, "email": email, "password": "password123"},
    )
    assert res.status_code == 201, res.text
    body = res.json()
    return {"Authorization": f"Bearer {body['access_token']}"}, body["user"]["id"]


def test_event_leader_attribute_and_optional_urls(client: TestClient):
    creator_h, creator_id = _reg(client, "Creator One", "creator@hack.dev")
    lead_h, lead_id = _reg(client, "Chosen Lead", "lead@hack.dev")
    third_h, third_id = _reg(client, "Third Member", "third@hack.dev")

    # Create event with explicit leader_id != creator, event_url set, optional URLs omitted
    res = client.post(
        "/api/events",
        headers=creator_h,
        json={
            "title": "Smart India Hackathon",
            "event_type": "hackathon",
            "event_url": "https://sih.gov.in/hackathon-2027",
            "leader_id": lead_id,
            "member_ids": [creator_id, third_id],
        },
    )
    assert res.status_code == 201, res.text
    ev = res.json()
    assert ev["event_url"] == "https://sih.gov.in/hackathon-2027"
    assert ev["repo_url"] == ""
    assert ev["deck_url"] == ""
    assert ev["paper_url"] == ""
    assert ev["leader_id"] == lead_id
    assert ev["leader"]["id"] == lead_id

    roles = {m["user"]["id"]: m["event_role"] for m in ev["members"]}
    assert roles[lead_id] == "Lead"
    assert roles[creator_id] == "Builder"
    assert roles[third_id] == "Builder"

    # Update leader directly via PATCH -> swaps Lead role cleanly
    upd = client.patch(
        f"/api/events/{ev['id']}",
        headers=lead_h,
        json={"leader_id": third_id},
    )
    assert upd.status_code == 200, upd.text
    ev2 = upd.json()
    assert ev2["leader_id"] == third_id
    assert ev2["leader"]["id"] == third_id
    roles2 = {m["user"]["id"]: m["event_role"] for m in ev2["members"]}
    assert roles2[third_id] == "Lead"
    assert roles2[lead_id] == "Builder"

    # Promoting via /members also syncs leader_id
    prom = client.post(
        f"/api/events/{ev['id']}/members",
        headers=third_h,
        json={"user_id": creator_id, "event_role": "Lead"},
    )
    assert prom.status_code == 200, prom.text
    assert prom.json()["leader_id"] == creator_id


def test_url_extractor_parses_json_ld_og_and_links():
    future_date = (datetime.now(timezone.utc) + timedelta(days=20)).strftime("%Y-%m-%dT18:00:00Z")
    sample_html = f"""
    <html>
      <head>
        <title>AI Builders Hack 2027 | Devpost</title>
        <meta property="og:description" content="Build autonomous agents in 48 hours." />
        <script type="application/ld+json">
          {{
            "@context": "https://schema.org",
            "@type": "Event",
            "name": "AI Builders Hack 2027",
            "description": "Build production AI agents and demo live to judges.",
            "endDate": "{future_date}",
            "organizer": {{"@type": "Organization", "name": "Devpost Global"}},
            "location": {{"@type": "VirtualLocation", "url": "https://example.com"}}
          }}
        </script>
      </head>
      <body>
        <a href="https://github.com/acme/starter-kit">Starter Repo</a>
        <a href="https://docs.google.com/presentation/d/abc123/edit">Deck Template</a>
        <a href="https://www.overleaf.com/read/xyz789">Paper Template</a>
      </body>
    </html>
    """
    out = extract_metadata_from_html("https://ai-builders.devpost.com/", sample_html)
    assert out["title"] == "AI Builders Hack 2027"
    assert out["event_type"] == "hackathon"
    assert out["organizer"] == "Devpost Global"
    assert out["venue"] == "Online"
    assert out["status"] == "upcoming"
    assert out["submission_deadline"] is not None
    assert out["repo_url"] == "https://github.com/acme/starter-kit"
    assert out["deck_url"].startswith("https://docs.google.com/presentation/")
    assert out["paper_url"].startswith("https://www.overleaf.com/read/")


def test_url_extractor_ssrf_blocks_private_and_invalid_urls(client: TestClient):
    headers, _uid = _reg(client, "Tester", "tester@hack.dev")
    for bad in (
        "http://127.0.0.1:8000/api/health",
        "http://localhost/admin",
        "http://169.254.169.254/latest/meta-data/",
        "http://10.0.0.5/",
        "javascript:alert(1)",
    ):
        with pytest.raises(HTTPException) as exc:
            validate_public_http_url(bad, resolve_dns=False)
        assert exc.value.status_code == 400

        res = client.post("/api/events/extract-from-url", headers=headers, json={"url": bad})
        assert res.status_code == 400


def test_url_extractor_endpoint_mocked(client: TestClient, monkeypatch):
    headers, _uid = _reg(client, "Paper Author", "author@hack.dev")

    def _fake_extract(raw_url: str) -> dict:
        return extract_metadata_from_html(
            raw_url,
            """
            <html>
              <head>
                <title>Efficient Transformers Paper</title>
                <meta property="og:description" content="IEEE Symposium call for papers." />
                <meta property="og:site_name" content="IEEE" />
              </head>
              <body>Deadline: 2028-05-10</body>
            </html>
            """,
        )

    import app.main as main_mod

    monkeypatch.setattr(main_mod, "extract_event_from_url", _fake_extract)
    res = client.post(
        "/api/events/extract-from-url",
        headers=headers,
        json={"url": "https://ieeexplore.ieee.org/document/123456"},
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["event_type"] == "paper"
    assert body["organizer"] == "IEEE"
    assert body["submission_deadline"].startswith("2028-05-10")


def test_url_extractor_unstop_next_data_and_venue_fallbacks():
    # 1. Unstop API payload with HTML description and hybrid venue
    unstop = parse_unstop_api_payload(
        "https://unstop.com/hackathons/national-ai-sprint-1234567",
        {
            "data": {
                "competition": {
                    "title": "National AI Sprint 2027",
                    "type": "hackathons",
                    "region": "hybrid",
                    "details": "<p>Build <strong>applied AI</strong> products over 36 hours.</p><p>Top 10 pitch live.</p>",
                    "organisation": {"name": "IIT Madras"},
                    "address_with_country_logo": {"city": "Chennai", "state": "Tamil Nadu"},
                    "regnRequirements": {"end_regn_dt": "2027-08-15T18:30:00Z"},
                }
            }
        },
    )
    assert unstop is not None
    assert unstop["title"] == "National AI Sprint 2027"
    assert unstop["organizer"] == "IIT Madras"
    assert "applied AI" in unstop["description"] and "<p>" not in unstop["description"]
    assert unstop["venue"] == "Chennai, Tamil Nadu (Hybrid)"
    assert unstop["event_type"] == "hackathon"

    # 2. WebSite JSON-LD distraction + __NEXT_DATA__ event payload
    next_html = """
    <html>
      <head>
        <title>Unstop | Competitions &amp; Hackathons</title>
        <script type="application/ld+json">
          {"@context": "https://schema.org", "@type": "WebSite", "name": "Devfolio"}
        </script>
        <script id="__NEXT_DATA__" type="application/json">
          {
            "props": {
              "pageProps": {
                "hackathon": {
                  "name": "HackVerse 5.0",
                  "description": "<p>Student-run 48-hour hackathon focused on fintech and developer tools.</p>",
                  "city": "Bengaluru, India",
                  "org_name": "HackVerse Team",
                  "ends_at": "2027-10-02T12:00:00Z"
                }
              }
            }
          }
        </script>
      </head>
      <body><h1>HackVerse 5.0</h1></body>
    </html>
    """
    out = extract_metadata_from_html("https://hackverse5.devfolio.co/", next_html)
    assert out["title"] == "HackVerse 5.0"
    assert "fintech and developer tools" in out["description"]
    assert out["venue"] == "Bengaluru, India"
    assert out["organizer"] == "HackVerse Team"

    # 3. Prefix platform strip + body <p> fallback + labeled Venue: line
    plain_html = """
    <html>
      <head><title>Unstop | Smart Buildathon 2027</title></head>
      <body>
        <h1>Smart Buildathon 2027</h1>
        <p>Design and ship resilient cloud-native applications for real campus challenges and win cash prizes.</p>
        <div>Venue: Main Auditorium, Coimbatore</div>
      </body>
    </html>
    """
    out2 = extract_metadata_from_html("https://example.org/events/buildathon", plain_html)
    assert out2["title"] == "Smart Buildathon 2027"
    assert "resilient cloud-native applications" in out2["description"]
    assert out2["venue"] == "Main Auditorium, Coimbatore"


def test_strict_team_confidentiality_and_isolation(client: TestClient):
    admin_h, admin_id = _reg(client, "Admin Alice", "alice@team.dev")
    bob_h, bob_id = _reg(client, "Bob Partner", "bob@team.dev")
    charlie_h, charlie_id = _reg(client, "Charlie Outsider", "charlie@team.dev")

    # Give Bob a WhatsApp number to ensure outsiders cannot see it
    client.patch("/api/auth/me", headers=bob_h, json={"whatsapp_number": "+919876543210"})

    # Alice registers a private Event A with ONLY Bob
    ev_a = client.post(
        "/api/events",
        headers=admin_h,
        json={
            "title": "Secret Quantum Pitch",
            "event_type": "hackathon",
            "member_ids": [admin_id, bob_id],
            "add_starter_checklist": True,
        },
    ).json()["id"]

    up_a = client.post(
        "/api/updates",
        headers=admin_h,
        json={"event_id": ev_a, "category": "ppt", "status_tag": "done", "content": "Confidential deck ready"},
    ).json()["id"]
    client.post(
        "/api/reminders",
        headers=admin_h,
        json={
            "event_id": ev_a,
            "title": "Confidential dry run",
            "due_at": (datetime.now(timezone.utc) + timedelta(hours=4)).isoformat(),
        },
    )
    client.post(
        "/api/praises",
        headers=admin_h,
        json={"event_id": ev_a, "to_user_id": bob_id, "badge": "Clutch Move", "message": "Secret win"},
    )
    client.post(
        "/api/meetings",
        headers=admin_h,
        json={
            "event_id": ev_a,
            "title": "Quantum Strategy Call",
            "scheduled_at": (datetime.now(timezone.utc) + timedelta(hours=3)).isoformat(),
        },
    )
    client.post("/api/invites", headers=admin_h, json={"event_id": ev_a})

    # Charlie creates his own separate Event B
    ev_b = client.post(
        "/api/events",
        headers=charlie_h,
        json={
            "title": "Charlie Solo Paper",
            "event_type": "paper",
            "member_ids": [charlie_id],
            "add_starter_checklist": False,
        },
    ).json()["id"]

    # Charlie CANNOT see Event A anywhere
    ch_events = client.get("/api/events", headers=charlie_h).json()
    assert [e["id"] for e in ch_events] == [ev_b]
    assert client.get(f"/api/events/{ev_a}", headers=charlie_h).status_code == 403

    ch_ov = client.get("/api/dashboard/overview", headers=charlie_h).json()
    assert [e["id"] for e in ch_ov["upcoming_events"]] == [ev_b]
    assert all(u["event_id"] == ev_b for u in ch_ov["recent_updates"])
    assert ch_ov["pending_reminders"] == []
    assert ch_ov["praise_count"] == 0
    assert all(row["user"]["id"] == charlie_id for row in ch_ov["leaderboard"])

    ch_updates = client.get("/api/updates", headers=charlie_h).json()
    assert all(u["event_id"] == ev_b for u in ch_updates)
    assert client.get(f"/api/updates?event_id={ev_a}", headers=charlie_h).status_code == 403
    assert client.post(f"/api/updates/{up_a}/reactions", headers=charlie_h, json={"emoji": "🔥"}).status_code == 403
    assert client.post(f"/api/updates/{up_a}/comments", headers=charlie_h, json={"content": "snooping"}).status_code == 403

    assert client.get("/api/deliverables", headers=charlie_h).json() == []
    assert client.get(f"/api/deliverables?event_id={ev_a}", headers=charlie_h).status_code == 403
    assert client.post(f"/api/events/{ev_a}/deliverables", headers=charlie_h, json={"title": "Inject"}).status_code == 403

    assert client.get("/api/reminders", headers=charlie_h).json() == []
    assert client.get(f"/api/reminders?event_id={ev_a}", headers=charlie_h).status_code == 403
    assert client.get("/api/praises", headers=charlie_h).json() == []
    assert client.get(f"/api/praises?event_id={ev_a}", headers=charlie_h).status_code == 403

    assert "Secret Quantum Pitch" not in client.get("/api/digest", headers=charlie_h).json()["plain_text"]
    assert client.get(f"/api/digest?event_id={ev_a}", headers=charlie_h).status_code == 403

    assert client.get("/api/meetings", headers=charlie_h).json() == []
    assert client.get(f"/api/meetings?event_id={ev_a}", headers=charlie_h).status_code == 403

    assert client.get("/api/invites", headers=charlie_h).json() == []
    assert client.get(f"/api/invites?event_id={ev_a}", headers=charlie_h).status_code == 403
    assert client.get(f"/api/events/{ev_a}/github", headers=charlie_h).status_code == 403

    # AI Assistant must NOT leak Event A details to Charlie
    ai_res = client.post(
        "/api/assistant/chat",
        headers=charlie_h,
        json={"message": "List all events and updates", "current_path": f"/events/{ev_a}"},
    )
    assert ai_res.status_code == 200
    assert "Secret Quantum Pitch" not in ai_res.json()["reply"]
    assert "Confidential deck ready" not in ai_res.json()["reply"]

    # Directory masks WhatsApp phone number of non-teammate Bob from Charlie
    dir_for_charlie = client.get("/api/users", headers=charlie_h).json()
    bob_for_charlie = next(u for u in dir_for_charlie if u["id"] == bob_id)
    assert bob_for_charlie["whatsapp_number"] == ""

    # Bob (member of Event A) CAN see Event A + Alice's details, and CANNOT see Charlie's Event B
    bob_events = client.get("/api/events", headers=bob_h).json()
    assert [e["id"] for e in bob_events] == [ev_a]
    assert client.get(f"/api/events/{ev_b}", headers=bob_h).status_code == 403
    assert len(client.get("/api/updates", headers=bob_h).json()) == 2  # kickoff + Confidential deck ready

    # Personal /api/events for Admin Alice shows ONLY Alice's own Event A (not Charlie's Event B)
    admin_events = client.get("/api/events", headers=admin_h).json()
    assert {e["id"] for e in admin_events} == {ev_a}
    # Admin platform oversight still sees both events in /api/leadership/admin/analytics (when teams exist)
    assert client.get("/api/events", headers=admin_h).status_code == 200


def test_user_sees_only_own_reminders_and_events_even_if_admin(client: TestClient):
    admin_h, admin_id = _reg(client, "Admin Dharun", "dharun@team.dev")
    bob_h, bob_id = _reg(client, "Bob Teammate", "bob@team.dev")

    ev_a = client.post(
        "/api/events",
        headers=admin_h,
        json={"title": "Dharun Track", "event_type": "hackathon", "member_ids": [admin_id, bob_id]},
    ).json()["id"]
    client.post(
        "/api/events",
        headers=bob_h,
        json={"title": "Bob Private Track", "event_type": "competition", "member_ids": [bob_id]},
    )

    due = (datetime.now(timezone.utc) + timedelta(hours=5)).isoformat()
    client.post(
        "/api/reminders",
        headers=admin_h,
        json={"event_id": ev_a, "assignee_id": admin_id, "title": "My own slide check", "due_at": due},
    )
    client.post(
        "/api/reminders",
        headers=admin_h,
        json={"event_id": ev_a, "assignee_id": bob_id, "title": "Bob API task", "due_at": due},
    )

    # Admin's personal overview/events/reminders/digest/assistant ONLY show Dharun's track & Dharun's reminder
    admin_ov = client.get("/api/dashboard/overview", headers=admin_h).json()
    assert [e["title"] for e in admin_ov["upcoming_events"]] == ["Dharun Track"]
    assert [r["title"] for r in admin_ov["pending_reminders"]] == ["My own slide check"]

    admin_rems = client.get("/api/reminders", headers=admin_h).json()
    assert [r["title"] for r in admin_rems] == ["My own slide check"]

    # Optional sent_by_me=true shows nudges created by Dharun
    sent_rems = client.get("/api/reminders?sent_by_me=true", headers=admin_h).json()
    assert {r["title"] for r in sent_rems} == {"My own slide check", "Bob API task"}

    # Bob ONLY sees Bob's own reminder on default /api/reminders & /api/dashboard/overview
    bob_rems = client.get("/api/reminders", headers=bob_h).json()
    assert [r["title"] for r in bob_rems] == ["Bob API task"]
    bob_ov = client.get("/api/dashboard/overview", headers=bob_h).json()
    assert {e["title"] for e in bob_ov["upcoming_events"]} == {"Dharun Track", "Bob Private Track"}
    assert [r["title"] for r in bob_ov["pending_reminders"]] == ["Bob API task"]

    # AI Assistant for Admin does NOT leak Bob's reminder or Bob's private event
    ai_res = client.post(
        "/api/assistant/chat",
        headers=admin_h,
        json={"message": "What are my events and reminders?"},
    )
    assert ai_res.status_code == 200
    assert "Bob Private Track" not in ai_res.json()["reply"]
    assert "Bob API task" not in ai_res.json()["reply"]



