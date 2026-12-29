import { useCallback, useEffect, useState } from 'react'
import { Award, BellRing, Sparkles, Trophy } from 'lucide-react'
import { api } from '../lib/api'
import { formatRelativeTime } from '../lib/constants'
import { useToast } from '../components/Toast'
import Avatar from '../components/Avatar'
import PraiseModal from '../components/PraiseModal'
import ReminderModal from '../components/ReminderModal'

export default function PraisePage() {
  const toast = useToast()
  const [praises, setPraises] = useState([])
  const [board, setBoard] = useState([])
  const [users, setUsers] = useState([])
  const [events, setEvents] = useState([])
  const [praiseCtx, setPraiseCtx] = useState({ open: false })
  const [nudgeCtx, setNudgeCtx] = useState({ open: false })
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    try {
      const [pr, lb, uList, evList] = await Promise.all([
        api.praises(),
        api.leaderboard(),
        api.users(),
        api.events(),
      ])
      setPraises(pr)
      setBoard(lb)
      setUsers(uList)
      setEvents(evList)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => {
    load()
  }, [load])

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
            Praise Wall &amp; Leaderboard
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Recognize fast shippers, PPT wizards, bug slayers, and keep team morale sky-high.
          </p>
        </div>

        <button
          onClick={() => setPraiseCtx({ open: true })}
          className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-amber-600 transition cursor-pointer"
        >
          <Sparkles className="h-4 w-4" /> Send Kudos
        </button>
      </div>

      {/* Leaderboard */}
      <div className="card-surface rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
            <Trophy className="h-4 w-4 text-amber-500" /> Participation Scoreboard
          </h2>
          <span className="text-[11px] text-slate-400">
            Update ×10 · Deliverable ×18 · Reaction ×3 · Praise ×12
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <th className="px-5 py-3">Rank</th>
                <th className="px-5 py-3">Teammate</th>
                <th className="px-4 py-3 text-center">Updates</th>
                <th className="px-4 py-3 text-center">Done</th>
                <th className="px-4 py-3 text-center">Reactions</th>
                <th className="px-4 py-3 text-center">Kudos</th>
                <th className="px-4 py-3 text-center">Points</th>
                <th className="px-5 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400 text-xs">Loading scoreboard...</td>
                </tr>
              ) : (
                board.map((row, idx) => (
                  <tr key={row.user.id} className="hover:bg-slate-50/60 transition">
                    <td className="px-5 py-3.5 font-mono text-sm font-bold text-slate-500">
                      {idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <Avatar user={row.user} size="sm" />
                        <div>
                          <div className="font-semibold text-slate-900">{row.user.name}</div>
                          <div className="text-[11px] text-slate-500">
                            {row.user.role_title} · last active {formatRelativeTime(row.last_active_at)}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-center font-mono text-xs font-semibold text-slate-700">{row.updates_count}</td>
                    <td className="px-4 py-3.5 text-center font-mono text-xs font-semibold text-slate-700">{row.deliverables_done}</td>
                    <td className="px-4 py-3.5 text-center font-mono text-xs font-semibold text-slate-700">{row.reactions_received}</td>
                    <td className="px-4 py-3.5 text-center font-mono text-xs font-semibold text-amber-700">{row.praise_received}</td>
                    <td className="px-4 py-3.5 text-center">
                      <span className="rounded-lg bg-indigo-50 px-2.5 py-1 font-mono text-xs font-bold text-indigo-700">
                        {row.score}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap space-x-1.5">
                      <button
                        onClick={() => setPraiseCtx({ open: true, defaultRecipientId: row.user.id })}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100 cursor-pointer"
                      >
                        <Award className="h-3 w-3" /> Praise
                      </button>
                      {row.needs_checkin && (
                        <button
                          onClick={() =>
                            setNudgeCtx({
                              open: true,
                              defaults: {
                                assigneeId: row.user.id,
                                title: `Quick check-in nudge for ${row.user.name}`,
                                message: 'Haven’t seen a pulse update in a while — share how your part is going!',
                                kind: 'nudge',
                              },
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                        >
                          <BellRing className="h-3 w-3" /> Nudge
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Praise Wall Grid */}
      <div>
        <h2 className="font-display text-lg font-bold text-slate-900 mb-3">Recent Shoutouts</h2>
        {praises.length === 0 ? (
          <div className="card-surface rounded-2xl py-12 text-center text-sm text-slate-500">
            No shoutouts yet — send your first kudos to celebrate a teammate!
          </div>
        ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {praises.map((p) => (
            <div
              key={p.id}
              className="card-surface rounded-2xl p-5 border-amber-200/80 bg-gradient-to-br from-amber-50/55 via-white to-orange-50/35 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900">
                    <Award className="h-3.5 w-3.5" /> {p.badge}
                  </span>
                  <span className="text-[11px] text-slate-400">{formatRelativeTime(p.created_at)}</span>
                </div>
                <p className="text-sm leading-relaxed text-slate-800">“{p.message}”</p>
              </div>

              <div className="mt-4 pt-3 border-t border-amber-100 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Avatar user={p.to_user} size="sm" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 truncate">{p.to_user?.name}</div>
                    <div className="text-[11px] text-slate-500 truncate">from {p.from_user?.name}</div>
                  </div>
                </div>
                {p.event_title && (
                  <span className="rounded-md bg-white border border-slate-200 px-2 py-0.5 text-[10px] font-medium text-slate-600 truncate max-w-[120px]">
                    {p.event_title}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
        )}
      </div>

      <PraiseModal
        open={praiseCtx.open}
        onClose={() => setPraiseCtx({ open: false })}
        users={users}
        events={events}
        defaultRecipientId={praiseCtx.defaultRecipientId}
        onCreated={load}
      />
      <ReminderModal
        open={nudgeCtx.open}
        onClose={() => setNudgeCtx({ open: false })}
        users={users}
        events={events}
        defaults={nudgeCtx.defaults}
        onCreated={load}
      />
    </div>
  )
}
