from __future__ import annotations

import html
import smtplib
from datetime import datetime
from email.message import EmailMessage

from app.config import get_settings
from app.database import ensure_utc


def send_email_smtp(
    *,
    to_emails: list[str],
    subject: str,
    text_body: str,
    html_body: str,
) -> tuple[int, int]:
    """Send an email via configured SMTP server. Returns (sent_count, failed_count)."""
    settings = get_settings()
    if not settings.smtp_enabled:
        return 0, 0

    clean_recipients = [e.strip() for e in to_emails if e and "@" in e]
    if not clean_recipients:
        return 0, 0

    from_addr = settings.smtp_from_email.strip() or settings.smtp_user.strip()
    from_header = f"{settings.smtp_from_name.strip() or 'HackPulse'} <{from_addr}>"

    sent = 0
    failed = 0
    try:
        with smtplib.SMTP(settings.smtp_host.strip(), settings.smtp_port, timeout=15) as server:
            server.ehlo()
            server.starttls()
            server.ehlo()
            server.login(settings.smtp_user.strip(), settings.smtp_password)

            for recipient in clean_recipients:
                try:
                    msg = EmailMessage()
                    msg["Subject"] = subject
                    msg["From"] = from_header
                    msg["To"] = recipient
                    msg.set_content(text_body)
                    msg.add_alternative(html_body, subtype="html")
                    server.send_message(msg)
                    sent += 1
                except smtplib.SMTPException:
                    failed += 1
    except (OSError, smtplib.SMTPException):
        return sent, len(clean_recipients) - sent

    return sent, failed


def build_meeting_reminder_email(
    *,
    title: str,
    scheduled_at: datetime,
    duration_minutes: int,
    meet_url: str,
    agenda: str,
    event_title: str | None,
    organizer_name: str,
    app_url: str,
) -> tuple[str, str, str]:
    """Return (subject, plain_text, html_body) for a meeting reminder email."""
    dt = ensure_utc(scheduled_at) or scheduled_at
    when_str = dt.strftime("%b %d, %Y at %H:%M UTC")
    subject = f"Reminder: {title} starts soon"

    text_lines = [
        f"HackPulse Meeting Reminder",
        "",
        f"Meeting: {title}",
    ]
    if event_title:
        text_lines.append(f"Track: {event_title}")
    text_lines.append(f"When: {when_str} ({duration_minutes} min)")
    text_lines.append(f"Host: {organizer_name}")
    if meet_url:
        text_lines.append(f"Join Google Meet: {meet_url}")
    if agenda:
        text_lines.extend(["", "Agenda:", agenda])
    text_lines.extend(["", f"View in HackPulse: {app_url.rstrip('/')}/meetings"])

    safe_title = html.escape(title)
    safe_event = html.escape(event_title or "")
    safe_org = html.escape(organizer_name)
    safe_agenda = html.escape(agenda).replace("\n", "<br/>")
    safe_meet = html.escape(meet_url)
    safe_app = html.escape(f"{app_url.rstrip('/')}/meetings")

    cta_html = (
        f'<p style="margin:24px 0;">'
        f'<a href="{safe_meet}" style="background:#4F46E5;color:#ffffff;padding:12px 22px;'
        f'border-radius:10px;text-decoration:none;font-weight:600;display:inline-block;">'
        f'Join Google Meet</a></p>'
        if meet_url
        else ""
    )
    track_row = f"<p style='margin:4px 0;color:#475569;'><strong>Track:</strong> {safe_event}</p>" if safe_event else ""
    agenda_block = (
        f"<div style='margin-top:16px;padding:12px 14px;background:#F8FAFC;"
        f"border:1px solid #E2E8F0;border-radius:10px;color:#334155;font-size:13px;'>"
        f"<strong>Agenda</strong><br/>{safe_agenda}</div>"
        if agenda
        else ""
    )

    html_body = f"""
    <div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;background:#F6F7FB;">
      <div style="background:#FFFFFF;border:1px solid #E5E8F0;border-radius:16px;padding:28px;">
        <div style="font-size:12px;font-weight:700;letter-spacing:0.06em;color:#4F46E5;text-transform:uppercase;">
          HackPulse Meeting Reminder
        </div>
        <h2 style="margin:8px 0 12px;color:#0F172A;font-size:22px;">{safe_title}</h2>
        <p style="margin:4px 0;color:#475569;"><strong>When:</strong> {when_str} ({duration_minutes} min)</p>
        {track_row}
        <p style="margin:4px 0;color:#475569;"><strong>Host:</strong> {safe_org}</p>
        {agenda_block}
        {cta_html}
        <p style="margin-top:24px;font-size:12px;color:#94A3B8;">
          <a href="{safe_app}" style="color:#4F46E5;text-decoration:none;">Open Meetings in HackPulse</a>
        </p>
      </div>
    </div>
    """

    return subject, "\n".join(text_lines), html_body
