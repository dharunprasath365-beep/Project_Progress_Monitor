import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Clock, Trophy } from 'lucide-react'
import { api } from '../lib/api'
import { GAMES, GAME_CATEGORIES } from '../lib/gamesCatalog'

export default function GamesPage() {
  const [category, setCategory] = useState('all')
  const [leaderboards, setLeaderboards] = useState([])

  const loadMeta = useCallback(async () => {
    try {
      const res = await api.gamesLeaderboard()
      setLeaderboards(res.leaderboards || [])
    } catch {
      // Hub stays browsable even if leaderboard fetch fails silently
    }
  }, [])

  useEffect(() => {
    loadMeta()
  }, [loadMeta])

  const visibleGames = useMemo(
    () => (category === 'all' ? GAMES : GAMES.filter((g) => g.category === category)),
    [category]
  )

  return (
    <div className="space-y-6">
      {/* Header with links to separate Leaderboard & Recent Plays pages */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
            Break Games
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Pick a quick game to clear your mind. Each game opens on its own clean screen.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/games/leaderboard"
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100 transition"
          >
            <Trophy className="h-3.5 w-3.5" />
            Best Scores
          </Link>
          <Link
            to="/games/recent"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
          >
            <Clock className="h-3.5 w-3.5" />
            Recent Plays
          </Link>
        </div>
      </div>

      {/* Category Filter Pills */}
      <div className="flex flex-wrap gap-1.5">
        {GAME_CATEGORIES.map((c) => (
          <button
            key={c.key}
            type="button"
            onClick={() => setCategory(c.key)}
            className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
              category === c.key
                ? 'border-indigo-600 bg-indigo-600 text-white'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>

      {/* Clean Games Directory Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {visibleGames.map((g) => {
          const Icon = g.icon
          const lb = leaderboards.find((x) => x.game_key === g.key)
          const top = lb?.entries?.[0]
          return (
            <Link
              key={g.key}
              to={`/games/${g.key}`}
              className="card-surface card-hover rounded-2xl p-5 flex flex-col justify-between gap-4 group"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className={`inline-flex h-10 w-10 items-center justify-center rounded-xl border ${g.tone}`}>
                    <Icon className="h-5 w-5" />
                  </span>
                  {top && (
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                      Best: {top.score} {g.unit}
                    </span>
                  )}
                </div>
                <h2 className="mt-4 font-display text-base font-bold text-slate-900 group-hover:text-indigo-700 transition">
                  {g.label}
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  {g.short}
                </p>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-slate-100 text-xs font-semibold text-indigo-600">
                <span>Play Now</span>
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </div>
            </Link>
          )
        })}
      </div>
    </div>
  )
}
