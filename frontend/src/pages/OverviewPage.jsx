import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Award,
  BellRing,
  CheckCircle2,
  Clock,
  Plus,
  Sparkles,
  Trophy,
} from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { api } from '../lib/api'
import {
  CATEGORIES,
  EVENT_TYPES,
  buildReminderWhatsAppText,
  buildWhatsAppUrl,
  formatCountdown,
  formatRelativeTime,
} from '../lib/constants'
import { useToast } from '../components/Toast'
import { useTheme } from '../lib/theme'
import Avatar from '../components/Avatar'
import { TeamLeaderBadge } from '../components/LeadershipBadges'
import WhatsAppIcon from '../components/WhatsAppIcon'
import UpdateComposer from '../components/UpdateComposer'
import UpdateCard from '../components/UpdateCard'
import PraiseModal from '../components/PraiseModal'
import EventModal from '../components/EventModal'

export default function OverviewPage() {
  const toast = useToast()
  const { isDark } = useTheme()
  const [data, setData] = useState(null)
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [eventModalOpen, setEventModalOpen] = useState(false)
  const [praiseCtx, setPraiseCtx] = useState({ open: false })
  const [runningSmart, setRunningSmart] = useState(false)

  const load = useCallback(async () => {
    try {
      const [ov, uList] = await Promise.all([api.overview(), api.users()])
      setData(ov)
      setUsers(uList)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => {
    load()
    const timer = setInterval(load, 20000)
    return () => clearInterval(timer)
  }, [load])

  const handleSmartCheck = async () => {
    setRunningSmart(true)
    try {
      const res = await api.generateSmartReminders()
      if (res.created_count > 0) {
        toast.success(`Created ${res.created_count} smart reminder(s)!`)
      } else {
        toast.info('All deadlines & check-ins already covered!')
      }
      load()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setRunningSmart(false)
    }
  }

  const handleCompleteReminder = async (rem) => {
    try {
      await api.updateReminder(rem.id, { status: 'done', post_update: Boolean(rem.event_id) })
      toast.success('Reminder marked done!')
      load()
    } catch (err) {
      toast.error(err.message)
    }
  }

  if (loading || !data) {
    return (
      <div className="space-y-5">
        <div className="h-10 w-64 rounded-xl bg-slate-200/70 animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 rounded-2xl bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
        <div className="h-64 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      </div>
    )
  }

  const chartData = (data.category_readiness || []).map((c) => ({
    name: CATEGORIES[c.category]?.label || c.category,
    Done: c.done,
    Remaining: Math.max(0, c.total - c.done),
  }))

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
            Command Center
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Live readiness across hackathons, competitions, and paper presentations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleSmartCheck}
            disabled={runningSmart}
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50 transition cursor-pointer"
          >
            <BellRing className="h-3.5 w-3.5" />
            {runningSmart ? 'Scanning...' : 'Smart Check'}
          </button>
          <button
            onClick={() => setPraiseCtx({ open: true })}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100 transition cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Praise Teammate
          </button>
          <button
            onClick={() => setEventModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm shadow-indigo-500/20 hover:bg-indigo-700 transition cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            New Track
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="card-surface rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Active Tracks</span>
            <Trophy className="h-4 w-4 text-indigo-600" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-bold text-slate-900">{data.active_events_count}</span>
            <span className="text-xs font-semibold text-indigo-600">{data.overall_readiness_pct}% ready</span>
          </div>
          <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-indigo-600 transition-all duration-500"
              style={{ width: `${data.overall_readiness_pct}%` }}
            />
          </div>
        </div>

        <div className="card-surface rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Pulse Updates</span>
            <Activity className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-bold text-slate-900">{data.updates_this_week}</span>
            <span className="text-xs text-slate-500">this week</span>
          </div>
          <div className="mt-2 text-xs text-slate-500">
            {data.total_updates} total check-ins logged
          </div>
        </div>

        <Link to="/reminders" className="card-surface card-hover rounded-2xl p-5 block">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Open Reminders</span>
            {data.overdue_reminders_count > 0 ? (
              <AlertTriangle className="h-4 w-4 text-rose-600" />
            ) : (
              <BellRing className="h-4 w-4 text-amber-600" />
            )}
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-bold text-slate-900">{data.open_reminders_count}</span>
            {data.overdue_reminders_count > 0 ? (
              <span className="text-xs font-semibold text-rose-600">{data.overdue_reminders_count} overdue</span>
            ) : (
              <span className="text-xs text-emerald-600">all on track</span>
            )}
          </div>
          <div className="mt-2 text-xs text-slate-500">Click to nudge or snooze →</div>
        </Link>

        <Link to="/praise" className="card-surface card-hover rounded-2xl p-5 block">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Team Praise</span>
            <Award className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-bold text-slate-900">{data.praise_count}</span>
            <span className="text-xs text-amber-700 font-medium">kudos sent</span>
          </div>
          <div className="mt-2 text-xs text-slate-500">View leaderboard →</div>
        </Link>
      </div>

      {/* Upcoming Events Strip */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-display text-lg font-bold text-slate-900">Active Participations</h2>
          <Link to="/events" className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700">
            All tracks <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {data.upcoming_events.length === 0 ? (
          <div className="card-surface rounded-2xl py-10 px-6 text-center">
            <Trophy className="h-9 w-9 text-slate-300 mx-auto mb-2.5" />
            <h3 className="font-display text-base font-bold text-slate-800">No active tracks yet</h3>
            <p className="mt-1 text-xs text-slate-500">
              Create your first hackathon, competition, or paper presentation to start tracking progress.
            </p>
            <button
              onClick={() => setEventModalOpen(true)}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
            >
              <Plus className="h-4 w-4" /> New Track
            </button>
          </div>
        ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {data.upcoming_events.map((ev) => {
            const typeMeta = EVENT_TYPES[ev.event_type] || EVENT_TYPES.hackathon
            const countdown = formatCountdown(ev.submission_deadline)
            return (
              <Link
                key={ev.id}
                to={`/events/${ev.id}`}
                className="card-surface card-hover rounded-2xl p-5 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${typeMeta.badgeClass}`}>
                      {typeMeta.label}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 font-mono text-[11px] font-semibold ${
                        countdown.urgent ? 'text-rose-600' : 'text-slate-500'
                      }`}
                    >
                      <Clock className="h-3 w-3" />
                      {countdown.label}
                    </span>
                  </div>
                  <h3 className="mt-3 font-display text-base font-bold text-slate-900 leading-snug">
                    {ev.title}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500 truncate">{ev.organizer || ev.stage}</p>
                  {ev.leader && (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
                      <span className="font-semibold text-slate-800 truncate">{ev.leader.name}</span>
                      <TeamLeaderBadge />
                    </div>
                  )}
                </div>

                <div className="mt-4">
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-medium text-slate-600">
                      Readiness · {ev.deliverables_done}/{ev.deliverables_total} done
                    </span>
                    <span className="font-mono font-bold text-slate-900">{ev.readiness_pct}%</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full ${typeMeta.barClass} transition-all duration-500`}
                      style={{ width: `${ev.readiness_pct}%` }}
                    />
                  </div>
                  <div className="mt-3 flex items-center justify-between">
                    <div className="flex -space-x-2">
                      {(ev.members || []).slice(0, 4).map((m) => (
                        <Avatar key={m.id} user={m.user} size="xs" />
                      ))}
                    </div>
                    <span className="text-[11px] text-slate-500">
                      {ev.updates_count} {ev.updates_count === 1 ? 'update' : 'updates'} · {ev.open_reminders_count} {ev.open_reminders_count === 1 ? 'reminder' : 'reminders'}
                    </span>
                  </div>
                </div>
              </Link>
            )
          })}
        </div>
        )}
      </div>

      {/* Main 2-column grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Left: Composer + Live Feed */}
        <div className="xl:col-span-7 space-y-4">
          <UpdateComposer
            events={data.upcoming_events}
            compact
            onCreated={load}
          />

          <div className="flex items-center justify-between pt-1">
            <h2 className="font-display text-lg font-bold text-slate-900">Latest Team Pulse</h2>
            <Link to="/feed" className="text-xs font-semibold text-indigo-600 hover:text-indigo-700">
              Full feed →
            </Link>
          </div>

          <div className="space-y-3">
            {data.recent_updates.length === 0 ? (
              <div className="card-surface rounded-2xl py-10 px-6 text-center text-xs text-slate-500">
                No updates posted yet — create a track above and share your first check-in!
              </div>
            ) : data.recent_updates.map((u) => (
              <UpdateCard
                key={u.id}
                update={u}
                onUpdated={(updated) =>
                  setData((prev) => ({
                    ...prev,
                    recent_updates: prev.recent_updates.map((item) =>
                      item.id === updated.id ? updated : item
                    ),
                  }))
                }
                onDeleted={load}
                onPraise={(target) =>
                  setPraiseCtx({
                    open: true,
                    defaultRecipientId: target.author?.id,
                    defaultEventId: target.event_id,
                    updateId: target.id,
                  })
                }
              />
            ))}
          </div>
        </div>

        {/* Right: Reminders + Chart + Praise + Mini Leaderboard */}
        <div className="xl:col-span-5 space-y-5">
          {/* Action Reminders */}
          <div className="card-surface rounded-2xl p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
                <BellRing className="h-4 w-4 text-rose-500" />
                Upcoming Reminders
              </h2>
              <Link to="/reminders" className="text-xs font-semibold text-indigo-600 hover:text-indigo-700">
                Manage →
              </Link>
            </div>
            {data.pending_reminders.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-500">All caught up — zero open reminders!</p>
            ) : (
              <div className="space-y-2.5">
                {data.pending_reminders.map((rem) => {
                  const cd = formatCountdown(rem.snoozed_until || rem.due_at)
                  return (
                    <div
                      key={rem.id}
                      className={`rounded-xl border p-3 flex items-start justify-between gap-2.5 ${
                        rem.is_overdue
                          ? 'border-rose-200 bg-rose-50/50'
                          : 'border-slate-200 bg-slate-50/50'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 leading-snug">{rem.title}</div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                          {rem.assignee && <span>@{rem.assignee.name}</span>}
                          <span className={rem.is_overdue ? 'font-semibold text-rose-600' : ''}>
                            {cd.label}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <a
                          href={buildWhatsAppUrl({
                            phone: rem.assignee?.whatsapp_number || '',
                            text: buildReminderWhatsAppText(rem),
                          })}
                          target="_blank"
                          rel="noreferrer"
                          title={
                            rem.assignee?.whatsapp_number
                              ? `Remind ${rem.assignee.name} on WhatsApp`
                              : 'Share reminder on WhatsApp'
                          }
                          className="rounded-lg border border-emerald-200 bg-emerald-50 p-1.5 text-emerald-700 hover:bg-emerald-100 transition"
                        >
                          <WhatsAppIcon className="h-3.5 w-3.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() => handleCompleteReminder(rem)}
                          title="Mark complete"
                          className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-400 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-600 transition cursor-pointer"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {/* Category Readiness Chart */}
          {chartData.length > 0 && (
            <div className="card-surface rounded-2xl p-5">
              <h2 className="font-display text-base font-bold text-slate-900 mb-3">
                Deliverables by Area
              </h2>
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 4, right: 8, left: -24, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={isDark ? '#263248' : '#E2E8F0'} />
                    <XAxis dataKey="name" tick={{ fontSize: 10, fill: isDark ? '#94A3B8' : '#64748B' }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: isDark ? '#94A3B8' : '#64748B' }} axisLine={false} tickLine={false} />
                    <Tooltip
                      cursor={{ fill: isDark ? 'rgba(99, 102, 241, 0.08)' : 'rgba(15, 23, 42, 0.04)' }}
                      contentStyle={{
                        borderRadius: '12px',
                        border: isDark ? '1px solid #2A3750' : '1px solid #E2E8F0',
                        backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
                        color: isDark ? '#F1F5F9' : '#0F172A',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="Done" stackId="a" fill={isDark ? '#6366F1' : '#4F46E5'} radius={[0, 0, 4, 4]} />
                    <Bar dataKey="Remaining" stackId="a" fill={isDark ? '#243248' : '#E2E8F0'} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Participation Leaderboard */}
          <div className="card-surface rounded-2xl p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-display text-base font-bold text-slate-900">Team Pulse Board</h2>
              <Link to="/praise" className="text-xs font-semibold text-indigo-600 hover:text-indigo-700">
                Praise wall →
              </Link>
            </div>
            <div className="space-y-2.5">
              {data.leaderboard.slice(0, 5).map((row, idx) => (
                <div key={row.user.id} className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-5 text-center font-mono text-xs font-bold text-slate-400">
                      {idx + 1}
                    </span>
                    <Avatar user={row.user} size="sm" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 truncate">{row.user.name}</div>
                      <div className="text-[11px] text-slate-500">
                        {row.updates_count} updates · {row.praise_received} kudos · {formatRelativeTime(row.last_active_at)}
                      </div>
                    </div>
                  </div>
                  <span className="rounded-lg bg-indigo-50 px-2 py-1 font-mono text-xs font-bold text-indigo-700">
                    {row.score}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <EventModal
        open={eventModalOpen}
        onClose={() => setEventModalOpen(false)}
        users={users}
        onSaved={load}
      />

      <PraiseModal
        open={praiseCtx.open}
        onClose={() => setPraiseCtx({ open: false })}
        users={users}
        events={data.upcoming_events}
        defaultRecipientId={praiseCtx.defaultRecipientId}
        defaultEventId={praiseCtx.defaultEventId}
        updateId={praiseCtx.updateId}
        onCreated={load}
      />
    </div>
  )
}
