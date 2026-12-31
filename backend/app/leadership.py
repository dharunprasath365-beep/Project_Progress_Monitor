from __future__ import annotations

import math
from collections import defaultdict
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.auth import get_current_user
from app.database import ensure_utc, get_db, utcnow
from app.models import (
    AnnouncementRead,
    BlockerComment,
    Event,
    LeadershipTransferLog,
    Praise,
    ProgressUpdate,
    Reminder,
    Team,
    TeamAnnouncement,
    TeamBlocker,
    TeamMember,
    TeamTask,
    User,
)
from app.schemas import (
    AdminPlatformAnalyticsOut,
    AdminTeamOverviewRow,
    AnnouncementCreate,
    AnnouncementOut,
    BlockerCommentCreate,
    BlockerCommentOut,
    BlockerCreate,
    BlockerOut,
    BlockerUpdate,
    LeaderDashboardOut,
    LeadershipAnalyticsOut,
    LeadershipScoreComponent,
    LeadershipTransferLogOut,
    LeadershipTransferRequest,
    MemberPerformanceRow,
    StatusCount,
    TeamCreate,
    TeamMemberAdd,
    TeamMemberOut,
    TeamOut,
    TeamTaskCreate,
    TeamTaskLeaderUpdate,
    TeamTaskMemberProgress,
    TeamTaskOut,
    TeamUpdate,
    WeeklySummaryOut,
)
from app.services import user_to_brief

router = APIRouter(prefix="/api", tags=["leadership"])

PRIORITY_WEIGHTS = {
    "LOW": 1.0,
    "MEDIUM": 1.5,
    "HIGH": 2.0,
    "CRITICAL": 3.0,
}

STATUS_PROGRESS_WEIGHTS = {
    "TODO": 0.0,
    "BLOCKED": 0.15,
    "IN_PROGRESS": 0.45,
    "UNDER_REVIEW": 0.8,
    "COMPLETED": 1.0,
}

LEADERSHIP_DISCLAIMER = (
    "This score is a directional team-health indicator based on recent recorded activity, "
    "not an absolute measure of leadership quality or individual merit."
)


# ---------------------------------------------------------------------------
# Authorization helpers (strictly enforced server-side)
# ---------------------------------------------------------------------------
def _get_team_or_404(db: Session, team_id: int) -> Team:
    team = db.scalar(
        select(Team)
        .options(
            joinedload(Team.leader),
            joinedload(Team.created_by),
            selectinload(Team.members).joinedload(TeamMember.user),
        )
        .where(Team.id == team_id)
    )
    if not team:
        raise HTTPException(status_code=404, detail="Team not found")
    return team


def _membership_for(db: Session, team_id: int, user_id: int) -> TeamMember | None:
    return db.scalar(
        select(TeamMember).where(
            TeamMember.team_id == team_id,
            TeamMember.user_id == user_id,
        )
    )


def _is_team_leader(team: Team, user: User) -> bool:
    if team.leader_id == user.id:
        return True
    return any(m.user_id == user.id and m.role == "TEAM_LEADER" for m in team.members)


def _require_member_or_admin(db: Session, team: Team, user: User) -> TeamMember | None:
    mem = _membership_for(db, team.id, user.id)
    if not user.is_admin and mem is None:
        raise HTTPException(status_code=403, detail="You are not a member of this team")
    return mem


def _require_leader_or_admin(team: Team, user: User) -> None:
    if not (user.is_admin or _is_team_leader(team, user)):
        raise HTTPException(
            status_code=403,
            detail="Only the assigned Team Leader or a workspace Admin can perform this action",
        )


def _require_admin(user: User) -> None:
    if not user.is_admin:
        raise HTTPException(status_code=403, detail="Admin access required")


# ---------------------------------------------------------------------------
# Serializers & analytics helpers
# ---------------------------------------------------------------------------
def _team_to_out(db: Session, team: Team, current_user: User) -> TeamOut:
    tasks = list(db.scalars(select(TeamTask).where(TeamTask.team_id == team.id)).all())
    open_tasks = sum(1 for t in tasks if t.status != "COMPLETED")
    progress_pct = (
        round(
            (sum(STATUS_PROGRESS_WEIGHTS.get(t.status, 0.0) for t in tasks) / len(tasks)) * 100
        )
        if tasks
        else 0
    )
    open_blockers = len(
        list(
            db.scalars(
                select(TeamBlocker.id).where(
                    TeamBlocker.team_id == team.id, TeamBlocker.status != "RESOLVED"
                )
            ).all()
        )
    )
    announcements = list(
        db.scalars(
            select(TeamAnnouncement)
            .options(selectinload(TeamAnnouncement.reads))
            .where(TeamAnnouncement.team_id == team.id)
        ).all()
    )
    unread_count = sum(
        1 for a in announcements if not any(r.user_id == current_user.id for r in a.reads)
    )

    my_mem = next((m for m in team.members if m.user_id == current_user.id), None)
    member_outs = [
        TeamMemberOut(
            id=m.id,
            user=user_to_brief(m.user),  # type: ignore[arg-type]
            role=m.role,  # type: ignore[arg-type]
            joined_at=ensure_utc(m.joined_at) or utcnow(),
        )
        for m in sorted(team.members, key=lambda x: (0 if x.role == "TEAM_LEADER" else 1, x.user.name))
        if m.user is not None
    ]

    return TeamOut(
        id=team.id,
        name=team.name,
        description=team.description,
        leader=user_to_brief(team.leader),
        created_by=user_to_brief(team.created_by),
        my_role=my_mem.role if my_mem else None,
        is_leader=_is_team_leader(team, current_user),
        is_member=my_mem is not None,
        member_count=len(member_outs),
        open_tasks_count=open_tasks,
        open_blockers_count=open_blockers,
        unread_announcements_count=unread_count,
        progress_pct=min(100, progress_pct),
        members=member_outs,
        created_at=ensure_utc(team.created_at) or utcnow(),
        updated_at=ensure_utc(team.updated_at) or utcnow(),
    )


