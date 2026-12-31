import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  Award,
  BellRing,
  CalendarPlus,
  CheckCircle2,
  Circle,
  Clock,
  Crown,
  Edit3,
  ExternalLink,
  GitCommitHorizontal,
  Plus,
  RefreshCw,
  Share2,
  Trash2,
  UserMinus,
  UserPlus,
} from 'lucide-react'
import { api } from '../lib/api'
import {
  CATEGORIES,
  EVENT_TYPES,
  PRIORITIES,
  buildGoogleCalendarUrl,
  buildReminderWhatsAppText,
  buildWhatsAppUrl,
  formatCountdown,
  formatDateTime,
  formatRelativeTime,
  safeHref,
} from '../lib/constants'
import { useToast } from '../components/Toast'
import { useAuth } from '../lib/auth'
import Avatar from '../components/Avatar'
import { TeamLeaderBadge } from '../components/LeadershipBadges'
import { GitHubIcon } from '../components/OAuthButtons'
import WhatsAppIcon from '../components/WhatsAppIcon'
import UpdateComposer from '../components/UpdateComposer'
import UpdateCard from '../components/UpdateCard'
import PraiseModal from '../components/PraiseModal'
import ReminderModal from '../components/ReminderModal'
import EventModal from '../components/EventModal'
import DigestModal from '../components/DigestModal'

const TABS = [
  { key: 'feed', label: 'Progress Feed' },
  { key: 'deliverables', label: 'Deliverables Checklist' },
  { key: 'reminders', label: 'Reminders & Nudges' },
  { key: 'team', label: 'Team & Praise' },
  { key: 'github', label: 'GitHub Sync' },
]

