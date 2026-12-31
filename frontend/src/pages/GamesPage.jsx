import { useCallback, useEffect, useState } from 'react'
import { Brain, Gamepad2, Shuffle, Trophy, Zap } from 'lucide-react'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { formatRelativeTime } from '../lib/constants'
import { useToast } from '../components/Toast'
import Avatar from '../components/Avatar'
import {
  MemoryMatchGame,
  TechTriviaGame,
  ReactionRushGame,
  WordScrambleGame,
} from '../components/MiniGames'

const GAMES = [
  {
    key: 'reaction',
    label: 'Reaction Rush',
    short: 'Reflex test (ms)',
    icon: Zap,
    tone: 'text-emerald-600 bg-emerald-50 border-emerald-200',
    unit: 'ms',
    lowerIsBetter: true,
  },
  {
    key: 'memory',
    label: 'Memory Match',
    short: '8 hackathon pairs',
    icon: Brain,
    tone: 'text-indigo-600 bg-indigo-50 border-indigo-200',
    unit: 'pts',
    lowerIsBetter: false,
  },
  {
    key: 'trivia',
    label: 'Tech Blitz',
    short: '5 rapid dev Qs',
    icon: Gamepad2,
    tone: 'text-amber-600 bg-amber-50 border-amber-200',
    unit: 'pts',
    lowerIsBetter: false,
  },
  {
    key: 'scramble',
    label: 'Word Scramble',
    short: '60s dev word sprint',
    icon: Shuffle,
    tone: 'text-teal-600 bg-teal-50 border-teal-200',
    unit: 'pts',
    lowerIsBetter: false,
  },
]

export default function GamesPage() {
  const { user: currentUser } = useAuth()
  const toast = useToast()
  const [activeKey, setActiveKey] = useState('reaction')
  const [data, setData] = useState({ leaderboards: [], recent_plays: [] })
  const [loading, setLoading] = useState(true)

  const loadLeaderboard = useCallback(async () => {
    try {
      const res = await api.gamesLeaderboard()
      setData(res)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => {
    loadLeaderboard()
  }, [loadLeaderboard])

  const handleFinish = async (payload) => {
    try {
      const updated = await api.submitGameScore(payload)
      setData(updated)
      toast.success('Score posted to your Team Arcade board!')
    } catch (err) {
      toast.error(err.message)
    }
  }

  const activeMeta = GAMES.find((g) => g.key === activeKey) || GAMES[0]
  const activeBoard = data.leaderboards.find((lb) => lb.game_key === activeKey)

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
          Team Break Arcade
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Take a quick 1-minute breather between sprints and build rapport with your teammates on the high-score board.
        </p>
      </div>

      {/* 4-Game Selector */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {GAMES.map((g) => {
          const Icon = g.icon
          const selected = activeKey === g.key
          const lb = data.leaderboards.find((x) => x.game_key === g.key)
          const top = lb?.entries?.[0]
          return (
            <button
              key={g.key}
              type="button"
              onClick={() => setActiveKey(g.key)}
              className={`card-surface rounded-2xl p-4 text-left transition cursor-pointer ${
                selected
                  ? 'ring-2 ring-indigo-500 border-indigo-300 shadow-sm'
                  : 'hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className={`inline-flex h-9 w-9 items-center justify-center rounded-xl border ${g.tone}`}>
                  <Icon className="h-4 w-4" />
                </span>
                {top && (
                  <span className="font-mono text-[11px] font-bold text-slate-600">
                    Top: {top.score} {g.unit}
                  </span>
                )}
              </div>
              <div className="mt-3 font-display text-sm font-bold text-slate-900">{g.label}</div>
              <div className="text-[11px] text-slate-500">{g.short}</div>
            </button>
          )
        })}
      </div>

      {/* Main Arena + Team Board */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-7 card-surface rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">{activeMeta.label}</h2>
              <p className="text-xs text-slate-500">
                {activeMeta.lowerIsBetter ? 'Lower milliseconds wins' : 'Higher points wins'} · scores shared only with your teammates
              </p>
            </div>
          </div>

          {activeKey === 'reaction' && <ReactionRushGame onFinish={handleFinish} />}
          {activeKey === 'memory' && <MemoryMatchGame onFinish={handleFinish} />}
          {activeKey === 'trivia' && <TechTriviaGame onFinish={handleFinish} />}
          {activeKey === 'scramble' && <WordScrambleGame onFinish={handleFinish} />}
        </div>

        <div className="xl:col-span-5 space-y-5">
          {/* High Scores */}
          <div className="card-surface rounded-2xl p-5">
            <h3 className="font-display text-base font-bold text-slate-900 flex items-center gap-2 mb-3">
              <Trophy className="h-4 w-4 text-amber-500" />
              {activeMeta.label} Best Scores
            </h3>
            {loading ? (
              <div className="py-8 text-center text-xs text-slate-400">Loading board...</div>
            ) : !activeBoard || activeBoard.entries.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">
                No scores yet — play a round to claim #1!
              </div>
            ) : (
              <div className="space-y-2.5">
                {activeBoard.entries.map((entry, idx) => {
                  const isMe = entry.user?.id === currentUser?.id
                  return (
                    <div
                      key={entry.id}
                      className={`rounded-xl border p-3 flex items-center justify-between gap-3 ${
                        isMe ? 'border-indigo-200 bg-indigo-50/50' : 'border-slate-100 bg-slate-50/60'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-6 text-center font-mono text-xs font-bold text-slate-500">
                          {idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`}
                        </span>
                        <Avatar user={entry.user} size="sm" />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 truncate">
                            {entry.user?.name}
                            {isMe && (
                              <span className="ml-1.5 rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700">
                                You
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">{entry.detail || formatRelativeTime(entry.created_at)}</div>
                        </div>
                      </div>
                      <span className="font-mono text-sm font-extrabold text-indigo-700 shrink-0">
                        {entry.score} {activeMeta.unit}
                      </span>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {/* Recent Plays Feed */}
          <div className="card-surface rounded-2xl p-5">
            <h3 className="font-display text-base font-bold text-slate-900 mb-3">
              Recent Team Plays
            </h3>
            {data.recent_plays.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-4">
                Start a break game to kick off the banter!
              </p>
            ) : (
              <div className="space-y-2">
                {data.recent_plays.slice(0, 6).map((play) => {
                  const meta = GAMES.find((g) => g.key === play.game_key)
                  return (
                    <div key={play.id} className="flex items-center justify-between gap-2 text-xs py-1.5 border-b last:border-b-0 border-slate-100">
                      <div className="min-w-0 truncate">
                        <span className="font-semibold text-slate-800">{play.user?.name}</span>{' '}
                        <span className="text-slate-500">played {meta?.label || play.game_key}</span>
                      </div>
                      <div className="shrink-0 font-mono text-[11px] font-semibold text-slate-700">
                        {play.score} {meta?.unit || ''} ·{' '}
                        <span className="text-slate-400 font-normal">
                          {formatRelativeTime(play.created_at)}
                        </span>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