def _task_to_out(t: TeamTask, now: datetime | None = None) -> TeamTaskOut:
    ref = now or utcnow()
    due = ensure_utc(t.due_at)
    is_overdue = bool(due and t.status != "COMPLETED" and due < ref)
    open_blockers = sum(1 for b in t.blockers if b.status != "RESOLVED")
    return TeamTaskOut(
        id=t.id,
        team_id=t.team_id,
        event_id=t.event_id,
        event_title=t.event.title if t.event else None,
        title=t.title,
        description=t.description,
        assignee=user_to_brief(t.assignee),
        created_by=user_to_brief(t.created_by),
        priority=t.priority,
        status=t.status,
        complexity=t.complexity,
        due_at=due,
        is_overdue=is_overdue,
        completion_notes=t.completion_notes,
        review_notes=t.review_notes,
        open_blockers_count=open_blockers,
        completed_at=ensure_utc(t.completed_at),
        reviewed_at=ensure_utc(t.reviewed_at),
        created_at=ensure_utc(t.created_at) or ref,
        updated_at=ensure_utc(t.updated_at) or ref,
    )


def _blocker_to_out(b: TeamBlocker) -> BlockerOut:
    return BlockerOut(
        id=b.id,
        team_id=b.team_id,
        task_id=b.task_id,
        task_title=b.task.title if b.task else None,
        reported_by=user_to_brief(b.reported_by),  # type: ignore[arg-type]
        resolved_by=user_to_brief(b.resolved_by),
        title=b.title,
        description=b.description,
        severity=b.severity,
        status=b.status,
        resolution_notes=b.resolution_notes,
        reported_at=ensure_utc(b.reported_at) or utcnow(),
        resolved_at=ensure_utc(b.resolved_at),
        comments=[
            BlockerCommentOut(
                id=c.id,
                blocker_id=c.blocker_id,
                author=user_to_brief(c.author),  # type: ignore[arg-type]
                content=c.content,
                created_at=ensure_utc(c.created_at) or utcnow(),
            )
            for c in b.comments
        ],
    )


def _announcement_to_out(a: TeamAnnouncement, current_user_id: int) -> AnnouncementOut:
    return AnnouncementOut(
        id=a.id,
        team_id=a.team_id,
        author=user_to_brief(a.author),
        title=a.title,
        content=a.content,
        is_urgent=a.is_urgent,
        pinned=a.pinned,
        is_read=any(r.user_id == current_user_id for r in a.reads),
        read_count=len(a.reads),
        created_at=ensure_utc(a.created_at) or utcnow(),
    )


def _compute_member_performance(
    db: Session,
    team: Team,
    tasks: list[TeamTask],
    blockers: list[TeamBlocker],
    now: datetime,
) -> list[MemberPerformanceRow]:
    member_ids = [m.user_id for m in team.members]
    updates_by_user: dict[int, int] = defaultdict(int)
    praise_given_by_user: dict[int, int] = defaultdict(int)
    blocker_comments_by_user: dict[int, int] = defaultdict(int)

    if member_ids:
        for u in db.scalars(select(ProgressUpdate).where(ProgressUpdate.author_id.in_(member_ids))).all():
            updates_by_user[u.author_id] += 1
        for p in db.scalars(select(Praise).where(Praise.from_user_id.in_(member_ids))).all():
            praise_given_by_user[p.from_user_id] += 1
    for b in blockers:
        for c in b.comments:
            blocker_comments_by_user[c.author_id] += 1

    rows: list[MemberPerformanceRow] = []
    for m in team.members:
        if not m.user:
            continue
        uid = m.user_id
        my_tasks = [t for t in tasks if t.assignee_id == uid]
        completed = [t for t in my_tasks if t.status == "COMPLETED"]
        pending = [t for t in my_tasks if t.status != "COMPLETED"]
        under_review = [t for t in my_tasks if t.status == "UNDER_REVIEW"]
        overdue = [
            t
            for t in pending
            if t.due_at and (ensure_utc(t.due_at) or now) < now
        ]
        complexity_done = sum(int(t.complexity or 3) for t in completed)
        workload = round(
            sum(
                PRIORITY_WEIGHTS.get(t.priority, 1.5) * int(t.complexity or 3)
                for t in pending
            ),
            1,
        )
        my_blockers = [b for b in blockers if b.reported_by_id == uid]
        my_open_blockers = [b for b in my_blockers if b.status != "RESOLVED"]
        collab = (
            updates_by_user[uid]
            + praise_given_by_user[uid]
            + blocker_comments_by_user[uid]
        )
        rows.append(
            MemberPerformanceRow(
                user=user_to_brief(m.user),  # type: ignore[arg-type]
                role=m.role,
                assigned_tasks=len(my_tasks),
                completed_tasks=len(completed),
                pending_tasks=len(pending),
                overdue_tasks=len(overdue),
                under_review_tasks=len(under_review),
                complexity_completed=complexity_done,
                current_workload=workload,
                reported_blockers=len(my_blockers),
                open_blockers=len(my_open_blockers),
                collaboration_signals=collab,
            )
        )
    rows.sort(
        key=lambda r: (
            0 if r.role == "TEAM_LEADER" else 1,
            -r.complexity_completed,
            -r.collaboration_signals,
            r.user.name,
        )
    )
    return rows


