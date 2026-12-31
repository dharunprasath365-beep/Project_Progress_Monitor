from __future__ import annotations

import json
import re
from datetime import datetime, timedelta
from typing import Any

import httpx
from fastapi import APIRouter, Depends
from sqlalchemy import or_, select
from sqlalchemy.orm import Session, joinedload

from app.auth import get_current_user
from app.config import get_settings
from app.database import ensure_utc, get_db, utcnow
from app.security import check_rate_limit
from app.models import Deliverable, Event, Praise, ProgressUpdate, Reminder, User
from app.schemas import (
    AssistantChatRequest,
    AssistantChatResponse,
    AssistantSource,
    AssistantStatusOut,
)
from app.services import (
    build_event_summary,
    compute_leaderboard,
    get_accessible_event_ids,
    reminder_to_out,
)

router = APIRouter(prefix="/api/assistant", tags=["assistant"])

APP_GUIDE_SNIPPETS: list[tuple[tuple[str, ...], str, str, list[tuple[str, str]]]] = [
    (
        ("invite", "add teammate", "add member", "join", "share link", "gmail"),
        "To invite teammates directly:\n"
        "1. Open **Team & Connect** from the sidebar.\n"
        "2. Under **Invite Teammates Directly**, optionally enter their email, pick an event to auto-join, set a role, and click **Create Link**.\n"
        "3. Click **Copy** to share the link, or **Send via Gmail** to open a pre-filled invite email.\n"
        "Teammates can sign up using email, **Google**, or **GitHub** and are automatically added to the selected track.",
        "Team & Connect",
        [("Team & Connect", "/team")],
    ),
    (
        ("google", "github", "oauth", "connect account", "link account", "repo sync", "commit", "contributor"),
        "You can connect **Google** and **GitHub** in two places:\n"
        "- On the sign-in page via **Continue with Google** or **Continue with GitHub**.\n"
        "- After signing in, go to **Team & Connect** → **Connected Accounts** to link or disconnect them.\n\n"
        "For repository collaboration:\n"
        "- Add a GitHub repo URL to any event (**Edit**), then open its **GitHub Sync** tab to pull contributors (match/add teammates) and post recent commits straight to the Progress Feed.\n"
        "- Set your GitHub handle on **My Profile** so your commits match automatically.",
        "Integrations",
        [("Team & Connect", "/team"), ("My Profile", "/profile")],
    ),
    (
        ("calendar", "google calendar", "schedule", "export deadline", "meet", "google meet", "meeting"),
        "Open **Meetings** from the sidebar to schedule team meetings with **Google Meet** links:\n"
        "- Connect **Google Calendar** once to auto-generate real Google Meet links.\n"
        "- Or click **Instant Meet** (`meet.google.com/new`) and paste the link.\n"
        "- Set how many minutes before the meeting to send reminder emails (automatic via SMTP when configured on Render, or 1-click via **Gmail** / **WhatsApp**).",
        "Meetings",
        [("Meetings", "/meetings"), ("Reminders", "/reminders")],
    ),
    (
        ("dark", "light", "theme", "mode", "color"),
        "Use the **Dark Mode / Light Mode** toggle at the bottom of the left sidebar (or the sun/moon icon in the mobile top bar and sign-in screen). Your preference is saved automatically in your browser.",
        "Theme",
        [("Overview", "/")],
    ),
    (
        ("profile", "avatar", "bio", "change name", "edit name", "role"),
        "Open **My Profile** from the sidebar (or click your name card at the bottom of the sidebar). You can update your **Display Name**, **Role / Title**, **Short Bio**, **GitHub Username**, custom **Avatar Image URL**, or pick from 8 **Avatar Colors**.",
        "My Profile",
        [("My Profile", "/profile")],
    ),
    (
        ("digest", "whatsapp", "discord", "slack", "standup", "export", "report"),
        "Click **Share Digest** in the sidebar (or **Digest** inside any event) to generate a formatted progress & reminder summary. Switch between **Discord / Slack (Markdown)** and **WhatsApp / Plain Text**, then click **Copy Digest**.",
        "Share Digest",
        [("Overview", "/"), ("Events & Tracks", "/events")],
    ),
    (
        ("smart check", "auto reminder", "nudge", "snooze"),
        "On **Reminders** (or from **Overview**), click **Run Smart Check** to automatically detect:\n"
        "- Deliverables that are overdue or due within 48 hours.\n"
        "- Active-event teammates who haven't posted a progress update in 24+ hours.\n\n"
        "You can also **Nudge** any teammate from a deliverable row or team card, and snooze reminders by **+2h** or **+1d**.",
        "Smart Reminders",
        [("Reminders", "/reminders")],
    ),
    (
        ("praise", "kudos", "badge", "leaderboard", "points", "score", "reaction", "emoji"),
        "Click **React** on any progress update to toggle emojis (`🔥`, `🎉`, `👏`, `🚀`, `💯`, `❤️`), or click **Praise** to award a badge (`PPT Wizard`, `Ship Fast`, `Bug Slayer`, `Research Star`, `Design Ace`, `Clutch Move`, `Team Anchor`).\n\n"
        "Leaderboard scoring: Update **×10**, Deliverable done **×18**, Reaction received **×3**, Praise received **×12**, Praise given **×4**.",
        "Praise & Leaderboard",
        [("Praise & Board", "/praise"), ("Progress Feed", "/feed")],
    ),
]


