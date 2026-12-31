import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Clock, ExternalLink, Plus, Search, Trophy } from 'lucide-react'
import { api } from '../lib/api'
import { EVENT_TYPES, formatCountdown, safeHref } from '../lib/constants'
import { useToast } from '../components/Toast'
import Avatar from '../components/Avatar'
import EventModal from '../components/EventModal'
import { TeamLeaderBadge } from '../components/LeadershipBadges'

const TYPE_FILTERS = [
  { key: '', label: 'All Tracks' },
  { key: 'hackathon', label: 'Hackathons' },
  { key: 'competition', label: 'Competitions' },
  { key: 'paper', label: 'Paper Presentations' },
]

export default function EventsPage() {
  const toast = useToast()
  const [events, setEvents] = useState([])
  const [users, setUsers] = useState([])
  const [typeFilter, setTypeFilter] = useState('')
  const [search, setSearch] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    try {
      const [evList, uList] = await Promise.all([
        api.events({ event_type: typeFilter || undefined, search: search || undefined }),
        api.users(),
      ])
      setEvents(evList)
      setUsers(uList)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setLoading(false)
    }
  }, [typeFilter, search, toast])

  useEffect(() => {
    load()
  }, [load])

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
            Events &amp; Tracks
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage every hackathon, case competition, and paper presentation from ideation to submission.
          </p>
        </div>
        <button
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 transition cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          New Event
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {TYPE_FILTERS.map((f) => (
            <button
              key={f.key}
              onClick={() => setTypeFilter(f.key)}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                typeFilter === f.key
                  ? 'border-indigo-600 bg-indigo-600 text-white'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search events..."
            className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none"
          />
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-56 rounded-2xl bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : events.length === 0 ? (
        <div className="card-surface rounded-2xl py-16 px-6 text-center">
          <Trophy className="h-10 w-10 text-slate-300 mx-auto mb-3" />
          <h3 className="font-display text-lg font-bold text-slate-800">No matching events</h3>
          <p className="mt-1 text-sm text-slate-500">Create a hackathon, competition, or paper track to get started.</p>
          <button
            onClick={() => setModalOpen(true)}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Launch Track
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {events.map((ev) => {
            const typeMeta = EVENT_TYPES[ev.event_type] || EVENT_TYPES.hackathon
            const cd = formatCountdown(ev.submission_deadline)
            return (
              <div key={ev.id} className="card-surface card-hover rounded-2xl p-5 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${typeMeta.badgeClass}`}>
                      {typeMeta.label}
                    </span>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${
                      ev.status === 'active'
                        ? 'bg-emerald-50 text-emerald-700'
                        : ev.status === 'submitted'
                          ? 'bg-indigo-50 text-indigo-700'
                          : 'bg-slate-100 text-slate-600'
                    }`}>
                      {ev.status} · {ev.stage}
                    </span>
                  </div>

                  <Link to={`/events/${ev.id}`} className="block mt-3 group">
                    <h3 className="font-display text-lg font-bold text-slate-900 group-hover:text-indigo-700 transition">
                      {ev.title}
                    </h3>
                  </Link>
                  <p className="mt-1 text-xs text-slate-500">{ev.organizer || ev.venue || 'Team participation'}</p>
                  {ev.leader && (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
                      <Avatar user={ev.leader} size="xs" />
                      <span className="font-semibold text-slate-800">{ev.leader.name}</span>
                      <TeamLeaderBadge />
                    </div>
                  )}
                  {ev.description && (
                    <p className="mt-2.5 text-xs leading-relaxed text-slate-600 line-clamp-2">
                      {ev.description}
                    </p>
                  )}

                  {/* Quick links */}
                  <div className="mt-3 flex flex-wrap gap-2">
                    {safeHref(ev.event_url) && (
                      <a href={safeHref(ev.event_url)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-md bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100">
                        Event <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                    )}
                    {safeHref(ev.repo_url) && (
                      <a href={safeHref(ev.repo_url)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-indigo-50 hover:text-indigo-700">
                        Code <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                    )}
                    {safeHref(ev.deck_url) && (
                      <a href={safeHref(ev.deck_url)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-orange-50 hover:text-orange-700">
                        PPT <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                    )}
                    {safeHref(ev.paper_url) && (
                      <a href={safeHref(ev.paper_url)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-teal-50 hover:text-teal-700">
                        Paper <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                    )}
                  </div>
                </div>

                <div className="mt-5 pt-4 border-t border-slate-100">
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className={`inline-flex items-center gap-1 font-mono text-[11px] font-semibold ${cd.urgent ? 'text-rose-600' : 'text-slate-500'}`}>
                      <Clock className="h-3 w-3" /> {cd.label}
                    </span>
                    <span className="font-mono font-bold text-slate-900">{ev.readiness_pct}% ready</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${typeMeta.barClass}`}
                      style={{ width: `${ev.readiness_pct}%` }}
                    />
                  </div>
                  <div className="mt-3 flex items-center justify-between">
                    <div className="flex -space-x-2">
                      {(ev.members || []).slice(0, 4).map((m) => (
                        <Avatar key={m.id} user={m.user} size="xs" />
                      ))}
                    </div>
                    <Link
                      to={`/events/${ev.id}`}
                      className="text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                    >
                      Open Workspace →
                    </Link>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      <EventModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        users={users}
        onSaved={load}
      />
    </div>
  )
}
