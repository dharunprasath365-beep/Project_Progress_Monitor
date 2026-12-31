from __future__ import annotations

import re
from collections import defaultdict
from datetime import datetime, timedelta, timezone

import httpx
from fastapi import HTTPException
from sqlalchemy import or_, select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.database import ensure_utc, utcnow
from app.models import (
    Deliverable,
    Event,
    EventMember,
    Praise,
    ProgressUpdate,
    Reaction,
    Reminder,
    TeamInvite,
    UpdateComment,
    User,
)
from app.schemas import (
    CategoryStat,
    CommentOut,
    DashboardOverview,
    DeliverableOut,
    DigestResponse,
    EventMemberOut,
    EventSummary,
    GitHubCommitOut,
    GitHubContributorOut,
    GitHubRepoSyncOut,
    InviteOut,
    LeaderboardRow,
    PraiseOut,
    ProgressUpdateOut,
    ReactionSummary,
    ReminderOut,
    UserBrief,
)

STARTER_CHECKLISTS: dict[str, list[tuple[str, str, str]]] = {
    "hackathon": [
        ("Problem Statement & Solution Outline", "research", "high"),
        ("Core Codebase & Architecture Setup", "codebase", "critical"),
        ("Backend API Implemented & Tested", "api", "critical"),
        ("UI Prototype & Interactive Flow", "design", "high"),
        ("Pitch Deck (PPT) Finalized", "ppt", "high"),
        ("Demo Script & Backup Recording", "demo", "medium"),
        ("README & Final Submission Form", "milestone", "high"),
    ],
    "competition": [
        ("Case Brief & Rubric Breakdown", "research", "high"),
        ("Data Analysis & Solution Model", "codebase", "high"),
        ("Prototype / Proof of Concept Verified", "api", "medium"),
        ("Executive Slide Deck (PPT)", "ppt", "critical"),
        ("Q&A Rehearsal & Timing Check", "demo", "high"),
        ("Submission Portal Upload", "milestone", "critical"),
    ],
    "paper": [
        ("Literature Review & Gap Matrix", "research", "high"),
        ("Experiments & Benchmark Codebase", "codebase", "critical"),
        ("Results Validation & Tables", "api", "high"),
        ("Draft Paper & Citations Formatted", "research", "critical"),
        ("Presentation Slides (PPT) Ready", "ppt", "high"),
        ("Visual Diagrams & Figures Polished", "design", "medium"),
        ("Dry-Run Presentation & Q&A Prep", "demo", "high"),
    ],
}


def user_to_brief(user: User | None) -> UserBrief | None:
    if user is None:
        return None
    return UserBrief(
        id=user.id,
        name=user.name,
        email=user.email,
        role_title=user.role_title,
        avatar_color=user.avatar_color,
        avatar_url=user.avatar_url or "",
        auth_provider=user.auth_provider or "email",
        google_connected=bool(user.google_id),
        google_calendar_connected=bool(user.google_token_encrypted or user.google_refresh_token_encrypted),
        github_connected=bool(user.github_id),
        github_username=user.github_username or "",
        whatsapp_number=user.whatsapp_number or "",
        is_admin=bool(user.is_admin),
        bio=user.bio,
        created_at=ensure_utc(user.created_at),
    )


def invite_to_out(inv: TeamInvite, frontend_url: str, now: datetime | None = None) -> InviteOut:
    ref = now or utcnow()
    expires = ensure_utc(inv.expires_at) or ref
    base = frontend_url.rstrip("/")
    return InviteOut(
        id=inv.id,
        code=inv.code,
        invite_url=f"{base}/auth?invite={inv.code}",
        event_id=inv.event_id,
        event_title=inv.event.title if inv.event else None,
        email=inv.email or "",
        role_suggestion=inv.role_suggestion,
        created_by=user_to_brief(inv.created_by),
        used_by=user_to_brief(inv.used_by),
        expires_at=expires,
        created_at=ensure_utc(inv.created_at) or ref,
        is_used=inv.used_by_id is not None,
        is_expired=inv.used_by_id is None and expires < ref,
    )


def apply_invite_if_valid(db: Session, code: str | None, user: User) -> Event | None:
    """Redeem a valid invite code and auto-enroll the user into its event if specified."""
    if not code:
        return None
    inv = db.scalar(select(TeamInvite).where(TeamInvite.code == code.strip()))
    if not inv:
        return None
    expires = ensure_utc(inv.expires_at)
    if inv.used_by_id is not None or (expires and expires < utcnow()):
        return None
    inv.used_by_id = user.id
    if inv.event_id:
        existing = db.scalar(
            select(EventMember).where(
                EventMember.event_id == inv.event_id,
                EventMember.user_id == user.id,
            )
        )
        if not existing:
            db.add(
                EventMember(
                    event_id=inv.event_id,
                    user_id=user.id,
                    event_role=inv.role_suggestion or "Builder",
                )
            )
        return db.get(Event, inv.event_id)
    return None


