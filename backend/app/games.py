from __future__ import annotations

from collections import defaultdict

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.auth import get_current_user
from app.database import ensure_utc, get_db, utcnow
from app.models import GameScore, User
from app.schemas import (
    GameLeaderboardOut,
    GameScoreCreate,
    GameScoreEntry,
    GamesOverviewOut,
)
from app.security import check_rate_limit
from app.services import get_my_event_ids, get_teammate_user_ids, user_to_brief

router = APIRouter(prefix="/api/games", tags=["games"])

GAME_META: dict[str, dict] = {
    "reaction": {"lower_is_better": True, "unit": "ms", "min": 80, "max": 5000},
    "memory": {"lower_is_better": False, "unit": "pts", "min": 100, "max": 1000},
    "trivia": {"lower_is_better": False, "unit": "pts", "min": 0, "max": 600},
    "scramble": {"lower_is_better": False, "unit": "pts", "min": 0, "max": 1000},
    "snake": {"lower_is_better": False, "unit": "pts", "min": 0, "max": 50000},
    "g2048": {"lower_is_better": False, "unit": "pts", "min": 0, "max": 500000},
    "flappy": {"lower_is_better": False, "unit": "pts", "min": 0, "max": 5000},
    "breakout": {"lower_is_better": False, "unit": "pts", "min": 0, "max": 50000},
}


def _score_to_entry(row: GameScore) -> GameScoreEntry:
    return GameScoreEntry(
        id=row.id,
        game_key=row.game_key,  # type: ignore[arg-type]
        user=user_to_brief(row.user),  # type: ignore[arg-type]
        score=row.score,
        detail=row.detail or "",
        created_at=ensure_utc(row.created_at) or utcnow(),
    )


def _build_games_overview(db: Session, current_user: User) -> GamesOverviewOut:
    # Respect per-team privacy: only show scores for teammates sharing an event (+ self)
    my_ev_ids = get_my_event_ids(db, current_user)
    teammate_ids = get_teammate_user_ids(db, current_user, my_ev_ids)

    rows = list(
        db.scalars(
            select(GameScore)
            .options(joinedload(GameScore.user))
            .where(GameScore.user_id.in_(teammate_ids))
            .order_by(GameScore.created_at.desc())
            .limit(400)
        ).all()
    )

    best_by_game_user: dict[str, dict[int, GameScore]] = defaultdict(dict)
    for r in rows:
        meta = GAME_META.get(r.game_key)
        if not meta or not r.user:
            continue
        prev = best_by_game_user[r.game_key].get(r.user_id)
        if prev is None:
            best_by_game_user[r.game_key][r.user_id] = r
        elif meta["lower_is_better"] and r.score < prev.score:
            best_by_game_user[r.game_key][r.user_id] = r
        elif not meta["lower_is_better"] and r.score > prev.score:
            best_by_game_user[r.game_key][r.user_id] = r

    leaderboards: list[GameLeaderboardOut] = []
    for key in tuple(GAME_META.keys()):
        meta = GAME_META[key]
        entries = list(best_by_game_user[key].values())
        entries.sort(
            key=lambda x: (x.score if meta["lower_is_better"] else -x.score, x.created_at)
        )
        leaderboards.append(
            GameLeaderboardOut(
                game_key=key,  # type: ignore[arg-type]
                lower_is_better=meta["lower_is_better"],
                unit=meta["unit"],
                entries=[_score_to_entry(e) for e in entries[:10]],
            )
        )

    recent_plays = [_score_to_entry(r) for r in rows[:10] if r.user is not None]
    return GamesOverviewOut(leaderboards=leaderboards, recent_plays=recent_plays)


@router.get("/leaderboard", response_model=GamesOverviewOut)
def games_leaderboard(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return _build_games_overview(db, current_user)


@router.post("/scores", response_model=GamesOverviewOut, status_code=status.HTTP_201_CREATED)
def submit_game_score(
    payload: GameScoreCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    check_rate_limit(f"games:{current_user.id}", max_requests=20, window_seconds=60)
    meta = GAME_META[payload.game_key]
    if payload.score < meta["min"] or payload.score > meta["max"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Score for {payload.game_key} must be between {meta['min']} and {meta['max']}.",
        )
    db.add(
        GameScore(
            user_id=current_user.id,
            game_key=payload.game_key,
            score=payload.score,
            detail=payload.detail.strip()[:120],
        )
    )
    db.commit()
    return _build_games_overview(db, current_user)
