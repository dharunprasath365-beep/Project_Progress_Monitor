import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Blocks,
  Brain,
  Flame,
  Gamepad2,
  Grid2x2,
  Maximize2,
  Minimize2,
  Shuffle,
  Trophy,
  Zap,
} from 'lucide-react'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { formatRelativeTime } from '../lib/constants'
import { useToast } from '../components/Toast'
import Avatar from '../components/Avatar'
import {
  MemoryMatchGame,
  ReactionRushGame,
  TechTriviaGame,
  WordScrambleGame,
} from '../components/MiniGames'
import {
  BrickBreakerGame,
  FlappyPulseGame,
  Game2048,
  SnakeDashGame,
} from '../components/ArcadeGames'

const GAMES = [
  {
    key: 'snake',
    category: 'arcade',
    label: 'Snake Dash',
    short: 'Classic grid snake',
    icon: Flame,
    tone: 'text-indigo-600 bg-indigo-50 border-indigo-200',
    unit: 'pts',
    lowerIsBetter: false,
  },
  {
    key: 'g2048',
    category: 'arcade',
    label: '2048 Merge',
    short: 'Slide & double tiles',
    icon: Grid2x2,
    tone: 'text-amber-600 bg-amber-50 border-amber-200',
    unit: 'pts',
    lowerIsBetter: false,
  },
  {
    key: 'flappy',
    category: 'arcade',
    label: 'Flappy Pulse',
    short: 'One-tap gate jumper',
    icon: Zap,
    tone: 'text-teal-600 bg-teal-50 border-teal-200',
    unit: 'gates',
    lowerIsBetter: false,
  },
  {
    key: 'breakout',
    category: 'arcade',
    label: 'Brick Breaker',
    short: 'Paddle & brick smash',
    icon: Blocks,
    tone: 'text-rose-600 bg-rose-50 border-rose-200',
    unit: 'pts',
    lowerIsBetter: false,
  },
  {
    key: 'reaction',
    category: 'brain',
    label: 'Reaction Rush',
    short: 'Reflex test (ms)',
    icon: Zap,
    tone: 'text-emerald-600 bg-emerald-50 border-emerald-200',
    unit: 'ms',
    lowerIsBetter: true,
  },
  {
    key: 'memory',
    category: 'brain',
    label: 'Memory Match',
    short: '8 hackathon pairs',
    icon: Brain,
    tone: 'text-violet-600 bg-violet-50 border-violet-200',
    unit: 'pts',
    lowerIsBetter: false,
  },
  {
    key: 'trivia',
    category: 'brain',
    label: 'Tech Blitz',
    short: '5 rapid dev Qs',
    icon: Gamepad2,
    tone: 'text-sky-600 bg-sky-50 border-sky-200',
    unit: 'pts',
    lowerIsBetter: false,
  },
  {
    key: 'scramble',
    category: 'brain',
    label: 'Word Scramble',
    short: '60s dev word sprint',
    icon: Shuffle,
    tone: 'text-orange-600 bg-orange-50 border-orange-200',
    unit: 'pts',
    lowerIsBetter: false,
  },
]

const CATEGORIES = [
  { key: 'all', label: 'All Games (8)' },
  { key: 'arcade', label: 'Arcade Classics (4)' },
  { key: 'brain', label: 'Brain & Team (4)' },
]