GITHUB_REPO_RE = re.compile(
    r"github\.com[:/](?P<owner>[A-Za-z0-9_.-]+)/(?P<repo>[A-Za-z0-9_.-]+?)(?:\.git)?(?:/|$|\?|#)"
)


def parse_github_repo(url: str) -> tuple[str, str] | None:
    if not url:
        return None
    m = GITHUB_REPO_RE.search(url.strip())
    if not m:
        return None
    return m.group("owner"), m.group("repo")


def fetch_github_repo_sync(
    db: Session,
    event: Event,
    github_token: str | None,
) -> GitHubRepoSyncOut:
    parsed = parse_github_repo(event.repo_url)
    if not parsed:
        return GitHubRepoSyncOut(
            owner="",
            repo="",
            repo_url=event.repo_url,
            authenticated=bool(github_token),
            error="No valid GitHub repository URL set on this event.",
        )
    owner, repo = parsed
    headers = {
        "Accept": "application/vnd.github+json",
        "User-Agent": "HackPulse-App",
    }
    if github_token:
        headers["Authorization"] = f"Bearer {github_token}"

    all_users = list(db.scalars(select(User)).all())
    by_github = {u.github_username.lower(): u for u in all_users if u.github_username}
    event_member_ids = set(
        db.scalars(select(EventMember.user_id).where(EventMember.event_id == event.id)).all()
    )

    contributors: list[GitHubContributorOut] = []
    commits: list[GitHubCommitOut] = []
    error_msg: str | None = None

    try:
        with httpx.Client(timeout=10.0) as client:
            c_res = client.get(
                f"https://api.github.com/repos/{owner}/{repo}/contributors",
                params={"per_page": 20},
                headers=headers,
            )
            if c_res.status_code == 200:
                for item in c_res.json():
                    login = item.get("login", "")
                    matched = by_github.get(login.lower())
                    contributors.append(
                        GitHubContributorOut(
                            login=login,
                            avatar_url=item.get("avatar_url") or "",
                            html_url=item.get("html_url") or "",
                            contributions=int(item.get("contributions") or 0),
                            matched_user=user_to_brief(matched),
                            in_event=bool(matched and matched.id in event_member_ids),
                        )
                    )
            elif c_res.status_code == 404:
                error_msg = (
                    "Repository not found or is private. Connect your GitHub account on Team & Integrations for private repos."
                )
            elif c_res.status_code == 403:
                error_msg = "GitHub API rate limit reached. Connect your GitHub account for higher limits."

            if not error_msg:
                cm_res = client.get(
                    f"https://api.github.com/repos/{owner}/{repo}/commits",
                    params={"per_page": 10},
                    headers=headers,
                )
                if cm_res.status_code == 200:
                    for item in cm_res.json():
                        sha = item.get("sha") or ""
                        commit_obj = item.get("commit") or {}
                        author_meta = commit_obj.get("author") or {}
                        gh_author = item.get("author") or {}
                        raw_date = author_meta.get("date")
                        parsed_date = None
                        if raw_date:
                            try:
                                parsed_date = datetime.fromisoformat(raw_date.replace("Z", "+00:00"))
                            except ValueError:
                                parsed_date = None
                        commits.append(
                            GitHubCommitOut(
                                sha=sha,
                                short_sha=sha[:7],
                                message=(commit_obj.get("message") or "").splitlines()[0][:200],
                                author_name=author_meta.get("name") or gh_author.get("login") or "Unknown",
                                author_login=gh_author.get("login") or "",
                                author_avatar=gh_author.get("avatar_url") or "",
                                date=parsed_date,
                                html_url=item.get("html_url") or "",
                            )
                        )
    except httpx.HTTPError as exc:
        error_msg = f"Could not reach GitHub API: {exc}"

    return GitHubRepoSyncOut(
        owner=owner,
        repo=repo,
        repo_url=event.repo_url,
        authenticated=bool(github_token),
        contributors=contributors,
        commits=commits,
        error=error_msg,
    )


def praise_to_out(praise: Praise) -> PraiseOut:
    return PraiseOut(
        id=praise.id,
        event_id=praise.event_id,
        event_title=praise.event.title if praise.event else None,
        update_id=praise.update_id,
        from_user=user_to_brief(praise.from_user),  # type: ignore[arg-type]
        to_user=user_to_brief(praise.to_user),  # type: ignore[arg-type]
        badge=praise.badge,
        message=praise.message,
        created_at=ensure_utc(praise.created_at) or utcnow(),
    )