# ---------------------------------------------------------------------------
# Phase 1: Teams, Membership & Transactional Leadership Transfer
# ---------------------------------------------------------------------------
@router.get("/teams", response_model=list[TeamOut])
def list_teams(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    stmt = (
        select(Team)
        .options(
            joinedload(Team.leader),
            joinedload(Team.created_by),
            selectinload(Team.members).joinedload(TeamMember.user),
        )
        .order_by(Team.created_at.desc())
    )
    teams = list(db.scalars(stmt).unique().all())
    if not current_user.is_admin:
        teams = [
            t for t in teams if any(m.user_id == current_user.id for m in t.members)
        ]
    return [_team_to_out(db, t, current_user) for t in teams]


@router.post("/teams", response_model=TeamOut, status_code=status.HTTP_201_CREATED)
def create_team(
    payload: TeamCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    team = Team(
        name=payload.name.strip(),
        description=payload.description.strip(),
        created_by_id=current_user.id,
        leader_id=current_user.id,
    )
    db.add(team)
    db.flush()

    # Creator is the single default TEAM_LEADER
    db.add(TeamMember(team_id=team.id, user_id=current_user.id, role="TEAM_LEADER"))

    extra_ids = {uid for uid in payload.member_ids if uid != current_user.id}
    for uid in extra_ids:
        if db.get(User, uid):
            db.add(TeamMember(team_id=team.id, user_id=uid, role="TEAM_MEMBER"))

    db.add(
        LeadershipTransferLog(
            team_id=team.id,
            from_user_id=None,
            to_user_id=current_user.id,
            transferred_by_id=current_user.id,
            reason="Initial team creator assigned as Team Leader.",
            is_admin_override=False,
        )
    )
    db.commit()
    return _team_to_out(db, _get_team_or_404(db, team.id), current_user)


@router.get("/teams/{team_id}", response_model=TeamOut)
def get_team(
    team_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    team = _get_team_or_404(db, team_id)
    _require_member_or_admin(db, team, current_user)
    return _team_to_out(db, team, current_user)


@router.patch("/teams/{team_id}", response_model=TeamOut)
def update_team(
    team_id: int,
    payload: TeamUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    team = _get_team_or_404(db, team_id)
    _require_leader_or_admin(team, current_user)
    if payload.name is not None:
        team.name = payload.name.strip()
    if payload.description is not None:
        team.description = payload.description.strip()
    db.commit()
    return _team_to_out(db, _get_team_or_404(db, team_id), current_user)


@router.delete("/teams/{team_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_team(
    team_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    team = _get_team_or_404(db, team_id)
    _require_leader_or_admin(team, current_user)
    db.delete(team)
    db.commit()


@router.post("/teams/{team_id}/members", response_model=TeamOut)
def add_team_member(
    team_id: int,
    payload: TeamMemberAdd,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    team = _get_team_or_404(db, team_id)
    _require_leader_or_admin(team, current_user)
    if not db.get(User, payload.user_id):
        raise HTTPException(status_code=404, detail="User not found")
    existing = _membership_for(db, team_id, payload.user_id)
    if not existing:
        db.add(TeamMember(team_id=team_id, user_id=payload.user_id, role="TEAM_MEMBER"))
        db.commit()
    return _team_to_out(db, _get_team_or_404(db, team_id), current_user)


@router.delete("/teams/{team_id}/members/{user_id}", response_model=TeamOut)
def remove_team_member(
    team_id: int,
    user_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    team = _get_team_or_404(db, team_id)
    if not (current_user.is_admin or _is_team_leader(team, current_user) or current_user.id == user_id):
        raise HTTPException(status_code=403, detail="Not allowed to remove this team member")
    mem = _membership_for(db, team_id, user_id)
    if not mem:
        raise HTTPException(status_code=404, detail="Member not in this team")
    if mem.role == "TEAM_LEADER":
        raise HTTPException(
            status_code=400,
            detail="Transfer leadership to another member before removing the active Team Leader.",
        )
    db.delete(mem)
    db.commit()
    return _team_to_out(db, _get_team_or_404(db, team_id), current_user)


@router.post("/teams/{team_id}/transfer-leadership", response_model=TeamOut)
def transfer_leadership(
    team_id: int,
    payload: LeadershipTransferRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Atomically transfer TEAM_LEADER role ensuring exactly one active leader per team."""
    team = _get_team_or_404(db, team_id)
    is_current_leader = _is_team_leader(team, current_user)
    if not (is_current_leader or current_user.is_admin):
        raise HTTPException(
            status_code=403,
            detail="Only the current Team Leader or a workspace Admin can transfer leadership",
        )

    target_mem = _membership_for(db, team_id, payload.new_leader_id)
    if not target_mem:
        raise HTTPException(
            status_code=400,
            detail="New leader must already be a member of this team.",
        )
    if target_mem.role == "TEAM_LEADER" and team.leader_id == payload.new_leader_id:
        raise HTTPException(status_code=400, detail="Selected member is already the active Team Leader.")

    is_override = bool(current_user.is_admin and not is_current_leader)
    old_leader_id = team.leader_id

    # Demote ALL existing leaders first and flush so the partial unique index stays satisfied!
    for m in team.members:
        if m.role == "TEAM_LEADER":
            m.role = "TEAM_MEMBER"
    db.flush()

    target_mem.role = "TEAM_LEADER"
    team.leader_id = payload.new_leader_id

    db.add(
        LeadershipTransferLog(
            team_id=team.id,
            from_user_id=old_leader_id,
            to_user_id=payload.new_leader_id,
            transferred_by_id=current_user.id,
            reason=payload.reason.strip()
            or ("Admin leadership resolution." if is_override else "Voluntary leadership handoff."),
            is_admin_override=is_override,
        )
    )
    # Notify the new leader via in-app reminder
    db.add(
        Reminder(
            assignee_id=payload.new_leader_id,
            created_by_id=current_user.id,
            title=f"You are now Team Leader of {team.name}",
            message=payload.reason.strip() or "Open Leadership to manage tasks, blockers, and announcements.",
            due_at=utcnow() + timedelta(hours=2),
            priority="high",
            status="pending",
            kind="nudge",
        )
    )
    db.commit()
    return _team_to_out(db, _get_team_or_404(db, team_id), current_user)


@router.get("/teams/{team_id}/leadership-history", response_model=list[LeadershipTransferLogOut])
def leadership_history(
    team_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    team = _get_team_or_404(db, team_id)
    _require_member_or_admin(db, team, current_user)
    logs = list(
        db.scalars(
            select(LeadershipTransferLog)
            .options(
                joinedload(LeadershipTransferLog.from_user),
                joinedload(LeadershipTransferLog.to_user),
                joinedload(LeadershipTransferLog.transferred_by),
            )
            .where(LeadershipTransferLog.team_id == team_id)
            .order_by(LeadershipTransferLog.created_at.desc())
        ).all()
    )
    return [
        LeadershipTransferLogOut(
            id=lg.id,
            team_id=lg.team_id,
            from_user=user_to_brief(lg.from_user),
            to_user=user_to_brief(lg.to_user),
            transferred_by=user_to_brief(lg.transferred_by),
            reason=lg.reason,
            is_admin_override=lg.is_admin_override,
            created_at=ensure_utc(lg.created_at) or utcnow(),
        )
        for lg in logs
    ]


# ---------------------------------------------------------------------------
# Phase 2: Leader Dashboard & Task Management
# ---------------------------------------------------------------------------
@router.get("/teams/{team_id}/leader-dashboard", response_model=LeaderDashboardOut)
def get_leader_dashboard(
    team_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    team = _get_team_or_404(db, team_id)
    _require_leader_or_admin(team, current_user)
    now = utcnow()

    tasks = list(
        db.scalars(
            select(TeamTask)
            .options(
                joinedload(TeamTask.event),
                joinedload(TeamTask.assignee),
                joinedload(TeamTask.created_by),
                selectinload(TeamTask.blockers),
            )
            .where(TeamTask.team_id == team_id)
        )
        .unique()
        .all()
    )
    blockers = list(
        db.scalars(
            select(TeamBlocker)
            .options(
                joinedload(TeamBlocker.task),
                joinedload(TeamBlocker.reported_by),
                joinedload(TeamBlocker.resolved_by),
                selectinload(TeamBlocker.comments).joinedload(BlockerComment.author),
            )
            .where(TeamBlocker.team_id == team_id)
            .order_by(TeamBlocker.reported_at.desc())
        )
        .unique()
        .all()
    )

    completed_cnt = sum(1 for t in tasks if t.status == "COMPLETED")
    pending_cnt = len(tasks) - completed_cnt
    under_review_cnt = sum(1 for t in tasks if t.status == "UNDER_REVIEW")
    overdue_cnt = sum(
        1 for t in tasks if t.status != "COMPLETED" and t.due_at and (ensure_utc(t.due_at) or now) < now
    )
    progress_pct = (
        round((sum(STATUS_PROGRESS_WEIGHTS.get(t.status, 0.0) for t in tasks) / len(tasks)) * 100)
        if tasks
        else 0
    )

    status_counts: dict[str, int] = defaultdict(int)
    prio_counts: dict[str, int] = defaultdict(int)
    for t in tasks:
        status_counts[t.status] += 1
        prio_counts[t.priority] += 1

    open_blockers = [b for b in blockers if b.status != "RESOLVED"]
    blocker_reporter_ids = {b.reported_by_id for b in open_blockers} | {
        t.assignee_id for t in tasks if t.status == "BLOCKED" and t.assignee_id
    }
    members_with_blockers = [
        user_to_brief(m.user)
        for m in team.members
        if m.user and m.user_id in blocker_reporter_ids
    ]

    perf = _compute_member_performance(db, team, tasks, blockers, now)

    return LeaderDashboardOut(
        team=_team_to_out(db, team, current_user),
        total_members=len(team.members),
        total_tasks=len(tasks),
        completed_tasks=completed_cnt,
        pending_tasks=pending_cnt,
        overdue_tasks=overdue_cnt,
        under_review_tasks=under_review_cnt,
        progress_pct=min(100, progress_pct),
        members_with_blockers=[u for u in members_with_blockers if u is not None],
        status_breakdown=[
            StatusCount(status=s, count=status_counts[s])
            for s in ("TODO", "IN_PROGRESS", "BLOCKED", "UNDER_REVIEW", "COMPLETED")
        ],
        priority_breakdown=[
            StatusCount(status=p, count=prio_counts[p])
            for p in ("LOW", "MEDIUM", "HIGH", "CRITICAL")
        ],
        member_performance=perf,
        open_blockers=[_blocker_to_out(b) for b in open_blockers[:8]],
    )


def _load_task_or_404(db: Session, task_id: int) -> TeamTask:
    task = db.scalar(
        select(TeamTask)
        .options(
            joinedload(TeamTask.event),
            joinedload(TeamTask.assignee),
            joinedload(TeamTask.created_by),
            selectinload(TeamTask.blockers),
        )
        .where(TeamTask.id == task_id)
    )
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    return task


@router.get("/teams/{team_id}/tasks", response_model=list[TeamTaskOut])
def list_team_tasks(
    team_id: int,
    task_status: str | None = Query(default=None, alias="status"),
    assignee_id: int | None = Query(default=None),
    priority: str | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    team = _get_team_or_404(db, team_id)
    _require_member_or_admin(db, team, current_user)
    stmt = (
        select(TeamTask)
        .options(
            joinedload(TeamTask.event),
            joinedload(TeamTask.assignee),
            joinedload(TeamTask.created_by),
            selectinload(TeamTask.blockers),
        )
        .where(TeamTask.team_id == team_id)
        .order_by(TeamTask.due_at.asc(), TeamTask.created_at.desc())
    )
    if task_status:
        stmt = stmt.where(TeamTask.status == task_status)
    if assignee_id is not None:
        stmt = stmt.where(TeamTask.assignee_id == assignee_id)
    if priority:
        stmt = stmt.where(TeamTask.priority == priority)
    rows = list(db.scalars(stmt).unique().all())
    now = utcnow()
    return [_task_to_out(t, now) for t in rows]


@router.post("/teams/{team_id}/tasks", response_model=TeamTaskOut, status_code=status.HTTP_201_CREATED)
def create_team_task(
    team_id: int,
    payload: TeamTaskCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    team = _get_team_or_404(db, team_id)
    _require_leader_or_admin(team, current_user)
    if payload.event_id is not None and not db.get(Event, payload.event_id):
        raise HTTPException(status_code=404, detail="Linked event not found")
    if payload.assignee_id is not None and not _membership_for(db, team_id, payload.assignee_id):
        raise HTTPException(status_code=400, detail="Assignee must be a member of this team")

    task = TeamTask(
        team_id=team_id,
        event_id=payload.event_id,
        title=payload.title.strip(),
        description=payload.description.strip(),
        assignee_id=payload.assignee_id,
        created_by_id=current_user.id,
        priority=payload.priority,
        status="TODO",
        complexity=payload.complexity,
        due_at=ensure_utc(payload.due_at),
    )
    db.add(task)
    db.flush()

    if payload.assignee_id is not None:
        db.add(
            Reminder(
                event_id=payload.event_id,
                assignee_id=payload.assignee_id,
                created_by_id=current_user.id,
                title=f"New task assigned: {task.title}",
                message=f"[{task.priority}] Assigned by {current_user.name} in {team.name}.",
                due_at=ensure_utc(payload.due_at) or (utcnow() + timedelta(days=1)),
                priority=task.priority.lower(),
                status="pending",
                kind="reminder",
            )
        )

    db.commit()
    return _task_to_out(_load_task_or_404(db, task.id))


@router.patch("/team-tasks/{task_id}", response_model=TeamTaskOut)
def leader_update_task(
    task_id: int,
    payload: TeamTaskLeaderUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    task = _load_task_or_404(db, task_id)
    team = _get_team_or_404(db, task.team_id)
    _require_leader_or_admin(team, current_user)

    if payload.assignee_id is not None and not _membership_for(db, team.id, payload.assignee_id):
        raise HTTPException(status_code=400, detail="Assignee must be a member of this team")

    data = payload.model_dump(exclude_unset=True)
    if "due_at" in data:
        data["due_at"] = ensure_utc(data["due_at"])
    prev_status = task.status
    for k, v in data.items():
        setattr(task, k, v.strip() if isinstance(v, str) else v)

    if task.status == "COMPLETED" and prev_status != "COMPLETED":
        task.completed_at = task.completed_at or utcnow()
        task.reviewed_at = utcnow()
    elif task.status != "COMPLETED":
        task.completed_at = None
    if "review_notes" in data:
        task.reviewed_at = utcnow()

    db.commit()
    return _task_to_out(_load_task_or_404(db, task.id))


@router.patch("/team-tasks/{task_id}/progress", response_model=TeamTaskOut)
def member_update_task_progress(
    task_id: int,
    payload: TeamTaskMemberProgress,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    task = _load_task_or_404(db, task_id)
    team = _get_team_or_404(db, task.team_id)
    is_leader_or_admin = current_user.is_admin or _is_team_leader(team, current_user)
    if not is_leader_or_admin and task.assignee_id != current_user.id:
        raise HTTPException(
            status_code=403,
            detail="Members can only update progress on tasks assigned to them.",
        )
    if payload.status == "COMPLETED" and not is_leader_or_admin:
        raise HTTPException(
            status_code=403,
            detail="Submit your task as UNDER_REVIEW with completion notes for Team Leader review.",
        )

    task.status = payload.status
    if payload.completion_notes is not None:
        task.completion_notes = payload.completion_notes.strip()
    if payload.status == "COMPLETED":
        task.completed_at = utcnow()
        task.reviewed_at = utcnow()
    elif payload.status == "UNDER_REVIEW" and team.leader_id:
        db.add(
            Reminder(
                event_id=task.event_id,
                assignee_id=team.leader_id,
                created_by_id=current_user.id,
                title=f"Review task: {task.title}",
                message=f"{current_user.name} submitted this task for review."
                + (f" Notes: {task.completion_notes}" if task.completion_notes else ""),
                due_at=utcnow() + timedelta(hours=6),
                priority="high",
                status="pending",
                kind="nudge",
            )
        )
    db.commit()
    return _task_to_out(_load_task_or_404(db, task.id))


@router.delete("/team-tasks/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_team_task(
    task_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    task = _load_task_or_404(db, task_id)
    team = _get_team_or_404(db, task.team_id)
    _require_leader_or_admin(team, current_user)
    db.delete(task)
    db.commit()


# ---------------------------------------------------------------------------
# Phase 3: Member Performance & Blocker Reporting
# ---------------------------------------------------------------------------
@router.get("/teams/{team_id}/performance", response_model=list[MemberPerformanceRow])
def team_member_performance(
    team_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    team = _get_team_or_404(db, team_id)
    _require_leader_or_admin(team, current_user)
    tasks = list(db.scalars(select(TeamTask).where(TeamTask.team_id == team_id)).all())
    blockers = list(
        db.scalars(
            select(TeamBlocker)
            .options(selectinload(TeamBlocker.comments))
            .where(TeamBlocker.team_id == team_id)
        )
        .unique()
        .all()
    )
    return _compute_member_performance(db, team, tasks, blockers, utcnow())


def _load_blocker_or_404(db: Session, blocker_id: int) -> TeamBlocker:
    b = db.scalar(
        select(TeamBlocker)
        .options(
            joinedload(TeamBlocker.task),
            joinedload(TeamBlocker.reported_by),
            joinedload(TeamBlocker.resolved_by),
            selectinload(TeamBlocker.comments).joinedload(BlockerComment.author),
        )
        .where(TeamBlocker.id == blocker_id)
    )
    if not b:
        raise HTTPException(status_code=404, detail="Blocker not found")
    return b


@router.get("/teams/{team_id}/blockers", response_model=list[BlockerOut])
def list_blockers(
    team_id: int,
    blocker_status: str | None = Query(default=None, alias="status"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    team = _get_team_or_404(db, team_id)
    _require_member_or_admin(db, team, current_user)
    stmt = (
        select(TeamBlocker)
        .options(
            joinedload(TeamBlocker.task),
            joinedload(TeamBlocker.reported_by),
            joinedload(TeamBlocker.resolved_by),
            selectinload(TeamBlocker.comments).joinedload(BlockerComment.author),
        )
        .where(TeamBlocker.team_id == team_id)
        .order_by(TeamBlocker.reported_at.desc())
    )
    if blocker_status:
        stmt = stmt.where(TeamBlocker.status == blocker_status)
    rows = list(db.scalars(stmt).unique().all())
    return [_blocker_to_out(b) for b in rows]


@router.post("/teams/{team_id}/blockers", response_model=BlockerOut, status_code=status.HTTP_201_CREATED)
def report_blocker(
    team_id: int,
    payload: BlockerCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    team = _get_team_or_404(db, team_id)
    _require_member_or_admin(db, team, current_user)
    task = None
    if payload.task_id is not None:
        task = db.get(TeamTask, payload.task_id)
        if not task or task.team_id != team_id:
            raise HTTPException(status_code=404, detail="Related task not found in this team")
        task.status = "BLOCKED"

    b = TeamBlocker(
        team_id=team_id,
        task_id=payload.task_id,
        reported_by_id=current_user.id,
        title=payload.title.strip(),
        description=payload.description.strip(),
        severity=payload.severity,
        status="OPEN",
    )
    db.add(b)
    if team.leader_id and team.leader_id != current_user.id:
        db.add(
            Reminder(
                event_id=task.event_id if task else None,
                assignee_id=team.leader_id,
                created_by_id=current_user.id,
                title=f"Blocker reported [{b.severity}]: {b.title}",
                message=f"Reported by {current_user.name} in {team.name}.",
                due_at=utcnow() + timedelta(hours=2 if b.severity in {"HIGH", "CRITICAL"} else 8),
                priority=b.severity.lower(),
                status="pending",
                kind="nudge",
            )
        )
    db.commit()
    return _blocker_to_out(_load_blocker_or_404(db, b.id))


@router.patch("/blockers/{blocker_id}", response_model=BlockerOut)
def update_blocker(
    blocker_id: int,
    payload: BlockerUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    b = _load_blocker_or_404(db, blocker_id)
    team = _get_team_or_404(db, b.team_id)
    _require_leader_or_admin(team, current_user)

    if payload.severity is not None:
        b.severity = payload.severity
    if payload.resolution_notes is not None:
        b.resolution_notes = payload.resolution_notes.strip()
    if payload.status is not None:
        b.status = payload.status
        if payload.status == "RESOLVED":
            b.resolved_at = utcnow()
            b.resolved_by_id = current_user.id
        else:
            b.resolved_at = None
            b.resolved_by_id = None
    db.commit()
    return _blocker_to_out(_load_blocker_or_404(db, blocker_id))


@router.post("/blockers/{blocker_id}/comments", response_model=BlockerCommentOut, status_code=status.HTTP_201_CREATED)
def add_blocker_comment(
    blocker_id: int,
    payload: BlockerCommentCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    b = _load_blocker_or_404(db, blocker_id)
    team = _get_team_or_404(db, b.team_id)
    _require_member_or_admin(db, team, current_user)
    c = BlockerComment(
        blocker_id=blocker_id,
        author_id=current_user.id,
        content=payload.content.strip(),
    )
    db.add(c)
    db.commit()
    loaded = db.scalar(
        select(BlockerComment)
        .options(joinedload(BlockerComment.author))
        .where(BlockerComment.id == c.id)
    )
    return BlockerCommentOut(
        id=loaded.id,  # type: ignore[union-attr]
        blocker_id=loaded.blocker_id,  # type: ignore[union-attr]
        author=user_to_brief(loaded.author),  # type: ignore[arg-type, union-attr]
        content=loaded.content,  # type: ignore[union-attr]
        created_at=ensure_utc(loaded.created_at) or utcnow(),  # type: ignore[union-attr]
    )


# ---------------------------------------------------------------------------
# Phase 4: Team Announcements & Notifications
# ---------------------------------------------------------------------------
@router.get("/teams/{team_id}/announcements", response_model=list[AnnouncementOut])
def list_announcements(
    team_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    team = _get_team_or_404(db, team_id)
    _require_member_or_admin(db, team, current_user)
    rows = list(
        db.scalars(
            select(TeamAnnouncement)
            .options(joinedload(TeamAnnouncement.author), selectinload(TeamAnnouncement.reads))
            .where(TeamAnnouncement.team_id == team_id)
            .order_by(
                TeamAnnouncement.pinned.desc(),
                TeamAnnouncement.is_urgent.desc(),
                TeamAnnouncement.created_at.desc(),
            )
        )
        .unique()
        .all()
    )
    return [_announcement_to_out(a, current_user.id) for a in rows]


@router.post("/teams/{team_id}/announcements", response_model=AnnouncementOut, status_code=status.HTTP_201_CREATED)
def publish_announcement(
    team_id: int,
    payload: AnnouncementCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    team = _get_team_or_404(db, team_id)
    _require_leader_or_admin(team, current_user)

    ann = TeamAnnouncement(
        team_id=team_id,
        author_id=current_user.id,
        title=payload.title.strip(),
        content=payload.content.strip(),
        is_urgent=payload.is_urgent,
        pinned=payload.pinned,
    )
    db.add(ann)
    db.flush()
    db.add(AnnouncementRead(announcement_id=ann.id, user_id=current_user.id))

    # Notify every team member via in-app Reminder
    prefix = "URGENT Announcement" if ann.is_urgent else "Announcement"
    for m in team.members:
        if m.user_id != current_user.id:
            db.add(
                Reminder(
                    assignee_id=m.user_id,
                    created_by_id=current_user.id,
                    title=f"{prefix}: {ann.title}",
                    message=ann.content[:400],
                    due_at=utcnow() + timedelta(hours=1 if ann.is_urgent else 12),
                    priority="critical" if ann.is_urgent else "medium",
                    status="pending",
                    kind="nudge",
                )
            )
    db.commit()
    loaded = db.scalar(
        select(TeamAnnouncement)
        .options(joinedload(TeamAnnouncement.author), selectinload(TeamAnnouncement.reads))
        .where(TeamAnnouncement.id == ann.id)
    )
    return _announcement_to_out(loaded, current_user.id)  # type: ignore[arg-type]


@router.post("/announcements/{announcement_id}/read", response_model=AnnouncementOut)
def mark_announcement_read(
    announcement_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ann = db.scalar(
        select(TeamAnnouncement)
        .options(joinedload(TeamAnnouncement.author), selectinload(TeamAnnouncement.reads))
        .where(TeamAnnouncement.id == announcement_id)
    )
    if not ann:
        raise HTTPException(status_code=404, detail="Announcement not found")
    team = _get_team_or_404(db, ann.team_id)
    _require_member_or_admin(db, team, current_user)
    if not any(r.user_id == current_user.id for r in ann.reads):
        db.add(AnnouncementRead(announcement_id=announcement_id, user_id=current_user.id))
        db.commit()
        ann = db.scalar(
            select(TeamAnnouncement)
            .options(joinedload(TeamAnnouncement.author), selectinload(TeamAnnouncement.reads))
            .where(TeamAnnouncement.id == announcement_id)
        )
    return _announcement_to_out(ann, current_user.id)  # type: ignore[arg-type]


@router.delete("/announcements/{announcement_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_announcement(
    announcement_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ann = db.get(TeamAnnouncement, announcement_id)
    if not ann:
        raise HTTPException(status_code=404, detail="Announcement not found")
    team = _get_team_or_404(db, ann.team_id)
    _require_leader_or_admin(team, current_user)
    db.delete(ann)
    db.commit()


# ---------------------------------------------------------------------------
# Phase 5: Leadership Analytics, Weekly Summary & Admin Platform Analytics
# ---------------------------------------------------------------------------
@router.get("/teams/{team_id}/analytics", response_model=LeadershipAnalyticsOut)
def team_leadership_analytics(
    team_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    team = _get_team_or_404(db, team_id)
    _require_leader_or_admin(team, current_user)
    now = utcnow()
    week_ago = now - timedelta(days=7)
    two_weeks_ago = now - timedelta(days=14)

    tasks = list(db.scalars(select(TeamTask).where(TeamTask.team_id == team_id)).all())
    blockers = list(
        db.scalars(
            select(TeamBlocker)
            .options(selectinload(TeamBlocker.comments))
            .where(TeamBlocker.team_id == team_id)
        )
        .unique()
        .all()
    )
    announcements = list(
        db.scalars(select(TeamAnnouncement).where(TeamAnnouncement.team_id == team_id)).all()
    )
    member_ids = [m.user_id for m in team.members]
    recent_updates = (
        list(
            db.scalars(
                select(ProgressUpdate).where(
                    ProgressUpdate.author_id.in_(member_ids),
                    ProgressUpdate.created_at >= two_weeks_ago,
                )
            ).all()
        )
        if member_ids
        else []
    )
    perf = _compute_member_performance(db, team, tasks, blockers, now)

    # 1. Task distribution balance (20%)
    workloads = [r.current_workload for r in perf]
    if len(workloads) <= 1 or sum(workloads) == 0:
        dist_score = 100.0 if sum(workloads) > 0 or len(workloads) <= 1 else 75.0
        dist_note = (
            "Single-member team or no pending tasks; distribution defaults neutrally."
            if len(workloads) <= 1 or sum(workloads) == 0
            else "Balanced workload."
        )
    else:
        mean_w = sum(workloads) / len(workloads)
        variance = sum((w - mean_w) ** 2 for w in workloads) / len(workloads)
        cv = math.sqrt(variance) / mean_w if mean_w > 0 else 0.0
        dist_score = round(max(0.0, min(100.0, (1.0 - min(cv, 1.0)) * 100.0)), 1)
        dist_note = f"Workload spread across {len(workloads)} members (CV={cv:.2f}; lower means fairer balance)."

    # 2. Team progress (25%)
    completion_rate = (
        round((sum(STATUS_PROGRESS_WEIGHTS.get(t.status, 0.0) for t in tasks) / len(tasks)) * 100.0, 1)
        if tasks
        else 0.0
    )
    prog_note = (
        f"Weighted completion across {len(tasks)} task(s) (COMPLETED=100%, UNDER_REVIEW=80%, IN_PROGRESS=45%, BLOCKED=15%)."
        if tasks
        else "No team tasks created yet."
    )

    # 3. Communication (20%)
    ann_14d = sum(1 for a in announcements if (ensure_utc(a.created_at) or now) >= two_weeks_ago)
    leader_comments_14d = sum(
        1
        for b in blockers
        for c in b.comments
        if c.author_id == team.leader_id and (ensure_utc(c.created_at) or now) >= two_weeks_ago
    )
    updates_14d = len(recent_updates)
    comm_raw = min(1.0, (ann_14d * 25 + leader_comments_14d * 20 + updates_14d * 10) / 100.0)
    comm_score = round(comm_raw * 100.0, 1)
    comm_note = f"14d activity: {ann_14d} announcement(s), {leader_comments_14d} leader blocker comment(s), {updates_14d} team pulse update(s)."

    # 4. Blocker resolution (20%)
    resolved = [b for b in blockers if b.status == "RESOLVED"]
    avg_res_hrs: float | None = None
    if resolved:
        durations = [
            max(0.0, ((ensure_utc(b.resolved_at) or now) - (ensure_utc(b.reported_at) or now)).total_seconds() / 3600.0)
            for b in resolved
            if b.resolved_at
        ]
        avg_res_hrs = round(sum(durations) / len(durations), 1) if durations else 0.0
    if not blockers:
        blocker_score = 100.0
        blocker_note = "No blockers reported — team flow is unobstructed."
    else:
        ratio = len(resolved) / len(blockers)
        speed_bonus = 1.0 if (avg_res_hrs is not None and avg_res_hrs <= 24) else (0.7 if avg_res_hrs is not None and avg_res_hrs <= 72 else 0.4)
        blocker_score = round((ratio * 0.75 + (ratio * speed_bonus) * 0.25) * 100.0, 1)
        blocker_note = f"{len(resolved)}/{len(blockers)} blocker(s) resolved" + (
            f" (avg {avg_res_hrs}h)." if avg_res_hrs is not None else "."
        )

    # 5. Deadline management (15%)
    dated_tasks = [t for t in tasks if t.due_at is not None]
    if not dated_tasks:
        deadline_score = 100.0 if tasks else 0.0
        deadline_note = "No tasks with deadlines set yet."
    else:
        on_track = 0
        for t in dated_tasks:
            due = ensure_utc(t.due_at) or now
            if t.status == "COMPLETED":
                comp = ensure_utc(t.completed_at) or now
                if comp <= due:
                    on_track += 1
            elif due >= now:
                on_track += 1
        deadline_score = round((on_track / len(dated_tasks)) * 100.0, 1)
        deadline_note = f"{on_track}/{len(dated_tasks)} deadlined task(s) completed on time or still on schedule."

    # Member participation
    active_ids = {u.author_id for u in recent_updates} | {
        t.assignee_id for t in tasks if t.status != "TODO" and t.assignee_id
    }
    participation_pct = (
        round((len(active_ids & set(member_ids)) / len(member_ids)) * 100.0, 1)
        if member_ids
        else 0.0
    )

    components = [
        LeadershipScoreComponent(
            name="Task Distribution",
            weight_pct=20,
            score=dist_score,
            weighted_points=round(dist_score * 0.20, 1),
            explanation=dist_note,
        ),
        LeadershipScoreComponent(
            name="Team Progress",
            weight_pct=25,
            score=completion_rate,
            weighted_points=round(completion_rate * 0.25, 1),
            explanation=prog_note,
        ),
        LeadershipScoreComponent(
            name="Communication",
            weight_pct=20,
            score=comm_score,
            weighted_points=round(comm_score * 0.20, 1),
            explanation=comm_note,
        ),
        LeadershipScoreComponent(
            name="Blocker Resolution",
            weight_pct=20,
            score=blocker_score,
            weighted_points=round(blocker_score * 0.20, 1),
            explanation=blocker_note,
        ),
        LeadershipScoreComponent(
            name="Deadline Management",
            weight_pct=15,
            score=deadline_score,
            weighted_points=round(deadline_score * 0.15, 1),
            explanation=deadline_note,
        ),
    ]
    total_score = round(sum(c.weighted_points for c in components), 1)

    # Weekly Summary
    comp_7d = sum(1 for t in tasks if t.completed_at and (ensure_utc(t.completed_at) or now) >= week_ago)
    created_7d = sum(1 for t in tasks if (ensure_utc(t.created_at) or now) >= week_ago)
    b_open_7d = sum(1 for b in blockers if (ensure_utc(b.reported_at) or now) >= week_ago)
    b_res_7d = sum(1 for b in blockers if b.resolved_at and (ensure_utc(b.resolved_at) or now) >= week_ago)
    ann_7d = sum(1 for a in announcements if (ensure_utc(a.created_at) or now) >= week_ago)
    upd_7d = sum(1 for u in recent_updates if (ensure_utc(u.created_at) or now) >= week_ago)
    overdue_risks = sum(
        1 for t in tasks if t.status != "COMPLETED" and t.due_at and (ensure_utc(t.due_at) or now) < now
    )

    period_label = f"{week_ago.strftime('%b %d')} – {now.strftime('%b %d, %Y')}"
    summary_text = (
        f"Weekly Progress Summary — {team.name} ({period_label})\n"
        f"- Overall team progress: {completion_rate}% ({sum(1 for t in tasks if t.status == 'COMPLETED')}/{len(tasks)} completed)\n"
        f"- Tasks completed (7d): {comp_7d} | Created (7d): {created_7d}\n"
        f"- Blockers opened (7d): {b_open_7d} | Resolved (7d): {b_res_7d}\n"
        f"- Announcements (7d): {ann_7d} | Team updates (7d): {upd_7d}\n"
        f"- Overdue risks: {overdue_risks}\n"
        f"- Member participation (14d): {participation_pct}%\n"
        f"- Leadership Score: {total_score}/100 (directional indicator)"
    )

    return LeadershipAnalyticsOut(
        team_id=team.id,
        team_name=team.name,
        task_distribution_balance=dist_score,
        completion_rate=completion_rate,
        deadline_adherence=deadline_score,
        avg_blocker_resolution_hours=avg_res_hrs,
        member_participation_pct=participation_pct,
        leadership_score=total_score,
        score_components=components,
        disclaimer=LEADERSHIP_DISCLAIMER,
        weekly_summary=WeeklySummaryOut(
            period_label=period_label,
            tasks_completed_7d=comp_7d,
            tasks_created_7d=created_7d,
            blockers_opened_7d=b_open_7d,
            blockers_resolved_7d=b_res_7d,
            announcements_7d=ann_7d,
            updates_7d=upd_7d,
            overdue_risks=overdue_risks,
            summary_text=summary_text,
        ),
        workload_series=[
            {
                "name": r.user.name.split()[0],
                "Workload": r.current_workload,
                "ComplexityDone": r.complexity_completed,
                "Completed": r.completed_tasks,
                "Pending": r.pending_tasks,
            }
            for r in perf
        ],
    )


@router.get("/leadership/admin/analytics", response_model=AdminPlatformAnalyticsOut)
def admin_platform_analytics(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _require_admin(current_user)
    teams = list(
        db.scalars(
            select(Team)
            .options(joinedload(Team.leader), selectinload(Team.members), selectinload(Team.transfers))
            .order_by(Team.created_at.desc())
        )
        .unique()
        .all()
    )
    all_users_cnt = len(list(db.scalars(select(User.id)).all()))
    all_tasks = list(db.scalars(select(TeamTask)).all())
    all_blockers = list(db.scalars(select(TeamBlocker).where(TeamBlocker.status != "RESOLVED")).all())
    all_transfers_cnt = len(list(db.scalars(select(LeadershipTransferLog.id)).all()))

    rows: list[AdminTeamOverviewRow] = []
    pct_sum = 0
    for t in teams:
        t_tasks = [tk for tk in all_tasks if tk.team_id == t.id]
        t_done = sum(1 for tk in t_tasks if tk.status == "COMPLETED")
        t_pct = (
            round((sum(STATUS_PROGRESS_WEIGHTS.get(tk.status, 0.0) for tk in t_tasks) / len(t_tasks)) * 100)
            if t_tasks
            else 0
        )
        pct_sum += t_pct
        t_open_b = sum(1 for b in all_blockers if b.team_id == t.id)
        rows.append(
            AdminTeamOverviewRow(
                team_id=t.id,
                name=t.name,
                leader=user_to_brief(t.leader),
                member_count=len(t.members),
                total_tasks=len(t_tasks),
                completed_tasks=t_done,
                progress_pct=t_pct,
                open_blockers=t_open_b,
                transfer_count=len(t.transfers),
                created_at=ensure_utc(t.created_at) or utcnow(),
            )
        )

    return AdminPlatformAnalyticsOut(
        total_teams=len(teams),
        total_users=all_users_cnt,
        total_tasks=len(all_tasks),
        completed_tasks=sum(1 for tk in all_tasks if tk.status == "COMPLETED"),
        avg_progress_pct=round(pct_sum / len(teams)) if teams else 0,
        total_open_blockers=len(all_blockers),
        total_leadership_transfers=all_transfers_cnt,
        teams=rows,
    )
