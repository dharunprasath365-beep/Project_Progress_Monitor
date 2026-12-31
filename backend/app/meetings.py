from __future__ import annotations

import hmac
import uuid
from datetime import datetime, timedelta

import httpx
from fastapi import APIRouter, Depends, Header, HTTPException, Query, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.auth import decrypt_secret, encrypt_secret, get_current_user, get_optional_current_user
from app.config import get_settings
from app.database import ensure_utc, get_db, utcnow
from app.mailer import build_meeting_reminder_email, send_email_smtp
from app.security import check_rate_limit, sanitize_http_url
from app.models import Event, Meeting, MeetingAttendee, Reminder, User
from app.schemas import (
    MeetingCreate,
    MeetingDispatchResultOut,
    MeetingOut,
    MeetingReminderSendOut,
    MeetingsMetaOut,
    MeetingUpdate,
)
from app.services import get_accessible_event_ids, require_event_access, user_to_brief

router = APIRouter(prefix="/api/meetings", tags=["meetings"])


def meeting_to_out(m: Meeting, now: datetime | None = None) -> MeetingOut:
    ref = now or utcnow()
    start = ensure_utc(m.scheduled_at) or ref
    end = start + timedelta(minutes=m.duration_minutes)
    is_live = m.status == "scheduled" and start <= ref <= end
    is_upcoming = m.status == "scheduled" and end >= ref
    attendees = [
        user_to_brief(a.user) for a in m.attendees if a.user is not None
    ]
    return MeetingOut(
        id=m.id,
        event_id=m.event_id,
        event_title=m.event.title if m.event else None,
        created_by=user_to_brief(m.created_by),
        title=m.title,
        agenda=m.agenda,
        scheduled_at=start,
        duration_minutes=m.duration_minutes,
        meet_url=m.meet_url or "",
        google_event_id=m.google_event_id or "",
        reminder_minutes_before=m.reminder_minutes_before,
        reminder_sent_at=ensure_utc(m.reminder_sent_at),
        status=m.status,
        attendees=[a for a in attendees if a is not None],
        is_upcoming=is_upcoming,
        is_live=is_live,
        created_at=ensure_utc(m.created_at) or ref,
    )


def _load_meeting(db: Session, meeting_id: int) -> Meeting | None:
    return db.scalar(
        select(Meeting)
        .options(
            joinedload(Meeting.event),
            joinedload(Meeting.created_by),
            selectinload(Meeting.attendees).joinedload(MeetingAttendee.user),
        )
        .where(Meeting.id == meeting_id)
    )


def _get_valid_google_token(db: Session, user: User) -> str | None:
    """Return a usable Google Calendar access token, refreshing if needed."""
    settings = get_settings()
    token = decrypt_secret(user.google_token_encrypted)
    refresh_token = decrypt_secret(user.google_refresh_token_encrypted)
    if refresh_token and settings.google_oauth_enabled:
        try:
            with httpx.Client(timeout=10.0) as client:
                res = client.post(
                    "https://oauth2.googleapis.com/token",
                    data={
                        "client_id": settings.google_client_id,
                        "client_secret": settings.google_client_secret,
                        "refresh_token": refresh_token,
                        "grant_type": "refresh_token",
                    },
                )
                if res.status_code == 200:
                    new_token = res.json().get("access_token")
                    if new_token:
                        user.google_token_encrypted = encrypt_secret(new_token)
                        db.commit()
                        return new_token
        except httpx.HTTPError:
            pass
    return token