def deliverable_to_out(d: Deliverable) -> DeliverableOut:
    return DeliverableOut(
        id=d.id,
        event_id=d.event_id,
        event_title=d.event.title if d.event else "",
        title=d.title,
        category=d.category,
        owner=user_to_brief(d.owner),
        status=d.status,
        priority=d.priority,
        due_at=ensure_utc(d.due_at),
        completed_at=ensure_utc(d.completed_at),
        notes=d.notes,
        sort_order=d.sort_order,
        created_at=ensure_utc(d.created_at) or utcnow(),
        updated_at=ensure_utc(d.updated_at) or utcnow(),
    )


def reminder_to_out(r: Reminder, now: datetime | None = None) -> ReminderOut:
    ref = now or utcnow()
    due = ensure_utc(r.due_at) or ref
    snoozed = ensure_utc(r.snoozed_until)
    effective_due = snoozed if (r.status == "snoozed" and snoozed) else due
    is_open = r.status != "done"
    is_overdue = is_open and effective_due < ref
    is_due_soon = is_open and not is_overdue and effective_due <= ref + timedelta(hours=24)

    return ReminderOut(
        id=r.id,
        event_id=r.event_id,
        event_title=r.event.title if r.event else None,
        deliverable_id=r.deliverable_id,
        assignee=user_to_brief(r.assignee),
        created_by=user_to_brief(r.created_by),
        title=r.title,
        message=r.message,
        due_at=due,
        priority=r.priority,
        status=r.status,
        kind=r.kind,
        is_overdue=is_overdue,
        is_due_soon=is_due_soon,
        snoozed_until=snoozed,
        completed_at=ensure_utc(r.completed_at),
        created_at=ensure_utc(r.created_at) or ref,
    )


def update_to_out(u: ProgressUpdate, current_user_id: int) -> ProgressUpdateOut:
    grouped: dict[str, list[Reaction]] = defaultdict(list)
    for rx in u.reactions:
        grouped[rx.emoji].append(rx)

    reactions_out: list[ReactionSummary] = []
    for emoji, items in grouped.items():
        reactions_out.append(
            ReactionSummary(
                emoji=emoji,
                count=len(items),
                reacted_by_me=any(item.user_id == current_user_id for item in items),
                users=[user_to_brief(item.user) for item in items if item.user is not None],  # type: ignore[misc]
            )
        )
    reactions_out.sort(key=lambda r: (-r.count, r.emoji))

    comments_out = [
        CommentOut(
            id=c.id,
            update_id=c.update_id,
            author=user_to_brief(c.author),  # type: ignore[arg-type]
            content=c.content,
            created_at=ensure_utc(c.created_at) or utcnow(),
        )
        for c in u.comments
    ]

    praises_out = [praise_to_out(p) for p in u.praises]

    return ProgressUpdateOut(
        id=u.id,
        event_id=u.event_id,
        event_title=u.event.title if u.event else "",
        event_type=u.event.event_type if u.event else "hackathon",
        author=user_to_brief(u.author),  # type: ignore[arg-type]
        category=u.category,
        status_tag=u.status_tag,
        content=u.content,
        link_url=u.link_url,
        pinned=u.pinned,
        created_at=ensure_utc(u.created_at) or utcnow(),
        reactions=reactions_out,
        comments=comments_out,
        praises=praises_out,
    )


def get_accessible_event_ids(db: Session, user: User) -> set[int]:
    """Return event IDs visible to `user`: admins see all; others only see events they belong to, own, or lead."""
    if user.is_admin:
        return set(db.scalars(select(Event.id)).all())
    member_ev_ids = set(
        db.scalars(select(EventMember.event_id).where(EventMember.user_id == user.id)).all()
    )
    own_or_lead_ids = set(
        db.scalars(
            select(Event.id).where(
                or_(Event.owner_id == user.id, Event.leader_id == user.id)
            )
        ).all()
    )
    return member_ev_ids | own_or_lead_ids


def get_teammate_user_ids(db: Session, user: User, allowed_event_ids: set[int] | None = None) -> set[int]:
    """Return user IDs sharing at least one accessible event with `user`, always including self."""
    if user.is_admin:
        return set(db.scalars(select(User.id)).all())
    ev_ids = allowed_event_ids if allowed_event_ids is not None else get_accessible_event_ids(db, user)
    teammates = {user.id}
    if ev_ids:
        teammates.update(
            db.scalars(select(EventMember.user_id).where(EventMember.event_id.in_(ev_ids))).all()
        )
        for ev in db.scalars(select(Event).where(Event.id.in_(ev_ids))).all():
            if ev.owner_id:
                teammates.add(ev.owner_id)
            if ev.leader_id:
                teammates.add(ev.leader_id)
    return teammates


def require_event_access(db: Session, user: User, event_id: int) -> Event:
    """Ensure `event_id` exists and `user` is a member, owner, leader, or workspace admin."""
    ev = db.get(Event, event_id)
    if not ev:
        raise HTTPException(status_code=404, detail="Event not found")
    if user.is_admin or ev.owner_id == user.id or ev.leader_id == user.id:
        return ev
    is_member = bool(
        db.scalar(
            select(EventMember.id).where(
                EventMember.event_id == event_id,
                EventMember.user_id == user.id,
            )
        )
    )
    if not is_member:
        raise HTTPException(
            status_code=403,
            detail="You do not have access to this team's event details",
        )
    return ev


