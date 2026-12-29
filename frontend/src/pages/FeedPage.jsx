import { useCallback, useEffect, useState } from 'react'
import { RefreshCw, Search } from 'lucide-react'
import { api } from '../lib/api'
import { CATEGORIES } from '../lib/constants'
import { useToast } from '../components/Toast'
import UpdateComposer from '../components/UpdateComposer'
import UpdateCard from '../components/UpdateCard'
import PraiseModal from '../components/PraiseModal'

export default function FeedPage() {
  const toast = useToast()
  const [updates, setUpdates] = useState([])
  const [events, setEvents] = useState([])
  const [users, setUsers] = useState([])
  const [eventId, setEventId] = useState('')
  const [category, setCategory] = useState('')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [praiseCtx, setPraiseCtx] = useState({ open: false })

  const load = useCallback(async () => {
    try {
      const [upList, evList, uList] = await Promise.all([
        api.updates({
          event_id: eventId ? Number(eventId) : undefined,
          category: category || undefined,
          search: search || undefined,
        }),
        api.events(),
        api.users(),
      ])
      setUpdates(upList)
      setEvents(evList)
      setUsers(uList)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setLoading(false)
    }
  }, [eventId, category, search, toast])

  useEffect(() => {
    load()
    const timer = setInterval(load, 15000)
    return () => clearInterval(timer)
  }, [load])

  return (
    <div className="space-y-5 max-w-4xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
            Progress Feed
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Frequent team check-ins — react with emojis, drop replies, and celebrate milestones.
          </p>
        </div>
        <button
          onClick={load}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer self-start"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </button>
      </div>

      <UpdateComposer events={events} onCreated={load} />

      {/* Filter toolbar */}
      <div className="flex flex-wrap items-center gap-2.5">
        <select
          value={eventId}
          onChange={(e) => setEventId(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
        >
          <option value="">All Events</option>
          {events.map((ev) => (
            <option key={ev.id} value={ev.id}>{ev.title}</option>
          ))}
        </select>

        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
        >
          <option value="">All Categories</option>
          {Object.entries(CATEGORIES).map(([key, meta]) => (
            <option key={key} value={key}>{meta.label}</option>
          ))}
        </select>

        <div className="relative flex-1 min-w-[180px]">
          <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search updates (e.g. PPT, API, latency)..."
            className="w-full rounded-xl border border-slate-200 bg-white pl-8 pr-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
          />
        </div>
      </div>

      <div className="space-y-3.5">
        {loading ? (
          [1, 2, 3].map((i) => (
            <div key={i} className="h-36 rounded-2xl bg-white border border-slate-200 animate-pulse" />
          ))
        ) : updates.length === 0 ? (
          <div className="card-surface rounded-2xl py-14 text-center text-sm text-slate-500">
            No progress updates match your filter yet.
          </div>
        ) : (
          updates.map((u) => (
            <UpdateCard
              key={u.id}
              update={u}
              onUpdated={(updated) =>
                setUpdates((prev) => prev.map((x) => (x.id === updated.id ? updated : x)))
              }
              onDeleted={(id) => setUpdates((prev) => prev.filter((x) => x.id !== id))}
              onPraise={(target) =>
                setPraiseCtx({
                  open: true,
                  defaultRecipientId: target.author?.id,
                  defaultEventId: target.event_id,
                  updateId: target.id,
                })
              }
            />
          ))
        )}
      </div>

      <PraiseModal
        open={praiseCtx.open}
        onClose={() => setPraiseCtx({ open: false })}
        users={users}
        events={events}
        defaultRecipientId={praiseCtx.defaultRecipientId}
        defaultEventId={praiseCtx.defaultEventId}
        updateId={praiseCtx.updateId}
        onCreated={load}
      />
    </div>
  )
}
