import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Play, RotateCcw } from 'lucide-react'
import { useTheme } from '../lib/theme'

// ---------------------------------------------------------------------------
// 5. Snake Dash (Classic Canvas Snake with keyboard + mobile D-pad)
// ---------------------------------------------------------------------------
const SNAKE_GRID = 18
const SNAKE_CELL = 18
const SNAKE_SIZE = SNAKE_GRID * SNAKE_CELL

export function SnakeDashGame({ onFinish }) {
  const { isDark } = useTheme()
  const canvasRef = useRef(null)
  const dirRef = useRef({ x: 1, y: 0 })
  const nextDirRef = useRef({ x: 1, y: 0 })
  const stateRef = useRef({
    snake: [{ x: 8, y: 9 }, { x: 7, y: 9 }, { x: 6, y: 9 }],
    food: { x: 13, y: 9 },
    score: 0,
    running: false,
    over: false,
  })
  const [status, setStatus] = useState('idle') // idle | playing | over
  const [score, setScore] = useState(0)

  const spawnFood = (snake) => {
    while (true) {
      const f = {
        x: Math.floor(Math.random() * SNAKE_GRID),
        y: Math.floor(Math.random() * SNAKE_GRID),
      }
      if (!snake.some((s) => s.x === f.x && s.y === f.y)) return f
    }
  }

  const draw = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    const st = stateRef.current

    ctx.fillStyle = isDark ? '#0B1220' : '#F8FAFC'
    ctx.fillRect(0, 0, SNAKE_SIZE, SNAKE_SIZE)

    // Subtle grid
    ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.08)' : 'rgba(15,23,42,0.05)'
    ctx.lineWidth = 1
    for (let i = 0; i <= SNAKE_GRID; i += 1) {
      ctx.beginPath()
      ctx.moveTo(i * SNAKE_CELL, 0)
      ctx.lineTo(i * SNAKE_CELL, SNAKE_SIZE)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(0, i * SNAKE_CELL)
      ctx.lineTo(SNAKE_SIZE, i * SNAKE_CELL)
      ctx.stroke()
    }

    // Food
    ctx.fillStyle = '#F43F5E'
    ctx.beginPath()
    ctx.arc(
      st.food.x * SNAKE_CELL + SNAKE_CELL / 2,
      st.food.y * SNAKE_CELL + SNAKE_CELL / 2,
      SNAKE_CELL / 2 - 2.5,
      0,
      Math.PI * 2
    )
    ctx.fill()

    // Snake
    st.snake.forEach((seg, idx) => {
      ctx.fillStyle = idx === 0 ? '#6366F1' : idx % 2 === 0 ? '#4F46E5' : '#818CF8'
      const pad = idx === 0 ? 1 : 2
      ctx.fillRect(
        seg.x * SNAKE_CELL + pad,
        seg.y * SNAKE_CELL + pad,
        SNAKE_CELL - pad * 2,
        SNAKE_CELL - pad * 2
      )
    })
  }, [isDark])

  useEffect(() => {
    draw()
  }, [draw])

  const changeDir = (nx, ny) => {
    const cur = dirRef.current
    if (cur.x === -nx && cur.y === -ny) return
    nextDirRef.current = { x: nx, y: ny }
  }

  const startGame = () => {
    const initial = [{ x: 8, y: 9 }, { x: 7, y: 9 }, { x: 6, y: 9 }]
    dirRef.current = { x: 1, y: 0 }
    nextDirRef.current = { x: 1, y: 0 }
    stateRef.current = {
      snake: initial,
      food: spawnFood(initial),
      score: 0,
      running: true,
      over: false,
    }
    setScore(0)
    setStatus('playing')
    draw()
  }

  useEffect(() => {
    if (status !== 'playing') return undefined
    const onKey = (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault()
      }
      if (e.key === 'ArrowUp' || e.key.toLowerCase() === 'w') changeDir(0, -1)
      if (e.key === 'ArrowDown' || e.key.toLowerCase() === 's') changeDir(0, 1)
      if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') changeDir(-1, 0)
      if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') changeDir(1, 0)
    }
    window.addEventListener('keydown', onKey)

    const id = setInterval(() => {
      const st = stateRef.current
      if (!st.running) return
      dirRef.current = nextDirRef.current
      const head = {
        x: st.snake[0].x + dirRef.current.x,
        y: st.snake[0].y + dirRef.current.y,
      }
      const hitWall = head.x < 0 || head.x >= SNAKE_GRID || head.y < 0 || head.y >= SNAKE_GRID
      const hitSelf = st.snake.some((s) => s.x === head.x && s.y === head.y)
      if (hitWall || hitSelf) {
        st.running = false
        st.over = true
        setStatus('over')
        onFinish?.({
          game_key: 'snake',
          score: st.score,
          detail: `Length ${st.snake.length}`,
        })
        return
      }
      st.snake.unshift(head)
      if (head.x === st.food.x && head.y === st.food.y) {
        st.score += 10
        setScore(st.score)
        st.food = spawnFood(st.snake)
      } else {
        st.snake.pop()
      }
      draw()
    }, 125)

    return () => {
      clearInterval(id)
      window.removeEventListener('keydown', onKey)
    }
  }, [status, draw, onFinish])

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between text-xs">
        <span className="text-slate-500">Use Arrow keys / WASD or D-pad below</span>
        <span className="font-mono font-bold text-indigo-600 text-sm">Score: {score}</span>
      </div>

      <div className="relative mx-auto w-fit rounded-2xl border border-slate-200 overflow-hidden shadow-inner">
        <canvas ref={canvasRef} width={SNAKE_SIZE} height={SNAKE_SIZE} className="block max-w-full h-auto" />
        {status !== 'playing' && (
          <div className="absolute inset-0 bg-slate-950/55 backdrop-blur-[2px] flex flex-col items-center justify-center gap-3 text-white p-4 text-center">
            <div className="font-display text-2xl font-extrabold">
              {status === 'over' ? `Game Over · ${score} pts` : 'Snake Dash'}
            </div>
            <button
              type="button"
              onClick={startGame}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
            >
              {status === 'over' ? <RotateCcw className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {status === 'over' ? 'Play Again' : 'Start Game'}
            </button>
          </div>
        )}
      </div>

      {/* Mobile-friendly D-pad */}
      <div className="grid grid-cols-3 gap-1.5 w-36 mx-auto">
        <div />
        <button type="button" onClick={() => changeDir(0, -1)} className="rounded-lg border border-slate-200 bg-white p-2 flex items-center justify-center hover:bg-slate-50 cursor-pointer" aria-label="Up"><ArrowUp className="h-4 w-4" /></button>
        <div />
        <button type="button" onClick={() => changeDir(-1, 0)} className="rounded-lg border border-slate-200 bg-white p-2 flex items-center justify-center hover:bg-slate-50 cursor-pointer" aria-label="Left"><ArrowLeft className="h-4 w-4" /></button>
        <button type="button" onClick={() => changeDir(0, 1)} className="rounded-lg border border-slate-200 bg-white p-2 flex items-center justify-center hover:bg-slate-50 cursor-pointer" aria-label="Down"><ArrowDown className="h-4 w-4" /></button>
        <button type="button" onClick={() => changeDir(1, 0)} className="rounded-lg border border-slate-200 bg-white p-2 flex items-center justify-center hover:bg-slate-50 cursor-pointer" aria-label="Right"><ArrowRight className="h-4 w-4" /></button>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// 6. 2048 Merge (Sliding number puzzle)
// ---------------------------------------------------------------------------
const TILE_COLORS = {
  0: 'bg-slate-100 text-transparent',
  2: 'bg-slate-200 text-slate-800',
  4: 'bg-amber-100 text-amber-900',
  8: 'bg-orange-300 text-white',
  16: 'bg-orange-500 text-white',
  32: 'bg-rose-400 text-white',
  64: 'bg-rose-600 text-white',
  128: 'bg-indigo-400 text-white',
  256: 'bg-indigo-600 text-white',
  512: 'bg-violet-600 text-white',
  1024: 'bg-emerald-500 text-white',
  2048: 'bg-amber-500 text-white',
}

function emptyBoard() {
  return Array.from({ length: 4 }, () => [0, 0, 0, 0])
}

function addRandomTile(grid) {
  const empties = []
  for (let r = 0; r < 4; r += 1) {
    for (let c = 0; c < 4; c += 1) {
      if (grid[r][c] === 0) empties.push([r, c])
    }
  }
  if (!empties.length) return grid
  const [r, c] = empties[Math.floor(Math.random() * empties.length)]
  const copy = grid.map((row) => [...row])
  copy[r][c] = Math.random() < 0.9 ? 2 : 4
  return copy
}

function init2048() {
  return addRandomTile(addRandomTile(emptyBoard()))
}

function slideRowLeft(row) {
  const nums = row.filter((n) => n !== 0)
  const merged = []
  let gain = 0
  for (let i = 0; i < nums.length; i += 1) {
    if (nums[i] === nums[i + 1]) {
      const val = nums[i] * 2
      merged.push(val)
      gain += val
      i += 1
    } else {
      merged.push(nums[i])
    }
  }
  while (merged.length < 4) merged.push(0)
  return { row: merged, gain }
}

function transpose(grid) {
  return grid[0].map((_, c) => grid.map((row) => row[c]))
}

function move2048(grid, dir) {
  let working = grid.map((r) => [...r])
  if (dir === 'up' || dir === 'down') working = transpose(working)
  if (dir === 'right' || dir === 'down') working = working.map((r) => [...r].reverse())

  let gain = 0
  working = working.map((r) => {
    const res = slideRowLeft(r)
    gain += res.gain
    return res.row
  })

  if (dir === 'right' || dir === 'down') working = working.map((r) => [...r].reverse())
  if (dir === 'up' || dir === 'down') working = transpose(working)

  const changed = JSON.stringify(working) !== JSON.stringify(grid)
  return { board: changed ? addRandomTile(working) : grid, gain, changed }
}

function canMove(grid) {
  for (let r = 0; r < 4; r += 1) {
    for (let c = 0; c < 4; c += 1) {
      if (grid[r][c] === 0) return true
      if (c < 3 && grid[r][c] === grid[r][c + 1]) return true
      if (r < 3 && grid[r][c] === grid[r + 1][c]) return true
    }
  }
  return false
}

export function Game2048({ onFinish }) {
  const [board, setBoard] = useState(() => init2048())
  const [score, setScore] = useState(0)
  const [over, setOver] = useState(false)
  const savedRef = useRef(false)

  const applyMove = useCallback(
    (dir) => {
      if (over) return
      setBoard((prev) => {
        const res = move2048(prev, dir)
        if (!res.changed) return prev
        setScore((s) => {
          const nextScore = s + res.gain
          if (!canMove(res.board) && !savedRef.current) {
            savedRef.current = true
            setOver(true)
            const maxTile = Math.max(...res.board.flat())
            onFinish?.({
              game_key: 'g2048',
              score: nextScore,
              detail: `Max tile ${maxTile}`,
            })
          }
          return nextScore
        })
        return res.board
      })
    },
    [over, onFinish]
  )

  useEffect(() => {
    const onKey = (e) => {
      const map = {
        ArrowUp: 'up', w: 'up', W: 'up',
        ArrowDown: 'down', s: 'down', S: 'down',
        ArrowLeft: 'left', a: 'left', A: 'left',
        ArrowRight: 'right', d: 'right', D: 'right',
      }
      if (map[e.key]) {
        e.preventDefault()
        applyMove(map[e.key])
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [applyMove])

  const reset = () => {
    setBoard(init2048())
    setScore(0)
    setOver(false)
    savedRef.current = false
  }

  const maxTile = Math.max(...board.flat())

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between text-xs">
        <div className="font-mono font-bold flex items-center gap-3">
          <span className="text-indigo-600 text-sm">Score: {score}</span>
          <span className="text-slate-500">Best tile: {maxTile}</span>
        </div>
        <div className="flex items-center gap-2">
          {score > 0 && !over && (
            <button
              type="button"
              onClick={() => {
                if (!savedRef.current) {
                  savedRef.current = true
                  onFinish?.({ game_key: 'g2048', score, detail: `Max tile ${maxTile} (saved)` })
                }
              }}
              className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 cursor-pointer"
            >
              Save Score
            </button>
          )}
          <button
            type="button"
            onClick={reset}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" /> Reset
          </button>
        </div>
      </div>

      <div className="grid grid-cols-4 gap-2 max-w-[300px] mx-auto rounded-2xl border border-slate-200 bg-slate-50 p-2.5">
        {board.flat().map((val, i) => (
          <div
            key={i}
            className={`h-16 rounded-xl flex items-center justify-center font-mono font-extrabold text-lg transition-colors select-none ${
              TILE_COLORS[val] || 'bg-slate-900 text-white'
            }`}
          >
            {val || ''}
          </div>
        ))}
      </div>

      {over && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-center text-xs font-semibold text-amber-900">
          No more moves! Final score: {score} pts (Max tile {maxTile}) — saved to the Team Board.
        </div>
      )}

      <div className="grid grid-cols-3 gap-1.5 w-36 mx-auto">
        <div />
        <button type="button" onClick={() => applyMove('up')} className="rounded-lg border border-slate-200 bg-white p-2 flex items-center justify-center hover:bg-slate-50 cursor-pointer" aria-label="Up"><ArrowUp className="h-4 w-4" /></button>
        <div />
        <button type="button" onClick={() => applyMove('left')} className="rounded-lg border border-slate-200 bg-white p-2 flex items-center justify-center hover:bg-slate-50 cursor-pointer" aria-label="Left"><ArrowLeft className="h-4 w-4" /></button>
        <button type="button" onClick={() => applyMove('down')} className="rounded-lg border border-slate-200 bg-white p-2 flex items-center justify-center hover:bg-slate-50 cursor-pointer" aria-label="Down"><ArrowDown className="h-4 w-4" /></button>
        <button type="button" onClick={() => applyMove('right')} className="rounded-lg border border-slate-200 bg-white p-2 flex items-center justify-center hover:bg-slate-50 cursor-pointer" aria-label="Right"><ArrowRight className="h-4 w-4" /></button>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// 7. Flappy Pulse (One-tap gate jumper)
// ---------------------------------------------------------------------------
const FLAPPY_W = 360
const FLAPPY_H = 300

export function FlappyPulseGame({ onFinish }) {
  const { isDark } = useTheme()
  const canvasRef = useRef(null)
  const gameRef = useRef({
    birdY: FLAPPY_H / 2,
    vel: 0,
    pipes: [],
    frame: 0,
    score: 0,
    running: false,
  })
  const [status, setStatus] = useState('idle')
  const [score, setScore] = useState(0)

  const drawFrame = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    const g = gameRef.current

    ctx.fillStyle = isDark ? '#0B1220' : '#EEF2FF'
    ctx.fillRect(0, 0, FLAPPY_W, FLAPPY_H)

    // Pipes
    ctx.fillStyle = '#0D9488'
    g.pipes.forEach((p) => {
      ctx.fillRect(p.x, 0, 44, p.gapTop)
      ctx.fillRect(p.x, p.gapTop + p.gapH, 44, FLAPPY_H - p.gapTop - p.gapH)
    })

    // Bird (indigo glowing pulse)
    ctx.fillStyle = '#6366F1'
    ctx.beginPath()
    ctx.arc(82, g.birdY, 12, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#FFFFFF'
    ctx.beginPath()
    ctx.arc(86, g.birdY - 3, 3, 0, Math.PI * 2)
    ctx.fill()
  }, [isDark])

  useEffect(() => {
    drawFrame()
  }, [drawFrame])

  const flap = useCallback(() => {
    if (status !== 'playing') {
      gameRef.current = {
        birdY: FLAPPY_H / 2,
        vel: -5.4,
        pipes: [],
        frame: 0,
        score: 0,
        running: true,
      }
      setScore(0)
      setStatus('playing')
      return
    }
    gameRef.current.vel = -5.4
  }, [status])

  useEffect(() => {
    if (status !== 'playing') return undefined
    let rafId
    const onKey = (e) => {
      if (e.code === 'Space' || e.key === 'ArrowUp') {
        e.preventDefault()
        flap()
      }
    }
    window.addEventListener('keydown', onKey)

    const tick = () => {
      const g = gameRef.current
      if (!g.running) return
      g.frame += 1
      g.vel += 0.28
      g.birdY += g.vel

      if (g.frame % 95 === 0) {
        const gapH = 98
        const gapTop = 36 + Math.random() * (FLAPPY_H - gapH - 72)
        g.pipes.push({ x: FLAPPY_W, gapTop, gapH, passed: false })
      }
      g.pipes.forEach((p) => {
        p.x -= 2.4
        if (!p.passed && p.x + 44 < 82) {
          p.passed = true
          g.score += 1
          setScore(g.score)
        }
      })
      g.pipes = g.pipes.filter((p) => p.x > -50)

      const hitBounds = g.birdY < 10 || g.birdY > FLAPPY_H - 10
      const hitPipe = g.pipes.some(
        (p) =>
          82 + 10 > p.x &&
          82 - 10 < p.x + 44 &&
          (g.birdY - 10 < p.gapTop || g.birdY + 10 > p.gapTop + p.gapH)
      )
      if (hitBounds || hitPipe) {
        g.running = false
        setStatus('over')
        onFinish?.({
          game_key: 'flappy',
          score: g.score,
          detail: `${g.score} gate${g.score === 1 ? '' : 's'} cleared`,
        })
        return
      }
      drawFrame()
      rafId = requestAnimationFrame(tick)
    }
    rafId = requestAnimationFrame(tick)

    return () => {
      cancelAnimationFrame(rafId)
      window.removeEventListener('keydown', onKey)
    }
  }, [status, flap, drawFrame, onFinish])

  return (
    <div className="space-y-3 text-center">
      <div className="flex items-center justify-between text-xs">
        <span className="text-slate-500">Press Space, Up, or click/tap to jump</span>
        <span className="font-mono font-bold text-indigo-600 text-sm">Gates: {score}</span>
      </div>
      <div className="relative mx-auto w-fit rounded-2xl border border-slate-200 overflow-hidden shadow-inner">
        <canvas
          ref={canvasRef}
          width={FLAPPY_W}
          height={FLAPPY_H}
          onClick={flap}
          className="block max-w-full h-auto cursor-pointer"
        />
        {status !== 'playing' && (
          <div
            onClick={flap}
            className="absolute inset-0 bg-slate-950/50 backdrop-blur-[2px] flex flex-col items-center justify-center gap-2 text-white cursor-pointer"
          >
            <div className="font-display text-2xl font-extrabold">
              {status === 'over' ? `Cleared ${score} gate${score === 1 ? '' : 's'}` : 'Flappy Pulse'}
            </div>
            <span className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold hover:bg-indigo-700">
              {status === 'over' ? 'Tap to Retry' : 'Tap / Space to Fly'}
            </span>
          </div>
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// 8. Brick Breaker (Classic Breakout paddle & brick bouncer)
// ---------------------------------------------------------------------------
const BRK_W = 380
const BRK_H = 300
const BRICK_COLORS = ['#E11D48', '#D97706', '#0D9488', '#4F46E5']

function makeBricks() {
  const arr = []
  for (let r = 0; r < 4; r += 1) {
    for (let c = 0; c < 7; c += 1) {
      arr.push({ x: 18 + c * 50, y: 34 + r * 20, w: 44, h: 13, alive: true, color: BRICK_COLORS[r] })
    }
  }
  return arr
}

export function BrickBreakerGame({ onFinish }) {
  const { isDark } = useTheme()
  const canvasRef = useRef(null)
  const gRef = useRef({
    px: BRK_W / 2 - 38,
    bx: BRK_W / 2,
    by: BRK_H - 42,
    vx: 3.0,
    vy: -3.2,
    bricks: makeBricks(),
    score: 0,
    running: false,
  })
  const [status, setStatus] = useState('idle') // idle | playing | over | won
  const [score, setScore] = useState(0)

  const draw = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    const g = gRef.current

    ctx.fillStyle = isDark ? '#0B1220' : '#F8FAFC'
    ctx.fillRect(0, 0, BRK_W, BRK_H)

    g.bricks.forEach((b) => {
      if (!b.alive) return
      ctx.fillStyle = b.color
      ctx.fillRect(b.x, b.y, b.w, b.h)
    })

    ctx.fillStyle = isDark ? '#E2E8F0' : '#1E293B'
    ctx.fillRect(g.px, BRK_H - 22, 76, 10)

    ctx.fillStyle = '#6366F1'
    ctx.beginPath()
    ctx.arc(g.bx, g.by, 7, 0, Math.PI * 2)
    ctx.fill()
  }, [isDark])

  useEffect(() => {
    draw()
  }, [draw])

  const start = () => {
    gRef.current = {
      px: BRK_W / 2 - 38,
      bx: BRK_W / 2,
      by: BRK_H - 42,
      vx: Math.random() > 0.5 ? 2.9 : -2.9,
      vy: -3.2,
      bricks: makeBricks(),
      score: 0,
      running: true,
    }
    setScore(0)
    setStatus('playing')
  }

  const movePaddle = (clientX) => {
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const scaleX = BRK_W / rect.width
    const x = (clientX - rect.left) * scaleX - 38
    gRef.current.px = Math.max(4, Math.min(BRK_W - 80, x))
  }

  useEffect(() => {
    if (status !== 'playing') return undefined
    let rafId
    const tick = () => {
      const g = gRef.current
      if (!g.running) return
      g.bx += g.vx
      g.by += g.vy

      if (g.bx < 7 || g.bx > BRK_W - 7) g.vx *= -1
      if (g.by < 7) g.vy *= -1

      // Paddle bounce
      if (g.by + 7 >= BRK_H - 22 && g.by <= BRK_H - 12 && g.bx >= g.px && g.bx <= g.px + 76 && g.vy > 0) {
        const hitPos = (g.bx - (g.px + 38)) / 38
        g.vx = hitPos * 4.2
        g.vy = -Math.abs(g.vy)
      }

      // Bricks
      for (const b of g.bricks) {
        if (b.alive && g.bx + 6 > b.x && g.bx - 6 < b.x + b.w && g.by + 6 > b.y && g.by - 6 < b.y + b.h) {
          b.alive = false
          g.vy *= -1
          g.score += 20
          setScore(g.score)
          break
        }
      }

      if (g.bricks.every((b) => !b.alive)) {
        g.running = false
        setStatus('won')
        onFinish?.({ game_key: 'breakout', score: g.score, detail: 'Board cleared!' })
        return
      }
      if (g.by > BRK_H + 10) {
        g.running = false
        setStatus('over')
        const broken = g.bricks.filter((b) => !b.alive).length
        onFinish?.({ game_key: 'breakout', score: g.score, detail: `${broken}/28 bricks` })
        return
      }
      draw()
      rafId = requestAnimationFrame(tick)
    }
    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [status, draw, onFinish])

  return (
    <div className="space-y-3 text-center">
      <div className="flex items-center justify-between text-xs">
        <span className="text-slate-500">Move mouse or slide finger to control paddle</span>
        <span className="font-mono font-bold text-indigo-600 text-sm">Score: {score}</span>
      </div>
      <div className="relative mx-auto w-fit rounded-2xl border border-slate-200 overflow-hidden shadow-inner">
        <canvas
          ref={canvasRef}
          width={BRK_W}
          height={BRK_H}
          onMouseMove={(e) => movePaddle(e.clientX)}
          onTouchMove={(e) => movePaddle(e.touches[0].clientX)}
          className="block max-w-full h-auto touch-none"
        />
        {status !== 'playing' && (
          <div className="absolute inset-0 bg-slate-950/55 backdrop-blur-[2px] flex flex-col items-center justify-center gap-3 text-white p-4">
            <div className="font-display text-2xl font-extrabold">
              {status === 'won' ? `You Cleared It! · ${score} pts` : status === 'over' ? `Game Over · ${score} pts` : 'Brick Breaker'}
            </div>
            <button
              type="button"
              onClick={start}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
            >
              <Play className="h-3.5 w-3.5" />
              {status === 'idle' ? 'Start Game' : 'Play Again'}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
