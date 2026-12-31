import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  ArrowRight,
  BellRing,
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Clock,
  Loader2,
  Send,
  Sparkles,
  Star,
} from 'lucide-react'
import { api } from '../lib/api'
import {
  CATEGORIES,
  EVENT_TYPES,
  STATUS_TAGS,
  buildGoogleCalendarUrl,
  buildReminderWhatsAppText,
  buildWhatsAppUrl,
  formatCountdown,
  formatRelativeTime,
} from '../lib/constants'
import { useToast } from './Toast'
import Avatar from './Avatar'
import WhatsAppIcon from './WhatsAppIcon'
import { TeamLeaderBadge } from './LeadershipBadges'

const ACCENT_LEFT_BORDER = {
  hackathon: 'border-l-indigo-500',
  competition: 'border-l-amber-500',
  paper: 'border-l-teal-500',
}

export default function EventWorkspaceRow({
  event,
  expanded,
  pinned,
  onToggleExpand,
  onTogglePin,
  onChanged,
  onPraise,
}) {
  const toast = useToast()
  const [details, setDetails] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [noteText, setNoteText] = useState('')
  const [posting, setPosting] = useState(false)

  const typeMeta = EVENT_TYPES[event.event_type] || EVENT_TYPES.hackathon
  const leftBorder = ACCENT_LEFT_BORDER[event.event_type] || ACCENT_LEFT_BORDER.hackathon
  const countdown = formatCountdown(event.submission_deadline)

  const loadIsolatedDetails = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [deliverables, reminders, updates] = await Promise.all([
        api.deliverables({ event_id: event.id }),
        api.reminders({ event_id: event.id, status: 'open', only_mine: true }),
        api.updates({ event_id: event.id, limit: 3 }),
      ])
      setDetails({ deliverables, reminders, updates })
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [event.id])

  useEffect(() => {
    if (expanded) {
      loadIsolatedDetails()
    }
  }, [expanded, loadIsolatedDetails])

  const handleToggleDeliverable = async (d) => {
    const nextStatus = d.status === 'done' ? 'todo' : 'done'
    try {
      await api.updateDeliverable(d.id, {
        status: nextStatus,
        post_update: nextStatus === 'done',
      })
      toast.success(nextStatus === 'done' ? `Completed "${d.title}"!` : `Reopened "${d.title}"`)
      await Promise.all([loadIsolatedDetails(), onChanged?.()])
    } catch (err) {
      toast.error(err.message)
    }
  }

  const handleCompleteReminder = async (rem) => {
    try {
      await api.updateReminder(rem.id, { status: 'done', post_update: true })
      toast.success('Reminder marked done!')
      await Promise.all([loadIsolatedDetails(), onChanged?.()])
    } catch (err) {
      toast.error(err.message)
    }
  }

  const handleQuickPost = async (e) => {
    e.preventDefault()
    const content = noteText.trim()
    if (!content) return
    setPosting(true)
    try {
      await api.createUpdate({
        event_id: event.id,
        category: 'general',
        status_tag: 'in_progress',
        content,
      })
      setNoteText('')
      toast.success(`Posted update to ${event.title}`)
      await Promise.all([loadIsolatedDetails(), onChanged?.()])
    } catch (err) {
      toast.error(err.message)
    } finally {
      setPosting(false)
    }
  }

  const openDeliverables = (details?.deliverables || []).filter((d) => d.status !== 'done')
  const openReminders = details?.reminders || []
  const recentUpdates = details?.updates || []

  return (
    <div
      className={`card-surface rounded-2xl border-l-4 ${leftBorder} overflow-hidden transition-shadow ${
        expanded ? 'ring-2 ring-indigo-500/20 shadow-md' : 'hover:shadow-sm'
      }`}
    >
      {/* Collapsed / Summary Row */}
      <div className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center gap-4">
        {/* Left: Pin + Identity */}
        <div className="flex items-start gap-3 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => onTogglePin(event.id)}
            title={pinned ? 'Unpin event' : 'Pin event to top'}
            className={`mt-0.5 shrink-0 rounded-lg p-1.5 transition cursor-pointer ${
              pinned
                ? 'text-amber-500 bg-amber-50'
                : 'text-slate-300 hover:bg-slate-100 hover:text-amber-500'
            }`}
            aria-label={pinned ? 'Unpin event' : 'Pin event'}
          >
            <Star className={`h-4 w-4 ${pinned ? 'fill-amber-400' : ''}`} />
          </button>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-semibold ${typeMeta.badgeClass}`}
              >
                {typeMeta.label}
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${
                  event.status === 'active'
                    ? 'bg-emerald-50 text-emerald-700'
                    : event.status === 'submitted'
                      ? 'bg-indigo-50 text-indigo-700'
                      : 'bg-slate-100 text-slate-600'
                }`}
              >
                {event.status} · {event.stage}
              </span>
              {countdown.urgent && (
                <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 border border-rose-200 px-2 py-0.5 font-mono text-[10px] font-bold text-rose-700">
                  <Clock className="h-2.5 w-2.5" />
                  {countdown.label}
                </span>
              )}
            </div>

            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onToggleExpand}
                className="text-left font-display text-base sm:text-lg font-bold text-slate-900 hover:text-indigo-700 transition cursor-pointer"
              >
                {event.title}
              </button>
            </div>

            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
              <span>{event.organizer || event.venue || 'Independent track'}</span>
              {event.leader && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="font-medium text-slate-700">{event.leader.name}</span>
                  <TeamLeaderBadge />
                </span>
              )}
              {!countdown.urgent && (
                <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-500">
                  <Clock className="h-3 w-3" />
                  {countdown.label}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Middle: Isolated Progress Bar */}
        <div className="lg:w-56 shrink-0">
          <div className="flex items-center justify-between text-xs mb-1">
            <span className="text-slate-500 font-medium">
              {event.deliverables_done}/{event.deliverables_total} deliverables
            </span>
            <span className="font-mono font-bold text-slate-900">{event.readiness_pct}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className={`h-full rounded-full ${typeMeta.barClass} transition-all duration-500`}
              style={{ width: `${event.readiness_pct}%` }}
            />
          </div>
          <div className="mt-2 flex items-center justify-between gap-2">
            <div className="flex -space-x-1.5">
              {(event.members || []).slice(0, 4).map((m) => (
                <Avatar key={m.id} user={m.user} size="xs" />
              ))}
              {(event.members || []).length > 4 && (
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-slate-100 ring-2 ring-white text-[10px] font-bold text-slate-600">
                  +{event.members.length - 4}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 text-[11px] text-slate-500">
              <span className="inline-flex items-center gap-1">
                <Activity className="h-3 w-3" />
                {event.updates_count}
              </span>
              <span
                className={`inline-flex items-center gap-1 font-semibold ${
                  event.open_reminders_count > 0 ? 'text-amber-600' : 'text-slate-400'
                }`}
              >
                <BellRing className="h-3 w-3" />
                {event.open_reminders_count}
              </span>
            </div>
          </div>
        </div>

        {/* Right: Actions */}
        <div className="flex items-center gap-2 shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-slate-100">
          <button
            type="button"
            onClick={onToggleExpand}
            className={`flex-1 lg:flex-initial inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition cursor-pointer ${
              expanded
                ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {expanded ? (
              <>
                Hide Details <ChevronUp className="h-3.5 w-3.5" />
              </>
            ) : (
              <>
                Focus <ChevronDown className="h-3.5 w-3.5" />
              </>
            )}
          </button>
          <Link
            to={`/events/${event.id}`}
            className="flex-1 lg:flex-initial inline-flex items-center justify-center gap-1 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 transition"
          >
            Open <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {/* Expanded Isolated Event Workspace Drawer */}
      {expanded && (
        <div className="border-t border-slate-200 bg-slate-50/70 p-4 sm:p-5 space-y-4">
          {loading && !details ? (
            <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
              Loading isolated workspace for {event.title}...
            </div>
          ) : error ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 flex items-center justify-between gap-3">
              <span>{error}</span>
              <button
                type="button"
                onClick={loadIsolatedDetails}
                className="font-semibold underline cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                {/* Column 1: Next Deliverables */}
                <div className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col">
                  <div className="flex items-center justify-between mb-3">
                    <h4 className="text-xs font-bold uppercase tracking-wide text-slate-700">
                      Next Deliverables ({openDeliverables.length})
                    </h4>
                    <Link
                      to={`/events/${event.id}`}
                      className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-700"
                    >
                      All →
                    </Link>
                  </div>
                  {openDeliverables.length === 0 ? (
                    <p className="py-5 text-center text-xs text-emerald-600 font-medium">
                      All deliverables completed!
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {openDeliverables.slice(0, 4).map((d) => {
                        const cat = CATEGORIES[d.category] || CATEGORIES.general
                        return (
                          <div
                            key={d.id}
                            className="flex items-start gap-2 rounded-lg border border-slate-100 bg-slate-50/70 p-2.5"
                          >
                            <button
                              type="button"
                              onClick={() => handleToggleDeliverable(d)}
                              title="Mark done & post update"
                              className="mt-0.5 shrink-0 text-slate-300 hover:text-emerald-600 transition cursor-pointer"
                            >
                              <Circle className="h-4 w-4" />
                            </button>
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-semibold text-slate-800 leading-snug">
                                {d.title}
                              </div>
                              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500">
                                <span className={`rounded border px-1.5 py-0.5 font-semibold ${cat.chipClass}`}>
                                  {cat.label}
                                </span>
                                {d.owner && <span>{d.owner.name}</span>}
                              </div>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>

                {/* Column 2: Isolated Reminders */}
                <div className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col">
                  <div className="flex items-center justify-between mb-3">
                    <h4 className="text-xs font-bold uppercase tracking-wide text-slate-700">
                      Reminders ({openReminders.length})
                    </h4>
                    <Link
                      to={`/events/${event.id}`}
                      className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-700"
                    >
                      Manage →
                    </Link>
                  </div>
                  {openReminders.length === 0 ? (
                    <p className="py-5 text-center text-xs text-slate-500">
                      No open reminders for this event.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {openReminders.slice(0, 4).map((rem) => {
                        const cd = formatCountdown(rem.snoozed_until || rem.due_at)
                        return (
                          <div
                            key={rem.id}
                            className={`rounded-lg border p-2.5 flex items-start justify-between gap-2 ${
                              rem.is_overdue
                                ? 'border-rose-200 bg-rose-50/50'
                                : 'border-slate-100 bg-slate-50/70'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-800 leading-snug">
                                {rem.title}
                              </div>
                              <div className="mt-0.5 text-[10px] text-slate-500 flex flex-wrap gap-1.5">
                                {rem.assignee && <span>@{rem.assignee.name}</span>}
                                <span className={rem.is_overdue ? 'font-bold text-rose-600' : ''}>
                                  {cd.label}
                                </span>
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <a
                                href={buildWhatsAppUrl({
                                  phone: rem.assignee?.whatsapp_number || '',
                                  text: buildReminderWhatsAppText(rem),
                                })}
                                target="_blank"
                                rel="noreferrer"
                                className="rounded-md border border-emerald-200 bg-emerald-50 p-1 text-emerald-700 hover:bg-emerald-100"
                                title="Send WhatsApp reminder"
                              >
                                <WhatsAppIcon className="h-3 w-3" />
                              </a>
                              <button
                                type="button"
                                onClick={() => handleCompleteReminder(rem)}
                                className="rounded-md border border-slate-200 bg-white p-1 text-slate-400 hover:text-emerald-600 hover:border-emerald-300 cursor-pointer"
                                title="Mark done"
                              >
                                <CheckCircle2 className="h-3 w-3" />
                              </button>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>

                {/* Column 3: Latest Updates + Scoped Quick Post */}
                <div className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <h4 className="text-xs font-bold uppercase tracking-wide text-slate-700">
                        Latest Updates
                      </h4>
                      <Link
                        to={`/events/${event.id}`}
                        className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-700"
                      >
                        Feed →
                      </Link>
                    </div>
                    {recentUpdates.length === 0 ? (
                      <p className="py-3 text-center text-xs text-slate-500">
                        No updates logged yet.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {recentUpdates.map((u) => {
                          const st = STATUS_TAGS[u.status_tag] || STATUS_TAGS.in_progress
                          return (
                            <div
                              key={u.id}
                              className="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5 text-xs"
                            >
                              <div className="flex items-center justify-between gap-2 mb-1">
                                <span className="font-semibold text-slate-900 truncate">
                                  {u.author?.name}
                                </span>
                                <span className="text-[10px] text-slate-400 shrink-0">
                                  {formatRelativeTime(u.created_at)}
                                </span>
                              </div>
                              <p className="text-slate-600 line-clamp-2 leading-snug">{u.content}</p>
                              <span
                                className={`mt-1.5 inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold ${st.className}`}
                              >
                                {st.label}
                              </span>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>

                  {/* Quick post scoped ONLY to this event */}
                  <form onSubmit={handleQuickPost} className="flex items-center gap-1.5 pt-2 border-t border-slate-100">
                    <input
                      type="text"
                      value={noteText}
                      onChange={(e) => setNoteText(e.target.value)}
                      placeholder={`Post update to ${event.title}...`}
                      className="flex-1 min-w-0 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={posting || !noteText.trim()}
                      className="rounded-lg bg-indigo-600 p-1.5 text-white hover:bg-indigo-700 disabled:opacity-40 cursor-pointer shrink-0"
                      title="Post update strictly to this event"
                    >
                      <Send className="h-3.5 w-3.5" />
                    </button>
                  </form>
                </div>
              </div>

              {/* Quick Workspace Footer Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/80 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  {event.submission_deadline && (
                    <a
                      href={buildGoogleCalendarUrl({
                        title: `${event.title} — Submission Deadline`,
                        startIso: event.submission_deadline,
                        description: event.description || '',
                        location: event.venue || '',
                      })}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <CalendarPlus className="h-3.5 w-3.5 text-emerald-600" />
                      Add to Calendar
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => onPraise?.(event)}
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 cursor-pointer"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Praise Member
                  </button>
                </div>
                <Link
                  to={`/events/${event.id}`}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                >
                  Open full isolated workspace (Checklist, Team, GitHub Sync) →
                </Link>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}
