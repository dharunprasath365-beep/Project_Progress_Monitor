from __future__ import annotations

from collections.abc import Generator
from datetime import datetime, timezone

from sqlalchemy import create_engine, event, inspect, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import get_settings


class Base(DeclarativeBase):
    pass


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def ensure_utc(dt: datetime | None) -> datetime | None:
    """Normalize naive datetimes (e.g. from SQLite) to UTC-aware datetimes."""
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


settings = get_settings()
db_url = settings.normalized_database_url
is_sqlite = db_url.startswith("sqlite")

engine_kwargs: dict = {
    "future": True,
    "pool_pre_ping": True,
}
if is_sqlite:
    engine_kwargs["connect_args"] = {"check_same_thread": False}
else:
    # Tuned for Neon serverless PostgreSQL (wake-from-idle + pooled connections).
    engine_kwargs["pool_recycle"] = 300
    engine_kwargs["pool_size"] = 5
    engine_kwargs["max_overflow"] = 5

engine = create_engine(db_url, **engine_kwargs)

if is_sqlite:
    @event.listens_for(engine, "connect")
    def _enable_sqlite_fks(dbapi_conn, _connection_record):
        cursor = dbapi_conn.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, future=True)


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def ensure_schema_migrations() -> None:
    """Safely add newly introduced columns on existing Neon PostgreSQL or SQLite tables."""
    inspector = inspect(engine)
    if not inspector.has_table("users"):
        return

    existing_cols = {col["name"] for col in inspector.get_columns("users")}
    column_defs = [
        ("avatar_url", "VARCHAR(500) NOT NULL DEFAULT ''"),
        ("auth_provider", "VARCHAR(32) NOT NULL DEFAULT 'email'"),
        ("google_id", "VARCHAR(120)"),
        ("github_id", "VARCHAR(120)"),
        ("github_username", "VARCHAR(100) NOT NULL DEFAULT ''"),
        ("github_token_encrypted", "TEXT"),
        ("google_token_encrypted", "TEXT"),
        ("google_refresh_token_encrypted", "TEXT"),
        ("whatsapp_number", "VARCHAR(32) NOT NULL DEFAULT ''"),
        ("is_admin", "BOOLEAN NOT NULL DEFAULT FALSE"),
        ("token_version", "INTEGER NOT NULL DEFAULT 0"),
    ]
    with engine.begin() as conn:
        for col_name, col_type in column_defs:
            if col_name not in existing_cols:
                conn.execute(text(f"ALTER TABLE users ADD COLUMN {col_name} {col_type}"))
        # Unique indexes for OAuth IDs (safe on both PostgreSQL & SQLite)
        for idx_name, col_name in [
            ("ix_users_google_id", "google_id"),
            ("ix_users_github_id", "github_id"),
        ]:
            conn.execute(
                text(f"CREATE UNIQUE INDEX IF NOT EXISTS {idx_name} ON users ({col_name})")
            )
        # Ensure at least one existing member is promoted to workspace admin
        admin_count = conn.execute(
            text("SELECT COUNT(*) FROM users WHERE is_admin = :t"), {"t": True}
        ).scalar() or 0
        if admin_count == 0:
            first_id = conn.execute(
                text("SELECT id FROM users ORDER BY id ASC LIMIT 1")
            ).scalar()
            if first_id is not None:
                conn.execute(
                    text("UPDATE users SET is_admin = :t WHERE id = :uid"),
                    {"t": True, "uid": first_id},
                )
        # DB-level partial unique index guaranteeing AT MOST ONE active TEAM_LEADER per team
        if inspector.has_table("team_members"):
            conn.execute(
                text(
                    "CREATE UNIQUE INDEX IF NOT EXISTS uq_team_one_active_leader "
                    "ON team_members (team_id) WHERE role = 'TEAM_LEADER'"
                )
            )
        # Add event_url and leader_id attributes on events table
        if inspector.has_table("events"):
            event_cols = {col["name"] for col in inspector.get_columns("events")}
            if "event_url" not in event_cols:
                conn.execute(
                    text("ALTER TABLE events ADD COLUMN event_url VARCHAR(500) NOT NULL DEFAULT ''")
                )
            if "leader_id" not in event_cols:
                conn.execute(
                    text("ALTER TABLE events ADD COLUMN leader_id INTEGER")
                )
            conn.execute(
                text("UPDATE events SET leader_id = owner_id WHERE leader_id IS NULL AND owner_id IS NOT NULL")
            )
        # Add 1-5 star rating column on praises table
        if inspector.has_table("praises"):
            praise_cols = {col["name"] for col in inspector.get_columns("praises")}
            if "rating" not in praise_cols:
                conn.execute(
                    text("ALTER TABLE praises ADD COLUMN rating INTEGER NOT NULL DEFAULT 5")
                )


def init_schema() -> None:
    # Import models so metadata includes all tables.
    from app import models  # noqa: F401

    Base.metadata.create_all(bind=engine)
    ensure_schema_migrations()