def load_updates_with_relations(
    db: Session,
    *,
    event_id: int | None = None,
    allowed_event_ids: set[int] | None = None,
    category: str | None = None,
    status_tag: str | None = None,
    search: str | None = None,
    limit: int = 100,
) -> list[ProgressUpdate]:
    if allowed_event_ids is not None:
        if not allowed_event_ids:
            return []
        if event_id is not None and event_id not in allowed_event_ids:
            return []
    stmt = (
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
        .order_by(ProgressUpdate.pinned.desc(), ProgressUpdate.created_at.desc())
    )
    if event_id is not None:
        stmt = stmt.where(ProgressUpdate.event_id == event_id)
    elif allowed_event_ids is not None:
        stmt = stmt.where(ProgressUpdate.event_id.in_(allowed_event_ids))
    if category:
        stmt = stmt.where(ProgressUpdate.category == category)
    if status_tag:
        stmt = stmt.where(ProgressUpdate.status_tag == status_tag)
    if search:
        pattern = f"%{search.strip()}%"
        stmt = stmt.where(ProgressUpdate.content.ilike(pattern))
    stmt = stmt.limit(limit)
    return list(db.scalars(stmt).unique().all())


def build_event_summary(db: Session, event: Event) -> EventSummary:
    deliverables = list(
        db.scalars(select(Deliverable).where(Deliverable.event_id == event.id)).all()
    )
    updates = list(
        db.scalars(select(ProgressUpdate).where(ProgressUpdate.event_id == event.id)).all()
    )
    reminders = list(
        db.scalars(
            select(Reminder).where(
                Reminder.event_id == event.id,
                Reminder.status != "done",
            )
        ).all()
    )
    praises = list(
        db.scalars(select(Praise).where(Praise.event_id == event.id)).all()
    )
    memberships = list(
        db.scalars(
            select(EventMember)
            .options(joinedload(EventMember.user))
            .where(EventMember.event_id == event.id)
        ).all()
    )

    total_d = len(deliverables)
    done_d = sum(1 for d in deliverables if d.status == "done")
    in_prog_d = sum(1 for d in deliverables if d.status == "in_progress")
    readiness_pct = (
        round(((done_d + in_prog_d * 0.4) / total_d) * 100) if total_d > 0 else 0
    )

    cat_map: dict[str, dict[str, int]] = defaultdict(lambda: {"total": 0, "done": 0})
    d_done_by_user: dict[int, int] = defaultdict(int)
    d_total_by_user: dict[int, int] = defaultdict(int)
    for d in deliverables:
        cat_map[d.category]["total"] += 1
        if d.status == "done":
            cat_map[d.category]["done"] += 1
        if d.owner_id:
            d_total_by_user[d.owner_id] += 1
            if d.status == "done":
                d_done_by_user[d.owner_id] += 1

    u_count_by_user: dict[int, int] = defaultdict(int)
    last_u_by_user: dict[int, datetime] = {}
    last_event_update: datetime | None = None
    for u in updates:
        created = ensure_utc(u.created_at)
        u_count_by_user[u.author_id] += 1
        if created:
            if u.author_id not in last_u_by_user or created > last_u_by_user[u.author_id]:
                last_u_by_user[u.author_id] = created
            if last_event_update is None or created > last_event_update:
                last_event_update = created

    p_by_user: dict[int, int] = defaultdict(int)
    for p in praises:
        p_by_user[p.to_user_id] += 1

    member_outs = [
        EventMemberOut(
            id=m.id,
            user=user_to_brief(m.user),  # type: ignore[arg-type]
            event_role=m.event_role,
            joined_at=ensure_utc(m.joined_at) or utcnow(),
            updates_count=u_count_by_user[m.user_id],
            deliverables_done=d_done_by_user[m.user_id],
            deliverables_total=d_total_by_user[m.user_id],
            praise_received=p_by_user[m.user_id],
            last_update_at=last_u_by_user.get(m.user_id),
        )
        for m in memberships
    ]
    resolved_leader_id = event.leader_id or event.owner_id
    leader_user = db.get(User, resolved_leader_id) if resolved_leader_id else None
    member_outs.sort(
        key=lambda m: (
            0 if m.user.id == resolved_leader_id or m.event_role.lower() == "lead" else 1,
            -(m.updates_count + m.deliverables_done),
            m.user.name,
        )
    )

    category_breakdown = [
        CategoryStat(category=cat, total=vals["total"], done=vals["done"])
        for cat, vals in sorted(cat_map.items(), key=lambda x: (-x[1]["total"], x[0]))
    ]

    return EventSummary(
        id=event.id,
        title=event.title,
        event_type=event.event_type,
        organizer=event.organizer,
        description=event.description,
        submission_deadline=ensure_utc(event.submission_deadline),
        event_date=ensure_utc(event.event_date),
        venue=event.venue,
        status=event.status,
        stage=event.stage,
        event_url=event.event_url or "",
        repo_url=event.repo_url,
        deck_url=event.deck_url,
        paper_url=event.paper_url,
        owner_id=event.owner_id,
        leader_id=resolved_leader_id,
        leader=user_to_brief(leader_user),
        created_at=ensure_utc(event.created_at) or utcnow(),
        updated_at=ensure_utc(event.updated_at) or utcnow(),
        readiness_pct=min(100, readiness_pct),
        deliverables_total=total_d,
        deliverables_done=done_d,
        updates_count=len(updates),
        open_reminders_count=len(reminders),
        praise_count=len(praises),
        last_update_at=last_event_update,
        members=member_outs,
        category_breakdown=category_breakdown,
    )


