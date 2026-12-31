from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

EventType = Literal["hackathon", "competition", "paper"]
EventStatus = Literal["upcoming", "active", "submitted", "completed"]
CategoryType = Literal[
    "ppt",
    "codebase",
    "api",
    "design",
    "research",
    "demo",
    "blocker",
    "milestone",
    "general",
]
UpdateStatusTag = Literal["done", "in_progress", "review", "blocked"]
DeliverableStatus = Literal["todo", "in_progress", "done", "blocked"]
PriorityLevel = Literal["low", "medium", "high", "critical"]
ReminderStatus = Literal["pending", "acknowledged", "done", "snoozed"]
ReminderKind = Literal["reminder", "nudge", "smart_deadline", "smart_checkin"]


class UserBrief(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    email: str
    role_title: str
    avatar_color: str
    avatar_url: str = ""
    auth_provider: str = "email"
    google_connected: bool = False
    google_calendar_connected: bool = False
    github_connected: bool = False
    github_username: str = ""
    whatsapp_number: str = ""
    is_admin: bool = False
    bio: str = ""
    created_at: datetime | None = None


class OAuthProviderStatus(BaseModel):
    enabled: bool
    label: str


class OAuthProvidersOut(BaseModel):
    google: OAuthProviderStatus
    github: OAuthProviderStatus


class OAuthLinkStartOut(BaseModel):
    auth_url: str


class InviteCreate(BaseModel):
    event_id: int | None = None
    email: str = Field(default="", max_length=180)
    role_suggestion: str = Field(default="Builder", max_length=60)
    expires_days: int = Field(default=7, ge=1, le=30)


class InviteOut(BaseModel):
    id: int
    code: str
    invite_url: str
    event_id: int | None = None
    event_title: str | None = None
    email: str = ""
    role_suggestion: str
    created_by: UserBrief | None = None
    used_by: UserBrief | None = None
    expires_at: datetime
    created_at: datetime
    is_used: bool = False
    is_expired: bool = False


class GitHubContributorOut(BaseModel):
    login: str
    avatar_url: str = ""
    html_url: str = ""
    contributions: int = 0
    matched_user: UserBrief | None = None
    in_event: bool = False


class GitHubCommitOut(BaseModel):
    sha: str
    short_sha: str
    message: str
    author_name: str
    author_login: str = ""
    author_avatar: str = ""
    date: datetime | None = None
    html_url: str


class GitHubRepoSyncOut(BaseModel):
    owner: str
    repo: str
    repo_url: str
    authenticated: bool
    contributors: list[GitHubContributorOut] = Field(default_factory=list)
    commits: list[GitHubCommitOut] = Field(default_factory=list)
    error: str | None = None


class GitHubImportCommitRequest(BaseModel):
    sha: str
    message: str = Field(min_length=2, max_length=1500)
    html_url: str = Field(default="", max_length=400)
    author_name: str = Field(default="", max_length=120)


class RegisterRequest(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    email: str = Field(min_length=4, max_length=180)
    password: str = Field(min_length=6, max_length=128)
    role_title: str = Field(default="Team Member", max_length=100)
    avatar_color: str | None = Field(default=None, max_length=16)
    whatsapp_number: str = Field(default="", max_length=32)
    bio: str = Field(default="", max_length=240)
    invite_code: str | None = Field(default=None, max_length=64)


class LoginRequest(BaseModel):
    email: str = Field(min_length=4, max_length=180)
    password: str = Field(min_length=1, max_length=128)


class ProfileUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=100)
    role_title: str | None = Field(default=None, max_length=100)
    avatar_color: str | None = Field(default=None, max_length=16)
    avatar_url: str | None = Field(default=None, max_length=500)
    github_username: str | None = Field(default=None, max_length=100)
    whatsapp_number: str | None = Field(default=None, max_length=32)
    bio: str | None = Field(default=None, max_length=240)


class AvatarUploadRequest(BaseModel):
    # Base64 string or data:image/<type>;base64,... payload (max ~2 MB decoded)
    data: str = Field(min_length=16, max_length=3_200_000)


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserBrief


class EventMemberOut(BaseModel):
    id: int
    user: UserBrief
    event_role: str
    joined_at: datetime
    updates_count: int = 0
    deliverables_done: int = 0
    deliverables_total: int = 0
    praise_received: int = 0
    last_update_at: datetime | None = None


class EventMemberAdd(BaseModel):
    user_id: int
    event_role: str = Field(default="Builder", max_length=60)


class EventCreate(BaseModel):
    title: str = Field(min_length=2, max_length=160)
    event_type: EventType = "hackathon"
    organizer: str = Field(default="", max_length=140)
    description: str = Field(default="", max_length=2000)
    submission_deadline: datetime | None = None
    event_date: datetime | None = None
    venue: str = Field(default="", max_length=140)
    status: EventStatus = "active"
    stage: str = Field(default="Ideation", max_length=48)
    event_url: str = Field(default="", max_length=500)
    repo_url: str = Field(default="", max_length=400)
    deck_url: str = Field(default="", max_length=400)
    paper_url: str = Field(default="", max_length=400)
    leader_id: int | None = None
    member_ids: list[int] = Field(default_factory=list)
    add_starter_checklist: bool = True


class EventUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=160)
    event_type: EventType | None = None
    organizer: str | None = Field(default=None, max_length=140)
    description: str | None = Field(default=None, max_length=2000)
    submission_deadline: datetime | None = None
    event_date: datetime | None = None
    venue: str | None = None
    status: EventStatus | None = None
    stage: str | None = Field(default=None, max_length=48)
    event_url: str | None = Field(default=None, max_length=500)
    repo_url: str | None = Field(default=None, max_length=400)
    deck_url: str | None = Field(default=None, max_length=400)
    paper_url: str | None = Field(default=None, max_length=400)
    leader_id: int | None = None


