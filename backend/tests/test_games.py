from __future__ import annotations

import os
import tempfile

import pytest
from fastapi.testclient import TestClient


@pytest.fixture()
def client():
    tmp = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
    tmp_path = tmp.name
    tmp.close()

    os.environ["DATABASE_URL"] = f"sqlite:///{tmp_path}"
    os.environ["JWT_SECRET"] = "test-secret-key-for-hackpulse-games-32b"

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
    assert res.status_code == 201
    b = res.json()
    return {"Authorization": f"Bearer {b['access_token']}"}, b["user"]["id"]


def test_games_scores_sorting_validation_and_teammate_scoping(client: TestClient):
    alice_h, alice_id = _reg(client, "Alice", "alice@team.dev")
    bob_h, bob_id = _reg(client, "Bob", "bob@team.dev")
    outsider_h, _outsider_id = _reg(client, "Outsider", "out@other.dev")

    # Alice and Bob share an event; Outsider does not
    client.post(
        "/api/events",
        headers=alice_h,
        json={"title": "Shared Hack", "event_type": "hackathon", "member_ids": [alice_id, bob_id]},
    )

    # Reaction Rush: lower ms is better
    r1 = client.post("/api/games/scores", headers=alice_h, json={"game_key": "reaction", "score": 290, "detail": "290 ms avg"})
    assert r1.status_code == 201
    client.post("/api/games/scores", headers=bob_h, json={"game_key": "reaction", "score": 210, "detail": "210 ms avg"})
    client.post("/api/games/scores", headers=outsider_h, json={"game_key": "reaction", "score": 150, "detail": "150 ms avg"})

    # Tech Blitz: higher pts is better
    client.post("/api/games/scores", headers=alice_h, json={"game_key": "trivia", "score": 520, "detail": "5/5"})
    client.post("/api/games/scores", headers=bob_h, json={"game_key": "trivia", "score": 300, "detail": "3/5"})

    # Invalid score bounds rejected
    assert client.post("/api/games/scores", headers=alice_h, json={"game_key": "reaction", "score": 10}).status_code == 400
    assert client.post("/api/games/scores", headers=alice_h, json={"game_key": "trivia", "score": 999}).status_code == 400

    # Bob sees ONLY Bob & Alice (Bob #1 in reaction, Alice #1 in trivia) — NOT Outsider
    lb = client.get("/api/games/leaderboard", headers=bob_h).json()["leaderboards"]
    rx = next(x for x in lb if x["game_key"] == "reaction")["entries"]
    tr = next(x for x in lb if x["game_key"] == "trivia")["entries"]
    assert [e["user"]["id"] for e in rx] == [bob_id, alice_id]
    assert [e["user"]["id"] for e in tr] == [alice_id, bob_id]

    # New arcade classics save & appear cleanly
    for gkey, sc, det in [
        ("snake", 140, "Length 17"),
        ("g2048", 2480, "Max tile 256"),
        ("flappy", 12, "12 gates cleared"),
        ("breakout", 340, "17/28 bricks"),
    ]:
        res = client.post("/api/games/scores", headers=alice_h, json={"game_key": gkey, "score": sc, "detail": det})
        assert res.status_code == 201, res.text
        lb_g = next(x for x in res.json()["leaderboards"] if x["game_key"] == gkey)["entries"]
        assert lb_g[0]["score"] == sc