def _create_google_calendar_meet(
    db: Session,
    host: User,
    *,
    title: str,
    agenda: str,
    scheduled_at: datetime,
    duration_minutes: int,
    attendee_emails: list[str],
    reminder_minutes_before: int,
) -> tuple[str, str]:
    """Create a real Google Calendar event with an auto-generated Google Meet link.

    Returns (meet_url, google_event_id). Raises HTTPException if Google API fails.
    """
    access_token = _get_valid_google_token(db, host)
    if not access_token:
        raise HTTPException(
            status_code=400,
            detail="Connect Google Calendar first to auto-generate a Google Meet link.",
        )

    start_utc = ensure_utc(scheduled_at) or utcnow()
    end_utc = start_utc + timedelta(minutes=duration_minutes)

    body = {
        "summary": title,
        "description": agenda,
        "start": {"dateTime": start_utc.isoformat(), "timeZone": "UTC"},
        "end": {"dateTime": end_utc.isoformat(), "timeZone": "UTC"},
        "attendees": [{"email": email} for email in attendee_emails if "@" in email],
        "conferenceData": {
            "createRequest": {
                "requestId": f"hackpulse-{uuid.uuid4().hex}",
                "conferenceSolutionKey": {"type": "hangoutsMeet"},
            }
        },
        "reminders": {
            "useDefault": False,
            "overrides": [
                {"method": "email", "minutes": max(0, reminder_minutes_before)},
                {"method": "popup", "minutes": max(0, min(reminder_minutes_before, 30))},
            ],
        },
    }

    try:
        with httpx.Client(timeout=15.0) as client:
            res = client.post(
                "https://www.googleapis.com/calendar/v3/calendars/primary/events",
                params={"conferenceDataVersion": "1", "sendUpdates": "all"},
                headers={
                    "Authorization": f"Bearer {access_token}",
                    "Content-Type": "application/json",
                },
                json=body,
            )
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail=f"Google Calendar request failed: {exc}") from exc

    if res.status_code == 401:
        raise HTTPException(
            status_code=401,
            detail="Google Calendar permission expired. Please reconnect Google Calendar on Meetings.",
        )
    if res.status_code >= 400:
        detail = res.text[:240]
        raise HTTPException(
            status_code=502,
            detail=f"Google Calendar could not generate Meet link: {detail}",
        )

    data = res.json()
    meet_url = data.get("hangoutLink") or ""
    if not meet_url:
        entry_points = (data.get("conferenceData") or {}).get("entryPoints") or []
        video = next((ep for ep in entry_points if ep.get("entryPointType") == "video"), None)
        if video:
            meet_url = video.get("uri") or ""
    return meet_url, data.get("id") or ""


def _send_meeting_emails(meeting: Meeting) -> tuple[int, int]:
    settings = get_settings()
    emails = [a.user.email for a in meeting.attendees if a.user and a.user.email]
    if meeting.created_by and meeting.created_by.email and meeting.created_by.email not in emails:
        emails.append(meeting.created_by.email)
    subject, plain_body, html_body = build_meeting_reminder_email(
        title=meeting.title,
        scheduled_at=meeting.scheduled_at,
        duration_minutes=meeting.duration_minutes,
        meet_url=meeting.meet_url or "",
        agenda=meeting.agenda or "",
        event_title=meeting.event.title if meeting.event else None,
        organizer_name=meeting.created_by.name if meeting.created_by else "HackPulse Team",
        app_url=settings.primary_frontend_url,
    )
    return send_email_smtp(
        to_emails=emails,
        subject=subject,
        text_body=plain_body,
        html_body=html_body,
    )


def dispatch_due_meeting_reminders(db: Session) -> MeetingDispatchResultOut:
    """Scan scheduled meetings whose reminder window has arrived and send reminder emails."""
    settings = get_settings()
    now = utcnow()
    meetings = list(
        db.scalars(
            select(Meeting)
            .options(
                joinedload(Meeting.event),
                joinedload(Meeting.created_by),
                selectinload(Meeting.attendees).joinedload(MeetingAttendee.user),
            )
            .where(Meeting.status == "scheduled", Meeting.reminder_sent_at.is_(None))
        )
        .unique()
        .all()
    )

    triggered = 0
    emails_sent = 0
    for m in meetings:
        start = ensure_utc(m.scheduled_at)
        if not start:
            continue
        remind_at = start - timedelta(minutes=m.reminder_minutes_before)
        # Send if within [remind_at, start + 15min]
        if remind_at <= now <= start + timedelta(minutes=15):
            triggered += 1
            if settings.smtp_enabled:
                sent, _failed = _send_meeting_emails(m)
                emails_sent += sent
                if sent > 0:
                    m.reminder_sent_at = now
    if triggered and settings.smtp_enabled:
        db.commit()

    return MeetingDispatchResultOut(
        checked_count=len(meetings),
        triggered_count=triggered,
        emails_sent=emails_sent,
        smtp_enabled=settings.smtp_enabled,
    )


