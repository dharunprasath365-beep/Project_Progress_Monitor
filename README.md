# HackPulse — Hackathon, Competition & Paper Presentation Progress Manager

A full-stack collaborative progress manager built with **React + Vite**, **FastAPI**, and **Neon PostgreSQL**.

Team members can post frequent progress updates (*"PPT is ready"*, *"Codebase is ready"*, *"API tested"*), react with emojis, reply in threads, send praise badges/kudos, track deliverables checklists, generate smart deadline & check-in reminders, nudge teammates, and copy formatted standup digests for WhatsApp, Discord, or Slack.

## Features

- **Multi-Track Participation Manager** — Track **Hackathons**, **Competitions**, and **Paper Presentations** with live submission countdowns, stages, GitHub/PPT/Paper links, member rosters, and readiness percentages.
- **Frequent Progress Feed ("Pulse Updates")** — One-click quick templates (`PPT Ready`, `Codebase Ready`, `API Tested`, `UI Polished`, `Paper Draft Ready`, `Demo Rehearsed`, `Need Help / Blocker`), link attachments, pinned milestones, search & category filters.
- **Emoji Reactions, Threaded Replies & Praise** — Toggleable emoji reactions (`🔥`, `🎉`, `👏`, `🚀`, `💯`, `❤️`), inline comments, and dedicated **Praise / Kudos** badges (`PPT Wizard`, `Ship Fast`, `Bug Slayer`, `Research Star`, `Design Ace`, `Clutch Move`, `Team Anchor`).
- **Deliverables Checklists** — Starter checklists generated automatically per track type (hackathon / competition / paper). Checking off a deliverable can automatically post a progress update and close linked reminders!
- **Smart Reminders & Team Nudges** — Overdue detection, snooze (`+2h` / `+1d`), one-click **Nudge Teammate**, and an idempotent **Smart Check** engine that scans due-within-48h deliverables and teammates without a progress update in 24+ hours.
- **Overview Dashboard, Charts & Leaderboard** — Readiness KPIs, deliverable breakdown bar chart (`recharts`), participation & praise scoreboard, and copyable **Share Digest** (Markdown for Discord/Slack or plain text for WhatsApp).
- **JWT Authentication + Demo Team Accounts** — Full email/password register & login (`bcrypt` + `PyJWT`), plus 4 seeded demo team roles (`maya@hackpulse.dev`, `arjun@hackpulse.dev`, `priya@hackpulse.dev`, `leo@hackpulse.dev`, password: `demo1234`).

---

## Project Structure

```text
hackpulse/
├── backend/
│   ├── app/
│   │   ├── config.py      # Env config + Neon PostgreSQL URL normalizer (psycopg v3 + SSL)
│   │   ├── database.py    # SQLAlchemy 2.0 engine (tuned for Neon serverless pooler)
│   │   ├── models.py      # Relational schema (9 tables)
│   │   ├── schemas.py     # Pydantic v2 request/response schemas
│   │   ├── auth.py        # bcrypt hashing & JWT bearer auth
│   │   ├── services.py    # Readiness, leaderboard, smart reminders, digest builder
│   │   ├── seed.py        # Demo team, hackathon, competition & paper seed data
│   │   └── main.py        # FastAPI routes & CORS
│   ├── tests/test_api.py  # Pytest API integration test suite
│   ├── .env.example       # Neon PostgreSQL template
│   ├── requirements.txt
│   └── run.py
├── frontend/
│   ├── src/
│   │   ├── lib/           # API client, AuthContext, constants & formatters
│   │   ├── components/    # Layout, UpdateComposer, UpdateCard, Modals, Toast, Avatar
│   │   └── pages/         # Auth, Overview, Feed, Events, EventDetail, Reminders, Praise
│   ├── vite.config.js     # Vite + Tailwind v4 + /api proxy to localhost:8000
│   └── package.json
└── start.ps1              # Launch both backend & frontend locally on Windows
```

---

## Connecting to Neon PostgreSQL

1. Create a free database at [https://neon.tech](https://neon.tech).
2. In your Neon Console, go to **Connection Details** and copy the PostgreSQL connection string:
   ```
   postgresql://USER:PASSWORD@ep-your-endpoint.us-east-2.aws.neon.tech/neondb?sslmode=require
   ```
3. Open `backend/.env` (or copy `backend/.env.example` to `backend/.env`) and set:
   ```env
   DATABASE_URL=postgresql://USER:PASSWORD@ep-your-endpoint.us-east-2.aws.neon.tech/neondb?sslmode=require
   JWT_SECRET=<your-strong-random-secret>
   SEED_DEMO_DATA=true
   ```
   `app/config.py` automatically normalizes `postgres://` and `postgresql://` URLs to `postgresql+psycopg://` with `sslmode=require` for Neon. Tables are created automatically on startup (`Base.metadata.create_all`).
4. Check the sidebar footer badge or `GET /api/health` — it will show **Neon PostgreSQL (Connected via SSL)** when connected to Neon.

> Note: Out of the box, `backend/.env` defaults to `sqlite:///./hackpulse_dev.db` so you can run and test immediately before pasting your Neon PostgreSQL URL.

---

## Running Locally

### Option 1: One command (Windows PowerShell)
```powershell
.\start.ps1
```

### Option 2: Separate terminals

**Backend (FastAPI — http://127.0.0.1:8000)**
```powershell
cd backend
.\.venv\Scripts\python.exe run.py
```
Interactive Swagger API docs: http://127.0.0.1:8000/docs

**Frontend (React + Vite — http://127.0.0.1:5173)**
```powershell
cd frontend
npm run dev
```

---

## Running Backend Tests

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v
```
