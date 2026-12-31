from __future__ import annotations

import asyncio
import time
from contextlib import asynccontextmanager, suppress
from datetime import timedelta

from fastapi import Depends, FastAPI, HTTPException, Query, Request, Response, status
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import or_, select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.auth import create_access_token, get_current_user, hash_password, verify_password
from app.security import check_rate_limit, get_client_ip, sanitize_http_url
from app.config import get_settings
from app.database import SessionLocal, ensure_utc, get_db, init_schema, utcnow
from app.models import (
    Deliverable,
    Event,
    EventMember,
    Praise,
    ProgressUpdate,
    Reaction,
    Reminder,
    UpdateComment,
    User,
    UserAvatar,
)
from app.schemas import (
    AuthResponse,
    AvatarUploadRequest,
    CommentCreate,
    CommentOut,
    DashboardOverview,
    DeliverableCreate,
    DeliverableOut,
    DeliverableUpdate,
    DigestResponse,
    EventCreate,
    EventExtractOut,
    EventExtractRequest,
    EventMemberAdd,
    EventSummary,
    EventUpdate,
    LeaderboardRow,
    LoginRequest,
    PraiseCreate,
    PraiseOut,
    ProfileUpdateRequest,
    ProgressUpdateOut,
    ReactionToggleRequest,
    RegisterRequest,
    ReminderCreate,
    ReminderOut,
    ReminderPatch,
    SmartReminderResult,
    UpdateCreate,
    UpdatePatch,
    UserBrief,
)
from app.services import (
    apply_invite_if_valid,
    build_digest,
    build_event_summary,
    build_overview,
    compute_leaderboard,
    create_starter_deliverables,
    deliverable_to_out,
    generate_smart_reminders,
    get_accessible_event_ids,
    get_my_event_ids,
    get_teammate_user_ids,
    load_updates_with_relations,
    praise_to_out,
    reminder_to_out,
    require_event_access,
    update_to_out,
    user_to_brief,
)
from app.oauth import router as oauth_router
from app.integrations import router as integrations_router
from app.assistant import router as assistant_router
from app.meetings import dispatch_due_meeting_reminders, router as meetings_router
from app.leadership import router as leadership_router
from app.url_extractor import extract_event_from_url
from app.avatar_utils import decode_and_sanitize_avatar
from app.games import router as games_router

AVATAR_PALETTE = [
    "#4F46E5",
    "#0D9488",
    "#D97706",
    "#E11D48",
    "#7C3AED",
    "#0284C7",
    "#059669",
]


async def _meeting_reminder_loop():
    while True:
        await asyncio.sleep(60)
        db = SessionLocal()
        try:
            dispatch_due_meeting_reminders(db)
        except Exception:
            pass
        finally:
            db.close()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_schema()
    task = asyncio.create_task(_meeting_reminder_loop())
    try:
        yield
    finally:
        task.cancel()
        with suppress(asyncio.CancelledError):
            await task


settings = get_settings()
app = FastAPI(
    title="HackPulse API",
    description="Progress, reaction, praise, and reminder manager for hackathons, competitions, and paper presentations.",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_origin_regex=settings.cors_origin_regex or None,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(oauth_router)
app.include_router(integrations_router)
app.include_router(assistant_router)
app.include_router(meetings_router)
app.include_router(leadership_router)
app.include_router(games_router)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
    return response


# ---------------------------------------------------------------------------
# Health & meta
# ---------------------------------------------------------------------------
@app.get("/api/health")
def health_check():
    return {
        "status": "ok",
        "app": "HackPulse",
        "database": settings.db_info,
        "timestamp": utcnow().isoformat(),
    }


# ---------------------------------------------------------------------------
# Auth & users
# ---------------------------------------------------------------------------
def _normalize_whatsapp(raw: str) -> str:
    cleaned = "".join(ch for ch in raw.strip() if ch.isdigit() or ch == "+")
    if cleaned.startswith("+"):
        digits = "".join(ch for ch in cleaned[1:] if ch.isdigit())
        cleaned = f"+{digits}" if digits else ""
    else:
        cleaned = "".join(ch for ch in cleaned if ch.isdigit())
    if cleaned:
        digit_count = sum(ch.isdigit() for ch in cleaned)
        if digit_count < 7 or digit_count > 15:
            raise HTTPException(
                status_code=400,
                detail="WhatsApp number must include 7–15 digits (e.g. +919876543210)",
            )
    return cleaned


@app.post("/api/auth/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, request: Request, db: Session = Depends(get_db)):
    check_rate_limit(f"register:{get_client_ip(request)}", max_requests=6, window_seconds=60)
    email = payload.email.strip().lower()
    if "@" not in email or "." not in email.split("@")[-1]:
        raise HTTPException(status_code=400, detail="Please enter a valid email address")
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(status_code=409, detail="An account with this email already exists")

    user_count = len(list(db.scalars(select(User.id)).all()))
    color = payload.avatar_color or AVATAR_PALETTE[user_count % len(AVATAR_PALETTE)]

    user = User(
        name=payload.name.strip(),
        email=email,
        password_hash=hash_password(payload.password),
        role_title=payload.role_title.strip() or "Team Member",
        avatar_color=color,
        whatsapp_number=_normalize_whatsapp(payload.whatsapp_number),
        is_admin=(user_count == 0),
        bio=payload.bio.strip(),
    )
    db.add(user)
    db.flush()
    apply_invite_if_valid(db, payload.invite_code, user)
    db.commit()
    db.refresh(user)

    token = create_access_token(user.id, user.token_version)
    return AuthResponse(access_token=token, user=user_to_brief(user))  # type: ignore[arg-type]


@app.post("/api/auth/login", response_model=AuthResponse)
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)):
    check_rate_limit(f"login:{get_client_ip(request)}", max_requests=12, window_seconds=60)
    email = payload.email.strip().lower()
    user = db.scalar(select(User).where(User.email == email))
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password")

    token = create_access_token(user.id, user.token_version)
    return AuthResponse(access_token=token, user=user_to_brief(user))  # type: ignore[arg-type]


