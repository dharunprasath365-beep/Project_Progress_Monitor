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
    os.environ["JWT_SECRET"] = "test-secret-key-for-hackpulse-leadership-32b"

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
        json={"name": name, "email": email, "password": "password123", "role_title": "Builder"},
    )
    assert res.status_code == 201, res.text
    b = res.json()
    return {"Authorization": f"Bearer {b['access_token']}"}, b["user"]["id"]


def test_team_leadership_full_lifecycle_and_rbac(client: TestClient):
    # First registered user is platform admin
    admin_h, _admin_id = _reg(client, "Admin User", "admin@hack.dev")
    lead_h, lead_id = _reg(client, "Maya Lead", "maya@hack.dev")
    mem_h, mem_id = _reg(client, "Arjun Member", "arjun@hack.dev")
    outsider_h, _out_id = _reg(client, "Outside User", "out@hack.dev")

    # 1. Create team -> creator becomes default TEAM_LEADER (only 1 leader)
    team = client.post(
        "/api/teams",
        headers=lead_h,
        json={"name": "Alpha Squad", "description": "Finals team", "member_ids": [mem_id]},
    )
    assert team.status_code == 201, team.text
    tid = team.json()["id"]
    assert team.json()["leader"]["id"] == lead_id
    assert sum(1 for m in team.json()["members"] if m["role"] == "TEAM_LEADER") == 1

    # Outsider cannot access team
    assert client.get(f"/api/teams/{tid}", headers=outsider_h).status_code == 403
    # Member cannot access Leader Dashboard or Analytics
    assert client.get(f"/api/teams/{tid}/leader-dashboard", headers=mem_h).status_code == 403
    assert client.get(f"/api/teams/{tid}/analytics", headers=mem_h).status_code == 403
    # Member cannot remove active leader
    assert client.delete(f"/api/teams/{tid}/members/{lead_id}", headers=lead_h).status_code == 400
    # Non-admin cannot access platform analytics
    assert client.get("/api/leadership/admin/analytics", headers=lead_h).status_code == 403

    # 2. Task Management & RBAC
    assert (
        client.post(
            f"/api/teams/{tid}/tasks",
            headers=mem_h,
            json={"title": "Unauthorized Task", "assignee_id": mem_id},
        ).status_code
        == 403
    )

    due_soon = (datetime.now(timezone.utc) + timedelta(days=2)).isoformat()
    overdue_dt = (datetime.now(timezone.utc) - timedelta(hours=4)).isoformat()

    t1 = client.post(
        f"/api/teams/{tid}/tasks",
        headers=lead_h,
        json={
            "title": "Build API Gateway",
            "assignee_id": mem_id,
            "priority": "CRITICAL",
            "complexity": 5,
            "due_at": due_soon,
        },
    ).json()
    t2 = client.post(
        f"/api/teams/{tid}/tasks",
        headers=lead_h,
        json={
            "title": "Polish Pitch Slides",
            "assignee_id": lead_id,
            "priority": "HIGH",
            "complexity": 3,
            "due_at": overdue_dt,
        },
    ).json()

    # Member cannot self-approve COMPLETED directly
    assert (
        client.patch(
            f"/api/team-tasks/{t1['id']}/progress",
            headers=mem_h,
            json={"status": "COMPLETED", "completion_notes": "Done"},
        ).status_code
        == 403
    )
    # Member cannot update another member's task
    assert (
        client.patch(
            f"/api/team-tasks/{t2['id']}/progress",
            headers=mem_h,
            json={"status": "IN_PROGRESS"},
        ).status_code
        == 403
    )
    # Member submits own task as UNDER_REVIEW with completion notes
    sub = client.patch(
        f"/api/team-tasks/{t1['id']}/progress",
        headers=mem_h,
        json={"status": "UNDER_REVIEW", "completion_notes": "All routes green"},
    )
    assert sub.status_code == 200
    assert sub.json()["status"] == "UNDER_REVIEW"

    # Leader reviews & marks COMPLETED
    rev = client.patch(
        f"/api/team-tasks/{t1['id']}",
        headers=lead_h,
        json={"status": "COMPLETED", "review_notes": "Verified and merged!"},
    )
    assert rev.status_code == 200
    assert rev.json()["status"] == "COMPLETED"

    # 3. Blocker reporting, comment & leader resolution
    blk = client.post(
        f"/api/teams/{tid}/blockers",
        headers=mem_h,
        json={
            "task_id": t2["id"],
            "title": "Missing latency benchmark chart",
            "description": "Need final export from ML run.",
            "severity": "HIGH",
        },
    )
    assert blk.status_code == 201
    bid = blk.json()["id"]
    # Linked task automatically flagged BLOCKED
    tasks_now = client.get(f"/api/teams/{tid}/tasks", headers=mem_h).json()
    assert next(t for t in tasks_now if t["id"] == t2["id"])["status"] == "BLOCKED"

    # Member cannot resolve blockers; leader can comment & resolve
    assert client.patch(f"/api/blockers/{bid}", headers=mem_h, json={"status": "RESOLVED"}).status_code == 403
    cm = client.post(
        f"/api/blockers/{bid}/comments",
        headers=lead_h,
        json={"content": "Exporting the chart now!"},
    )
    assert cm.status_code == 201
    res_blk = client.patch(
        f"/api/blockers/{bid}",
        headers=lead_h,
        json={"status": "RESOLVED", "resolution_notes": "Chart uploaded to slide 8."},
    )
    assert res_blk.status_code == 200
    assert res_blk.json()["status"] == "RESOLVED"

    # 4. Announcements & notifications
    assert (
        client.post(
            f"/api/teams/{tid}/announcements",
            headers=mem_h,
            json={"title": "Fake", "content": "Nope"},
        ).status_code
        == 403
    )
    ann = client.post(
        f"/api/teams/{tid}/announcements",
        headers=lead_h,
        json={"title": "Code Freeze Tonight", "content": "Merge all PRs by 10 PM.", "is_urgent": True, "pinned": True},
    )
    assert ann.status_code == 201
    aid = ann.json()["id"]
    assert client.post(f"/api/announcements/{aid}/read", headers=mem_h).json()["is_read"] is True

    # 5. Leader dashboard & analytics (with 20/25/20/20/15 weights)
    dash = client.get(f"/api/teams/{tid}/leader-dashboard", headers=lead_h).json()
    assert dash["total_members"] == 2
    assert dash["completed_tasks"] == 1
    assert dash["overdue_tasks"] == 1

    ana = client.get(f"/api/teams/{tid}/analytics", headers=lead_h).json()
    weights = [c["weight_pct"] for c in ana["score_components"]]
    assert sum(weights) == 100
    assert weights == [20, 25, 20, 20, 15]
    assert "not an absolute measure" in ana["disclaimer"].lower()
    assert "Weekly Progress Summary" in ana["weekly_summary"]["summary_text"]

    # 6. Transactional Leadership Transfer (single active leader enforced!)
    assert (
        client.post(
            f"/api/teams/{tid}/transfer-leadership",
            headers=mem_h,
            json={"new_leader_id": mem_id, "reason": "Hijack"},
        ).status_code
        == 403
    )
    xfer = client.post(
        f"/api/teams/{tid}/transfer-leadership",
        headers=lead_h,
        json={"new_leader_id": mem_id, "reason": "Rotating lead for final pitch"},
    )
    assert xfer.status_code == 200
    assert xfer.json()["leader"]["id"] == mem_id
    assert sum(1 for m in xfer.json()["members"] if m["role"] == "TEAM_LEADER") == 1

    # Old leader now gets 403 on Leader Dashboard; new leader gets 200!
    assert client.get(f"/api/teams/{tid}/leader-dashboard", headers=lead_h).status_code == 403
    assert client.get(f"/api/teams/{tid}/leader-dashboard", headers=mem_h).status_code == 200

    # Admin override transfer logged with is_admin_override=True
    ov = client.post(
        f"/api/teams/{tid}/transfer-leadership",
        headers=admin_h,
        json={"new_leader_id": lead_id, "reason": "Resolved dispute"},
    )
    assert ov.status_code == 200
    hist = client.get(f"/api/teams/{tid}/leadership-history", headers=admin_h).json()
    assert len(hist) == 3  # initial + handoff + admin override
    assert hist[0]["is_admin_override"] is True

    # Platform admin analytics
    p_ana = client.get("/api/leadership/admin/analytics", headers=admin_h).json()
    assert p_ana["total_teams"] == 1
    assert p_ana["total_leadership_transfers"] == 3