class EventExtractRequest(BaseModel):
    url: str = Field(min_length=4, max_length=500)


class EventExtractOut(BaseModel):
    event_url: str
    title: str = ""
    event_type: EventType = "hackathon"
    organizer: str = ""
    description: str = ""
    venue: str = ""
    submission_deadline: str | None = None
    event_date: str | None = None
    status: EventStatus = "active"
    stage: str = "Ideation"
    repo_url: str = ""
    deck_url: str = ""
    paper_url: str = ""
    extracted_fields: list[str] = Field(default_factory=list)
    warning: str | None = None


class CategoryStat(BaseModel):
    category: str
    total: int
    done: int


class EventSummary(BaseModel):
    id: int
    title: str
    event_type: str
    organizer: str
    description: str
    submission_deadline: datetime | None = None
    event_date: datetime | None = None
    venue: str
    status: str
    stage: str
    event_url: str = ""
    repo_url: str
    deck_url: str
    paper_url: str
    owner_id: int | None = None
    leader_id: int | None = None
    leader: UserBrief | None = None
    created_at: datetime
    updated_at: datetime
    readiness_pct: int = 0
    deliverables_total: int = 0
    deliverables_done: int = 0
    updates_count: int = 0
    open_reminders_count: int = 0
    praise_count: int = 0
    last_update_at: datetime | None = None
    members: list[EventMemberOut] = Field(default_factory=list)
    category_breakdown: list[CategoryStat] = Field(default_factory=list)


class DeliverableCreate(BaseModel):
    title: str = Field(min_length=2, max_length=180)
    category: CategoryType = "general"
    owner_id: int | None = None
    status: DeliverableStatus = "todo"
    priority: PriorityLevel = "medium"
    due_at: datetime | None = None
    notes: str = Field(default="", max_length=1500)


class DeliverableUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=180)
    category: CategoryType | None = None
    owner_id: int | None = None
    status: DeliverableStatus | None = None
    priority: PriorityLevel | None = None
    due_at: datetime | None = None
    notes: str | None = Field(default=None, max_length=1500)
    post_update: bool = False


class DeliverableOut(BaseModel):
    id: int
    event_id: int
    event_title: str = ""
    title: str
    category: str
    owner: UserBrief | None = None
    status: str
    priority: str
    due_at: datetime | None = None
    completed_at: datetime | None = None
    notes: str
    sort_order: int
    created_at: datetime
    updated_at: datetime


class UpdateCreate(BaseModel):
    event_id: int
    category: CategoryType = "general"
    status_tag: UpdateStatusTag = "done"
    content: str = Field(min_length=2, max_length=2000)
    link_url: str = Field(default="", max_length=400)
    pinned: bool = False


class UpdatePatch(BaseModel):
    content: str | None = Field(default=None, min_length=2, max_length=2000)
    category: CategoryType | None = None
    status_tag: UpdateStatusTag | None = None
    link_url: str | None = Field(default=None, max_length=400)
    pinned: bool | None = None


class ReactionToggleRequest(BaseModel):
    emoji: str = Field(min_length=1, max_length=16)


class ReactionSummary(BaseModel):
    emoji: str
    count: int
    reacted_by_me: bool
    users: list[UserBrief]


class CommentCreate(BaseModel):
    content: str = Field(min_length=1, max_length=1000)


class CommentOut(BaseModel):
    id: int
    update_id: int
    author: UserBrief
    content: str
    created_at: datetime


class PraiseCreate(BaseModel):
    to_user_id: int
    event_id: int | None = None
    update_id: int | None = None
    badge: str = Field(default="Team Anchor", max_length=48)
    rating: int = Field(default=5, ge=1, le=5)
    message: str = Field(min_length=2, max_length=800)


class PraiseOut(BaseModel):
    id: int
    event_id: int | None = None
    event_title: str | None = None
    update_id: int | None = None
    from_user: UserBrief
    to_user: UserBrief
    badge: str
    rating: int = 5
    message: str
    created_at: datetime


class ProgressUpdateOut(BaseModel):
    id: int
    event_id: int
    event_title: str
    event_type: str
    author: UserBrief
    category: str
    status_tag: str
    content: str
    link_url: str
    pinned: bool
    created_at: datetime
    reactions: list[ReactionSummary] = Field(default_factory=list)
    comments: list[CommentOut] = Field(default_factory=list)
    praises: list[PraiseOut] = Field(default_factory=list)


class ReminderCreate(BaseModel):
    event_id: int | None = None
    deliverable_id: int | None = None
    assignee_id: int | None = None
    title: str = Field(min_length=2, max_length=180)
    message: str = Field(default="", max_length=1000)
    due_at: datetime
    priority: PriorityLevel = "medium"
    kind: ReminderKind = "reminder"


class ReminderPatch(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=180)
    message: str | None = Field(default=None, max_length=1000)
    due_at: datetime | None = None
    priority: PriorityLevel | None = None
    status: ReminderStatus | None = None
    snooze_minutes: int | None = Field(default=None, ge=15, le=10080)
    post_update: bool = False


class ReminderOut(BaseModel):
    id: int
    event_id: int | None = None
    event_title: str | None = None
    deliverable_id: int | None = None
    assignee: UserBrief | None = None
    created_by: UserBrief | None = None
    title: str
    message: str
    due_at: datetime
    priority: str
    status: str
    kind: str
    is_overdue: bool = False
    is_due_soon: bool = False
    snoozed_until: datetime | None = None
    completed_at: datetime | None = None
    created_at: datetime


class LeaderboardRow(BaseModel):
    user: UserBrief
    updates_count: int
    deliverables_done: int
    reactions_received: int
    praise_received: int
    praise_given: int
    avg_rating: float | None = None
    rating_count: int = 0
    total_stars: int = 0
    score: int
    last_active_at: datetime | None = None
    needs_checkin: bool = False


