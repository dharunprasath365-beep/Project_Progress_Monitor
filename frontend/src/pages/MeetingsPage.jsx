import { useCallback, useEffect, useState } from 'react'
import {
  CalendarPlus,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Mail,
  Plus,
  Trash2,
  Video,
} from 'lucide-react'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import {
  buildGmailComposeUrl,
  buildGoogleCalendarUrl,
  buildWhatsAppUrl,
  formatCountdown,
  formatDateTime,
  safeHref,
  toLocalDateTimeInput,
} from '../lib/constants'
import { useToast } from '../components/Toast'
import Avatar from '../components/Avatar'
import Modal from '../components/Modal'
import WhatsAppIcon from '../components/WhatsAppIcon'
import { GoogleIcon } from '../components/OAuthButtons'

const DURATION_OPTIONS = [15, 30, 45, 60, 90, 120]
const REMIND_OPTIONS = [
  { value: 5, label: '5 min before' },
  { value: 10, label: '10 min before' },
  { value: 15, label: '15 min before' },
  { value: 30, label: '30 min before' },
  { value: 60, label: '1 hour before' },
  { value: 1440, label: '1 day before' },
]

export default function MeetingsPage() {
  const { user, refreshMe } = useAuth()
  const toast = useToast()
  const [meetings, setMeetings] = useState([])
  const [meta, setMeta] = useState({
    smtp_enabled: false,
    google_calendar_connected: false,
    google_oauth_enabled: false,
  })
  const [events, setEvents] = useState([])
  const [users, setUsers] = useState([])
  const [tab, setTab] = useState('upcoming')
  const [modalOpen, setModalOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [sendingId, setSendingId] = useState(null)
  const [copiedId, setCopiedId] = useState(null)
  const [submitting, setSubmitting] = useState(false)

  const [form, setForm] = useState({
    title: '',
    event_id: '',
    scheduled_at: '',
    duration_minutes: 30,
    reminder_minutes_before: 15,
    meet_url: '',
    agenda: '',
    attendee_ids: [],
    auto_generate_meet: false,
    add_in_app_reminder: true,
  })

  const loadAll = useCallback(async () => {
    try {
      const [mList, mMeta, evList, uList] = await Promise.all([
        api.meetings(),
        api.meetingsMeta(),
        api.events(),
        api.users(),
      ])
      setMeetings(mList)
      setMeta(mMeta)
      setEvents(evList)
      setUsers(uList)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => {
    loadAll()
  }, [loadAll])

  // Handle #calendar=connected or #error=... after returning from Google Calendar OAuth
  useEffect(() => {
    const hash = window.location.hash.replace(/^#/, '')
    if (!hash) return
    const params = new URLSearchParams(hash)
    const cal = params.get('calendar')
    const err = params.get('error')
    if (!cal && !err) return
    window.history.replaceState(null, '', window.location.pathname)
    if (cal === 'connected') {
      toast.success('Google Calendar connected — auto Google Meet links enabled!')
      refreshMe().catch(() => {})
      loadAll()
    } else if (err) {
      toast.error(decodeURIComponent(err))
    }
  }, [refreshMe, loadAll, toast])

  const openScheduleModal = () => {
    const inOneHour = new Date(Date.now() + 60 * 60 * 1000).toISOString()
    setForm({
      title: '',
      event_id: events[0]?.id ? String(events[0].id) : '',
      scheduled_at: toLocalDateTimeInput(inOneHour),
      duration_minutes: 30,
      reminder_minutes_before: 15,
      meet_url: '',
      agenda: '',
      attendee_ids: users.map((u) => u.id),
      auto_generate_meet: Boolean(meta.google_calendar_connected),
      add_in_app_reminder: true,
    })
    setModalOpen(true)
  }

  const handleConnectCalendar = async () => {
    if (!meta.google_oauth_enabled) {
      toast.info('Add GOOGLE_CLIENT_ID & GOOGLE_CLIENT_SECRET on Render first.')
      return
    }
    try {
      const res = await api.googleCalendarLinkUrl()
      window.location.href = res.auth_url
    } catch (err) {
      toast.error(err.message)
    }
  }

  const toggleAttendee = (uid) => {
    setForm((prev) => ({
      ...prev,
      attendee_ids: prev.attendee_ids.includes(uid)
        ? prev.attendee_ids.filter((id) => id !== uid)
        : [...prev.attendee_ids, uid],
    }))
  }

  const handleCreate = async (e) => {
    e.preventDefault()
    if (!form.title.trim() || !form.scheduled_at) {
      toast.error('Please enter a meeting title and date/time')
      return
    }
    setSubmitting(true)
    try {
      const created = await api.createMeeting({
        title: form.title.trim(),
        event_id: form.event_id ? Number(form.event_id) : null,
        scheduled_at: new Date(form.scheduled_at).toISOString(),
        duration_minutes: Number(form.duration_minutes),
        reminder_minutes_before: Number(form.reminder_minutes_before),
        meet_url: form.auto_generate_meet ? '' : form.meet_url.trim(),
        agenda: form.agenda.trim(),
        attendee_ids: form.attendee_ids,
        auto_generate_meet: Boolean(form.auto_generate_meet && meta.google_calendar_connected),
        add_in_app_reminder: form.add_in_app_reminder,
      })
      toast.success(
        created.meet_url
          ? 'Meeting scheduled with Google Meet link!'
          : 'Meeting scheduled & reminder added!'
      )
      setModalOpen(false)
      loadAll()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  const handleSendEmailNow = async (meeting) => {
    setSendingId(meeting.id)
    try {
      const res = await api.sendMeetingReminder(meeting.id)
      if (!res.smtp_enabled) {
        toast.info(res.message)
      } else if (res.sent_count > 0) {
        toast.success(res.message)
        loadAll()
      } else {
        toast.error(res.message || 'Could not send email reminder')
      }
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSendingId(null)
    }
  }

  const handleCopyMeet = async (m) => {
    try {
      await navigator.clipboard.writeText(m.meet_url)
      setCopiedId(m.id)
      toast.success('Google Meet link copied!')
      setTimeout(() => setCopiedId(null), 1800)
    } catch {
      toast.error('Copy failed')
    }
  }

  const visibleMeetings = meetings.filter((m) =>
    tab === 'upcoming' ? m.status === 'scheduled' && m.is_upcoming : m.status !== 'scheduled' || !m.is_upcoming
  )

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
            Meetings &amp; Google Meet
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Schedule team syncs, generate Google Meet rooms, and send reminders before meetings start.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <a
            href="https://meet.google.com/new"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Video className="h-3.5 w-3.5 text-emerald-600" /> Instant Meet
            <ExternalLink className="h-3 w-3 text-slate-400" />
          </a>
          <button
            onClick={openScheduleModal}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
          >
            <Plus className="h-4 w-4" /> Schedule Meeting
          </button>
        </div>
      </div>

      {/* Integration Status Bar */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="card-surface rounded-2xl p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white">
              <GoogleIcon className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900">Auto Google Meet Links</div>
              <div className="text-[11px] text-slate-500 truncate">
                {meta.google_calendar_connected
                  ? 'Google Calendar connected — creates real Meet rooms automatically.'
                  : 'Connect Google Calendar once to auto-create real Meet links.'}
              </div>
            </div>
          </div>
          {meta.google_calendar_connected ? (
            <span className="shrink-0 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[10px] font-semibold text-emerald-700">
              Connected
            </span>
          ) : (
            <button
              onClick={handleConnectCalendar}
              className="shrink-0 rounded-lg bg-indigo-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-indigo-700 cursor-pointer"
            >
              Connect
            </button>
          )}
        </div>

        <div className="card-surface rounded-2xl p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-200">
              <Mail className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900">Meeting Reminder Emails</div>
              <div className="text-[11px] text-slate-500 truncate">
                {meta.smtp_enabled
                  ? 'Automatic SMTP emails active — sent before meetings start.'
                  : 'Use Gmail button anytime, or add SMTP keys on Render for auto emails.'}
              </div>
            </div>
          </div>
          <span
            className={`shrink-0 rounded-full border px-2.5 py-1 text-[10px] font-semibold ${
              meta.smtp_enabled
                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                : 'bg-amber-50 border-amber-200 text-amber-800'
            }`}
          >
            {meta.smtp_enabled ? 'Auto Active' : 'Manual Gmail'}
          </span>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1.5">
        <button
          onClick={() => setTab('upcoming')}
          className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
            tab === 'upcoming'
              ? 'border-indigo-600 bg-indigo-600 text-white'
              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
          }`}
        >
          Upcoming
        </button>
        <button
          onClick={() => setTab('past')}
          className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
            tab === 'past'
              ? 'border-indigo-600 bg-indigo-600 text-white'
              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
          }`}
        >
          Past &amp; Completed
        </button>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2].map((i) => (
            <div key={i} className="h-32 rounded-2xl bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : visibleMeetings.length === 0 ? (
        <div className="card-surface rounded-2xl py-14 text-center px-6">
          <Video className="h-10 w-10 text-slate-300 mx-auto mb-3" />
          <div className="font-display text-base font-bold text-slate-800">
            {tab === 'upcoming' ? 'No upcoming meetings scheduled' : 'No past meetings yet'}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Schedule a sprint sync, PPT review, or rehearsal with Google Meet and automatic reminders.
          </p>
          {tab === 'upcoming' && (
            <button
              onClick={openScheduleModal}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
            >
              <Plus className="h-4 w-4" /> Schedule Meeting
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3.5">
          {visibleMeetings.map((m) => {
            const cd = formatCountdown(m.scheduled_at)
            const attendeeEmails = (m.attendees || []).map((a) => a.email).filter(Boolean).join(',')
            const reminderBody = [
              `Hi team!`,
              ``,
              `Reminder for our meeting: ${m.title}`,
              m.event_title ? `Track: ${m.event_title}` : '',
              `When: ${formatDateTime(m.scheduled_at)} (${m.duration_minutes} min)`,
              m.meet_url ? `Join Google Meet: ${m.meet_url}` : '',
              m.agenda ? `\nAgenda:\n${m.agenda}` : '',
            ]
              .filter(Boolean)
              .join('\n')

            return (
              <div key={m.id} className="card-surface rounded-2xl p-5 space-y-3.5">
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {m.is_live && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-bold text-rose-700">
                          <span className="h-1.5 w-1.5 rounded-full bg-rose-600 animate-pulse" />
                          LIVE NOW
                        </span>
                      )}
                      {m.event_title && (
                        <span className="rounded-md bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                          {m.event_title}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-slate-600">
                        <Clock className="h-3 w-3" />
                        {formatDateTime(m.scheduled_at)} · {m.duration_minutes}m
                        {m.status === 'scheduled' && !m.is_live ? ` (${cd.label})` : ''}
                      </span>
                      {m.reminder_sent_at ? (
                        <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                          Email sent
                        </span>
                      ) : (
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500">
                          Remind {m.reminder_minutes_before}m before
                        </span>
                      )}
                    </div>

                    <h3 className="mt-2 font-display text-lg font-bold text-slate-900">{m.title}</h3>
                    {m.agenda && (
                      <p className="mt-1 text-xs text-slate-600 leading-relaxed whitespace-pre-wrap">
                        {m.agenda}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {safeHref(m.meet_url) ? (
                      <>
                        <a
                          href={safeHref(m.meet_url)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 transition"
                        >
                          <Video className="h-3.5 w-3.5" /> Join Meet
                        </a>
                        <button
                          onClick={() => handleCopyMeet(m)}
                          title="Copy Meet link"
                          className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 cursor-pointer"
                        >
                          {copiedId === m.id ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </>
                    ) : (
                      <a
                        href="https://meet.google.com/new"
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                      >
                        <Video className="h-3.5 w-3.5" /> Start Meet
                      </a>
                    )}
                  </div>
                </div>

                {/* Attendees & actions */}
                <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="flex -space-x-2">
                      {(m.attendees || []).slice(0, 6).map((a) => (
                        <Avatar key={a.id} user={a} size="xs" />
                      ))}
                    </div>
                    <span className="text-[11px] text-slate-500 truncate">
                      {(m.attendees || []).map((a) => a.name).join(', ')}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      onClick={() => handleSendEmailNow(m)}
                      disabled={sendingId === m.id}
                      className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50 cursor-pointer"
                    >
                      <Mail className="h-3 w-3" />
                      {sendingId === m.id ? 'Sending...' : 'Send Email Now'}
                    </button>
                    <a
                      href={buildGmailComposeUrl({
                        to: attendeeEmails,
                        subject: `Reminder: ${m.title}`,
                        body: reminderBody,
                      })}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Gmail
                    </a>
                    <a
                      href={buildWhatsAppUrl({ text: reminderBody })}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                    >
                      <WhatsAppIcon className="h-3 w-3" /> WhatsApp
                    </a>
                    <a
                      href={buildGoogleCalendarUrl({
                        title: m.title,
                        startIso: m.scheduled_at,
                        description: reminderBody,
                        location: m.meet_url || '',
                      })}
                      target="_blank"
                      rel="noreferrer"
                      title="Add to Google Calendar"
                      className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-50"
                    >
                      <CalendarPlus className="h-3.5 w-3.5" />
                    </a>
                    {m.status === 'scheduled' && (
                      <button
                        onClick={async () => {
                          await api.updateMeeting(m.id, { status: 'completed' })
                          toast.success('Meeting marked completed')
                          loadAll()
                        }}
                        title="Mark completed"
                        className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-600 cursor-pointer"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      onClick={async () => {
                        if (!window.confirm(`Delete meeting "${m.title}"?`)) return
                        await api.deleteMeeting(m.id)
                        toast.info('Meeting deleted')
                        loadAll()
                      }}
                      title="Delete meeting"
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Schedule Meeting Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        size="lg"
        title="Schedule Team Meeting"
        subtitle="Generate or attach a Google Meet link and notify attendees before it starts."
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Meeting Title</label>
              <input
                type="text"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="e.g. PPT Review & API Demo Sync"
                required
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Event / Track (optional)</label>
              <select
                value={form.event_id}
                onChange={(e) => setForm({ ...form, event_id: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              >
                <option value="">General team meeting</option>
                {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>{ev.title}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Start Date &amp; Time</label>
              <input
                type="datetime-local"
                value={form.scheduled_at}
                onChange={(e) => setForm({ ...form, scheduled_at: e.target.value })}
                required
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Duration</label>
              <select
                value={form.duration_minutes}
                onChange={(e) => setForm({ ...form, duration_minutes: Number(e.target.value) })}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              >
                {DURATION_OPTIONS.map((d) => (
                  <option key={d} value={d}>{d} minutes</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Reminder Email</label>
              <select
                value={form.reminder_minutes_before}
                onChange={(e) => setForm({ ...form, reminder_minutes_before: Number(e.target.value) })}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              >
                {REMIND_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Google Meet Section */}
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-xs font-semibold text-emerald-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.auto_generate_meet}
                  disabled={!meta.google_calendar_connected}
                  onChange={(e) => setForm({ ...form, auto_generate_meet: e.target.checked })}
                  className="rounded border-emerald-300 text-emerald-600 focus:ring-emerald-500"
                />
                Auto-generate real Google Meet link via Google Calendar
              </label>

              <a
                href="https://meet.google.com/new"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50"
              >
                <Video className="h-3 w-3" /> Create room on meet.google.com/new
              </a>
            </div>

            {!form.auto_generate_meet && (
              <input
                type="url"
                value={form.meet_url}
                onChange={(e) => setForm({ ...form, meet_url: e.target.value })}
                placeholder="Paste Google Meet link (https://meet.google.com/xxx-xxxx-xxx)"
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs focus:border-emerald-500 focus:outline-none"
              />
            )}
            {!meta.google_calendar_connected && (
              <p className="text-[11px] text-slate-500">
                Connect Google Calendar on the Meetings page to enable 1-click automatic Meet generation.
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Agenda / Notes</label>
            <textarea
              value={form.agenda}
              onChange={(e) => setForm({ ...form, agenda: e.target.value })}
              rows={2}
              placeholder="Topics to cover, links to review before joining..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm focus:border-indigo-500 focus:bg-white focus:outline-none"
            />
          </div>

          {users.length > 0 && (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-slate-700">Attendees</label>
                <button
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, attendee_ids: users.map((u) => u.id) }))}
                  className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-700 cursor-pointer"
                >
                  Select all
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {users.map((u) => {
                  const selected = form.attendee_ids.includes(u.id) || u.id === user?.id
                  return (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => toggleAttendee(u.id)}
                      className={`rounded-full border px-3 py-1 text-xs font-medium transition cursor-pointer ${
                        selected
                          ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
                          : 'border-slate-200 bg-white text-slate-600'
                      }`}
                    >
                      {selected ? '✓ ' : '+ '}
                      {u.name}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={form.add_in_app_reminder}
              onChange={(e) => setForm({ ...form, add_in_app_reminder: e.target.checked })}
              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            Also add an in-app Reminder (with WhatsApp nudge option)
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
            >
              <Video className="h-4 w-4" />
              {submitting ? 'Scheduling...' : 'Schedule Meeting'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