def create_starter_deliverables(db: Session, event: Event, owner_id: int | None) -> None:
    items = STARTER_CHECKLISTS.get(event.event_type, STARTER_CHECKLISTS["hackathon"])
    deadline = ensure_utc(event.submission_deadline) or (utcnow() + timedelta(days=7))
    total = len(items)
    for idx, (title, category, priority) in enumerate(items):
        # Spread due dates realistically leading up to the deadline.
        ratio = (idx + 1) / (total + 1)
        due_at = utcnow() + (deadline - utcnow()) * ratio
        db.add(
            Deliverable(
                event_id=event.id,
                title=title,
                category=category,
                owner_id=owner_id,
                status="todo",
                priority=priority,
                due_at=due_at,
                sort_order=idx,
            )
        )


def compute_leaderboard(db: Session, current_user: User | None = None) -> list[LeaderboardRow]:
    now = utcnow()
    if current_user is not None and not current_user.is_admin:
        allowed_ev_ids = get_accessible_event_ids(db, current_user)
        teammate_ids = get_teammate_user_ids(db, current_user, allowed_ev_ids)
        users = list(
            db.scalars(select(User).where(User.id.in_(teammate_ids)).order_by(User.name.asc())).all()
        )
        updates = (
            list(
                db.scalars(
                    select(ProgressUpdate)
                    .options(selectinload(ProgressUpdate.reactions))
                    .where(ProgressUpdate.event_id.in_(allowed_ev_ids))
                ).all()
            )
            if allowed_ev_ids
            else []
        )
        deliverables = (
            list(
                db.scalars(
                    select(Deliverable).where(
                        Deliverable.status == "done",
                        Deliverable.event_id.in_(allowed_ev_ids),
                    )
                ).all()
            )
            if allowed_ev_ids
            else []
        )
        praise_filter = or_(
            Praise.from_user_id == current_user.id,
            Praise.to_user_id == current_user.id,
        )
        if allowed_ev_ids:
            praise_filter = or_(Praise.event_id.in_(allowed_ev_ids), praise_filter)
        praises = list(db.scalars(select(Praise).where(praise_filter)).all())
    else:
        users = list(db.scalars(select(User).order_by(User.name.asc())).all())
        updates = list(
            db.scalars(
                select(ProgressUpdate).options(selectinload(ProgressUpdate.reactions))
            ).all()
        )
        deliverables = list(
            db.scalars(select(Deliverable).where(Deliverable.status == "done")).all()
        )
        praises = list(db.scalars(select(Praise)).all())

    u_count: dict[int, int] = defaultdict(int)
    rx_received: dict[int, int] = defaultdict(int)
    last_active: dict[int, datetime] = {}
    for u in updates:
        u_count[u.author_id] += 1
        rx_received[u.author_id] += len(u.reactions)
        ts = ensure_utc(u.created_at)
        if ts and (u.author_id not in last_active or ts > last_active[u.author_id]):
            last_active[u.author_id] = ts

    d_done: dict[int, int] = defaultdict(int)
    for d in deliverables:
        if d.owner_id:
            d_done[d.owner_id] += 1

    p_received: dict[int, int] = defaultdict(int)
    p_given: dict[int, int] = defaultdict(int)
    for p in praises:
        p_received[p.to_user_id] += 1
        p_given[p.from_user_id] += 1

    rows: list[LeaderboardRow] = []
    for user in users:
        la = last_active.get(user.id)
        needs_checkin = la is None or (now - la) > timedelta(hours=36)
        score = (
            u_count[user.id] * 10
            + d_done[user.id] * 18
            + rx_received[user.id] * 3
            + p_received[user.id] * 12
            + p_given[user.id] * 4
        )
        rows.append(
            LeaderboardRow(
                user=user_to_brief(user),  # type: ignore[arg-type]
                updates_count=u_count[user.id],
                deliverables_done=d_done[user.id],
                reactions_received=rx_received[user.id],
                praise_received=p_received[user.id],
                praise_given=p_given[user.id],
                score=score,
                last_active_at=la,
                needs_checkin=needs_checkin,
            )
        )
    rows.sort(key=lambda r: (-r.score, -r.updates_count, r.user.name))
    return rows