export default function EventDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user: currentUser } = useAuth()
  const toast = useToast()
  const [event, setEvent] = useState(null)
  const [updates, setUpdates] = useState([])
  const [deliverables, setDeliverables] = useState([])
  const [reminders, setReminders] = useState([])
  const [praises, setPraises] = useState([])
  const [users, setUsers] = useState([])
  const [tab, setTab] = useState('feed')
  const [loading, setLoading] = useState(true)

  // Modals
  const [editOpen, setEditOpen] = useState(false)
  const [digestOpen, setDigestOpen] = useState(false)
  const [praiseCtx, setPraiseCtx] = useState({ open: false })
  const [remCtx, setRemCtx] = useState({ open: false })
  const [ghData, setGhData] = useState(null)
  const [ghLoading, setGhLoading] = useState(false)
  const [importingSha, setImportingSha] = useState('')

  // Quick add deliverable form
  const [newDeliv, setNewDeliv] = useState({
    title: '',
    category: 'ppt',
    priority: 'high',
    owner_id: '',
  })
  // Add member
  const [addMemberId, setAddMemberId] = useState('')
  const [addMemberRole, setAddMemberRole] = useState('Builder')

  const loadAll = useCallback(async () => {
    try {
      const [ev, up, dl, rm, pr, uList] = await Promise.all([
        api.event(id),
        api.updates({ event_id: id }),
        api.deliverables({ event_id: id }),
        api.reminders({ event_id: id }),
        api.praises({ event_id: id }),
        api.users(),
      ])
      setEvent(ev)
      setUpdates(up)
      setDeliverables(dl)
      setReminders(rm)
      setPraises(pr)
      setUsers(uList)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setLoading(false)
    }
  }, [id, toast])

  useEffect(() => {
    loadAll()
  }, [loadAll])

  const handleToggleDeliverable = async (d) => {
    const nextStatus = d.status === 'done' ? 'todo' : 'done'
    try {
      await api.updateDeliverable(d.id, {
        status: nextStatus,
        post_update: nextStatus === 'done',
      })
      toast.success(
        nextStatus === 'done'
          ? `Completed "${d.title}" & posted progress update!`
          : `Reopened "${d.title}"`
      )
      loadAll()
    } catch (err) {
      toast.error(err.message)
    }
  }

  const handleAddDeliverable = async (e) => {
    e.preventDefault()
    if (!newDeliv.title.trim()) return
    try {
      await api.createDeliverable(id, {
        title: newDeliv.title.trim(),
        category: newDeliv.category,
        priority: newDeliv.priority,
        owner_id: newDeliv.owner_id ? Number(newDeliv.owner_id) : null,
        due_at: event?.submission_deadline || null,
      })
      setNewDeliv({ title: '', category: 'ppt', priority: 'high', owner_id: '' })
      toast.success('Deliverable added')
      loadAll()
    } catch (err) {
      toast.error(err.message)
    }
  }

  const handleDeleteDeliverable = async (did) => {
    try {
      await api.deleteDeliverable(did)
      toast.info('Deliverable removed')
      loadAll()
    } catch (err) {
      toast.error(err.message)
    }
  }

  const handleAddMember = async () => {
    if (!addMemberId) return
    try {
      await api.addMember(id, { user_id: Number(addMemberId), event_role: addMemberRole || 'Builder' })
      setAddMemberId('')
      toast.success('Teammate added to track')
      loadAll()
    } catch (err) {
      toast.error(err.message)
    }
  }

  const handleDeleteEvent = async () => {
    if (!window.confirm(`Delete "${event.title}" and all its updates/checklists?`)) return
    try {
      await api.deleteEvent(id)
      toast.info('Event deleted')
      navigate('/events')
    } catch (err) {
      toast.error(err.message)
    }
  }

  if (loading || !event) {
    return <div className="h-64 rounded-2xl bg-white border border-slate-200 animate-pulse" />
  }

  const typeMeta = EVENT_TYPES[event.event_type] || EVENT_TYPES.hackathon
  const countdown = formatCountdown(event.submission_deadline)
  const memberIds = new Set((event.members || []).map((m) => m.user.id))
  const availableUsers = users.filter((u) => !memberIds.has(u.id))

  return (
    <div className="space-y-6">
      <Link
        to="/events"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-indigo-600 transition"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back to Events
      </Link>

      {/* Hero header */}
      <div className="card-surface rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`inline-flex items-center rounded-md border px-2.5 py-0.5 text-xs font-semibold ${typeMeta.badgeClass}`}>
                {typeMeta.label}
              </span>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700 capitalize">
                {event.status} · {event.stage}
              </span>
              <span className={`inline-flex items-center gap-1 font-mono text-xs font-semibold ${countdown.urgent ? 'text-rose-600' : 'text-slate-600'}`}>
                <Clock className="h-3.5 w-3.5" /> {countdown.label}
              </span>
            </div>

            <h1 className="mt-3 font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
              {event.title}
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              {[event.organizer, event.venue].filter(Boolean).join(' · ')}
            </p>
            {event.leader && (
              <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                <Avatar user={event.leader} size="xs" />
                <span className="font-semibold text-slate-900">{event.leader.name}</span>
                <TeamLeaderBadge />
              </div>
            )}
            {event.description && (
              <p className="mt-3 text-sm leading-relaxed text-slate-700 max-w-3xl">
                {event.description}
              </p>
            )}

            <div className="mt-4 flex flex-wrap gap-2">
              {safeHref(event.event_url) && (
                <a href={safeHref(event.event_url)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100">
                  Event Page <ExternalLink className="h-3 w-3" />
                </a>
              )}
              {safeHref(event.repo_url) && (
                <a href={safeHref(event.repo_url)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-indigo-300 hover:text-indigo-700">
                  GitHub Repo <ExternalLink className="h-3 w-3" />
                </a>
              )}
              {safeHref(event.deck_url) && (
                <a href={safeHref(event.deck_url)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-orange-300 hover:text-orange-700">
                  PPT Deck <ExternalLink className="h-3 w-3" />
                </a>
              )}
              {safeHref(event.paper_url) && (
                <a href={safeHref(event.paper_url)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-teal-300 hover:text-teal-700">
                  Paper Draft <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {event.submission_deadline && (
              <a
                href={buildGoogleCalendarUrl({
                  title: `${event.title} — Submission Deadline`,
                  startIso: event.submission_deadline,
                  description: event.description || `Tracked on HackPulse (${event.event_type})`,
                  location: event.venue || '',
                })}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <CalendarPlus className="h-3.5 w-3.5 text-emerald-600" /> Calendar
              </a>
            )}
            <button
              onClick={() => setRemCtx({ open: true, defaults: { eventId: event.id, kind: 'reminder' } })}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <BellRing className="h-3.5 w-3.5 text-indigo-600" /> Remind
            </button>
            <button
              onClick={() => setDigestOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Share2 className="h-3.5 w-3.5" /> Digest
            </button>
            <button
              onClick={() => setEditOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Edit3 className="h-3.5 w-3.5" /> Edit
            </button>
            {(currentUser?.is_admin || event.owner_id === currentUser?.id) && (
              <button
                onClick={handleDeleteEvent}
                className="inline-flex items-center rounded-xl border border-slate-200 bg-white p-2 text-slate-400 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                title="Delete event"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Readiness bar */}
        <div className="mt-5 pt-5 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
          <div className="sm:col-span-6">
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="font-semibold text-slate-700">
                Overall Readiness ({event.deliverables_done}/{event.deliverables_total} deliverables done)
              </span>
              <span className="font-mono font-bold text-slate-900">{event.readiness_pct}%</span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className={`h-full rounded-full ${typeMeta.barClass} transition-all duration-500`}
                style={{ width: `${event.readiness_pct}%` }}
              />
            </div>
          </div>
          <div className="sm:col-span-6 flex flex-wrap sm:justify-end gap-4 text-xs">
            <div>
              <div className="font-mono text-base font-bold text-slate-900">{event.updates_count}</div>
              <div className="text-slate-500">Updates</div>
            </div>
            <div>
              <div className="font-mono text-base font-bold text-slate-900">{event.open_reminders_count}</div>
              <div className="text-slate-500">Open Reminders</div>
            </div>
            <div>
              <div className="font-mono text-base font-bold text-slate-900">{event.praise_count}</div>
              <div className="text-slate-500">Praises</div>
            </div>
            <div>
              <div className="font-mono text-base font-bold text-slate-900">{event.members?.length || 0}</div>
              <div className="text-slate-500">Members</div>
            </div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-slate-200 overflow-x-auto whitespace-nowrap -mx-1 px-1">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`px-3.5 sm:px-4 py-2.5 text-sm font-semibold border-b-2 transition cursor-pointer shrink-0 ${
              tab === t.key
                ? 'border-indigo-600 text-indigo-700'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Feed tab */}
      {tab === 'feed' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 space-y-4">
            <UpdateComposer fixedEventId={event.id} onCreated={loadAll} />
            {updates.length === 0 ? (
              <div className="card-surface rounded-2xl py-12 text-center text-sm text-slate-500">
                No updates yet — share your first PPT, codebase, or API milestone!
              </div>
            ) : (
              updates.map((u) => (
                <UpdateCard
                  key={u.id}
                  update={u}
                  showEventBadge={false}
                  onUpdated={(updated) =>
                    setUpdates((prev) => prev.map((x) => (x.id === updated.id ? updated : x)))
                  }
                  onDeleted={loadAll}
                  onPraise={(target) =>
                    setPraiseCtx({
                      open: true,
                      defaultRecipientId: target.author?.id,
                      defaultEventId: event.id,
                      updateId: target.id,
                    })
                  }
                />
              ))
            )}
          </div>

          <div className="lg:col-span-4 space-y-4">
            <div className="card-surface rounded-2xl p-5">
              <h3 className="font-display text-sm font-bold text-slate-900 mb-3">
                Category Breakdown
              </h3>
              <div className="space-y-3">
                {(event.category_breakdown || []).map((c) => {
                  const meta = CATEGORIES[c.category] || CATEGORIES.general
                  const pct = c.total ? Math.round((c.done / c.total) * 100) : 0
                  return (
                    <div key={c.category}>
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="font-medium text-slate-700">{meta.label}</span>
                        <span className="font-mono text-slate-500">{c.done}/{c.total}</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                        <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: meta.dot }} />
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Deliverables tab */}
      {tab === 'deliverables' && (
        <div className="space-y-4">
          <form onSubmit={handleAddDeliverable} className="card-surface rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
            <input
              type="text"
              value={newDeliv.title}
              onChange={(e) => setNewDeliv({ ...newDeliv, title: e.target.value })}
              placeholder="Add deliverable (e.g. Finalize PPT slides, Test auth API, Paper abstract)..."
              className="sm:col-span-5 rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              required
            />
            <select
              value={newDeliv.category}
              onChange={(e) => setNewDeliv({ ...newDeliv, category: e.target.value })}
              className="sm:col-span-2 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium"
            >
              {Object.entries(CATEGORIES).map(([k, v]) => (
                <option key={k} value={k}>{v.label}</option>
              ))}
            </select>
            <select
              value={newDeliv.owner_id}
              onChange={(e) => setNewDeliv({ ...newDeliv, owner_id: e.target.value })}
              className="sm:col-span-2 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium"
            >
              <option value="">Unassigned</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>{u.name}</option>
              ))}
            </select>
            <select
              value={newDeliv.priority}
              onChange={(e) => setNewDeliv({ ...newDeliv, priority: e.target.value })}
              className="sm:col-span-1 rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs font-medium"
            >
              <option value="low">Low</option>
              <option value="medium">Med</option>
              <option value="high">High</option>
              <option value="critical">Crit</option>
            </select>
            <button
              type="submit"
              className="sm:col-span-2 inline-flex items-center justify-center gap-1 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
            >
              <Plus className="h-4 w-4" /> Add
            </button>
          </form>

          <div className="card-surface rounded-2xl divide-y divide-slate-100">
            {deliverables.map((d) => {
              const cat = CATEGORIES[d.category] || CATEGORIES.general
              const prio = PRIORITIES[d.priority] || PRIORITIES.medium
              const isDone = d.status === 'done'
              return (
                <div key={d.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <button
                      onClick={() => handleToggleDeliverable(d)}
                      title={isDone ? 'Reopen' : 'Mark done & post update'}
                      className="mt-0.5 shrink-0 cursor-pointer"
                    >
                      {isDone ? (
                        <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                      ) : (
                        <Circle className="h-5 w-5 text-slate-300 hover:text-indigo-600 transition" />
                      )}
                    </button>
                    <div className="min-w-0">
                      <div className={`text-sm font-semibold ${isDone ? 'line-through text-slate-400' : 'text-slate-900'}`}>
                        {d.title}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${cat.chipClass}`}>
                          {cat.label}
                        </span>
                        <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${prio.className}`}>
                          {prio.label}
                        </span>
                        {d.due_at && (
                          <span className="text-[11px] text-slate-500">Due {formatDateTime(d.due_at)}</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0 pl-8 sm:pl-0">
                    {d.owner && (
                      <div className="flex items-center gap-1.5 text-xs text-slate-600">
                        <Avatar user={d.owner} size="xs" />
                        <span className="hidden md:inline">{d.owner.name}</span>
                      </div>
                    )}
                    {!isDone && (
                      <button
                        onClick={() =>
                          setRemCtx({
                            open: true,
                            defaults: {
                              eventId: event.id,
                              deliverableId: d.id,
                              assigneeId: d.owner?.id,
                              title: `Reminder: ${d.title}`,
                              message: `Quick nudge on ${event.title} deliverable (${cat.label}).`,
                              priority: d.priority,
                              kind: 'nudge',
                            },
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100 cursor-pointer"
                      >
                        <BellRing className="h-3 w-3" /> Nudge
                      </button>
                    )}
                    <button
                      onClick={() => handleDeleteDeliverable(d.id)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                      title="Delete"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Reminders tab */}
      {tab === 'reminders' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              onClick={() => setRemCtx({ open: true, defaults: { eventId: event.id, kind: 'reminder' } })}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
            >
              <Plus className="h-4 w-4" /> New Reminder
            </button>
          </div>
          {reminders.length === 0 ? (
            <div className="card-surface rounded-2xl py-12 text-center text-sm text-slate-500">
              No reminders for this event yet.
            </div>
          ) : (
            <div className="space-y-2.5">
              {reminders.map((r) => (
                <div key={r.id} className="card-surface rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`text-sm font-semibold ${r.status === 'done' ? 'line-through text-slate-400' : 'text-slate-900'}`}>
                        {r.title}
                      </span>
                      {r.is_overdue && (
                        <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                          Overdue
                        </span>
                      )}
                    </div>
                    {r.message && <p className="mt-1 text-xs text-slate-600">{r.message}</p>}
                    <div className="mt-1.5 text-[11px] text-slate-500">
                      For {r.assignee?.name || 'Whole team'} · Due {formatDateTime(r.due_at)}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {r.status !== 'done' && (
                      <>
                        <a
                          href={buildWhatsAppUrl({
                            phone: r.assignee?.whatsapp_number || '',
                            text: buildReminderWhatsAppText(r),
                          })}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                        >
                          <WhatsAppIcon className="h-3.5 w-3.5" /> WhatsApp
                        </a>
                        <button
                          onClick={async () => {
                            await api.updateReminder(r.id, { status: 'done' })
                            toast.success('Marked done!')
                            loadAll()
                          }}
                          className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                        >
                          Done
                        </button>
                      </>
                    )}
                    <button
                      onClick={async () => {
                        await api.deleteReminder(r.id)
                        toast.info('Reminder removed')
                        loadAll()
                      }}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Team & Praise tab */}
      {tab === 'team' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-3">
            {availableUsers.length > 0 && (
              <div className="card-surface rounded-2xl p-4 flex flex-wrap items-center gap-2">
                <select
                  value={addMemberId}
                  onChange={(e) => setAddMemberId(e.target.value)}
                  className="flex-1 min-w-[160px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                >
                  <option value="">Add teammate to this track...</option>
                  {availableUsers.map((u) => (
                    <option key={u.id} value={u.id}>{u.name} · {u.role_title}</option>
                  ))}
                </select>
                <input
                  type="text"
                  value={addMemberRole}
                  onChange={(e) => setAddMemberRole(e.target.value)}
                  placeholder="Role (e.g. Presenter)"
                  className="w-36 rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
                <button
                  onClick={handleAddMember}
                  className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
                >
                  <UserPlus className="h-3.5 w-3.5" /> Add
                </button>
              </div>
            )}

            {(event.members || []).map((m) => (
              <div key={m.id} className="card-surface rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <Avatar user={m.user} size="md" />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-slate-900">{m.user.name}</span>
                      {(m.user.id === event.leader_id || m.event_role?.toLowerCase() === 'lead') && (
                        <TeamLeaderBadge />
                      )}
                    </div>
                    <div className="text-xs text-slate-500">{m.event_role} · Last update {formatRelativeTime(m.last_update_at)}</div>
                    <div className="mt-1 flex flex-wrap gap-2 text-[11px] font-medium text-slate-600">
                      <span>{m.updates_count} updates</span>
                      <span>· {m.deliverables_done}/{m.deliverables_total} deliverables</span>
                      <span>· {m.praise_received} praises</span>
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {(currentUser?.is_admin || event.owner_id === currentUser?.id || event.leader_id === currentUser?.id) &&
                    m.user.id !== event.leader_id && (
                      <button
                        onClick={async () => {
                          try {
                            await api.updateEvent(event.id, { leader_id: m.user.id })
                            toast.success(`${m.user.name} is now Team Leader!`)
                            loadAll()
                          } catch (err) {
                            toast.error(err.message)
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 cursor-pointer"
                      >
                        <Crown className="h-3.5 w-3.5" /> Make Leader
                      </button>
                    )}
                  <button
                    onClick={() =>
                      setPraiseCtx({ open: true, defaultRecipientId: m.user.id, defaultEventId: event.id })
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 cursor-pointer"
                  >
                    <Award className="h-3.5 w-3.5" /> Praise
                  </button>
                  <button
                    onClick={() =>
                      setRemCtx({
                        open: true,
                        defaults: {
                          eventId: event.id,
                          assigneeId: m.user.id,
                          title: `Quick pulse check-in on ${event.title}`,
                          message: `Hey ${m.user.name}, drop a quick update on your part whenever you get a moment!`,
                          kind: 'nudge',
                        },
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <BellRing className="h-3.5 w-3.5" /> Nudge
                  </button>
                  {(currentUser?.is_admin || event.owner_id === currentUser?.id || m.user.id === currentUser?.id) && (
                    <button
                      onClick={async () => {
                        if (!window.confirm(`Remove ${m.user.name} from "${event.title}"? (Their account stays intact.)`)) return
                        try {
                          await api.removeMember(event.id, m.user.id)
                          toast.info(`Removed ${m.user.name} from track`)
                          loadAll()
                        } catch (err) {
                          toast.error(err.message)
                        }
                      }}
                      title={`Remove ${m.user.name} from this track`}
                      className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-400 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 transition cursor-pointer"
                    >
                      <UserMinus className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="lg:col-span-5 space-y-3">
            <h3 className="font-display text-base font-bold text-slate-900">Track Praise Feed</h3>
            {praises.length === 0 ? (
              <div className="card-surface rounded-2xl py-10 text-center text-xs text-slate-500">
                No kudos yet for this track — celebrate a teammate’s win!
              </div>
            ) : (
              praises.map((p) => (
                <div key={p.id} className="card-surface rounded-2xl p-4 border-amber-200/70 bg-gradient-to-br from-amber-50/50 to-white">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                      <Award className="h-3 w-3" /> {p.badge}
                    </span>
                    <span className="text-[11px] text-slate-400">{formatRelativeTime(p.created_at)}</span>
                  </div>
                  <p className="text-sm text-slate-800">“{p.message}”</p>
                  <div className="mt-2.5 text-xs text-slate-500">
                    <span className="font-semibold text-slate-700">{p.from_user?.name}</span> →{' '}
                    <span className="font-semibold text-slate-700">{p.to_user?.name}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* GitHub Sync tab */}
      {tab === 'github' && (
        <div className="space-y-4">
          <div className="card-surface rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white">
                <GitHubIcon className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900">GitHub Repository Sync</div>
                <div className="text-xs text-slate-500 truncate">
                  {event.repo_url || 'No GitHub repo URL set — click Edit to add one.'}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Link
                to="/team"
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Link GitHub Account
              </Link>
              <button
                onClick={async () => {
                  setGhLoading(true)
                  try {
                    const res = await api.githubSync(event.id)
                    setGhData(res)
                  } catch (err) {
                    toast.error(err.message)
                  } finally {
                    setGhLoading(false)
                  }
                }}
                disabled={ghLoading || !event.repo_url}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${ghLoading ? 'animate-spin' : ''}`} />
                {ghLoading ? 'Syncing...' : 'Sync from GitHub'}
              </button>
            </div>
          </div>

          {ghData?.error && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
              {ghData.error}
            </div>
          )}

          {ghData && !ghData.error && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-5 card-surface rounded-2xl p-5 space-y-3">
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Contributors ({ghData.contributors.length})
                </h3>
                {ghData.contributors.length === 0 ? (
                  <p className="text-xs text-slate-500">No contributors returned yet.</p>
                ) : (
                  <div className="space-y-2.5">
                    {ghData.contributors.map((c) => (
                      <div key={c.login} className="flex items-center justify-between gap-2.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <img
                            src={c.avatar_url}
                            alt={c.login}
                            className="h-8 w-8 rounded-full bg-slate-100 shrink-0"
                            referrerPolicy="no-referrer"
                          />
                          <div className="min-w-0">
                            <a
                              href={c.html_url}
                              target="_blank"
                              rel="noreferrer"
                              className="text-xs font-semibold text-slate-900 hover:text-indigo-600 truncate block"
                            >
                              @{c.login}
                            </a>
                            <div className="text-[11px] text-slate-500">
                              {c.contributions} commits
                              {c.matched_user ? ` · ${c.matched_user.name}` : ''}
                            </div>
                          </div>
                        </div>
                        {c.matched_user ? (
                          c.in_event ? (
                            <span className="rounded-full bg-emerald-50 text-emerald-700 px-2 py-0.5 text-[10px] font-semibold">
                              In team
                            </span>
                          ) : (
                            <button
                              onClick={async () => {
                                await api.addMember(event.id, { user_id: c.matched_user.id, event_role: 'Builder' })
                                toast.success(`Added ${c.matched_user.name} to track!`)
                                loadAll()
                                setGhData((prev) => ({
                                  ...prev,
                                  contributors: prev.contributors.map((x) =>
                                    x.login === c.login ? { ...x, in_event: true } : x
                                  ),
                                }))
                              }}
                              className="rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700 cursor-pointer"
                            >
                              Add
                            </button>
                          )
                        ) : (
                          <Link
                            to="/team"
                            className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                          >
                            Invite
                          </Link>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="lg:col-span-7 card-surface rounded-2xl p-5 space-y-3">
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Recent Commits ({ghData.commits.length})
                </h3>
                {ghData.commits.length === 0 ? (
                  <p className="text-xs text-slate-500">No commits found.</p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {ghData.commits.map((cm) => (
                      <div key={cm.sha} className="py-2.5 flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <GitCommitHorizontal className="h-3.5 w-3.5 text-indigo-500 shrink-0" />
                            <a
                              href={cm.html_url}
                              target="_blank"
                              rel="noreferrer"
                              className="text-xs font-semibold text-slate-900 hover:text-indigo-600 truncate"
                            >
                              {cm.message}
                            </a>
                          </div>
                          <div className="mt-1 pl-5 text-[11px] text-slate-500">
                            <span className="font-mono">{cm.short_sha}</span> · {cm.author_name}
                            {cm.date ? ` · ${formatRelativeTime(cm.date)}` : ''}
                          </div>
                        </div>
                        <button
                          disabled={importingSha === cm.sha}
                          onClick={async () => {
                            setImportingSha(cm.sha)
                            try {
                              await api.importGitHubCommit(event.id, {
                                sha: cm.sha,
                                message: cm.message,
                                html_url: cm.html_url,
                                author_name: cm.author_name,
                              })
                              toast.success(`Posted commit ${cm.short_sha} to Progress Feed!`)
                              loadAll()
                            } catch (err) {
                              toast.error(err.message)
                            } finally {
                              setImportingSha('')
                            }
                          }}
                          className="shrink-0 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50 cursor-pointer"
                        >
                          {importingSha === cm.sha ? 'Posting...' : 'Post to Feed'}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {!ghData && !ghLoading && (
            <div className="card-surface rounded-2xl py-12 text-center text-xs text-slate-500">
              Click <strong>Sync from GitHub</strong> above to pull contributors and recent commits (works immediately for public repos; link GitHub on Team &amp; Connect for private repos).
            </div>
          )}
        </div>
      )}

      <EventModal open={editOpen} onClose={() => setEditOpen(false)} existingEvent={event} onSaved={loadAll} />
      <DigestModal open={digestOpen} onClose={() => setDigestOpen(false)} eventId={event.id} />
      <PraiseModal
        open={praiseCtx.open}
        onClose={() => setPraiseCtx({ open: false })}
        users={users}
        events={[event]}
        defaultRecipientId={praiseCtx.defaultRecipientId}
        defaultEventId={event.id}
        updateId={praiseCtx.updateId}
        onCreated={loadAll}
      />
      <ReminderModal
        open={remCtx.open}
        onClose={() => setRemCtx({ open: false })}
        events={[event]}
        users={users}
        defaults={remCtx.defaults}
        onCreated={loadAll}
      />
    </div>
  )
}
