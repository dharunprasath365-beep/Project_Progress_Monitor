import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Clock, Play, Trophy } from 'lucide-react'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { formatRelativeTime } from '../lib/constants'
import { GAMES, getGameMeta } from '../lib/gamesCatalog'
import { useToast } from '../components/Toast'
import Avatar from '../components/Avatar'

export default function GamesLeaderboardPage() {
  const { user: currentUser } = useAuth()
  const toast = useToast()
  const [searchParams, setSearchParams] = useSearchParams()
  const initialKey = getGameMeta(searchParams.get('game'))?.key || 'snake'
  const [selectedKey, setSelectedKey] = useState(initialKey)
  const [leaderboards, setLeaderboards] = useState([])
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    try {
      const res = await api.gamesLeaderboard()
      setLeaderboards(res.leaderboards || [])
    } catch (err) {
      toast.error(err.message)
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => {
    load()
  }, [load])

  const selectGame = (key) => {
    setSelectedKey(key)
    setSearchParams({ game: key }, { replace: true })
  }

  const meta = getGameMeta(selectedKey) || GAMES[0]
  const board = leaderboards.find((lb) => lb.game_key === meta.key)

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/games"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-indigo-600 transition"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to All Games
        </Link>
        <Link
          to="/games/recent"
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
        >
          <Clock className="h-3.5 w-3.5" /> Recent Plays
        </Link>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 flex items-center gap-2.5">
            <Trophy className="h-7 w-7 text-amber-500" />
            Best Scores
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Personal-best rankings shared only with your teammates.
          </p>
        </div>

        <Link
          to={`/games/${meta.key}`}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 transition self-start sm:self-auto"
        >
          <Play className="h-3.5 w-3.5" /> Play {meta.label}
        </Link>
      </div>

      {/* Game Selector Pills */}
      <div className="flex flex-wrap gap-1.5">
        {GAMES.map((g) => (
          <button
            key={g.key}
            type="button"
            onClick={() => selectGame(g.key)}
            className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
              selectedKey === g.key
                ? 'border-indigo-600 bg-indigo-600 text-white'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            {g.label}
          </button>
        ))}
      </div>

      {/* Dedicated Ranking List */}
      <div className="card-surface rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="font-display text-base font-bold text-slate-900">
            {meta.label} Leaderboard
          </div>
          <span className="text-[11px] font-medium text-slate-500">
            {meta.lowerIsBetter ? 'Lowest ms ranks #1' : 'Highest score ranks #1'}
          </span>
        </div>

        {loading ? (
          <div className="py-12 text-center text-xs text-slate-400">Loading rankings...</div>
        ) : !board || board.entries.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-3">
            <Trophy className="h-9 w-9 text-slate-300 mx-auto" />
            <div className="text-sm font-semibold text-slate-800">No scores recorded yet</div>
            <p className="text-xs text-slate-500">Be the first teammate on the {meta.label} board!</p>
            <Link
              to={`/games/${meta.key}`}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Play className="h-3.5 w-3.5" /> Play {meta.label}
            </Link>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {board.entries.map((entry, idx) => {
              const isMe = entry.user?.id === currentUser?.id
              return (
                <div
                  key={entry.id}
                  className={`px-5 py-3.5 flex items-center justify-between gap-4 ${
                    isMe ? 'bg-indigo-50/40' : 'hover:bg-slate-50/60'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-8 text-center font-mono text-sm font-bold text-slate-500 shrink-0">
                      {idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`}
                    </span>
                    <Avatar user={entry.user} size="md" />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 truncate">
                        {entry.user?.name}
                        {isMe && (
                          <span className="ml-1.5 rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700">
                            You
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 truncate">
                        {entry.detail ? `${entry.detail} · ` : ''}{formatRelativeTime(entry.created_at)}
                      </div>
                    </div>
                  </div>
                  <span className="font-mono text-base font-extrabold text-indigo-700 shrink-0">
                    {entry.score} <span className="text-xs font-semibold text-slate-500">{meta.unit}</span>
                  </span>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