@app.post("/api/auth/logout-all", status_code=status.HTTP_204_NO_CONTENT)
def logout_all_sessions(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Revoke every existing JWT for the current user across all devices."""
    current_user.token_version = int(current_user.token_version or 0) + 1
    db.commit()


@app.get("/api/auth/me", response_model=UserBrief)
def get_me(current_user: User = Depends(get_current_user)):
    return user_to_brief(current_user)


@app.patch("/api/auth/me", response_model=UserBrief)
def update_me(
    payload: ProfileUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.name is not None:
        current_user.name = payload.name.strip()
    if payload.role_title is not None:
        current_user.role_title = payload.role_title.strip() or "Team Member"
    if payload.avatar_color is not None:
        current_user.avatar_color = payload.avatar_color.strip()
    if payload.avatar_url is not None:
        raw_av = payload.avatar_url.strip()
        own_prefix = f"/api/users/{current_user.id}/avatar"
        if raw_av.startswith(own_prefix):
            current_user.avatar_url = raw_av
        else:
            current_user.avatar_url = sanitize_http_url(raw_av, "Avatar URL")
    if payload.github_username is not None:
        current_user.github_username = payload.github_username.strip().lstrip("@")
    if payload.whatsapp_number is not None:
        current_user.whatsapp_number = _normalize_whatsapp(payload.whatsapp_number)
    if payload.bio is not None:
        current_user.bio = payload.bio.strip()
    db.commit()
    db.refresh(current_user)
    return user_to_brief(current_user)


@app.post("/api/auth/me/avatar", response_model=UserBrief)
def upload_my_avatar(
    payload: AvatarUploadRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Safely validate, resize (256x256), strip EXIF metadata, and store avatar in DB."""
    check_rate_limit(f"avatar:{current_user.id}", max_requests=10, window_seconds=60)
    sanitized_bytes, content_type = decode_and_sanitize_avatar(payload.data)
    existing = db.get(UserAvatar, current_user.id)
    if existing:
        existing.data = sanitized_bytes
        existing.content_type = content_type
    else:
        db.add(
            UserAvatar(
                user_id=current_user.id,
                content_type=content_type,
                data=sanitized_bytes,
            )
        )
    current_user.avatar_url = f"/api/users/{current_user.id}/avatar?v={int(time.time())}"
    db.commit()
    db.refresh(current_user)
    return user_to_brief(current_user)


@app.delete("/api/auth/me/avatar", response_model=UserBrief)
def delete_my_avatar(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    existing = db.get(UserAvatar, current_user.id)
    if existing:
        db.delete(existing)
    current_user.avatar_url = ""
    db.commit()
    db.refresh(current_user)
    return user_to_brief(current_user)


@app.get("/api/users/{user_id}/avatar")
def get_user_avatar(user_id: int, db: Session = Depends(get_db)):
    av = db.get(UserAvatar, user_id)
    if not av:
        raise HTTPException(status_code=404, detail="Avatar not found")
    return Response(
        content=av.data,
        media_type=av.content_type or "image/webp",
        headers={
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'none'; sandbox",
            "Cache-Control": "public, max-age=86400",
        },
    )


@app.get("/api/users", response_model=list[UserBrief])
def list_users(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    users = list(db.scalars(select(User).order_by(User.name.asc())).all())
    teammate_ids = (
        None
        if current_user.is_admin
        else get_teammate_user_ids(db, current_user)
    )
    out = []
    for u in users:
        brief = user_to_brief(u)
        if brief is None:
            continue
        if teammate_ids is not None and u.id not in teammate_ids:
            brief.whatsapp_number = ""
        out.append(brief)
    return out


@app.delete("/api/users/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_user(
    user_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Permanently delete a team member from the database (self or admin only).

    Events and deliverables they owned remain preserved (owner_id set to NULL),
    while memberships, authored updates, reactions, comments, praises, and
    assigned reminders cascade delete.
    """
    if not current_user.is_admin and current_user.id != user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only workspace admins or the account owner can delete this member",
        )
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="Team member not found")
    db.delete(user)
    db.commit()


# ---------------------------------------------------------------------------
# Dashboard & Digest
# ---------------------------------------------------------------------------
@app.get("/api/dashboard/overview", response_model=DashboardOverview)
def dashboard_overview(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return build_overview(db, current_user)


@app.get("/api/leaderboard", response_model=list[LeaderboardRow])
def leaderboard(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return compute_leaderboard(db, current_user)


@app.get("/api/digest", response_model=DigestResponse)
def digest(
    event_id: int | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return build_digest(db, current_user, event_id=event_id)


# ---------------------------------------------------------------------------
# Events (Hackathons, Competitions, Paper Presentations)
# ---------------------------------------------------------------------------
@app.get("/api/events", response_model=list[EventSummary])
def list_events(
    event_type: str | None = Query(default=None),
    event_status: str | None = Query(default=None, alias="status"),
    search: str | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    # Strictly show events this signed-in user participates in, owns, or leads (even for admins).
    my_ev_ids = get_my_event_ids(db, current_user)
    if not my_ev_ids:
        return []
    stmt = (
        select(Event)
        .where(Event.id.in_(my_ev_ids))
        .order_by(Event.submission_deadline.asc(), Event.created_at.desc())
    )
    if event_type:
        stmt = stmt.where(Event.event_type == event_type)
    if event_status:
        stmt = stmt.where(Event.status == event_status)
    if search:
        pattern = f"%{search.strip()}%"
        stmt = stmt.where(Event.title.ilike(pattern) | Event.organizer.ilike(pattern))
    events = list(db.scalars(stmt).all())
    return [build_event_summary(db, ev, current_user_id=current_user.id) for ev in events]


@app.post("/api/events/extract-from-url", response_model=EventExtractOut)
def extract_event_url(
    payload: EventExtractRequest,
    current_user: User = Depends(get_current_user),
):
    check_rate_limit(f"extract:{current_user.id}", max_requests=15, window_seconds=60)
    return extract_event_from_url(payload.url)


@app.post("/api/events", response_model=EventSummary, status_code=status.HTTP_201_CREATED)
def create_event(
    payload: EventCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    chosen_leader_id = payload.leader_id if payload.leader_id is not None else current_user.id
    if not db.get(User, chosen_leader_id):
        raise HTTPException(status_code=404, detail="Selected Team Leader user not found")

    ev = Event(
        title=payload.title.strip(),
        event_type=payload.event_type,
        organizer=payload.organizer.strip(),
        description=payload.description.strip(),
        submission_deadline=ensure_utc(payload.submission_deadline),
        event_date=ensure_utc(payload.event_date),
        venue=payload.venue.strip(),
        status=payload.status,
        stage=payload.stage.strip() or "Ideation",
        event_url=sanitize_http_url(payload.event_url, "Event URL"),
        repo_url=sanitize_http_url(payload.repo_url, "Repository URL"),
        deck_url=sanitize_http_url(payload.deck_url, "Deck URL"),
        paper_url=sanitize_http_url(payload.paper_url, "Paper URL"),
        owner_id=current_user.id,
        leader_id=chosen_leader_id,
    )
    db.add(ev)
    db.flush()

    member_ids = set(payload.member_ids)
    member_ids.add(current_user.id)
    member_ids.add(chosen_leader_id)
    for uid in member_ids:
        user = db.get(User, uid)
        if user:
            db.add(
                EventMember(
                    event_id=ev.id,
                    user_id=uid,
                    event_role="Lead" if uid == chosen_leader_id else "Builder",
                )
            )

    if payload.add_starter_checklist:
        create_starter_deliverables(db, ev, chosen_leader_id)

    db.add(
        ProgressUpdate(
            event_id=ev.id,
            author_id=current_user.id,
            category="milestone",
            status_tag="in_progress",
            content=f"Kicked off {ev.title} ({ev.event_type}). Starter checklist is ready — claim deliverables and drop frequent pulse updates!",
            pinned=True,
        )
    )

    db.commit()
    db.refresh(ev)
    return build_event_summary(db, ev)


@app.get("/api/events/{event_id}", response_model=EventSummary)
def get_event(
    event_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ev = require_event_access(db, current_user, event_id)
    return build_event_summary(db, ev)


@app.patch("/api/events/{event_id}", response_model=EventSummary)
def update_event(
    event_id: int,
    payload: EventUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ev = db.get(Event, event_id)
    if not ev:
        raise HTTPException(status_code=404, detail="Event not found")
    is_member = bool(
        db.scalar(
            select(EventMember.id).where(
                EventMember.event_id == event_id, EventMember.user_id == current_user.id
            )
        )
    )
    if not (current_user.is_admin or ev.owner_id == current_user.id or ev.leader_id == current_user.id or is_member):
        raise HTTPException(status_code=403, detail="Only event members, owner, or admin can edit this track")

    data = payload.model_dump(exclude_unset=True)
    for field in ("submission_deadline", "event_date"):
        if field in data:
            data[field] = ensure_utc(data[field])
    for url_field, label in (
        ("event_url", "Event URL"),
        ("repo_url", "Repository URL"),
        ("deck_url", "Deck URL"),
        ("paper_url", "Paper URL"),
    ):
        if url_field in data:
            data[url_field] = sanitize_http_url(data[url_field], label)

    new_leader_id = data.pop("leader_id", None) if "leader_id" in data else None
    leader_field_provided = "leader_id" in payload.model_fields_set and new_leader_id is not None
    if leader_field_provided:
        if not db.get(User, new_leader_id):
            raise HTTPException(status_code=404, detail="Selected Team Leader user not found")

    for key, value in data.items():
        if isinstance(value, str):
            value = value.strip()
        setattr(ev, key, value)

    if leader_field_provided:
        ev.leader_id = new_leader_id
        memberships = list(
            db.scalars(select(EventMember).where(EventMember.event_id == event_id)).all()
        )
        found_member = None
        for m in memberships:
            if m.user_id == new_leader_id:
                found_member = m
                m.event_role = "Lead"
            elif m.event_role.strip().lower() == "lead":
                m.event_role = "Builder"
        if found_member is None:
            db.add(EventMember(event_id=event_id, user_id=new_leader_id, event_role="Lead"))

    db.commit()
    db.refresh(ev)
    return build_event_summary(db, ev)


@app.delete("/api/events/{event_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_event(
    event_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ev = db.get(Event, event_id)
    if not ev:
        raise HTTPException(status_code=404, detail="Event not found")
    if not (current_user.is_admin or ev.owner_id == current_user.id):
        raise HTTPException(status_code=403, detail="Only the track owner or an admin can delete this event")
    db.delete(ev)
    db.commit()


@app.post("/api/events/{event_id}/members", response_model=EventSummary)
def add_event_member(
    event_id: int,
    payload: EventMemberAdd,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ev = db.get(Event, event_id)
    if not ev:
        raise HTTPException(status_code=404, detail="Event not found")
    is_member = bool(
        db.scalar(
            select(EventMember.id).where(
                EventMember.event_id == event_id, EventMember.user_id == current_user.id
            )
        )
    )
    if not (current_user.is_admin or ev.owner_id == current_user.id or ev.leader_id == current_user.id or is_member):
        raise HTTPException(status_code=403, detail="Only event members, owner, or admin can manage roster")
    user = db.get(User, payload.user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    existing = db.scalar(
        select(EventMember).where(
            EventMember.event_id == event_id,
            EventMember.user_id == payload.user_id,
        )
    )
    role_val = payload.event_role.strip() or (existing.event_role if existing else "Builder")
    if role_val.lower() == "lead":
        ev.leader_id = payload.user_id
        others = list(
            db.scalars(select(EventMember).where(EventMember.event_id == event_id)).all()
        )
        for m in others:
            if m.user_id != payload.user_id and m.event_role.strip().lower() == "lead":
                m.event_role = "Builder"
    if existing:
        existing.event_role = role_val
    else:
        db.add(
            EventMember(
                event_id=event_id,
                user_id=payload.user_id,
                event_role=role_val,
            )
        )
    db.commit()
    db.refresh(ev)
    return build_event_summary(db, ev)


@app.delete("/api/events/{event_id}/members/{user_id}", response_model=EventSummary)
def remove_event_member(
    event_id: int,
    user_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ev = db.get(Event, event_id)
    if not ev:
        raise HTTPException(status_code=404, detail="Event not found")
    if not (current_user.is_admin or ev.owner_id == current_user.id or current_user.id == user_id):
        raise HTTPException(
            status_code=403,
            detail="Only the track owner, an admin, or the member themselves can remove from this event",
        )
    membership = db.scalar(
        select(EventMember).where(
            EventMember.event_id == event_id,
            EventMember.user_id == user_id,
        )
    )
    if membership:
        db.delete(membership)
        if ev.leader_id == user_id:
            ev.leader_id = ev.owner_id if ev.owner_id != user_id else None
        db.commit()
    db.refresh(ev)
    return build_event_summary(db, ev)


# ---------------------------------------------------------------------------
# Deliverables / Checklists
# ---------------------------------------------------------------------------
@app.get("/api/deliverables", response_model=list[DeliverableOut])
def list_deliverables(
    event_id: int | None = Query(default=None),
    owner_id: int | None = Query(default=None),
    deliv_status: str | None = Query(default=None, alias="status"),
    category: str | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    my_ev_ids = get_my_event_ids(db, current_user)
    if event_id is not None:
        require_event_access(db, current_user, event_id)
    elif not my_ev_ids:
        return []
    stmt = (
        select(Deliverable)
        .options(joinedload(Deliverable.event), joinedload(Deliverable.owner))
        .order_by(Deliverable.sort_order.asc(), Deliverable.due_at.asc(), Deliverable.id.asc())
    )
    if event_id is not None:
        stmt = stmt.where(Deliverable.event_id == event_id)
    else:
        stmt = stmt.where(Deliverable.event_id.in_(my_ev_ids))
    if owner_id is not None:
        stmt = stmt.where(Deliverable.owner_id == owner_id)
    if deliv_status:
        stmt = stmt.where(Deliverable.status == deliv_status)
    if category:
        stmt = stmt.where(Deliverable.category == category)
    items = list(db.scalars(stmt).all())
    return [deliverable_to_out(d) for d in items]


@app.post(
    "/api/events/{event_id}/deliverables",
    response_model=DeliverableOut,
    status_code=status.HTTP_201_CREATED,
)
def create_deliverable(
    event_id: int,
    payload: DeliverableCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    require_event_access(db, current_user, event_id)
    count = len(
        list(db.scalars(select(Deliverable.id).where(Deliverable.event_id == event_id)).all())
    )
    d = Deliverable(
        event_id=event_id,
        title=payload.title.strip(),
        category=payload.category,
        owner_id=payload.owner_id,
        status=payload.status,
        priority=payload.priority,
        due_at=ensure_utc(payload.due_at),
        completed_at=utcnow() if payload.status == "done" else None,
        notes=payload.notes.strip(),
        sort_order=count,
    )
    db.add(d)
    db.commit()
    loaded = db.scalar(
        select(Deliverable)
        .options(joinedload(Deliverable.event), joinedload(Deliverable.owner))
        .where(Deliverable.id == d.id)
    )
    return deliverable_to_out(loaded)  # type: ignore[arg-type]


@app.patch("/api/deliverables/{deliverable_id}", response_model=DeliverableOut)
def update_deliverable(
    deliverable_id: int,
    payload: DeliverableUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    d = db.scalar(
        select(Deliverable)
        .options(joinedload(Deliverable.event), joinedload(Deliverable.owner))
        .where(Deliverable.id == deliverable_id)
    )
    if not d:
        raise HTTPException(status_code=404, detail="Deliverable not found")
    require_event_access(db, current_user, d.event_id)

    prev_status = d.status
    data = payload.model_dump(exclude_unset=True)
    post_update = data.pop("post_update", False)
    if "due_at" in data:
        data["due_at"] = ensure_utc(data["due_at"])

    for key, value in data.items():
        if isinstance(value, str):
            value = value.strip()
        setattr(d, key, value)

    if d.status == "done" and prev_status != "done":
        d.completed_at = utcnow()
        # Automatically mark linked open reminders as done
        linked_reminders = list(
            db.scalars(
                select(Reminder).where(
                    Reminder.deliverable_id == d.id, Reminder.status != "done"
                )
            ).all()
        )
        for rem in linked_reminders:
            rem.status = "done"
            rem.completed_at = utcnow()

        if post_update:
            db.add(
                ProgressUpdate(
                    event_id=d.event_id,
                    author_id=current_user.id,
                    category=d.category,
                    status_tag="done",
                    content=f"Completed deliverable: {d.title}!"
                    + (f" — {d.notes}" if d.notes else ""),
                )
            )
    elif d.status != "done":
        d.completed_at = None

    db.commit()
    loaded = db.scalar(
        select(Deliverable)
        .options(joinedload(Deliverable.event), joinedload(Deliverable.owner))
        .where(Deliverable.id == deliverable_id)
    )
    return deliverable_to_out(loaded)  # type: ignore[arg-type]


@app.delete("/api/deliverables/{deliverable_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_deliverable(
    deliverable_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    d = db.get(Deliverable, deliverable_id)
    if not d:
        raise HTTPException(status_code=404, detail="Deliverable not found")
    ev = db.get(Event, d.event_id)
    if not (
        current_user.is_admin
        or d.owner_id == current_user.id
        or (ev and ev.owner_id == current_user.id)
    ):
        raise HTTPException(status_code=403, detail="Only deliverable owner, track owner, or admin can delete this")
    db.delete(d)
    db.commit()


# ---------------------------------------------------------------------------
# Frequent Progress Updates, Reactions & Comments
# ---------------------------------------------------------------------------
@app.get("/api/updates", response_model=list[ProgressUpdateOut])
def list_updates(
    event_id: int | None = Query(default=None),
    category: str | None = Query(default=None),
    status_tag: str | None = Query(default=None),
    search: str | None = Query(default=None),
    limit: int = Query(default=100, ge=1, le=200),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if event_id is not None:
        require_event_access(db, current_user, event_id)
        allowed_ids = None
    else:
        allowed_ids = get_my_event_ids(db, current_user)
    rows = load_updates_with_relations(
        db,
        event_id=event_id,
        allowed_event_ids=allowed_ids,
        category=category,
        status_tag=status_tag,
        search=search,
        limit=limit,
    )
    return [update_to_out(u, current_user.id) for u in rows]


def _get_update_loaded(db: Session, update_id: int) -> ProgressUpdate:
    row = db.scalar(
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
        .where(ProgressUpdate.id == update_id)
    )
    if not row:
        raise HTTPException(status_code=404, detail="Progress update not found")
    return row


@app.post("/api/updates", response_model=ProgressUpdateOut, status_code=status.HTTP_201_CREATED)
def create_update(
    payload: UpdateCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    require_event_access(db, current_user, payload.event_id)

    u = ProgressUpdate(
        event_id=payload.event_id,
        author_id=current_user.id,
        category=payload.category,
        status_tag=payload.status_tag,
        content=payload.content.strip(),
        link_url=sanitize_http_url(payload.link_url, "Link URL"),
        pinned=payload.pinned,
    )
    db.add(u)
    db.commit()
    return update_to_out(_get_update_loaded(db, u.id), current_user.id)


@app.patch("/api/updates/{update_id}", response_model=ProgressUpdateOut)
def patch_update(
    update_id: int,
    payload: UpdatePatch,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    u = db.get(ProgressUpdate, update_id)
    if not u:
        raise HTTPException(status_code=404, detail="Progress update not found")
    data = payload.model_dump(exclude_unset=True)
    content_fields = {"content", "category", "status_tag", "link_url"}
    if any(k in content_fields for k in data) and not (
        current_user.is_admin or u.author_id == current_user.id
    ):
        raise HTTPException(status_code=403, detail="Only the author or an admin can edit this update")
    if "pinned" in data and not (current_user.is_admin or u.author_id == current_user.id):
        ev = db.get(Event, u.event_id)
        if not (ev and ev.owner_id == current_user.id):
            raise HTTPException(status_code=403, detail="Only the author, track owner, or admin can pin this update")
    if "link_url" in data:
        data["link_url"] = sanitize_http_url(data["link_url"], "Link URL")
    for key, val in data.items():
        if isinstance(val, str):
            val = val.strip()
        setattr(u, key, val)
    db.commit()
    return update_to_out(_get_update_loaded(db, update_id), current_user.id)


@app.delete("/api/updates/{update_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_update(
    update_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    u = db.get(ProgressUpdate, update_id)
    if not u:
        raise HTTPException(status_code=404, detail="Progress update not found")
    if not (current_user.is_admin or u.author_id == current_user.id):
        raise HTTPException(status_code=403, detail="Only the author or an admin can delete this update")
    db.delete(u)
    db.commit()


@app.post("/api/updates/{update_id}/reactions", response_model=ProgressUpdateOut)
def toggle_reaction(
    update_id: int,
    payload: ReactionToggleRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    u = db.get(ProgressUpdate, update_id)
    if not u:
        raise HTTPException(status_code=404, detail="Progress update not found")
    require_event_access(db, current_user, u.event_id)

    emoji = payload.emoji.strip()
    existing = db.scalar(
        select(Reaction).where(
            Reaction.update_id == update_id,
            Reaction.user_id == current_user.id,
            Reaction.emoji == emoji,
        )
    )
    if existing:
        db.delete(existing)
    else:
        db.add(Reaction(update_id=update_id, user_id=current_user.id, emoji=emoji))
    db.commit()
    return update_to_out(_get_update_loaded(db, update_id), current_user.id)


@app.post(
    "/api/updates/{update_id}/comments",
    response_model=CommentOut,
    status_code=status.HTTP_201_CREATED,
)
def add_comment(
    update_id: int,
    payload: CommentCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    u = db.get(ProgressUpdate, update_id)
    if not u:
        raise HTTPException(status_code=404, detail="Progress update not found")
    require_event_access(db, current_user, u.event_id)
    c = UpdateComment(
        update_id=update_id,
        author_id=current_user.id,
        content=payload.content.strip(),
    )
    db.add(c)
    db.commit()
    loaded = db.scalar(
        select(UpdateComment)
        .options(joinedload(UpdateComment.author))
        .where(UpdateComment.id == c.id)
    )
    return CommentOut(
        id=loaded.id,  # type: ignore[union-attr]
        update_id=loaded.update_id,  # type: ignore[union-attr]
        author=user_to_brief(loaded.author),  # type: ignore[arg-type, union-attr]
        content=loaded.content,  # type: ignore[union-attr]
        created_at=ensure_utc(loaded.created_at) or utcnow(),  # type: ignore[union-attr]
    )


# ---------------------------------------------------------------------------
# Praises / Kudos
# ---------------------------------------------------------------------------
@app.get("/api/praises", response_model=list[PraiseOut])
def list_praises(
    event_id: int | None = Query(default=None),
    to_user_id: int | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    my_ev_ids = get_my_event_ids(db, current_user)
    if event_id is not None:
        require_event_access(db, current_user, event_id)
    stmt = (
        select(Praise)
        .options(
            joinedload(Praise.event),
            joinedload(Praise.from_user),
            joinedload(Praise.to_user),
        )
        .order_by(Praise.created_at.desc())
    )
    if event_id is not None:
        stmt = stmt.where(Praise.event_id == event_id)
    else:
        personal = (Praise.event_id.is_(None)) & (
            (Praise.from_user_id == current_user.id) | (Praise.to_user_id == current_user.id)
        )
        stmt = stmt.where(or_(Praise.event_id.in_(my_ev_ids), personal) if my_ev_ids else personal)
    if to_user_id is not None:
        stmt = stmt.where(Praise.to_user_id == to_user_id)
    rows = list(db.scalars(stmt).all())
    return [praise_to_out(p) for p in rows]


@app.post("/api/praises", response_model=PraiseOut, status_code=status.HTTP_201_CREATED)
def create_praise(
    payload: PraiseCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    target = db.get(User, payload.to_user_id)
    if not target:
        raise HTTPException(status_code=404, detail="Recipient not found")
    if payload.to_user_id == current_user.id:
        raise HTTPException(status_code=400, detail="You cannot rate yourself")
    if payload.event_id is not None:
        require_event_access(db, current_user, payload.event_id)
    if payload.update_id is not None:
        upd = db.get(ProgressUpdate, payload.update_id)
        if not upd:
            raise HTTPException(status_code=404, detail="Progress update not found")
        require_event_access(db, current_user, upd.event_id)

    p = Praise(
        event_id=payload.event_id,
        update_id=payload.update_id,
        from_user_id=current_user.id,
        to_user_id=payload.to_user_id,
        badge=payload.badge.strip() or "Team Anchor",
        rating=payload.rating,
        message=payload.message.strip(),
    )
    db.add(p)
    db.commit()
    loaded = db.scalar(
        select(Praise)
        .options(
            joinedload(Praise.event),
            joinedload(Praise.from_user),
            joinedload(Praise.to_user),
        )
        .where(Praise.id == p.id)
    )
    return praise_to_out(loaded)  # type: ignore[arg-type]


# ---------------------------------------------------------------------------
# Reminders & Team Nudges
# ---------------------------------------------------------------------------
@app.get("/api/reminders", response_model=list[ReminderOut])
def list_reminders(
    event_id: int | None = Query(default=None),
    assignee_id: int | None = Query(default=None),
    rem_status: str | None = Query(default=None, alias="status"),
    only_mine: bool = Query(default=False),
    sent_by_me: bool = Query(default=False),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    now = utcnow()
    if event_id is not None:
        require_event_access(db, current_user, event_id)
    stmt = (
        select(Reminder)
        .options(
            joinedload(Reminder.event),
            joinedload(Reminder.assignee),
            joinedload(Reminder.created_by),
        )
        .order_by(Reminder.due_at.asc(), Reminder.created_at.desc())
    )
    if event_id is not None:
        stmt = stmt.where(Reminder.event_id == event_id)
    if sent_by_me:
        stmt = stmt.where(Reminder.created_by_id == current_user.id)
    elif assignee_id is not None:
        if assignee_id != current_user.id and not current_user.is_admin:
            my_ev_ids = get_my_event_ids(db, current_user)
            if not my_ev_ids:
                return []
            stmt = stmt.where(Reminder.event_id.in_(my_ev_ids), Reminder.assignee_id == assignee_id)
        else:
            stmt = stmt.where(Reminder.assignee_id == assignee_id)
    elif only_mine or event_id is None:
        # Default personal reminders view: strictly reminders assigned to THIS signed-in user
        # (or unassigned reminders created by this user).
        stmt = stmt.where(
            or_(
                Reminder.assignee_id == current_user.id,
                (Reminder.assignee_id.is_(None)) & (Reminder.created_by_id == current_user.id),
            )
        )
    if rem_status == "open":
        stmt = stmt.where(Reminder.status != "done")
    elif rem_status:
        stmt = stmt.where(Reminder.status == rem_status)
    rows = list(db.scalars(stmt).all())
    outs = [reminder_to_out(r, now) for r in rows]
    # Surface overdue items first among open reminders.
    outs.sort(key=lambda r: (1 if r.status == "done" else 0, 0 if r.is_overdue else 1, r.due_at))
    return outs


@app.post("/api/reminders", response_model=ReminderOut, status_code=status.HTTP_201_CREATED)
def create_reminder(
    payload: ReminderCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.event_id is not None:
        require_event_access(db, current_user, payload.event_id)
    rem = Reminder(
        event_id=payload.event_id,
        deliverable_id=payload.deliverable_id,
        assignee_id=payload.assignee_id,
        created_by_id=current_user.id,
        title=payload.title.strip(),
        message=payload.message.strip(),
        due_at=ensure_utc(payload.due_at) or (utcnow() + timedelta(hours=6)),
        priority=payload.priority,
        status="pending",
        kind=payload.kind,
    )
    db.add(rem)
    db.commit()
    loaded = db.scalar(
        select(Reminder)
        .options(
            joinedload(Reminder.event),
            joinedload(Reminder.assignee),
            joinedload(Reminder.created_by),
        )
        .where(Reminder.id == rem.id)
    )
    return reminder_to_out(loaded)  # type: ignore[arg-type]


@app.patch("/api/reminders/{reminder_id}", response_model=ReminderOut)
def update_reminder(
    reminder_id: int,
    payload: ReminderPatch,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rem = db.get(Reminder, reminder_id)
    if not rem:
        raise HTTPException(status_code=404, detail="Reminder not found")
    if rem.event_id is not None:
        require_event_access(db, current_user, rem.event_id)
    elif not (
        current_user.is_admin
        or rem.created_by_id == current_user.id
        or rem.assignee_id == current_user.id
    ):
        raise HTTPException(status_code=403, detail="You do not have access to modify this reminder")

    if payload.title is not None:
        rem.title = payload.title.strip()
    if payload.message is not None:
        rem.message = payload.message.strip()
    if payload.due_at is not None:
        rem.due_at = ensure_utc(payload.due_at) or rem.due_at
    if payload.priority is not None:
        rem.priority = payload.priority

    if payload.snooze_minutes is not None:
        rem.status = "snoozed"
        rem.snoozed_until = utcnow() + timedelta(minutes=payload.snooze_minutes)
    elif payload.status is not None:
        rem.status = payload.status
        if payload.status == "done":
            rem.completed_at = utcnow()
            if payload.post_update and rem.event_id:
                db.add(
                    ProgressUpdate(
                        event_id=rem.event_id,
                        author_id=current_user.id,
                        category="milestone",
                        status_tag="done",
                        content=f"Completed reminder: {rem.title}",
                    )
                )
        else:
            rem.completed_at = None

    db.commit()
    loaded = db.scalar(
        select(Reminder)
        .options(
            joinedload(Reminder.event),
            joinedload(Reminder.assignee),
            joinedload(Reminder.created_by),
        )
        .where(Reminder.id == reminder_id)
    )
    return reminder_to_out(loaded)  # type: ignore[arg-type]


@app.delete("/api/reminders/{reminder_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_reminder(
    reminder_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rem = db.get(Reminder, reminder_id)
    if not rem:
        raise HTTPException(status_code=404, detail="Reminder not found")
    if rem.event_id is not None:
        require_event_access(db, current_user, rem.event_id)
    elif not (
        current_user.is_admin
        or rem.created_by_id == current_user.id
        or rem.assignee_id == current_user.id
    ):
        raise HTTPException(status_code=403, detail="You do not have access to modify this reminder")
    ev = db.get(Event, rem.event_id) if rem.event_id else None
    if not (
        current_user.is_admin
        or rem.created_by_id == current_user.id
        or rem.assignee_id == current_user.id
        or (ev and ev.owner_id == current_user.id)
    ):
        raise HTTPException(status_code=403, detail="Only the creator, assignee, track owner, or admin can delete this reminder")
    db.delete(rem)
    db.commit()


@app.post("/api/reminders/generate-smart", response_model=SmartReminderResult)
def run_smart_reminders(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    my_ev_ids = get_my_event_ids(db, current_user)
    created = generate_smart_reminders(db, creator_id=current_user.id, allowed_event_ids=my_ev_ids)
    ids = [r.id for r in created]
    loaded = []
    if ids:
        rows = list(
            db.scalars(
                select(Reminder)
                .options(
                    joinedload(Reminder.event),
                    joinedload(Reminder.assignee),
                    joinedload(Reminder.created_by),
                )
                .where(Reminder.id.in_(ids))
            ).all()
        )
        loaded = [reminder_to_out(r) for r in rows]
    return SmartReminderResult(created_count=len(loaded), created_reminders=loaded)
