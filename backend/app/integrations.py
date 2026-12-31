from __future__ import annotations

import secrets
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.auth import decrypt_secret, get_current_user
from app.config import get_settings
from app.database import ensure_utc, get_db, utcnow
from app.security import check_rate_limit, sanitize_http_url
from app.models import Event, Praise, ProgressUpdate, Reaction, TeamInvite, UpdateComment, User
from app.schemas import (
    GitHubImportCommitRequest,
    GitHubRepoSyncOut,
    InviteCreate,
    InviteOut,
    ProgressUpdateOut,
)
from app.services import (
    fetch_github_repo_sync,
    get_accessible_event_ids,
    invite_to_out,
    require_event_access,
    update_to_out,
)

router = APIRouter(prefix="/api", tags=["integrations"])


@router.get("/invites", response_model=list[InviteOut])
def list_invites(
    event_id: int | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    settings = get_settings()
    allowed_ids = None if current_user.is_admin else get_accessible_event_ids(db, current_user)
    if event_id is not None:
        require_event_access(db, current_user, event_id)
    stmt = (
        select(TeamInvite)
        .options(
            joinedload(TeamInvite.event),
            joinedload(TeamInvite.created_by),
            joinedload(TeamInvite.used_by),
        )
        .order_by(TeamInvite.created_at.desc())
    )
    if event_id is not None:
        stmt = stmt.where(TeamInvite.event_id == event_id)
    elif allowed_ids is not None:
        conds = [TeamInvite.created_by_id == current_user.id]
        if allowed_ids:
            conds.append(TeamInvite.event_id.in_(allowed_ids))
        stmt = stmt.where(or_(*conds))
    rows = list(db.scalars(stmt).all())
    now = utcnow()
    return [invite_to_out(r, settings.primary_frontend_url, now) for r in rows]


@router.post("/invites", response_model=InviteOut, status_code=status.HTTP_201_CREATED)
def create_invite(
    payload: InviteCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    check_rate_limit(f"invite:{current_user.id}", max_requests=15, window_seconds=60)
    settings = get_settings()
    if payload.event_id is not None:
        require_event_access(db, current_user, payload.event_id)
    code = secrets.token_urlsafe(12)
    inv = TeamInvite(
        code=code,
        event_id=payload.event_id,
        email=payload.email.strip().lower(),
        role_suggestion=payload.role_suggestion.strip() or "Builder",
        created_by_id=current_user.id,
        expires_at=utcnow() + timedelta(days=payload.expires_days),
    )
    db.add(inv)
    db.commit()
    loaded = db.scalar(
        select(TeamInvite)
        .options(
            joinedload(TeamInvite.event),
            joinedload(TeamInvite.created_by),
            joinedload(TeamInvite.used_by),
        )
        .where(TeamInvite.id == inv.id)
    )
    return invite_to_out(loaded, settings.primary_frontend_url)  # type: ignore[arg-type]


@router.delete("/invites/{invite_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_invite(
    invite_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    inv = db.get(TeamInvite, invite_id)
    if not inv:
        raise HTTPException(status_code=404, detail="Invite not found")
    if not (current_user.is_admin or inv.created_by_id == current_user.id):
        raise HTTPException(status_code=403, detail="Only the invite creator or an admin can revoke this invite")
    db.delete(inv)
    db.commit()


@router.get("/invites/preview/{code}")
def preview_invite(code: str, db: Session = Depends(get_db)):
    inv = db.scalar(
        select(TeamInvite)
        .options(joinedload(TeamInvite.event), joinedload(TeamInvite.created_by))
        .where(TeamInvite.code == code.strip())
    )
    if not inv:
        raise HTTPException(status_code=404, detail="Invite link not found")
    expires = ensure_utc(inv.expires_at)
    if inv.used_by_id is not None:
        raise HTTPException(status_code=410, detail="This invite link has already been used")
    if expires and expires < utcnow():
        raise HTTPException(status_code=410, detail="This invite link has expired")
    return {
        "code": inv.code,
        "event_id": inv.event_id,
        "event_title": inv.event.title if inv.event else None,
        "role_suggestion": inv.role_suggestion,
        "invited_by": inv.created_by.name if inv.created_by else "A teammate",
        "email": inv.email or "",
    }


@router.get("/events/{event_id}/github", response_model=GitHubRepoSyncOut)
def sync_event_github(
    event_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ev = require_event_access(db, current_user, event_id)
    gh_token = decrypt_secret(current_user.github_token_encrypted)
    return fetch_github_repo_sync(db, ev, gh_token)


@router.post(
    "/events/{event_id}/github/import-commit",
    response_model=ProgressUpdateOut,
    status_code=status.HTTP_201_CREATED,
)
def import_github_commit(
    event_id: int,
    payload: GitHubImportCommitRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    require_event_access(db, current_user, event_id)
    short_sha = payload.sha[:7]
    author_note = f" by {payload.author_name}" if payload.author_name else ""
    u = ProgressUpdate(
        event_id=event_id,
        author_id=current_user.id,
        category="codebase",
        status_tag="done",
        content=f"GitHub commit `{short_sha}`{author_note}: {payload.message.strip()}",
        link_url=sanitize_http_url(payload.html_url, "Commit URL"),
    )
    db.add(u)
    db.commit()
    target = db.scalar(
        select(ProgressUpdate)
        .options(
            joinedload(ProgressUpdate.event),
            joinedload(ProgressUpdate.author),
            selectinload(ProgressUpdate.reactions).joinedload(Reaction.user),
            selectinload(ProgressUpdate.comments).joinedload(UpdateComment.author),
            selectinload(ProgressUpdate.praises).joinedload(Praise.from_user),
            selectinload(ProgressUpdate.praises).joinedload(Praise.to_user),
            selectinload(ProgressUpdate.praises).joinedload(Praise.event),
        )
        .where(ProgressUpdate.id == u.id)
    )
    return update_to_out(target, current_user.id)  # type: ignore[arg-type]