class DashboardOverview(BaseModel):
    active_events_count: int
    overall_readiness_pct: int
    updates_this_week: int
    total_updates: int
    open_reminders_count: int
    overdue_reminders_count: int
    praise_count: int
    upcoming_events: list[EventSummary]
    due_soon_deliverables: list[DeliverableOut]
    recent_updates: list[ProgressUpdateOut]
    recent_praises: list[PraiseOut]
    pending_reminders: list[ReminderOut]
    category_readiness: list[CategoryStat]
    leaderboard: list[LeaderboardRow]


class SmartReminderResult(BaseModel):
    created_count: int
    created_reminders: list[ReminderOut]


class DigestResponse(BaseModel):
    event_id: int | None = None
    title: str
    markdown: str
    plain_text: str


class AssistantMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=2000)


class AssistantChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=1500)
    history: list[AssistantMessage] = Field(default_factory=list)
    current_path: str | None = Field(default=None, max_length=200)


class AssistantSource(BaseModel):
    label: str
    path: str


class AssistantChatResponse(BaseModel):
    reply: str
    mode: Literal["llm", "workspace"]
    provider: str
    sources: list[AssistantSource] = Field(default_factory=list)


class AssistantStatusOut(BaseModel):
    mode: Literal["llm", "workspace"]
    provider: str
    label: str


MeetingStatus = Literal["scheduled", "completed", "cancelled"]


class MeetingCreate(BaseModel):
    event_id: int | None = None
    title: str = Field(min_length=2, max_length=180)
    agenda: str = Field(default="", max_length=2000)
    scheduled_at: datetime
    duration_minutes: int = Field(default=30, ge=15, le=480)
    meet_url: str = Field(default="", max_length=400)
    reminder_minutes_before: int = Field(default=15, ge=0, le=10080)
    attendee_ids: list[int] = Field(default_factory=list)
    auto_generate_meet: bool = False
    add_in_app_reminder: bool = True


class MeetingUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=180)
    agenda: str | None = Field(default=None, max_length=2000)
    scheduled_at: datetime | None = None
    duration_minutes: int | None = Field(default=None, ge=15, le=480)
    meet_url: str | None = Field(default=None, max_length=400)
    reminder_minutes_before: int | None = Field(default=None, ge=0, le=10080)
    attendee_ids: list[int] | None = None
    status: MeetingStatus | None = None


class MeetingOut(BaseModel):
    id: int
    event_id: int | None = None
    event_title: str | None = None
    created_by: UserBrief | None = None
    title: str
    agenda: str
    scheduled_at: datetime
    duration_minutes: int
    meet_url: str
    google_event_id: str = ""
    reminder_minutes_before: int
    reminder_sent_at: datetime | None = None
    status: str
    attendees: list[UserBrief] = Field(default_factory=list)
    is_upcoming: bool = True
    is_live: bool = False
    created_at: datetime


class MeetingsMetaOut(BaseModel):
    smtp_enabled: bool
    google_calendar_connected: bool
    google_oauth_enabled: bool


class MeetingReminderSendOut(BaseModel):
    sent_count: int
    failed_count: int = 0
    smtp_enabled: bool
    message: str


class MeetingDispatchResultOut(BaseModel):
    checked_count: int
    triggered_count: int
    emails_sent: int
    smtp_enabled: bool


# ---------------------------------------------------------------------------
# Team Leadership System Schemas
# ---------------------------------------------------------------------------
TeamRole = Literal["TEAM_LEADER", "TEAM_MEMBER"]
TaskPriority = Literal["LOW", "MEDIUM", "HIGH", "CRITICAL"]
TaskStatus = Literal["TODO", "IN_PROGRESS", "BLOCKED", "UNDER_REVIEW", "COMPLETED"]
BlockerSeverity = Literal["LOW", "MEDIUM", "HIGH", "CRITICAL"]
BlockerStatus = Literal["OPEN", "IN_REVIEW", "RESOLVED"]


