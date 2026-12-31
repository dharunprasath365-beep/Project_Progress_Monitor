import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Clock, Play, Trophy } from 'lucide-react'
import { api } from '../lib/api'
import { formatRelativeTime } from '../lib/constants'
import { getGameMeta } from '../lib/gamesCatalog'
import { useToast } from '../components/Toast'
import Avatar from '../components/Avatar'

export default function GamesRecentPage() {
  const toast = useToast()
  const [recentPlays, setRecentPlays] = useState([])
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    try {
      const res = await api.gamesLeaderboard()
      setRecentPlays(res.recent_plays || [])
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
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/games"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-indigo-600 transition"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to All Games
        </Link>
        <Link
          to="/games/leaderboard"
          className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 transition"
        >
          <Trophy className="h-3.5 w-3.5" /> Best Scores
        </Link>
      </div>

      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 flex items-center gap-2.5">
          <Clock className="h-7 w-7 text-indigo-600" />
          Recent Team Plays
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          See what your teammates played recently and jump in to beat their score.
        </p>
      </div>

      <div className="card-surface rounded-2xl overflow-hidden">
        {loading ? (
          <div className="py-12 text-center text-xs text-slate-400">Loading recent plays...</div>
        ) : recentPlays.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-3">
            <Clock className="h-9 w-9 text-slate-300 mx-auto" />
            <div className="text-sm font-semibold text-slate-800">No games played yet</div>
            <p className="text-xs text-slate-500">Start a quick break game to kick off the activity feed.</p>
            <Link
              to="/games"
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              Browse Games
            </Link>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {recentPlays.map((play) => {
              const meta = getGameMeta(play.game_key)
              const Icon = meta?.icon
              return (
                <div
                  key={play.id}
                  className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/60"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar user={play.user} size="md" />
                    <div className="min-w-0">
                      <div className="text-sm text-slate-900">
                        <span className="font-semibold">{play.user?.name}</span>{' '}
                        <span className="text-slate-500">played</span>{' '}
                        <span className="font-semibold text-indigo-700">{meta?.label || play.game_key}</span>
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold text-slate-700">
                          {play.score} {meta?.unit || ''}
                        </span>
                        {play.detail && <span>· {play.detail}</span>}
                        <span>· {formatRelativeTime(play.created_at)}</span>
                      </div>
                    </div>
                  </div>

                  {meta && (
                    <Link
                      to={`/games/${meta.key}`}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 transition shrink-0 self-start sm:self-center"
                    >
                      {Icon && <Icon className="h-3.5 w-3.5" />}
                      <Play className="h-3 w-3" /> Beat Score
                    </Link>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