@router.get("/meta", response_model=MeetingsMetaOut)
def meetings_meta(current_user: User = Depends(get_current_user)):
    settings = get_settings()
    return MeetingsMetaOut(
        smtp_enabled=settings.smtp_enabled,
        google_calendar_connected=bool(
            current_user.google_token_encrypted or current_user.google_refresh_token_encrypted
        ),
        google_oauth_enabled=settings.google_oauth_enabled,
    )


@router.get("", response_model=list[MeetingOut])
def list_meetings(
    event_id: int | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    allowed_ids = None if current_user.is_admin else get_accessible_event_ids(db, current_user)
    if event_id is not None:
        require_event_access(db, current_user, event_id)
    stmt = (
        select(Meeting)
        .options(
            joinedload(Meeting.event),
            joinedload(Meeting.created_by),
            selectinload(Meeting.attendees).joinedload(MeetingAttendee.user),
        )
        .order_by(Meeting.scheduled_at.asc())
    )
    if event_id is not None:
        stmt = stmt.where(Meeting.event_id == event_id)
    elif allowed_ids is not None:
        my_attending = select(MeetingAttendee.meeting_id).where(MeetingAttendee.user_id == current_user.id)
        conds = [Meeting.created_by_id == current_user.id, Meeting.id.in_(my_attending)]
        if allowed_ids:
            conds.append(Meeting.event_id.in_(allowed_ids))
        stmt = stmt.where(or_(*conds))
    rows = list(db.scalars(stmt).unique().all())
    now = utcnow()
    return [meeting_to_out(m, now) for m in rows]


@router.post("", response_model=MeetingOut, status_code=status.HTTP_201_CREATED)
def create_meeting(
    payload: MeetingCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.event_id is not None:
        require_event_access(db, current_user, payload.event_id)

    attendee_ids = set(payload.attendee_ids)
    attendee_ids.add(current_user.id)
    attendees = list(db.scalars(select(User).where(User.id.in_(attendee_ids))).all())
    attendee_emails = [u.email for u in attendees if u.email]

    meet_url = sanitize_http_url(payload.meet_url, "Google Meet URL")
    google_event_id = ""
    if payload.auto_generate_meet:
        meet_url, google_event_id = _create_google_calendar_meet(
            db,
            current_user,
            title=payload.title.strip(),
            agenda=payload.agenda.strip(),
            scheduled_at=payload.scheduled_at,
            duration_minutes=payload.duration_minutes,
            attendee_emails=attendee_emails,
            reminder_minutes_before=payload.reminder_minutes_before,
        )

    scheduled_utc = ensure_utc(payload.scheduled_at) or utcnow()
    m = Meeting(
        event_id=payload.event_id,
        created_by_id=current_user.id,
        title=payload.title.strip(),
        agenda=payload.agenda.strip(),
        scheduled_at=scheduled_utc,
        duration_minutes=payload.duration_minutes,
        meet_url=meet_url,
        google_event_id=google_event_id,
        reminder_minutes_before=payload.reminder_minutes_before,
        status="scheduled",
    )
    db.add(m)
    db.flush()

    for u in attendees:
        db.add(MeetingAttendee(meeting_id=m.id, user_id=u.id))

    if payload.add_in_app_reminder:
        due_at = scheduled_utc - timedelta(minutes=payload.reminder_minutes_before)
        if due_at < utcnow():
            due_at = scheduled_utc
        note = f"Join Google Meet: {meet_url}" if meet_url else (payload.agenda.strip() or "Scheduled team meeting")
        db.add(
            Reminder(
                event_id=payload.event_id,
                assignee_id=current_user.id,
                created_by_id=current_user.id,
                title=f"Meeting: {m.title}",
                message=note,
                due_at=due_at,
                priority="high",
                status="pending",
                kind="reminder",
            )
        )

    db.commit()
    loaded = _load_meeting(db, m.id)
    return meeting_to_out(loaded)  # type: ignore[arg-type]


@router.patch("/{meeting_id}", response_model=MeetingOut)
def update_meeting(
    meeting_id: int,
    payload: MeetingUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    m = _load_meeting(db, meeting_id)
    if not m:
        raise HTTPException(status_code=404, detail="Meeting not found")
    ev = db.get(Event, m.event_id) if m.event_id else None
    if not (
        current_user.is_admin
        or m.created_by_id == current_user.id
        or (ev and ev.owner_id == current_user.id)
    ):
        raise HTTPException(status_code=403, detail="Only the meeting host, track owner, or admin can modify this meeting")

    if payload.title is not None:
        m.title = payload.title.strip()
    if payload.agenda is not None:
        m.agenda = payload.agenda.strip()
    if payload.scheduled_at is not None:
        new_dt = ensure_utc(payload.scheduled_at) or m.scheduled_at
        if new_dt != ensure_utc(m.scheduled_at):
            m.reminder_sent_at = None
        m.scheduled_at = new_dt
    if payload.duration_minutes is not None:
        m.duration_minutes = payload.duration_minutes
    if payload.meet_url is not None:
        m.meet_url = sanitize_http_url(payload.meet_url, "Google Meet URL")
    if payload.reminder_minutes_before is not None:
        m.reminder_minutes_before = payload.reminder_minutes_before
    if payload.status is not None:
        m.status = payload.status
    if payload.attendee_ids is not None:
        for existing in list(m.attendees):
            db.delete(existing)
        db.flush()
        for uid in set(payload.attendee_ids):
            if db.get(User, uid):
                db.add(MeetingAttendee(meeting_id=m.id, user_id=uid))

    db.commit()
    loaded = _load_meeting(db, meeting_id)
    return meeting_to_out(loaded)  # type: ignore[arg-type]


@router.delete("/{meeting_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_meeting(
    meeting_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    m = db.get(Meeting, meeting_id)
    if not m:
        raise HTTPException(status_code=404, detail="Meeting not found")
    ev = db.get(Event, m.event_id) if m.event_id else None
    if not (
        current_user.is_admin
        or m.created_by_id == current_user.id
        or (ev and ev.owner_id == current_user.id)
    ):
        raise HTTPException(status_code=403, detail="Only the meeting host, track owner, or admin can delete this meeting")
    db.delete(m)
    db.commit()


@router.post("/{meeting_id}/send-reminder", response_model=MeetingReminderSendOut)
def send_meeting_reminder_now(
    meeting_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    check_rate_limit(f"mail:{current_user.id}", max_requests=5, window_seconds=60)
    settings = get_settings()
    m = _load_meeting(db, meeting_id)
    if not m:
        raise HTTPException(status_code=404, detail="Meeting not found")
    is_attendee = any(a.user_id == current_user.id for a in m.attendees)
    ev = db.get(Event, m.event_id) if m.event_id else None
    if not (
        current_user.is_admin
        or m.created_by_id == current_user.id
        or is_attendee
        or (ev and (ev.owner_id == current_user.id or ev.leader_id == current_user.id))
    ):
        raise HTTPException(status_code=403, detail="You do not have access to this meeting")

    if not settings.smtp_enabled:
        return MeetingReminderSendOut(
            sent_count=0,
            failed_count=0,
            smtp_enabled=False,
            message="SMTP is not configured on the server yet. Use the Gmail button to send reminders right now, or add SMTP_HOST/SMTP_USER/SMTP_PASSWORD on Render.",
        )

    sent, failed = _send_meeting_emails(m)
    if sent > 0:
        m.reminder_sent_at = utcnow()
        db.commit()
    return MeetingReminderSendOut(
        sent_count=sent,
        failed_count=failed,
        smtp_enabled=True,
        message=f"Sent reminder email to {sent} attendee(s)." + (f" ({failed} failed)" if failed else ""),
    )


@router.post("/dispatch-reminders", response_model=MeetingDispatchResultOut)
def dispatch_reminders_endpoint(
    x_cron_secret: str | None = Header(default=None),
    current_user: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
):
    settings = get_settings()
    secret = settings.meeting_cron_secret.strip()
    cron_ok = bool(secret and x_cron_secret and hmac.compare_digest(x_cron_secret, secret))
    if not cron_ok and current_user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication or valid X-Cron-Secret required",
        )
    return dispatch_due_meeting_reminders(db)