def generate_smart_reminders(
    db: Session,
    creator_id: int,
    allowed_event_ids: set[int] | None = None,
) -> list[Reminder]:
    """Idempotently scan accessible deliverables, deadlines, and check-ins to create reminders."""
    if allowed_event_ids is not None and not allowed_event_ids:
        return []
    now = utcnow()
    created: list[Reminder] = []

    existing_keys = set(
        k
        for k in db.scalars(
            select(Reminder.smart_key).where(Reminder.smart_key.is_not(None))
        ).all()
        if k
    )

    # 1. Deliverables overdue or due within 48 hours
    deliv_stmt = (
        select(Deliverable)
        .options(joinedload(Deliverable.event), joinedload(Deliverable.owner))
        .where(Deliverable.status != "done", Deliverable.due_at.is_not(None))
    )
    if allowed_event_ids is not None:
        deliv_stmt = deliv_stmt.where(Deliverable.event_id.in_(allowed_event_ids))
    deliverables = list(db.scalars(deliv_stmt).all())
    for d in deliverables:
        due = ensure_utc(d.due_at)
        if not due or d.event.status in {"completed", "submitted"}:
            continue
        if due <= now + timedelta(hours=48):
            key = f"deliverable:{d.id}:{due.strftime('%Y-%m-%d')}"
            if key in existing_keys:
                continue
            is_over = due < now
            title = (
                f"Overdue: {d.title}" if is_over else f"Due soon: {d.title}"
            )
            msg = (
                f"Auto-check for {d.event.title}: '{d.title}' ({d.category.upper()}) "
                + ("is past due. Please post an update or blocker!" if is_over else "is due within 48 hours.")
            )
            rem = Reminder(
                event_id=d.event_id,
                deliverable_id=d.id,
                assignee_id=d.owner_id,
                created_by_id=creator_id,
                title=title,
                message=msg,
                due_at=due,
                priority="critical" if is_over else "high",
                status="pending",
                kind="smart_deadline",
                smart_key=key,
            )
            db.add(rem)
            created.append(rem)
            existing_keys.add(key)

    # 2. Active event members with no progress update in 24+ hours
    active_ev_stmt = (
        select(Event)
        .options(selectinload(Event.members).joinedload(EventMember.user))
        .where(Event.status == "active")
    )
    if allowed_event_ids is not None:
        active_ev_stmt = active_ev_stmt.where(Event.id.in_(allowed_event_ids))
    active_events = list(db.scalars(active_ev_stmt).all())
    updates = list(db.scalars(select(ProgressUpdate)).all())
    latest_by_event_user: dict[tuple[int, int], datetime] = {}
    for u in updates:
        ts = ensure_utc(u.created_at)
        if not ts:
            continue
        pair = (u.event_id, u.author_id)
        if pair not in latest_by_event_user or ts > latest_by_event_user[pair]:
            latest_by_event_user[pair] = ts

    today_key = now.strftime("%Y-%m-%d")
    for ev in active_events:
        for m in ev.members:
            last_ts = latest_by_event_user.get((ev.id, m.user_id))
            if last_ts is None or (now - last_ts) >= timedelta(hours=24):
                key = f"checkin:{ev.id}:{m.user_id}:{today_key}"
                if key in existing_keys:
                    continue
                hours_ago = (
                    f"{int((now - last_ts).total_seconds() // 3600)}h ago"
                    if last_ts
                    else "not yet"
                )
                rem = Reminder(
                    event_id=ev.id,
                    assignee_id=m.user_id,
                    created_by_id=creator_id,
                    title=f"Check-in needed: {m.user.name} on {ev.title}",
                    message=f"Last progress update: {hours_ago}. Share a quick pulse update (PPT, code, API test, or blocker) so the team stays synced.",
                    due_at=now + timedelta(hours=4),
                    priority="medium",
                    status="pending",
                    kind="smart_checkin",
                    smart_key=key,
                )
                db.add(rem)
                created.append(rem)
                existing_keys.add(key)

    if created:
        db.commit()
        for rem in created:
            db.refresh(rem)
    return created