class TeamCreate(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    description: str = Field(default="", max_length=1000)
    member_ids: list[int] = Field(default_factory=list)


class TeamUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=1000)


class TeamMemberAdd(BaseModel):
    user_id: int


class TeamMemberOut(BaseModel):
    id: int
    user: UserBrief
    role: TeamRole
    joined_at: datetime


class LeadershipTransferRequest(BaseModel):
    new_leader_id: int
    reason: str = Field(default="", max_length=600)


class LeadershipTransferLogOut(BaseModel):
    id: int
    team_id: int
    from_user: UserBrief | None = None
    to_user: UserBrief | None = None
    transferred_by: UserBrief | None = None
    reason: str
    is_admin_override: bool
    created_at: datetime


class TeamOut(BaseModel):
    id: int
    name: str
    description: str
    leader: UserBrief | None = None
    created_by: UserBrief | None = None
    my_role: str | None = None
    is_leader: bool = False
    is_member: bool = False
    member_count: int = 0
    open_tasks_count: int = 0
    open_blockers_count: int = 0
    unread_announcements_count: int = 0
    progress_pct: int = 0
    members: list[TeamMemberOut] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime


class TeamTaskCreate(BaseModel):
    title: str = Field(min_length=2, max_length=180)
    description: str = Field(default="", max_length=2000)
    event_id: int | None = None
    assignee_id: int | None = None
    priority: TaskPriority = "MEDIUM"
    complexity: int = Field(default=3, ge=1, le=5)
    due_at: datetime | None = None


class TeamTaskLeaderUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=180)
    description: str | None = Field(default=None, max_length=2000)
    event_id: int | None = None
    assignee_id: int | None = None
    priority: TaskPriority | None = None
    status: TaskStatus | None = None
    complexity: int | None = Field(default=None, ge=1, le=5)
    due_at: datetime | None = None
    completion_notes: str | None = Field(default=None, max_length=1500)
    review_notes: str | None = Field(default=None, max_length=1500)


class TeamTaskMemberProgress(BaseModel):
    status: TaskStatus
    completion_notes: str = Field(default="", max_length=1500)


class TeamTaskOut(BaseModel):
    id: int
    team_id: int
    event_id: int | None = None
    event_title: str | None = None
    title: str
    description: str
    assignee: UserBrief | None = None
    created_by: UserBrief | None = None
    priority: str
    status: str
    complexity: int
    due_at: datetime | None = None
    is_overdue: bool = False
    completion_notes: str
    review_notes: str
    open_blockers_count: int = 0
    completed_at: datetime | None = None
    reviewed_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class BlockerCreate(BaseModel):
    task_id: int | None = None
    title: str = Field(min_length=2, max_length=180)
    description: str = Field(default="", max_length=2000)
    severity: BlockerSeverity = "MEDIUM"


class BlockerUpdate(BaseModel):
    status: BlockerStatus | None = None
    severity: BlockerSeverity | None = None
    resolution_notes: str | None = Field(default=None, max_length=1500)


class BlockerCommentCreate(BaseModel):
    content: str = Field(min_length=1, max_length=1000)


class BlockerCommentOut(BaseModel):
    id: int
    blocker_id: int
    author: UserBrief
    content: str
    created_at: datetime


class BlockerOut(BaseModel):
    id: int
    team_id: int
    task_id: int | None = None
    task_title: str | None = None
    reported_by: UserBrief
    resolved_by: UserBrief | None = None
    title: str
    description: str
    severity: str
    status: str
    resolution_notes: str
    reported_at: datetime
    resolved_at: datetime | None = None
    comments: list[BlockerCommentOut] = Field(default_factory=list)


