import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { ArrowLeft, Maximize2, Minimize2, Trophy } from 'lucide-react'
import { api } from '../lib/api'
import { getGameMeta } from '../lib/gamesCatalog'
import { useToast } from '../components/Toast'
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

export default function GamePlayPage() {
  const { gameKey } = useParams()
  const toast = useToast()
  const meta = getGameMeta(gameKey)
  const [topEntry, setTopEntry] = useState(null)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const arenaRef = useRef(null)

  const loadTop = useCallback(async () => {
    if (!meta) return
    try {
      const res = await api.gamesLeaderboard()
      const board = (res.leaderboards || []).find((b) => b.game_key === meta.key)
      setTopEntry(board?.entries?.[0] || null)
    } catch {
      // Non-blocking
    }
  }, [meta])

  useEffect(() => {
    loadTop()
  }, [loadTop])

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement))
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
        // Fallback to full-viewport CSS overlay
      }
    }
    setIsFullscreen(true)
  }

  const handleFinish = useCallback(
    async (payload) => {
      try {
        const res = await api.submitGameScore(payload)
        const board = (res.leaderboards || []).find((b) => b.game_key === payload.game_key)
        setTopEntry(board?.entries?.[0] || null)
        toast.success('Score saved to the team leaderboard!')
      } catch (err) {
        toast.error(err.message)
      }
    },
    [toast]
  )

  if (!meta) return <Navigate to="/games" replace />

  const Icon = meta.icon

  return (
    <div className="space-y-5 max-w-4xl mx-auto">
      {/* Focused Navigation Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/games"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-indigo-600 transition"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to All Games
        </Link>
        <div className="flex items-center gap-2">
          <Link
            to={`/games/leaderboard?game=${meta.key}`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 transition"
          >
            <Trophy className="h-3.5 w-3.5" /> Best Scores
          </Link>
        </div>
      </div>

      {/* Dedicated Single-Game Arena */}
      <div
        ref={arenaRef}
        className={
          isFullscreen
            ? 'fixed inset-0 z-50 bg-white overflow-y-auto p-6 sm:p-10 flex flex-col justify-center'
            : 'card-surface rounded-2xl p-5 sm:p-8'
        }
      >
        <div className={isFullscreen ? 'w-full max-w-3xl mx-auto space-y-6' : 'space-y-6'}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-3">
              <span className={`inline-flex h-10 w-10 items-center justify-center rounded-xl border shrink-0 ${meta.tone}`}>
                <Icon className="h-5 w-5" />
              </span>
              <div>
                <h1 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 leading-tight">
                  {meta.label}
                </h1>
                <p className="text-xs text-slate-500">
                  {meta.lowerIsBetter ? 'Lower milliseconds wins' : 'Higher score wins'}
                  {topEntry ? ` · Top score: ${topEntry.score} ${meta.unit} (${topEntry.user?.name})` : ''}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={toggleFullscreen}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:border-indigo-300 hover:text-indigo-700 transition cursor-pointer shrink-0 self-start sm:self-center"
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

          <div className="py-1">
            {meta.key === 'snake' && <SnakeDashGame onFinish={handleFinish} />}
            {meta.key === 'g2048' && <Game2048 onFinish={handleFinish} />}
            {meta.key === 'flappy' && <FlappyPulseGame onFinish={handleFinish} />}
            {meta.key === 'breakout' && <BrickBreakerGame onFinish={handleFinish} />}
            {meta.key === 'reaction' && <ReactionRushGame onFinish={handleFinish} />}
            {meta.key === 'memory' && <MemoryMatchGame onFinish={handleFinish} />}
            {meta.key === 'trivia' && <TechTriviaGame onFinish={handleFinish} />}
            {meta.key === 'scramble' && <WordScrambleGame onFinish={handleFinish} />}
          </div>
        </div>
      </div>
    </div>
  )
}