def _extract_event_id_from_path(current_path: str | None) -> int | None:
    if not current_path:
        return None
    m = re.search(r"/events/(\d+)", current_path)
    return int(m.group(1)) if m else None


def _human_delta(dt: datetime | None, now: datetime) -> str:
    if not dt:
        return "no deadline"
    aware = ensure_utc(dt) or now
    diff_sec = (aware - now).total_seconds()
    abs_hrs = abs(diff_sec) / 3600
    if abs_hrs < 1:
        mins = max(1, int(abs(diff_sec) // 60))
        return f"{mins}m left" if diff_sec >= 0 else f"{mins}m overdue"
    if abs_hrs < 48:
        hrs = int(abs_hrs)
        return f"{hrs}h left" if diff_sec >= 0 else f"{hrs}h overdue"
    days = int(abs_hrs // 24)
    return f"{days}d left" if diff_sec >= 0 else f"{days}d overdue"


def build_workspace_snapshot(
    db: Session,
    current_user: User,
    current_path: str | None = None,
) -> dict[str, Any]:
    now = utcnow()
    focused_event_id = _extract_event_id_from_path(current_path)
    allowed_ids = None if current_user.is_admin else get_accessible_event_ids(db, current_user)
    if allowed_ids is not None and focused_event_id not in allowed_ids:
        focused_event_id = None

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
        deliverables = (
            list(
                db.scalars(
                    select(Deliverable)
                    .options(joinedload(Deliverable.event), joinedload(Deliverable.owner))
                    .where(Deliverable.event_id.in_(allowed_ids))
                    .order_by(Deliverable.due_at.asc(), Deliverable.id.asc())
                ).all()
            )
            if allowed_ids
            else []
        )
        updates = (
            list(
                db.scalars(
                    select(ProgressUpdate)
                    .options(
                        joinedload(ProgressUpdate.event),
                        joinedload(ProgressUpdate.author),
                        joinedload(ProgressUpdate.reactions),
                        joinedload(ProgressUpdate.comments),
                    )
                    .where(ProgressUpdate.event_id.in_(allowed_ids))
                    .order_by(ProgressUpdate.created_at.desc())
                    .limit(20)
                )
                .unique()
                .all()
            )
            if allowed_ids
            else []
        )
        personal_rem = (Reminder.event_id.is_(None)) & (
            (Reminder.assignee_id == current_user.id) | (Reminder.created_by_id == current_user.id)
        )
        rem_cond = or_(Reminder.event_id.in_(allowed_ids), personal_rem) if allowed_ids else personal_rem
        reminders = list(
            db.scalars(
                select(Reminder)
                .options(joinedload(Reminder.event), joinedload(Reminder.assignee))
                .where(rem_cond)
                .order_by(Reminder.due_at.asc())
            ).all()
        )
        personal_praise = (Praise.event_id.is_(None)) & (
            (Praise.from_user_id == current_user.id) | (Praise.to_user_id == current_user.id)
        )
        praise_cond = or_(Praise.event_id.in_(allowed_ids), personal_praise) if allowed_ids else personal_praise
        praises = list(
            db.scalars(
                select(Praise)
                .options(
                    joinedload(Praise.event),
                    joinedload(Praise.from_user),
                    joinedload(Praise.to_user),
                )
                .where(praise_cond)
                .order_by(Praise.created_at.desc())
                .limit(12)
            ).all()
        )
    else:
        events = list(db.scalars(select(Event).order_by(Event.submission_deadline.asc())).all())
        deliverables = list(
            db.scalars(
                select(Deliverable)
                .options(joinedload(Deliverable.event), joinedload(Deliverable.owner))
                .order_by(Deliverable.due_at.asc(), Deliverable.id.asc())
            ).all()
        )
        updates = list(
            db.scalars(
                select(ProgressUpdate)
                .options(
                    joinedload(ProgressUpdate.event),
                    joinedload(ProgressUpdate.author),
                    joinedload(ProgressUpdate.reactions),
                    joinedload(ProgressUpdate.comments),
                )
                .order_by(ProgressUpdate.created_at.desc())
                .limit(20)
            )
            .unique()
            .all()
        )
        reminders = list(
            db.scalars(
                select(Reminder)
                .options(joinedload(Reminder.event), joinedload(Reminder.assignee))
                .order_by(Reminder.due_at.asc())
            ).all()
        )
        praises = list(
            db.scalars(
                select(Praise)
                .options(
                    joinedload(Praise.event),
                    joinedload(Praise.from_user),
                    joinedload(Praise.to_user),
                )
                .order_by(Praise.created_at.desc())
                .limit(12)
            ).all()
        )
    event_summaries = [build_event_summary(db, ev) for ev in events]
    board = compute_leaderboard(db, current_user)

    reminder_outs = [reminder_to_out(r, now) for r in reminders]
    open_reminders = [r for r in reminder_outs if r.status != "done"]

    return {
        "now": now,
        "current_user": {
            "id": current_user.id,
            "name": current_user.name,
            "role_title": current_user.role_title,
            "github_username": current_user.github_username or "",
            "google_connected": bool(current_user.google_id),
            "github_connected": bool(current_user.github_id),
        },
        "current_path": current_path or "/",
        "focused_event_id": focused_event_id,
        "events": event_summaries,
        "deliverables": deliverables,
        "updates": updates,
        "reminders": reminder_outs,
        "open_reminders": open_reminders,
        "praises": praises,
        "leaderboard": board,
    }


def _snapshot_for_llm(snap: dict[str, Any]) -> str:
    now: datetime = snap["now"]
    payload = {
        "current_time_utc": now.isoformat(),
        "current_user": snap["current_user"],
        "current_page": snap["current_path"],
        "events": [
            {
                "id": e.id,
                "title": e.title,
                "type": e.event_type,
                "status": e.status,
                "stage": e.stage,
                "readiness_pct": e.readiness_pct,
                "done": e.deliverables_done,
                "total": e.deliverables_total,
                "deadline": e.submission_deadline.isoformat() if e.submission_deadline else None,
                "countdown": _human_delta(e.submission_deadline, now),
                "members": [m.user.name for m in e.members],
                "repo_url": e.repo_url,
            }
            for e in snap["events"]
        ],
        "deliverables": [
            {
                "event": d.event.title if d.event else "",
                "title": d.title,
                "category": d.category,
                "status": d.status,
                "priority": d.priority,
                "owner": d.owner.name if d.owner else "Unassigned",
                "due": d.due_at.isoformat() if d.due_at else None,
            }
            for d in snap["deliverables"][:40]
        ],
        "recent_updates": [
            {
                "event": u.event.title if u.event else "",
                "author": u.author.name if u.author else "",
                "category": u.category,
                "status_tag": u.status_tag,
                "content": u.content[:240],
                "reactions": len(u.reactions),
                "comments": len(u.comments),
                "pinned": u.pinned,
                "created_at": ensure_utc(u.created_at).isoformat() if u.created_at else None,
            }
            for u in snap["updates"]
        ],
        "open_reminders": [
            {
                "title": r.title,
                "event": r.event_title or "General",
                "assignee": r.assignee.name if r.assignee else "Team",
                "priority": r.priority,
                "status": r.status,
                "overdue": r.is_overdue,
                "due": r.due_at.isoformat(),
            }
            for r in snap["open_reminders"][:25]
        ],
        "recent_praises": [
            {
                "from": p.from_user.name if p.from_user else "",
                "to": p.to_user.name if p.to_user else "",
                "badge": p.badge,
                "message": p.message[:160],
                "event": p.event.title if p.event else "",
            }
            for p in snap["praises"]
        ],
        "team_leaderboard": [
            {
                "name": row.user.name,
                "role": row.user.role_title,
                "github": row.user.github_username,
                "score": row.score,
                "updates": row.updates_count,
                "deliverables_done": row.deliverables_done,
                "kudos_received": row.praise_received,
                "needs_checkin": row.needs_checkin,
            }
            for row in snap["leaderboard"]
        ],
    }
    return json.dumps(payload, ensure_ascii=False)


def _system_prompt(snap: dict[str, Any]) -> str:
    guide = (
        "Website features users can ask about:\n"
        "- Events & Tracks (/events): manage hackathons, competitions, paper presentations, checklists, GitHub Sync tab, Google Calendar deadline link.\n"
        "- Progress Feed (/feed): frequent updates (PPT Ready, Codebase Ready, API Tested, etc.), emoji reactions, threaded replies, Praise badges.\n"
        "- Reminders (/reminders): Smart Check (auto-detects due-within-48h deliverables & 24h+ silent teammates), snooze +2h/+1d, teammate nudges, Google Calendar button.\n"
        "- Praise & Board (/praise): leaderboard scoring (Update ×10, Done ×18, Reaction ×3, Praise received ×12, Praise given ×4) and shoutouts wall.\n"
        "- Team & Connect (/team): Google & GitHub account linking, shareable invite links, Send via Gmail shortcut, Team Directory.\n"
        "- My Profile (/profile): edit display name, role, bio, GitHub handle, avatar image URL or color.\n"
        "- Share Digest (sidebar button): copy Markdown or WhatsApp plain-text progress summary.\n"
        "- Theme toggle (sidebar bottom): switch Dark Mode / Light Mode.\n"
    )
    return (
        "You are HackPulse Assistant, a concise, helpful project assistant embedded inside HackPulse.\n"
        "Answer questions accurately using ONLY the live workspace JSON below and the website feature guide.\n"
        "Never fabricate events, tasks, members, or numbers. If the workspace is empty for what was asked, say so clearly and suggest the next step in the app.\n"
        "Keep answers concise, scannable (short bullet points, bold key items), and actionable.\n\n"
        f"{guide}\nLIVE_WORKSPACE_JSON:\n{_snapshot_for_llm(snap)}"
    )


def _infer_sources(question: str, snap: dict[str, Any]) -> list[AssistantSource]:
    q = question.lower()
    sources: list[AssistantSource] = []
    seen: set[str] = set()

    def add(label: str, path: str) -> None:
        if path not in seen:
            seen.add(path)
            sources.append(AssistantSource(label=label, path=path))

    if snap.get("focused_event_id") and any(w in q for w in ("this", "here", "current")):
        add("Current Event", f"/events/{snap['focused_event_id']}")
    if any(w in q for w in ("event", "hackathon", "competition", "paper", "deadline", "due", "readiness", "checklist", "ppt", "deliverable", "task")):
        add("Events & Tracks", "/events")
    if any(w in q for w in ("reminder", "overdue", "nudge", "snooze", "calendar")):
        add("Reminders", "/reminders")
    if any(w in q for w in ("update", "feed", "post", "blocker", "latest", "recent", "commit", "api", "codebase")):
        add("Progress Feed", "/feed")
    if any(w in q for w in ("praise", "kudos", "leaderboard", "score", "rank", "point")):
        add("Praise & Board", "/praise")
    if any(w in q for w in ("invite", "google", "github", "team", "member", "gmail", "connect")):
        add("Team & Connect", "/team")
    if any(w in q for w in ("profile", "avatar", "bio", "name", "role")):
        add("My Profile", "/profile")
    if not sources:
        add("Overview", "/")
    return sources[:3]


def _try_llm_answer(
    question: str,
    history: list[dict[str, str]],
    snap: dict[str, Any],
) -> tuple[str, str] | None:
    settings = get_settings()
    provider = settings.assistant_provider
    if provider == "builtin":
        return None

    sys_prompt = _system_prompt(snap)
    clean_history = history[-8:]

    try:
        with httpx.Client(timeout=20.0) as client:
            if provider == "gemini":
                contents = []
                for msg in clean_history:
                    role = "model" if msg["role"] == "assistant" else "user"
                    contents.append({"role": role, "parts": [{"text": msg["content"][:1500]}]})
                contents.append({"role": "user", "parts": [{"text": question}]})
                url = (
                    f"https://generativelanguage.googleapis.com/v1beta/models/"
                    f"{settings.gemini_model}:generateContent"
                )
                res = client.post(
                    url,
                    params={"key": settings.gemini_api_key.strip()},
                    json={
                        "system_instruction": {"parts": [{"text": sys_prompt}]},
                        "contents": contents,
                        "generationConfig": {"temperature": 0.3, "maxOutputTokens": 600},
                    },
                )
                res.raise_for_status()
                data = res.json()
                parts = data["candidates"][0]["content"]["parts"]
                text = "".join(p.get("text", "") for p in parts).strip()
                if text:
                    return text, "gemini"

            elif provider == "openai":
                messages = [{"role": "system", "content": sys_prompt}]
                for msg in clean_history:
                    messages.append({"role": msg["role"], "content": msg["content"][:1500]})
                messages.append({"role": "user", "content": question})
                base = settings.openai_base_url.strip().rstrip("/")
                res = client.post(
                    f"{base}/chat/completions",
                    headers={"Authorization": f"Bearer {settings.openai_api_key.strip()}"},
                    json={
                        "model": settings.openai_model,
                        "messages": messages,
                        "temperature": 0.3,
                        "max_tokens": 600,
                    },
                )
                res.raise_for_status()
                data = res.json()
                text = (data["choices"][0]["message"]["content"] or "").strip()
                if text:
                    return text, "openai"
    except (httpx.HTTPError, KeyError, IndexError, ValueError):
        return None
    return None


def _answer_from_workspace(question: str, snap: dict[str, Any]) -> tuple[str, list[AssistantSource]]:
    q = question.strip().lower()
    now: datetime = snap["now"]
    events = snap["events"]
    deliverables = snap["deliverables"]
    updates = snap["updates"]
    open_reminders = snap["open_reminders"]
    praises = snap["praises"]
    board = snap["leaderboard"]
    me = snap["current_user"]

    # 1. Website "how to" questions
    is_howto = any(p in q for p in ("how ", "how do", "how to", "where ", "where can", "can i ", "enable ", "switch "))
    if is_howto:
        best_score = 0
        best_match = None
        for keywords, text, _label, links in APP_GUIDE_SNIPPETS:
            score = sum(1 for kw in keywords if kw in q)
            if score > best_score:
                best_score = score
                best_match = (text, [AssistantSource(label=lbl, path=p) for lbl, p in links])
        if best_match and best_score > 0:
            return best_match

    # 2. Match a specific event (from question text OR current route /events/{id})
    matched_event = None
    for ev in events:
        if ev.title.lower() in q or any(
            len(tok) >= 4 and tok in ev.title.lower() for tok in re.findall(r"[a-z0-9]+", q)
        ):
            if any(w in q for w in ("about", "status", "ready", "left", "deliverable", "task", "update", "this", "here")) or ev.title.lower() in q:
                matched_event = ev
                break
    if not matched_event and snap["focused_event_id"] and any(
        w in q for w in ("this", "here", "current", "event", "track")
    ):
        matched_event = next((e for e in events if e.id == snap["focused_event_id"]), None)

    if matched_event and any(
        w in q for w in ("summary", "status", "ready", "left", "deliverable", "task", "this", "here", "deadline")
    ):
        ev_delivs = [d for d in deliverables if d.event_id == matched_event.id]
        pending = [d for d in ev_delivs if d.status != "done"]
        lines = [
            f"**{matched_event.title}** ({matched_event.event_type}, stage: **{matched_event.stage}**)",
            f"- Readiness: **{matched_event.readiness_pct}%** ({matched_event.deliverables_done}/{matched_event.deliverables_total} deliverables done)",
            f"- Deadline: **{_human_delta(matched_event.submission_deadline, now)}**",
            f"- Activity: **{matched_event.updates_count}** updates · **{matched_event.open_reminders_count}** open reminders · **{matched_event.praise_count}** praises",
        ]
        if pending:
            lines.append("\n**Remaining deliverables:**")
            for d in pending[:6]:
                owner = d.owner.name if d.owner else "Unassigned"
                lines.append(f"- [{d.category.upper()}] {d.title} ({d.status}, {owner})")
        else:
            lines.append("\nAll deliverables for this track are marked done!")
        return "\n".join(lines), [AssistantSource(label=matched_event.title, path=f"/events/{matched_event.id}")]

    # 3. Reminders / overdue / nudges
    if any(w in q for w in ("reminder", "overdue", "nudge", "snooze", "forgot", "pending alert")):
        if not open_reminders:
            return (
                "You have **0 open reminders** — everything is clear right now!\n\n"
                "Tip: open **Reminders** and click **Run Smart Check** to scan for upcoming deadlines or silent teammates.",
                [AssistantSource(label="Reminders", path="/reminders")],
            )
        target = (
            [r for r in open_reminders if r.is_overdue]
            if "overdue" in q
            else (
                [r for r in open_reminders if r.assignee and r.assignee.id == me["id"]]
                if any(p in q for p in ("my ", "assigned to me", "for me"))
                else open_reminders
            )
        )
        if not target:
            return (
                "No matching reminders found right now! You currently have "
                f"**{len(open_reminders)}** total open reminder(s).",
                [AssistantSource(label="Reminders", path="/reminders")],
            )
        overdue_cnt = sum(1 for r in open_reminders if r.is_overdue)
        lines = [
            f"You have **{len(open_reminders)} open reminder(s)** ({overdue_cnt} overdue):"
        ]
        for r in target[:8]:
            who = f"@{r.assignee.name}" if r.assignee else "Team"
            flag = " — **OVERDUE**" if r.is_overdue else ""
            lines.append(f"- **{r.title}** ({who}, {_human_delta(r.due_at, now)}){flag}")
        return "\n".join(lines), [AssistantSource(label="Reminders", path="/reminders")]

    # 4. Deadlines / upcoming events / countdown
    if any(w in q for w in ("deadline", "due", "upcoming", "schedule", "hackathon", "competition", "paper", "track", "event")):
        if not events:
            return (
                "No events or tracks have been created yet.\n\n"
                "Click **New Track** on Overview or **Events & Tracks** to add your first hackathon, competition, or paper presentation!",
                [AssistantSource(label="Events & Tracks", path="/events")],
            )
        lines = [f"Here are your **{len(events)} tracked event(s)** (nearest deadline first):"]
        for ev in events[:8]:
            lines.append(
                f"- **{ev.title}** ({ev.event_type}) — **{ev.readiness_pct}% ready** ({ev.deliverables_done}/{ev.deliverables_total} done), deadline: **{_human_delta(ev.submission_deadline, now)}**"
            )
        return "\n".join(lines), [AssistantSource(label="Events & Tracks", path="/events")]

    # 5. Category / deliverable checks (PPT, codebase, API, blocked, assigned to me)
    cat_keywords = {
        "ppt": ("ppt", "slide", "deck", "presentation"),
        "codebase": ("code", "codebase", "repo", "branch", "build"),
        "api": ("api", "endpoint", "test", "backend", "postman"),
        "design": ("ui", "design", "figma", "layout"),
        "research": ("research", "paper draft", "citation", "literature", "abstract"),
        "demo": ("demo", "rehearsal", "video", "pitch"),
        "blocker": ("blocker", "blocked", "stuck", "help"),
    }
    matched_cats = [cat for cat, kws in cat_keywords.items() if any(kw in q for kw in kws)]
    if matched_cats or any(w in q for w in ("deliverable", "task", "checklist", "todo", "left", "remaining")):
        filtered = deliverables
        label = "deliverables"
        if matched_cats:
            filtered = [d for d in deliverables if d.category in matched_cats or (matched_cats[0] == "blocker" and d.status == "blocked")]
            label = f"**{matched_cats[0].upper()}** deliverables"
        if any(p in q for p in ("my ", "assigned to me", "for me")):
            filtered = [d for d in filtered if d.owner_id == me["id"]]
            label = f"your {label}"
        if any(w in q for w in ("left", "remaining", "open", "todo", "pending", "not done")):
            filtered = [d for d in filtered if d.status != "done"]

        if not filtered:
            rel_updates = [
                u for u in updates
                if any(c == u.category for c in matched_cats) or (matched_cats and matched_cats[0] == "blocker" and u.status_tag == "blocked")
            ]
            if rel_updates:
                lines = ["No checklist item matched, but here are related progress updates:"]
                for u in rel_updates[:5]:
                    lines.append(f"- **{u.author.name}** on _{u.event.title}_: {u.content[:140]}")
                return "\n".join(lines), [AssistantSource(label="Progress Feed", path="/feed")]
            return (
                f"No {label} found in your workspace yet. Add items in any event's **Deliverables Checklist** tab!",
                [AssistantSource(label="Events & Tracks", path="/events")],
            )

        lines = [f"Found **{len(filtered)}** matching item(s):"]
        for d in filtered[:10]:
            owner = d.owner.name if d.owner else "Unassigned"
            ev_name = d.event.title if d.event else ""
            lines.append(f"- **{d.title}** ({ev_name}) — `{d.status}` · {owner}")
        return "\n".join(lines), [AssistantSource(label="Events & Tracks", path="/events")]

    # 6. Recent updates / feed
    if any(w in q for w in ("update", "feed", "recent", "latest", "activity", "progress", "post")):
        if not updates:
            return (
                "No progress updates have been posted yet. Use the quick composer on **Overview** or **Progress Feed** (e.g., *PPT Ready*, *Codebase Ready*, *API Tested*) to post your first update!",
                [AssistantSource(label="Progress Feed", path="/feed")],
            )
        lines = [f"Here are the latest **{min(6, len(updates))} progress update(s)**:"]
        for u in updates[:6]:
            rx = f" ({len(u.reactions)} reactions)" if u.reactions else ""
            lines.append(f"- **[{u.category.upper()}] {u.author.name}** on _{u.event.title}_: {u.content[:140]}{rx}")
        return "\n".join(lines), [AssistantSource(label="Progress Feed", path="/feed")]

    # 7. Praise / leaderboard / team / check-in
    if any(w in q for w in ("praise", "kudos", "leaderboard", "score", "rank", "top", "team", "member", "who", "silent", "check-in", "checkin")):
        if any(w in q for w in ("praise", "kudos", "shoutout")):
            if not praises:
                return (
                    "No kudos have been sent yet! Celebrate a teammate from **Praise & Board** or click **Praise** on any progress update.",
                    [AssistantSource(label="Praise & Board", path="/praise")],
                )
            lines = ["Recent team praise:"]
            for p in praises[:6]:
                lines.append(f"- **{p.from_user.name} → {p.to_user.name}** (`{p.badge}`): “{p.message[:120]}”")
            return "\n".join(lines), [AssistantSource(label="Praise & Board", path="/praise")]

        if not board:
            return "No team members found yet.", [AssistantSource(label="Team & Connect", path="/team")]
        lines = [f"**Team & Scoreboard** ({len(board)} member(s)):"]
        for idx, row in enumerate(board[:8], start=1):
            gh = f" (@{row.user.github_username})" if row.user.github_username else ""
            nudge = " · needs check-in" if row.needs_checkin else ""
            lines.append(
                f"- #{idx} **{row.user.name}**{gh} — **{row.score} pts** ({row.updates_count} updates, {row.deliverables_done} done, {row.praise_received} kudos){nudge}"
            )
        return "\n".join(lines), [
            AssistantSource(label="Praise & Board", path="/praise"),
            AssistantSource(label="Team & Connect", path="/team"),
        ]

    # 8. App guide keyword fallback (even without "how")
    for keywords, text, _label, links in APP_GUIDE_SNIPPETS:
        if any(kw in q for kw in keywords):
            return text, [AssistantSource(label=lbl, path=p) for lbl, p in links]

    # 9. General workspace summary / overview / greeting
    active_events = [e for e in events if e.status == "active"]
    avg_ready = (
        round(sum(e.readiness_pct for e in active_events) / len(active_events))
        if active_events
        else 0
    )
    overdue_cnt = sum(1 for r in open_reminders if r.is_overdue)
    week_ago = now - timedelta(days=7)
    weekly_updates = sum(1 for u in updates if (ensure_utc(u.created_at) or now) >= week_ago)

    lines = [
        f"Hi **{me['name']}**! Here's your live HackPulse snapshot:",
        f"- **Active tracks:** {len(active_events)} ({avg_ready}% average readiness)",
        f"- **Recent updates:** {weekly_updates} in the past 7 days ({len(updates)} loaded)",
        f"- **Open reminders:** {len(open_reminders)} ({overdue_cnt} overdue)",
        f"- **Team size:** {len(board)} member(s) · **Recent praises:** {len(praises)}",
    ]
    if events:
        nxt = events[0]
        lines.append(
            f"\n**Next deadline:** {nxt.title} (**{_human_delta(nxt.submission_deadline, now)}**, {nxt.readiness_pct}% ready)"
        )
    else:
        lines.append("\nYour workspace is clean and ready — create your first track or invite teammates from **Team & Connect**!")
    lines.append(
        "\nTry asking me:\n- *\"What's due soon?\"*\n- *\"Any overdue reminders?\"*\n- *\"Is the PPT ready?\"*\n- *\"How do I invite teammates?\"*"
    )
    return "\n".join(lines), [AssistantSource(label="Overview", path="/")]


@router.get("/status", response_model=AssistantStatusOut)
def assistant_status():
    settings = get_settings()
    provider = settings.assistant_provider
    return AssistantStatusOut(
        mode="llm" if provider != "builtin" else "workspace",
        provider=provider,
        label=(
            "Gemini AI + Live Data"
            if provider == "gemini"
            else "AI + Live Data"
            if provider == "openai"
            else "Live Workspace Assistant"
        ),
    )


@router.post("/chat", response_model=AssistantChatResponse)
def assistant_chat(
    payload: AssistantChatRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    check_rate_limit(f"assistant:{current_user.id}", max_requests=20, window_seconds=60)
    snap = build_workspace_snapshot(db, current_user, payload.current_path)
    history = [{"role": m.role, "content": m.content} for m in payload.history]
    sources = _infer_sources(payload.message, snap)

    llm_result = _try_llm_answer(payload.message, history, snap)
    if llm_result is not None:
        answer, provider = llm_result
        return AssistantChatResponse(
            reply=answer,
            mode="llm",
            provider=provider,
            sources=sources,
        )

    answer, built_sources = _answer_from_workspace(payload.message, snap)
    return AssistantChatResponse(
        reply=answer,
        mode="workspace",
        provider="builtin",
        sources=built_sources or sources,
    )