export default function GamesPage() {
  const { user: currentUser } = useAuth()
  const toast = useToast()
  const [category, setCategory] = useState('all')
  const [activeKey, setActiveKey] = useState('snake')
  const [data, setData] = useState({ leaderboards: [], recent_plays: [] })
  const [loading, setLoading] = useState(true)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const arenaRef = useRef(null)

  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement) {
        setIsFullscreen((prev) => (prev ? false : prev))
      } else {
        setIsFullscreen(true)
      }
    }
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !document.fullscreenElement) {
        setIsFullscreen(false)
      }
    }
    document.addEventListener('fullscreenchange', onFsChange)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  const toggleFullscreen = async () => {
    const el = arenaRef.current
    if (!el) return
    if (isFullscreen) {
      if (document.fullscreenElement) {
        try {
          await document.exitFullscreen()
        } catch {
          // Ignore exit error
        }
      }
      setIsFullscreen(false)
      return
    }
    if (typeof el.requestFullscreen === 'function') {
      try {
        await el.requestFullscreen()
        setIsFullscreen(true)
        return
      } catch {
        // Fall through to viewport fullscreen fallback (e.g. mobile Safari)
      }
    }
    setIsFullscreen(true)
  }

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

  const handleFinish = useCallback(
    async (payload) => {
      try {
        const updated = await api.submitGameScore(payload)
        setData(updated)
        toast.success('Score posted to your Team Arcade board!')
      } catch (err) {
        toast.error(err.message)
      }
    },
    [toast]
  )

  const visibleGames = useMemo(
    () => (category === 'all' ? GAMES : GAMES.filter((g) => g.category === category)),
    [category]
  )

  const activeMeta = GAMES.find((g) => g.key === activeKey) || GAMES[0]
  const activeBoard = data.leaderboards.find((lb) => lb.game_key === activeKey)

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
            Team Break Arcade
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Ad-free browser arcade classics and quick brain breaks built for late-night hackathon recharge &amp; team rapport.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => {
                setCategory(c.key)
                if (c.key !== 'all' && activeMeta.category !== c.key) {
                  const first = GAMES.find((g) => g.category === c.key)
                  if (first) setActiveKey(first.key)
                }
              }}
              className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                category === c.key
                  ? 'border-indigo-600 bg-indigo-600 text-white'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {/* Game Selector Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {visibleGames.map((g) => {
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
        <div
          ref={arenaRef}
          className={
            isFullscreen
              ? 'fixed inset-0 z-50 bg-white overflow-y-auto p-6 sm:p-10 flex flex-col justify-center'
              : 'xl:col-span-7 card-surface rounded-2xl p-5 sm:p-6 space-y-4'
          }
        >
          <div className={isFullscreen ? 'w-full max-w-3xl mx-auto space-y-6' : 'space-y-4'}>
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900">
                  {activeMeta.label}
                </h2>
                <p className="text-xs text-slate-500">
                  {activeMeta.lowerIsBetter ? 'Lower milliseconds wins' : 'Higher score wins'} · scores visible only to your teammates
                </p>
              </div>
              <button
                type="button"
                onClick={toggleFullscreen}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:border-indigo-300 hover:text-indigo-700 transition cursor-pointer shrink-0"
                title={isFullscreen ? 'Exit full screen (Esc)' : 'Play in full screen'}
              >
                {isFullscreen ? (
                  <>
                    <Minimize2 className="h-3.5 w-3.5" /> Exit Full Screen
                  </>
                ) : (
                  <>
                    <Maximize2 className="h-3.5 w-3.5" /> Full Screen
                  </>
                )}
              </button>
            </div>

            {activeKey === 'snake' && <SnakeDashGame onFinish={handleFinish} />}
            {activeKey === 'g2048' && <Game2048 onFinish={handleFinish} />}
            {activeKey === 'flappy' && <FlappyPulseGame onFinish={handleFinish} />}
            {activeKey === 'breakout' && <BrickBreakerGame onFinish={handleFinish} />}
            {activeKey === 'reaction' && <ReactionRushGame onFinish={handleFinish} />}
            {activeKey === 'memory' && <MemoryMatchGame onFinish={handleFinish} />}
            {activeKey === 'trivia' && <TechTriviaGame onFinish={handleFinish} />}
            {activeKey === 'scramble' && <WordScrambleGame onFinish={handleFinish} />}
          </div>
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
                          <div className="text-[11px] text-slate-500 truncate">
                            {entry.detail || formatRelativeTime(entry.created_at)}
                          </div>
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