def build_overview(db: Session, current_user: User) -> DashboardOverview:
    now = utcnow()
    allowed_ids = None if current_user.is_admin else get_accessible_event_ids(db, current_user)
    if allowed_ids is not None:
        events = (
            list(
                db.scalars(
                    select(Event)
                    .where(Event.id.in_(allowed_ids))
                    .order_by(Event.submission_deadline.asc())
                ).all()
            )
            if allowed_ids
            else []
        )
    else:
        events = list(db.scalars(select(Event).order_by(Event.submission_deadline.asc())).all())
    event_summaries = [build_event_summary(db, ev) for ev in events]

    active_summaries = [e for e in event_summaries if e.status == "active"]
    overall_readiness = (
        round(sum(e.readiness_pct for e in active_summaries) / len(active_summaries))
        if active_summaries
        else 0
    )

    week_ago = now - timedelta(days=7)
    if allowed_ids is not None:
        all_updates = (
            list(db.scalars(select(ProgressUpdate).where(ProgressUpdate.event_id.in_(allowed_ids))).all())
            if allowed_ids
            else []
        )
    else:
        all_updates = list(db.scalars(select(ProgressUpdate)).all())
    updates_this_week = sum(
        1 for u in all_updates if (ensure_utc(u.created_at) or now) >= week_ago
    )

    rem_stmt = (
        select(Reminder)
        .options(
            joinedload(Reminder.event),
            joinedload(Reminder.assignee),
            joinedload(Reminder.created_by),
        )
        .order_by(Reminder.due_at.asc())
    )
    if allowed_ids is not None:
        personal_rem = (Reminder.event_id.is_(None)) & (
            (Reminder.assignee_id == current_user.id) | (Reminder.created_by_id == current_user.id)
        )
        rem_stmt = rem_stmt.where(
            or_(Reminder.event_id.in_(allowed_ids), personal_rem) if allowed_ids else personal_rem
        )
    reminders = list(db.scalars(rem_stmt).all())
    open_reminders = [reminder_to_out(r, now) for r in reminders if r.status != "done"]
    overdue_count = sum(1 for r in open_reminders if r.is_overdue)

    if allowed_ids is not None:
        deliverables = (
            list(
                db.scalars(
                    select(Deliverable)
                    .options(joinedload(Deliverable.event), joinedload(Deliverable.owner))
                    .where(Deliverable.status != "done", Deliverable.event_id.in_(allowed_ids))
                    .order_by(Deliverable.due_at.asc())
                ).all()
            )
            if allowed_ids
            else []
        )
        all_deliverables = (
            list(db.scalars(select(Deliverable).where(Deliverable.event_id.in_(allowed_ids))).all())
            if allowed_ids
            else []
        )
    else:
        deliverables = list(
            db.scalars(
                select(Deliverable)
                .options(joinedload(Deliverable.event), joinedload(Deliverable.owner))
                .where(Deliverable.status != "done")
                .order_by(Deliverable.due_at.asc())
            ).all()
        )
        all_deliverables = list(db.scalars(select(Deliverable)).all())
    due_soon_deliverables = [deliverable_to_out(d) for d in deliverables[:6]]

    cat_agg: dict[str, dict[str, int]] = defaultdict(lambda: {"total": 0, "done": 0})
    for d in all_deliverables:
        cat_agg[d.category]["total"] += 1
        if d.status == "done":
            cat_agg[d.category]["done"] += 1
    category_readiness = [
        CategoryStat(category=c, total=v["total"], done=v["done"])
        for c, v in sorted(cat_agg.items(), key=lambda x: (-x[1]["total"], x[0]))
    ]

    recent_updates = [
        update_to_out(u, current_user.id)
        for u in load_updates_with_relations(db, allowed_event_ids=allowed_ids, limit=6)
    ]

    praise_stmt = (
        select(Praise)
        .options(
            joinedload(Praise.event),
            joinedload(Praise.from_user),
            joinedload(Praise.to_user),
        )
        .order_by(Praise.created_at.desc())
    )
    if allowed_ids is not None:
        personal_praise = (Praise.event_id.is_(None)) & (
            (Praise.from_user_id == current_user.id) | (Praise.to_user_id == current_user.id)
        )
        praise_cond = (
            or_(Praise.event_id.in_(allowed_ids), personal_praise)
            if allowed_ids
            else personal_praise
        )
        praise_stmt = praise_stmt.where(praise_cond)
        total_praises = len(list(db.scalars(select(Praise.id).where(praise_cond)).all()))
    else:
        total_praises = len(list(db.scalars(select(Praise.id)).all()))
    praises = list(db.scalars(praise_stmt.limit(5)).all())

    # Put active events with nearest deadline first.
    def _sort_key(e: EventSummary):
        status_rank = 0 if e.status == "active" else (1 if e.status == "upcoming" else 2)
        dl = e.submission_deadline or datetime(2099, 1, 1, tzinfo=timezone.utc)
        return (status_rank, dl)

    event_summaries.sort(key=_sort_key)

    return DashboardOverview(
        active_events_count=len(active_summaries),
        overall_readiness_pct=overall_readiness,
        updates_this_week=updates_this_week,
        total_updates=len(all_updates),
        open_reminders_count=len(open_reminders),
        overdue_reminders_count=overdue_count,
        praise_count=total_praises,
        upcoming_events=event_summaries[:6],
        due_soon_deliverables=due_soon_deliverables,
        recent_updates=recent_updates,
        recent_praises=[praise_to_out(p) for p in praises],
        pending_reminders=open_reminders[:6],
        category_readiness=category_readiness,
        leaderboard=compute_leaderboard(db, current_user),
    )