class AnnouncementCreate(BaseModel):
    title: str = Field(min_length=2, max_length=180)
    content: str = Field(min_length=2, max_length=3000)
    is_urgent: bool = False
    pinned: bool = False


class AnnouncementOut(BaseModel):
    id: int
    team_id: int
    author: UserBrief | None = None
    title: str
    content: str
    is_urgent: bool
    pinned: bool
    is_read: bool = False
    read_count: int = 0
    created_at: datetime


class MemberPerformanceRow(BaseModel):
    user: UserBrief
    role: str
    assigned_tasks: int
    completed_tasks: int
    pending_tasks: int
    overdue_tasks: int
    under_review_tasks: int
    complexity_completed: int
    current_workload: float
    reported_blockers: int
    open_blockers: int
    collaboration_signals: int


class StatusCount(BaseModel):
    status: str
    count: int


class LeaderDashboardOut(BaseModel):
    team: TeamOut
    total_members: int
    total_tasks: int
    completed_tasks: int
    pending_tasks: int
    overdue_tasks: int
    under_review_tasks: int
    progress_pct: int
    members_with_blockers: list[UserBrief] = Field(default_factory=list)
    status_breakdown: list[StatusCount] = Field(default_factory=list)
    priority_breakdown: list[StatusCount] = Field(default_factory=list)
    member_performance: list[MemberPerformanceRow] = Field(default_factory=list)
    open_blockers: list[BlockerOut] = Field(default_factory=list)


class LeadershipScoreComponent(BaseModel):
    name: str
    weight_pct: int
    score: float
    weighted_points: float
    explanation: str


class WeeklySummaryOut(BaseModel):
    period_label: str
    tasks_completed_7d: int
    tasks_created_7d: int
    blockers_opened_7d: int
    blockers_resolved_7d: int
    announcements_7d: int
    updates_7d: int
    overdue_risks: int
    summary_text: str


class LeadershipAnalyticsOut(BaseModel):
    team_id: int
    team_name: str
    task_distribution_balance: float
    completion_rate: float
    deadline_adherence: float
    avg_blocker_resolution_hours: float | None = None
    member_participation_pct: float
    leadership_score: float
    score_components: list[LeadershipScoreComponent] = Field(default_factory=list)
    disclaimer: str
    weekly_summary: WeeklySummaryOut
    workload_series: list[dict] = Field(default_factory=list)


class AdminTeamOverviewRow(BaseModel):
    team_id: int
    name: str
    leader: UserBrief | None = None
    member_count: int
    total_tasks: int
    completed_tasks: int
    progress_pct: int
    open_blockers: int
    transfer_count: int
    created_at: datetime


class AdminPlatformAnalyticsOut(BaseModel):
    total_teams: int
    total_users: int
    total_tasks: int
    completed_tasks: int
    avg_progress_pct: int
    total_open_blockers: int
    total_leadership_transfers: int
    teams: list[AdminTeamOverviewRow] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# Team Break Mini-Games Schemas
# ---------------------------------------------------------------------------
GameKey = Literal[
    "reaction",
    "memory",
    "trivia",
    "scramble",
    "snake",
    "g2048",
    "flappy",
    "breakout",
]


class GameScoreCreate(BaseModel):
    game_key: GameKey
    score: int = Field(ge=0, le=500000)
    detail: str = Field(default="", max_length=120)


class GameScoreEntry(BaseModel):
    id: int
    game_key: GameKey
    user: UserBrief
    score: int
    detail: str
    created_at: datetime


class GameLeaderboardOut(BaseModel):
    game_key: GameKey
    lower_is_better: bool = False
    unit: str
    entries: list[GameScoreEntry] = Field(default_factory=list)


class GamesOverviewOut(BaseModel):
    leaderboards: list[GameLeaderboardOut] = Field(default_factory=list)
    recent_plays: list[GameScoreEntry] = Field(default_factory=list)
