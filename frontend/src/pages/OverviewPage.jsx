import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  AlertTriangle,
  Award,
  BellRing,
  ChevronDown,
  ChevronUp,
  Layers,
  Plus,
  Search,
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
import { useAuth } from '../lib/auth'
import { useTheme } from '../lib/theme'
import { CATEGORIES, formatRelativeTime } from '../lib/constants'
import { useToast } from '../components/Toast'
import Avatar from '../components/Avatar'
import EventWorkspaceRow from '../components/EventWorkspaceRow'
import PraiseModal from '../components/PraiseModal'
import EventModal from '../components/EventModal'

const STATUS_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'active', label: 'Active' },
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'completed', label: 'Completed' },
  { key: 'pinned', label: 'Pinned' },
]

export default function OverviewPage() {
  const toast = useToast()
  const { user } = useAuth()
  const { isDark } = useTheme()
  const [data, setData] = useState(null)
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [eventModalOpen, setEventModalOpen] = useState(false)
  const [praiseCtx, setPraiseCtx] = useState({ open: false })
  const [runningSmart, setRunningSmart] = useState(false)

  // Calm per-user workspace view state
  const pinStorageKey = `hackpulse_pinned_events_${user?.id || 'anon'}`
  const [pinnedIds, setPinnedIds] = useState([])
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [singleFocus, setSingleFocus] = useState(true)
  const [expandedIds, setExpandedIds] = useState([])
  const [summaryOpen, setSummaryOpen] = useState(false)
  const [autoExpandedOnce, setAutoExpandedOnce] = useState(false)

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(pinStorageKey) || '[]')
      if (Array.isArray(saved)) setPinnedIds(saved)
    } catch {
      setPinnedIds([])
    }
  }, [pinStorageKey])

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
    const timer = setInterval(load, 25000)
    return () => clearInterval(timer)
  }, [load])

  // If the user has only 1 event, automatically open it once so they see everything cleanly
  useEffect(() => {
    if (!autoExpandedOnce && data?.upcoming_events) {
      setAutoExpandedOnce(true)
      if (data.upcoming_events.length === 1) {
        setExpandedIds([data.upcoming_events[0].id])
      }
    }
  }, [data, autoExpandedOnce])

  const handleTogglePin = (eventId) => {
    setPinnedIds((prev) => {
      const next = prev.includes(eventId)
        ? prev.filter((id) => id !== eventId)
        : [eventId, ...prev]
      try {
        localStorage.setItem(pinStorageKey, JSON.stringify(next))
      } catch {
        // Ignore storage quota errors
      }
      return next
    })
  }

  const handleToggleExpand = (eventId) => {
    setExpandedIds((prev) => {
      if (prev.includes(eventId)) return prev.filter((id) => id !== eventId)
      return singleFocus ? [eventId] : [...prev, eventId]
    })
  }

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

  const allEvents = useMemo(() => data?.upcoming_events || [], [data])

  const filteredEvents = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = allEvents.filter((ev) => {
      if (statusFilter === 'pinned' && !pinnedIds.includes(ev.id)) return false
      if (statusFilter === 'active' && ev.status !== 'active') return false
      if (statusFilter === 'upcoming' && ev.status !== 'upcoming') return false
      if (statusFilter === 'completed' && !['completed', 'submitted'].includes(ev.status)) return false
      if (q) {
        const hay = `${ev.title} ${ev.organizer || ''} ${ev.venue || ''} ${ev.event_type} ${ev.leader?.name || ''}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
    // Float pinned events neatly to the top while preserving deadline order within each group
    return [...list].sort((a, b) => {
      const ap = pinnedIds.includes(a.id) ? 0 : 1
      const bp = pinnedIds.includes(b.id) ? 0 : 1
      return ap - bp
    })
  }, [allEvents, search, statusFilter, pinnedIds])

  if (loading || !data) {
    return (
      <div className="space-y-4">
        <div className="h-10 w-64 rounded-xl bg-slate-200/70 animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 rounded-2xl bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-28 rounded-2xl bg-white border border-slate-200 animate-pulse" />
        ))}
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
            My Event Workspaces
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Each event you participate in stays neatly isolated in its own row so nothing gets mixed up.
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
            Rate Teammate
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

      {/* Compact KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="card-surface rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Active Events
            </span>
            <Trophy className="h-4 w-4 text-indigo-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-bold text-slate-900">
              {data.active_events_count}
            </span>
            <span className="text-xs font-semibold text-indigo-600">
              {allEvents.length} total
            </span>
          </div>
        </div>

        <div className="card-surface rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Avg Readiness
            </span>
            <Activity className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-bold text-slate-900">
              {data.overall_readiness_pct}%
            </span>
            <span className="text-xs text-slate-500">{data.updates_this_week} updates/wk</span>
          </div>
        </div>

        <Link to="/reminders" className="card-surface card-hover rounded-2xl p-4 block">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Open Reminders
            </span>
            {data.overdue_reminders_count > 0 ? (
              <AlertTriangle className="h-4 w-4 text-rose-600" />
            ) : (
              <BellRing className="h-4 w-4 text-amber-600" />
            )}
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-bold text-slate-900">
              {data.open_reminders_count}
            </span>
            {data.overdue_reminders_count > 0 ? (
              <span className="text-xs font-semibold text-rose-600">
                {data.overdue_reminders_count} overdue
              </span>
            ) : (
              <span className="text-xs text-emerald-600">all on track</span>
            )}
          </div>
        </Link>

        <Link to="/praise" className="card-surface card-hover rounded-2xl p-4 block">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Team Ratings
            </span>
            <Award className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-bold text-slate-900">
              {data.praise_count}
            </span>
            <span className="text-xs text-amber-700 font-medium">star reviews</span>
          </div>
        </Link>
      </div>

      {/* Controls Bar: Filter, Search & Single-Focus Isolation Toggle */}
      {allEvents.length > 0 && (
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {STATUS_FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => setStatusFilter(f.key)}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  statusFilter === f.key
                    ? 'border-indigo-600 bg-indigo-600 text-white'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {f.label}
                {f.key === 'pinned' && pinnedIds.length > 0 ? ` (${pinnedIds.length})` : ''}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:w-56">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter your events..."
                className="w-full rounded-xl border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            {allEvents.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  setSingleFocus((prev) => {
                    const next = !prev
                    if (next && expandedIds.length > 1) {
                      setExpandedIds([expandedIds[0]])
                    }
                    return next
                  })
                }}
                title="When ON, expanding one event automatically collapses the others so you stay focused."
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition cursor-pointer shrink-0 ${
                  singleFocus
                    ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                {singleFocus ? 'Single Focus: ON' : 'Single Focus: OFF'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Isolated Row-by-Row Event Workspaces */}
      <div className="space-y-3">
        {allEvents.length === 0 ? (
          <div className="card-surface rounded-2xl py-14 px-6 text-center">
            <Trophy className="h-10 w-10 text-slate-300 mx-auto mb-3" />
            <h2 className="font-display text-lg font-bold text-slate-900">
              No participating events yet
            </h2>
            <p className="mt-1 max-w-md mx-auto text-xs text-slate-500">
              Create your first hackathon, competition, or paper presentation. Each track gets its own clean, isolated row so tasks and deadlines never clash.
            </p>
            <button
              onClick={() => setEventModalOpen(true)}
              className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              New Track
            </button>
          </div>
        ) : filteredEvents.length === 0 ? (
          <div className="card-surface rounded-2xl py-10 px-6 text-center text-xs text-slate-500">
            No events match your current filter.{' '}
            <button
              type="button"
              onClick={() => {
                setSearch('')
                setStatusFilter('all')
              }}
              className="font-semibold text-indigo-600 underline cursor-pointer"
            >
              Reset filters
            </button>
          </div>
        ) : (
          filteredEvents.map((ev) => (
            <EventWorkspaceRow
              key={ev.id}
              event={ev}
              pinned={pinnedIds.includes(ev.id)}
              expanded={expandedIds.includes(ev.id)}
              onTogglePin={handleTogglePin}
              onToggleExpand={() => handleToggleExpand(ev.id)}
              onChanged={load}
              onPraise={(targetEvent) =>
                setPraiseCtx({ open: true, defaultEventId: targetEvent.id })
              }
            />
          ))
        )}
      </div>

      {/* Collapsible Cross-Event Summary (keeps main workspace calm & uncluttered) */}
      {allEvents.length > 0 && (
        <div className="card-surface rounded-2xl overflow-hidden">
          <button
            type="button"
            onClick={() => setSummaryOpen((v) => !v)}
            className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-slate-50/70 transition cursor-pointer"
          >
            <div>
              <h2 className="font-display text-sm font-bold text-slate-900">
                Cross-Event Insights &amp; Team Pulse Board
              </h2>
              <p className="text-[11px] text-slate-500">
                Kept tucked away so your individual event rows stay calm and uncluttered.
              </p>
            </div>
            {summaryOpen ? (
              <ChevronUp className="h-4 w-4 text-slate-400" />
            ) : (
              <ChevronDown className="h-4 w-4 text-slate-400" />
            )}
          </button>

          {summaryOpen && (
            <div className="p-5 pt-2 border-t border-slate-100 grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7">
                <h3 className="font-display text-sm font-bold text-slate-900 mb-3">
                  Deliverables by Area (Across Your Tracks)
                </h3>
                {chartData.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-500">
                    Add deliverables inside any event row to see readiness by category.
                  </p>
                ) : (
                  <div className="h-52 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={chartData} margin={{ top: 4, right: 8, left: -24, bottom: 0 }}>
                        <CartesianGrid
                          strokeDasharray="3 3"
                          vertical={false}
                          stroke={isDark ? '#263248' : '#E2E8F0'}
                        />
                        <XAxis
                          dataKey="name"
                          tick={{ fontSize: 10, fill: isDark ? '#94A3B8' : '#64748B' }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          allowDecimals={false}
                          tick={{ fontSize: 11, fill: isDark ? '#94A3B8' : '#64748B' }}
                          axisLine={false}
                          tickLine={false}
                        />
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
                )}
              </div>

              <div className="lg:col-span-5">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-display text-sm font-bold text-slate-900">
                    Team Pulse Board
                  </h3>
                  <Link to="/praise" className="text-xs font-semibold text-indigo-600 hover:text-indigo-700">
                    Ratings board →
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
                          <div className="text-xs font-semibold text-slate-900 truncate">
                            {row.user.name}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {row.updates_count} updates · {row.praise_received} kudos ·{' '}
                            {formatRelativeTime(row.last_active_at)}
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
          )}
        </div>
      )}

      <EventModal
        open={eventModalOpen}
        onClose={() => setEventModalOpen(false)}
        users={users}
        onSaved={(saved) => {
          load()
          if (saved?.id) {
            setExpandedIds([saved.id])
          }
        }}
      />

      <PraiseModal
        open={praiseCtx.open}
        onClose={() => setPraiseCtx({ open: false })}
        users={users}
        events={allEvents}
        defaultRecipientId={praiseCtx.defaultRecipientId}
        defaultEventId={praiseCtx.defaultEventId}
        updateId={praiseCtx.updateId}
        onCreated={load}
      />
    </div>
  )
}