def build_digest(db: Session, current_user: User, event_id: int | None = None) -> DigestResponse:
    now = utcnow()
    if event_id is not None:
        event = require_event_access(db, current_user, event_id)
        title = f"{event.title} — Team Standup Digest"
        summaries = [build_event_summary(db, event)]
        updates = load_updates_with_relations(db, event_id=event_id, limit=8)
        reminders = list(
            db.scalars(
                select(Reminder)
                .options(joinedload(Reminder.assignee), joinedload(Reminder.event))
                .where(Reminder.event_id == event_id, Reminder.status != "done")
                .order_by(Reminder.due_at.asc())
                .limit(8)
            ).all()
        )
    else:
        allowed_ids = None if current_user.is_admin else get_accessible_event_ids(db, current_user)
        title = "HackPulse — Team Progress & Reminder Digest"
        if allowed_ids is not None:
            events = (
                list(
                    db.scalars(
                        select(Event).where(
                            Event.id.in_(allowed_ids),
                            Event.status.in_(["active", "upcoming"]),
                        )
                    ).all()
                )
                if allowed_ids
                else []
            )
            personal_rem = (Reminder.event_id.is_(None)) & (
                (Reminder.assignee_id == current_user.id) | (Reminder.created_by_id == current_user.id)
            )
            rem_cond = or_(Reminder.event_id.in_(allowed_ids), personal_rem) if allowed_ids else personal_rem
        else:
            events = list(
                db.scalars(select(Event).where(Event.status.in_(["active", "upcoming"]))).all()
            )
            rem_cond = True
        summaries = [build_event_summary(db, ev) for ev in events]
        updates = load_updates_with_relations(db, allowed_event_ids=allowed_ids, limit=8)
        reminders = list(
            db.scalars(
                select(Reminder)
                .options(joinedload(Reminder.assignee), joinedload(Reminder.event))
                .where(rem_cond, Reminder.status != "done")
                .order_by(Reminder.due_at.asc())
                .limit(8)
            ).all()
        )

    stamp = now.strftime("%b %d, %Y %H:%M UTC")
    md_lines = [f"## {title}", f"_Generated {stamp}_", ""]
    txt_lines = [title, f"Generated {stamp}", ""]

    if summaries:
        md_lines.append("### Readiness Snapshot")
        txt_lines.append("READINESS SNAPSHOT")
        for s in summaries:
            dl = s.submission_deadline.strftime("%b %d") if s.submission_deadline else "TBD"
            md_lines.append(
                f"- **{s.title}** ({s.event_type}) — **{s.readiness_pct}% ready** "
                f"({s.deliverables_done}/{s.deliverables_total} deliverables, deadline: {dl})"
            )
            txt_lines.append(
                f"- {s.title} [{s.event_type}]: {s.readiness_pct}% ready "
                f"({s.deliverables_done}/{s.deliverables_total} done, deadline {dl})"
            )
        md_lines.append("")
        txt_lines.append("")

    md_lines.append("### Recent Progress Updates")
    txt_lines.append("RECENT PROGRESS UPDATES")
    if updates:
        for u in updates:
            rx_total = sum(1 for _ in u.reactions)
            rx_note = f" ({rx_total} reactions)" if rx_total else ""
            md_lines.append(
                f"- **[{u.category.upper()}] {u.author.name}** on _{u.event.title}_: {u.content}{rx_note}"
            )
            txt_lines.append(
                f"- [{u.category.upper()}] {u.author.name} ({u.event.title}): {u.content}{rx_note}"
            )
    else:
        md_lines.append("- No updates yet.")
        txt_lines.append("- No updates yet.")
    md_lines.append("")
    txt_lines.append("")

    md_lines.append("### Action Items & Reminders")
    txt_lines.append("ACTION ITEMS & REMINDERS")
    if reminders:
        for r in reminders:
            who = f"@{r.assignee.name}" if r.assignee else "@team"
            due_str = (ensure_utc(r.due_at) or now).strftime("%b %d %H:%M")
            md_lines.append(f"- **{who}** — {r.title} (due {due_str}, {r.priority})")
            txt_lines.append(f"- {who}: {r.title} (due {due_str}, {r.priority})")
    else:
        md_lines.append("- All caught up! No pending reminders.")
        txt_lines.append("- All caught up! No pending reminders.")

    return DigestResponse(
        event_id=event_id,
        title=title,
        markdown="\n".join(md_lines),
        plain_text="\n".join(txt_lines),
    )
