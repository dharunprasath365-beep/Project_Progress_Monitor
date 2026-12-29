from __future__ import annotations

from datetime import timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.auth import hash_password
from app.database import utcnow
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
)


def seed_if_empty(db: Session) -> None:
    """Seed realistic hackathon, competition, and paper presentation demo data once."""
    existing = db.scalar(select(func.count(User.id))) or 0
    if existing > 0:
        return

    now = utcnow()
    demo_pw = hash_password("demo1234")

    maya = User(
        name="Maya Lin",
        email="maya@hackpulse.dev",
        password_hash=demo_pw,
        role_title="Team Lead & Pitch",
        avatar_color="#4F46E5",
        bio="Storytelling, pitch decks, product scope & demo choreography.",
        created_at=now - timedelta(days=14),
    )
    arjun = User(
        name="Arjun Mehta",
        email="arjun@hackpulse.dev",
        password_hash=demo_pw,
        role_title="Backend & API",
        avatar_color="#0D9488",
        bio="FastAPI, Neon PostgreSQL, auth, and load testing.",
        created_at=now - timedelta(days=14),
    )
    priya = User(
        name="Priya Nair",
        email="priya@hackpulse.dev",
        password_hash=demo_pw,
        role_title="Frontend & UI",
        avatar_color="#D97706",
        bio="React + Vite, motion polish, and responsive hackathon UI.",
        created_at=now - timedelta(days=14),
    )
    leo = User(
        name="Leo Verma",
        email="leo@hackpulse.dev",
        password_hash=demo_pw,
        role_title="ML & Research",
        avatar_color="#E11D48",
        bio="Model evaluation, IEEE paper writing, and benchmark tables.",
        created_at=now - timedelta(days=14),
    )

    db.add_all([maya, arjun, priya, leo])
    db.flush()

    # Events
    hack = Event(
        title="Smart Campus AI Hackathon",
        event_type="hackathon",
        organizer="ACM Innovation Lab",
        description="Building an AI-assisted campus energy & classroom occupancy optimizer with live sensor simulation and instant alerting.",
        submission_deadline=now + timedelta(days=2, hours=14),
        event_date=now + timedelta(days=3),
        venue="Auditorium Hall B & Online",
        status="active",
        stage="Testing",
        repo_url="https://github.com/team-pulse/smart-campus-ai",
        deck_url="https://docs.google.com/presentation/d/smart-campus-deck",
        paper_url="",
        owner_id=maya.id,
        created_at=now - timedelta(days=6),
    )
    comp = Event(
        title="National FinTech Case Challenge",
        event_type="competition",
        organizer="Apex Venture Guild",
        description="Go-to-market strategy, interactive unit-economics simulator, and fraud detection demo for SMB lending.",
        submission_deadline=now + timedelta(days=6, hours=5),
        event_date=now + timedelta(days=8),
        venue="Hybrid — FinTech Hub",
        status="active",
        stage="Pitch Prep",
        repo_url="https://github.com/team-pulse/fintech-risk-sim",
        deck_url="https://docs.google.com/presentation/d/fintech-case-v3",
        paper_url="",
        owner_id=maya.id,
        created_at=now - timedelta(days=9),
    )
    paper = Event(
        title="IEEE Edge-AI Paper Presentation",
        event_type="paper",
        organizer="IEEE Student Symposium 2027",
        description="Empirical evaluation of 4-bit quantized vision transformers on low-power edge boards with latency/accuracy trade-offs.",
        submission_deadline=now + timedelta(days=11, hours=9),
        event_date=now + timedelta(days=15),
        venue="Track C — Research Forum",
        status="active",
        stage="Prototype",
        repo_url="https://github.com/team-pulse/edge-vit-bench",
        deck_url="",
        paper_url="https://overleaf.com/read/edge-vit-paper",
        owner_id=leo.id,
        created_at=now - timedelta(days=11),
    )

    db.add_all([hack, comp, paper])
    db.flush()

    # Memberships
    db.add_all(
        [
            EventMember(event_id=hack.id, user_id=maya.id, event_role="Lead & Presenter"),
            EventMember(event_id=hack.id, user_id=arjun.id, event_role="Backend Lead"),
            EventMember(event_id=hack.id, user_id=priya.id, event_role="Frontend Lead"),
            EventMember(event_id=hack.id, user_id=leo.id, event_role="ML Engineer"),
            EventMember(event_id=comp.id, user_id=maya.id, event_role="Lead Strategist"),
            EventMember(event_id=comp.id, user_id=priya.id, event_role="Data Viz & Deck"),
            EventMember(event_id=comp.id, user_id=arjun.id, event_role="Model Prototype"),
            EventMember(event_id=paper.id, user_id=leo.id, event_role="First Author"),
            EventMember(event_id=paper.id, user_id=arjun.id, event_role="Benchmarks"),
            EventMember(event_id=paper.id, user_id=maya.id, event_role="Reviewer & Slides"),
        ]
    )

    # Deliverables
    d_h_ppt = Deliverable(
        event_id=hack.id,
        title="14-slide Pitch Deck (PPT) ready",
        category="ppt",
        owner_id=maya.id,
        status="done",
        priority="critical",
        due_at=now + timedelta(hours=18),
        completed_at=now - timedelta(hours=3),
        notes="Problem, live architecture diagram, and impact metrics included.",
        sort_order=0,
    )
    d_h_code = Deliverable(
        event_id=hack.id,
        title="Core codebase & Neon schema ready",
        category="codebase",
        owner_id=arjun.id,
        status="done",
        priority="critical",
        due_at=now - timedelta(hours=12),
        completed_at=now - timedelta(hours=14),
        notes="FastAPI + SQLAlchemy 2.0 + Neon pool config verified.",
        sort_order=1,
    )
    d_h_api = Deliverable(
        event_id=hack.id,
        title="All REST API endpoints tested",
        category="api",
        owner_id=arjun.id,
        status="done",
        priority="high",
        due_at=now + timedelta(hours=6),
        completed_at=now - timedelta(hours=2),
        notes="24/24 integration tests green; P95 latency under 45ms.",
        sort_order=2,
    )
    d_h_ui = Deliverable(
        event_id=hack.id,
        title="Live occupancy dashboard UI polished",
        category="design",
        owner_id=priya.id,
        status="in_progress",
        priority="high",
        due_at=now + timedelta(hours=14),
        notes="Charts connected; fine-tuning mobile breakpoint for judge tablets.",
        sort_order=3,
    )
    d_h_demo = Deliverable(
        event_id=hack.id,
        title="Record 90-second backup demo video",
        category="demo",
        owner_id=maya.id,
        status="todo",
        priority="high",
        due_at=now + timedelta(days=1, hours=6),
        notes="Safety net in case conference Wi-Fi drops during pitch.",
        sort_order=4,
    )
    d_h_readme = Deliverable(
        event_id=hack.id,
        title="Update GitHub README & Devpost submission",
        category="milestone",
        owner_id=leo.id,
        status="todo",
        priority="critical",
        due_at=now + timedelta(days=2),
        notes="Add architecture screenshot and local setup steps.",
        sort_order=5,
    )

    # Competition deliverables
    d_c_case = Deliverable(
        event_id=comp.id,
        title="Case brief & rubric matrix",
        category="research",
        owner_id=maya.id,
        status="done",
        priority="high",
        due_at=now - timedelta(days=2),
        completed_at=now - timedelta(days=2, hours=4),
        sort_order=0,
    )
    d_c_sim = Deliverable(
        event_id=comp.id,
        title="Risk-scoring prototype API",
        category="api",
        owner_id=arjun.id,
        status="in_progress",
        priority="high",
        due_at=now + timedelta(days=1, hours=10),
        notes="Integrating mock credit bureau ratios.",
        sort_order=1,
    )
    d_c_ppt = Deliverable(
        event_id=comp.id,
        title="Executive slide deck (PPT) v3",
        category="ppt",
        owner_id=priya.id,
        status="todo",
        priority="critical",
        due_at=now + timedelta(days=3),
        notes="Need final unit-economics table from Arjun.",
        sort_order=2,
    )
    d_c_qa = Deliverable(
        event_id=comp.id,
        title="Mock Q&A & 7-minute timer rehearsal",
        category="demo",
        owner_id=maya.id,
        status="todo",
        priority="medium",
        due_at=now + timedelta(days=5),
        sort_order=3,
    )

    # Paper deliverables
    d_p_lit = Deliverable(
        event_id=paper.id,
        title="Literature review (28 papers) & gap table",
        category="research",
        owner_id=leo.id,
        status="done",
        priority="high",
        due_at=now - timedelta(days=1),
        completed_at=now - timedelta(days=1, hours=6),
        sort_order=0,
    )
    d_p_exp = Deliverable(
        event_id=paper.id,
        title="Quantization benchmark codebase",
        category="codebase",
        owner_id=leo.id,
        status="done",
        priority="critical",
        due_at=now + timedelta(days=1),
        completed_at=now - timedelta(hours=18),
        sort_order=1,
    )
    d_p_figs = Deliverable(
        event_id=paper.id,
        title="High-res latency vs accuracy plots",
        category="design",
        owner_id=arjun.id,
        status="in_progress",
        priority="medium",
        due_at=now + timedelta(days=4),
        sort_order=2,
    )
    d_p_draft = Deliverable(
        event_id=paper.id,
        title="IEEE double-column LaTeX draft",
        category="research",
        owner_id=leo.id,
        status="in_progress",
        priority="critical",
        due_at=now + timedelta(days=7),
        sort_order=3,
    )
    d_p_ppt = Deliverable(
        event_id=paper.id,
        title="Paper defense PPT deck",
        category="ppt",
        owner_id=maya.id,
        status="todo",
        priority="high",
        due_at=now + timedelta(days=9),
        sort_order=4,
    )

    db.add_all(
        [
            d_h_ppt,
            d_h_code,
            d_h_api,
            d_h_ui,
            d_h_demo,
            d_h_readme,
            d_c_case,
            d_c_sim,
            d_c_ppt,
            d_c_qa,
            d_p_lit,
            d_p_exp,
            d_p_figs,
            d_p_draft,
            d_p_ppt,
        ]
    )
    db.flush()

    # Progress updates
    u1 = ProgressUpdate(
        event_id=hack.id,
        author_id=maya.id,
        category="ppt",
        status_tag="done",
        content="PPT is ready! All 14 slides are locked with problem framing, live architecture diagram, and projected campus energy savings of 28%.",
        link_url="https://docs.google.com/presentation/d/smart-campus-deck",
        pinned=True,
        created_at=now - timedelta(hours=3),
    )
    u2 = ProgressUpdate(
        event_id=hack.id,
        author_id=arjun.id,
        category="api",
        status_tag="done",
        content="API is tested and green (24/24 endpoints passing). Sensor ingestion, JWT auth, and alert rules all respond under 45ms P95.",
        link_url="https://github.com/team-pulse/smart-campus-ai",
        pinned=False,
        created_at=now - timedelta(hours=2),
    )
    u3 = ProgressUpdate(
        event_id=hack.id,
        author_id=arjun.id,
        category="codebase",
        status_tag="done",
        content="Codebase is ready on main branch — FastAPI service layer, Neon PostgreSQL schema, and seed scripts are cleanly documented.",
        link_url="https://github.com/team-pulse/smart-campus-ai",
        pinned=False,
        created_at=now - timedelta(hours=14),
    )
    u4 = ProgressUpdate(
        event_id=hack.id,
        author_id=priya.id,
        category="design",
        status_tag="in_progress",
        content="Live floor-map dashboard is 85% complete. Next up: tweaking responsive cards for the judges' tablets and polishing loading states.",
        link_url="",
        pinned=False,
        created_at=now - timedelta(minutes=45),
    )
    u5 = ProgressUpdate(
        event_id=paper.id,
        author_id=leo.id,
        category="codebase",
        status_tag="done",
        content="Benchmark codebase finished! INT4 quantization cuts edge inference latency by 3.1x with only 0.8% top-1 drop on our test set.",
        link_url="https://github.com/team-pulse/edge-vit-bench",
        pinned=True,
        created_at=now - timedelta(hours=18),
    )
    u6 = ProgressUpdate(
        event_id=comp.id,
        author_id=maya.id,
        category="research",
        status_tag="done",
        content="Completed the FinTech case rubric breakdown — judges weigh unit economics and fraud recall at 45% combined.",
        link_url="",
        pinned=False,
        created_at=now - timedelta(days=2),
    )
    u7 = ProgressUpdate(
        event_id=comp.id,
        author_id=arjun.id,
        category="blocker",
        status_tag="blocked",
        content="Waiting on final SMB default-rate assumptions before freezing the risk-scoring API response schema for Priya's charts.",
        link_url="",
        pinned=False,
        created_at=now - timedelta(hours=7),
    )

    db.add_all([u1, u2, u3, u4, u5, u6, u7])
    db.flush()

    # Reactions
    db.add_all(
        [
            Reaction(update_id=u1.id, user_id=arjun.id, emoji="🔥"),
            Reaction(update_id=u1.id, user_id=priya.id, emoji="🎉"),
            Reaction(update_id=u1.id, user_id=leo.id, emoji="👏"),
            Reaction(update_id=u1.id, user_id=priya.id, emoji="🔥"),
            Reaction(update_id=u2.id, user_id=maya.id, emoji="🚀"),
            Reaction(update_id=u2.id, user_id=priya.id, emoji="💯"),
            Reaction(update_id=u2.id, user_id=leo.id, emoji="🚀"),
            Reaction(update_id=u3.id, user_id=maya.id, emoji="👏"),
            Reaction(update_id=u3.id, user_id=priya.id, emoji="❤️"),
            Reaction(update_id=u4.id, user_id=maya.id, emoji="🔥"),
            Reaction(update_id=u5.id, user_id=arjun.id, emoji="💯"),
            Reaction(update_id=u5.id, user_id=maya.id, emoji="🎉"),
        ]
    )

    # Comments
    db.add_all(
        [
            UpdateComment(
                update_id=u1.id,
                author_id=priya.id,
                content="Slide 8's architecture visual looks super crisp! Dropping the new UI screenshot for slide 10 shortly.",
                created_at=now - timedelta(hours=2, minutes=30),
            ),
            UpdateComment(
                update_id=u2.id,
                author_id=maya.id,
                content="Huge win — can you export the Postman summary screenshot so I can add it to our appendix?",
                created_at=now - timedelta(hours=1, minutes=20),
            ),
            UpdateComment(
                update_id=u7.id,
                author_id=maya.id,
                content="Sharing the benchmark assumptions sheet right after standup!",
                created_at=now - timedelta(hours=5),
            ),
        ]
    )

    # Praises / Kudos
    db.add_all(
        [
            Praise(
                event_id=hack.id,
                update_id=u1.id,
                from_user_id=arjun.id,
                to_user_id=maya.id,
                badge="PPT Wizard",
                message="Turned a messy architecture whiteboard into a killer 14-slide story overnight!",
                created_at=now - timedelta(hours=2, minutes=40),
            ),
            Praise(
                event_id=hack.id,
                update_id=u2.id,
                from_user_id=priya.id,
                to_user_id=arjun.id,
                badge="Ship Fast",
                message="Zero backend blockers all sprint — every endpoint worked on the very first integration try.",
                created_at=now - timedelta(hours=1, minutes=10),
            ),
            Praise(
                event_id=paper.id,
                update_id=u5.id,
                from_user_id=maya.id,
                to_user_id=leo.id,
                badge="Research Star",
                message="3.1x speedup numbers are going to make our IEEE reviewers smile!",
                created_at=now - timedelta(hours=12),
            ),
            Praise(
                event_id=hack.id,
                update_id=u4.id,
                from_user_id=leo.id,
                to_user_id=priya.id,
                badge="Design Ace",
                message="The live floor-map dashboard looks like a funded startup demo already.",
                created_at=now - timedelta(minutes=25),
            ),
        ]
    )

    # Reminders & Nudges
    db.add_all(
        [
            Reminder(
                event_id=hack.id,
                deliverable_id=d_h_demo.id,
                assignee_id=maya.id,
                created_by_id=arjun.id,
                title="Record 90-sec backup demo video",
                message="Once Priya finishes tablet tweaks, capture a clean backup walkthrough for the pitch.",
                due_at=now + timedelta(hours=16),
                priority="high",
                status="pending",
                kind="reminder",
            ),
            Reminder(
                event_id=hack.id,
                deliverable_id=d_h_readme.id,
                assignee_id=leo.id,
                created_by_id=maya.id,
                title="Add setup guide to GitHub README",
                message="Include Neon DATABASE_URL snippet and quick test instructions before judges clone.",
                due_at=now - timedelta(hours=2),
                priority="critical",
                status="pending",
                kind="nudge",
            ),
            Reminder(
                event_id=comp.id,
                deliverable_id=d_c_ppt.id,
                assignee_id=priya.id,
                created_by_id=maya.id,
                title="Sync unit-economics slide in FinTech PPT",
                message="Plug in the SMB default assumptions right after Arjun unblocks the risk schema.",
                due_at=now + timedelta(days=2),
                priority="medium",
                status="pending",
                kind="reminder",
            ),
            Reminder(
                event_id=paper.id,
                deliverable_id=d_p_figs.id,
                assignee_id=arjun.id,
                created_by_id=leo.id,
                title="Export 300-DPI latency vs accuracy chart",
                message="Need vector PDF or 300-DPI PNG for Section IV of the IEEE LaTeX draft.",
                due_at=now + timedelta(hours=20),
                priority="high",
                status="pending",
                kind="nudge",
            ),
            Reminder(
                event_id=hack.id,
                deliverable_id=d_h_api.id,
                assignee_id=arjun.id,
                created_by_id=maya.id,
                title="Run final Postman API regression suite",
                message="Confirm auth and reminder routes are green before demo freeze.",
                due_at=now - timedelta(hours=5),
                priority="high",
                status="done",
                kind="reminder",
                completed_at=now - timedelta(hours=2),
            ),
        ]
    )

    db.commit()
