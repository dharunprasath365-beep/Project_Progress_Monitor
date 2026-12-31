import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, HelpCircle, RotateCcw, SkipForward, Timer, Zap } from 'lucide-react'

const shuffle = (arr) => {
  const copy = [...arr]
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

// ---------------------------------------------------------------------------
// 1. Reaction Rush (3 rounds, lower avg ms is better)
// ---------------------------------------------------------------------------
export function ReactionRushGame({ onFinish }) {
  const [phase, setPhase] = useState('idle') // idle | waiting | go | early | round_done | done
  const [round, setRound] = useState(0)
  const [times, setTimes] = useState([])
  const [lastMs, setLastMs] = useState(null)
  const timerRef = useRef(null)
  const startTimeRef = useRef(0)

  useEffect(() => () => clearTimeout(timerRef.current), [])

  const startRound = () => {
    clearTimeout(timerRef.current)
    setPhase('waiting')
    const delay = 1400 + Math.random() * 2400
    timerRef.current = setTimeout(() => {
      startTimeRef.current = performance.now()
      setPhase('go')
    }, delay)
  }

  const handlePadClick = () => {
    if (phase === 'idle' || phase === 'early' || phase === 'round_done') {
      startRound()
      return
    }
    if (phase === 'waiting') {
      clearTimeout(timerRef.current)
      setPhase('early')
      return
    }
    if (phase === 'go') {
      const elapsed = Math.max(80, Math.round(performance.now() - startTimeRef.current))
      const nextTimes = [...times, elapsed]
      setLastMs(elapsed)
      setTimes(nextTimes)
      const nextRound = round + 1
      setRound(nextRound)
      if (nextRound >= 3) {
        setPhase('done')
        const avg = Math.round(nextTimes.reduce((a, b) => a + b, 0) / nextTimes.length)
        onFinish?.({
          game_key: 'reaction',
          score: Math.min(5000, Math.max(80, avg)),
          detail: `${avg} ms avg (${nextTimes.join(' / ')} ms)`,
        })
      } else {
        setPhase('round_done')
      }
    }
  }

  const reset = () => {
    clearTimeout(timerRef.current)
    setPhase('idle')
    setRound(0)
    setTimes([])
    setLastMs(null)
  }

  const avgMs =
    times.length > 0 ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : null

  const padStyle =
    phase === 'go'
      ? 'bg-emerald-500 text-white border-emerald-600'
      : phase === 'waiting'
        ? 'bg-rose-500 text-white border-rose-600'
        : phase === 'early'
          ? 'bg-amber-500 text-white border-amber-600'
          : 'bg-indigo-600 text-white border-indigo-700 hover:bg-indigo-700'

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between text-xs text-slate-500">
        <span>Round {Math.min(round + (phase === 'done' ? 0 : 1), 3)} / 3</span>
        <span className="font-mono font-semibold text-slate-700">
          {times.length > 0 ? `Avg: ${avgMs} ms` : 'Best reflexes win'}
        </span>
      </div>

      {phase === 'done' ? (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-8 text-center space-y-3">
          <Zap className="h-9 w-9 text-emerald-600 mx-auto" />
          <div className="font-mono text-4xl font-extrabold text-slate-900">{avgMs} ms</div>
          <p className="text-xs text-slate-600">
            Splits: {times.map((t) => `${t}ms`).join(' · ')} — score saved to the Team Board!
          </p>
          <button
            type="button"
            onClick={reset}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Play Again
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={handlePadClick}
          className={`w-full h-56 sm:h-64 rounded-2xl border-2 shadow-sm transition-colors flex flex-col items-center justify-center gap-2 select-none cursor-pointer ${padStyle}`}
        >
          {phase === 'idle' && (
            <>
              <Zap className="h-10 w-10" />
              <div className="font-display text-2xl font-extrabold">Tap to Start</div>
              <div className="text-xs opacity-90">Wait for green, then click as fast as you can!</div>
            </>
          )}
          {phase === 'waiting' && (
            <>
              <div className="font-display text-2xl font-extrabold">Wait for Green...</div>
              <div className="text-xs opacity-90">Don&apos;t click early!</div>
            </>
          )}
          {phase === 'go' && (
            <>
              <div className="font-display text-4xl font-extrabold tracking-wide">CLICK NOW!</div>
            </>
          )}
          {phase === 'early' && (
            <>
              <div className="font-display text-2xl font-extrabold">Too Soon!</div>
              <div className="text-xs opacity-90">Tap to retry this round</div>
            </>
          )}
          {phase === 'round_done' && (
            <>
              <div className="font-mono text-4xl font-extrabold">{lastMs} ms</div>
              <div className="text-xs opacity-90">Tap to start round {round + 1} of 3</div>
            </>
          )}
        </button>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// 2. Emoji Memory Match (4x4, 8 hackathon pairs)
// ---------------------------------------------------------------------------
const MEMORY_ICONS = ['🚀', '🔥', '💻', '☕', '🎯', '⚡', '🏆', '🐼']

function buildMemoryDeck() {
  return shuffle([...MEMORY_ICONS, ...MEMORY_ICONS]).map((emoji, idx) => ({
    id: idx,
    emoji,
  }))
}

export function MemoryMatchGame({ onFinish }) {
  const [deck, setDeck] = useState(() => buildMemoryDeck())
  const [flipped, setFlipped] = useState([])
  const [matched, setMatched] = useState([])
  const [moves, setMoves] = useState(0)
  const [seconds, setSeconds] = useState(0)
  const [started, setStarted] = useState(false)
  const [done, setDone] = useState(false)
  const lockRef = useRef(false)
  const finishedRef = useRef(false)

  useEffect(() => {
    if (!started || done) return undefined
    const id = setInterval(() => setSeconds((s) => s + 1), 1000)
    return () => clearInterval(id)
  }, [started, done])

  const reset = () => {
    setDeck(buildMemoryDeck())
    setFlipped([])
    setMatched([])
    setMoves(0)
    setSeconds(0)
    setStarted(false)
    setDone(false)
    lockRef.current = false
    finishedRef.current = false
  }

  const handleCardClick = (card) => {
    if (done || lockRef.current) return
    if (flipped.includes(card.id) || matched.includes(card.id)) return
    if (!started) setStarted(true)

    const nextFlipped = [...flipped, card.id]
    setFlipped(nextFlipped)

    if (nextFlipped.length === 2) {
      const nextMoves = moves + 1
      setMoves(nextMoves)
      const [firstId, secondId] = nextFlipped
      const c1 = deck.find((c) => c.id === firstId)
      const c2 = deck.find((c) => c.id === secondId)
      if (c1 && c2 && c1.emoji === c2.emoji) {
        const nextMatched = [...matched, firstId, secondId]
        setMatched(nextMatched)
        setFlipped([])
        if (nextMatched.length === deck.length && !finishedRef.current) {
          finishedRef.current = true
          setDone(true)
          const pts = Math.max(100, Math.min(1000, 1000 - (nextMoves - 8) * 30 - seconds * 3))
          onFinish?.({
            game_key: 'memory',
            score: pts,
            detail: `${nextMoves} moves · ${seconds}s`,
          })
        }
      } else {
        lockRef.current = true
        setTimeout(() => {
          setFlipped([])
          lockRef.current = false
        }, 650)
      }
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between text-xs text-slate-600">
        <div className="flex items-center gap-4 font-mono font-semibold">
          <span>Moves: {moves}</span>
          <span className="inline-flex items-center gap-1">
            <Timer className="h-3.5 w-3.5 text-indigo-600" /> {seconds}s
          </span>
          <span>Pairs: {matched.length / 2}/8</span>
        </div>
        <button
          type="button"
          onClick={reset}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          <RotateCcw className="h-3 w-3" /> Reset
        </button>
      </div>

      <div className="grid grid-cols-4 gap-2.5 max-w-md mx-auto">
        {deck.map((card) => {
          const isRevealed = flipped.includes(card.id) || matched.includes(card.id)
          const isMatched = matched.includes(card.id)
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => handleCardClick(card)}
              className={`h-16 sm:h-20 rounded-xl border text-2xl sm:text-3xl font-bold flex items-center justify-center transition-all cursor-pointer select-none ${
                isMatched
                  ? 'border-emerald-300 bg-emerald-50 scale-95'
                  : isRevealed
                    ? 'border-indigo-300 bg-indigo-50'
                    : 'border-slate-200 bg-slate-100 hover:border-indigo-300 hover:bg-indigo-50/50 text-slate-400'
              }`}
              aria-label={isRevealed ? card.emoji : 'Hidden card'}
            >
              {isRevealed ? card.emoji : '?'}
            </button>
          )
        })}
      </div>

      {done && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-center text-xs text-emerald-900">
          <CheckCircle2 className="h-5 w-5 text-emerald-600 mx-auto mb-1" />
          Matched all 8 pairs in <strong>{moves} moves</strong> ({seconds}s)! Score saved to the Team Board.
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// 3. Tech Blitz Trivia (5 random rapid-fire questions + streak bonus)
// ---------------------------------------------------------------------------
const TRIVIA_BANK = [
  {
    q: 'Which HTTP status code means "Too Many Requests" (rate limited)?',
    options: ['403', '429', '502', '409'],
    answer: 1,
    fact: '429 Too Many Requests is paired with a Retry-After header.',
  },
  {
    q: 'What does git command "git stash pop" do?',
    options: ['Deletes the latest commit', 'Applies & removes the latest stash', 'Creates a new branch', 'Undoes a push'],
    answer: 1,
    fact: 'git stash pop re-applies your saved changes and drops them from the stash stack.',
  },
  {
    q: 'Which data structure operates on FIFO (First In, First Out)?',
    options: ['Stack', 'Queue', 'Binary Heap', 'Hash Map'],
    answer: 1,
    fact: 'Queues serve items in arrival order, just like task/message brokers.',
  },
  {
    q: 'What is the average lookup time complexity of a hash table?',
    options: ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)'],
    answer: 0,
    fact: 'With a good hash function and low load factor, lookup is constant time O(1).',
  },
  {
    q: 'Which HTTP method is designed to be safe and idempotent for reading data?',
    options: ['POST', 'PATCH', 'GET', 'CONNECT'],
    answer: 2,
    fact: 'GET requests should only read state without mutating server data.',
  },
  {
    q: 'In SQL, what does "ON DELETE CASCADE" on a foreign key do?',
    options: ['Blocks deletion', 'Sets NULL', 'Deletes dependent child rows', 'Archives rows'],
    answer: 2,
    fact: 'Cascading deletes automatically clean up child records referencing the deleted row.',
  },
  {
    q: 'Which response header stops browsers from MIME-type sniffing?',
    options: ['X-Frame-Options', 'X-Content-Type-Options: nosniff', 'Accept-Ranges', 'ETag'],
    answer: 1,
    fact: 'Setting nosniff forces browsers to respect the declared Content-Type.',
  },
  {
    q: 'What does JSON stand for?',
    options: ['Java Source Object Node', 'JavaScript Object Notation', 'Joined Serialized Object Name', 'Java Standard Output'],
    answer: 1,
    fact: 'JSON is a lightweight text format popularized by Douglas Crockford.',
  },
  {
    q: 'Which CSS layout system is two-dimensional (rows AND columns)?',
    options: ['Flexbox', 'Float', 'CSS Grid', 'Inline-block'],
    answer: 2,
    fact: 'Grid handles both axes at once, while Flexbox excels along one axis.',
  },
  {
    q: 'In React, which hook lets you run side effects like fetching API data?',
    options: ['useMemo', 'useEffect', 'useRef', 'useId'],
    answer: 1,
    fact: 'useEffect runs after render and lets you return a cleanup function.',
  },
  {
    q: 'Which port is the default for HTTPS?',
    options: ['22', '80', '443', '8080'],
    answer: 2,
    fact: 'Port 443 carries TLS-encrypted HTTP traffic.',
  },
  {
    q: 'What does CORS stand for in web security?',
    options: ['Cross-Origin Resource Sharing', 'Central Origin Request Security', 'Cached Output Routing System', 'Client-Origin Response Spec'],
    answer: 0,
    fact: 'CORS headers tell browsers which external origins can read API responses.',
  },
]

export function TechTriviaGame({ onFinish }) {
  const [questions, setQuestions] = useState(() => shuffle(TRIVIA_BANK).slice(0, 5))
  const [idx, setIdx] = useState(0)
  const [picked, setPicked] = useState(null)
  const [correctCount, setCorrectCount] = useState(0)
  const [streak, setStreak] = useState(0)
  const [score, setScore] = useState(0)
  const [done, setDone] = useState(false)

  const current = questions[idx]

  const handlePick = (optIdx) => {
    if (picked !== null) return
    setPicked(optIdx)
    const isCorrect = optIdx === current.answer
    if (isCorrect) {
      const nextStreak = streak + 1
      const gained = 100 + (nextStreak >= 2 ? 20 : 0)
      setStreak(nextStreak)
      setCorrectCount((c) => c + 1)
      setScore((s) => s + gained)
    } else {
      setStreak(0)
    }
  }

  const handleNext = () => {
    if (idx + 1 >= questions.length) {
      setDone(true)
      onFinish?.({
        game_key: 'trivia',
        score,
        detail: `${correctCount}/${questions.length} correct`,
      })
    } else {
      setIdx((i) => i + 1)
      setPicked(null)
    }
  }

  const reset = () => {
    setQuestions(shuffle(TRIVIA_BANK).slice(0, 5))
    setIdx(0)
    setPicked(null)
    setCorrectCount(0)
    setStreak(0)
    setScore(0)
    setDone(false)
  }

  if (done) {
    return (
      <div className="rounded-2xl border border-indigo-200 bg-indigo-50/60 p-8 text-center space-y-3">
        <div className="font-mono text-4xl font-extrabold text-indigo-700">{score} pts</div>
        <p className="text-xs text-slate-600">
          You nailed <strong>{correctCount} / {questions.length}</strong> questions — score saved!
        </p>
        <button
          type="button"
          onClick={reset}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5" /> New 5 Questions
        </button>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between text-xs text-slate-600">
        <span className="font-semibold">
          Question {idx + 1} / {questions.length}
        </span>
        <span className="font-mono font-bold text-indigo-700">
          {score} pts{streak >= 2 ? ` · ${streak}x streak!` : ''}
        </span>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5 space-y-4">
        <h3 className="font-display text-base font-bold text-slate-900 leading-snug">
          {current.q}
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {current.options.map((opt, oIdx) => {
            let cls = 'border-slate-200 bg-white text-slate-800 hover:border-indigo-300 hover:bg-indigo-50/50'
            if (picked !== null) {
              if (oIdx === current.answer) cls = 'border-emerald-400 bg-emerald-50 text-emerald-900 font-semibold'
              else if (oIdx === picked) cls = 'border-rose-400 bg-rose-50 text-rose-800'
              else cls = 'border-slate-200 bg-white text-slate-400 opacity-70'
            }
            return (
              <button
                key={opt}
                type="button"
                disabled={picked !== null}
                onClick={() => handlePick(oIdx)}
                className={`rounded-xl border px-3.5 py-2.5 text-left text-xs sm:text-sm transition cursor-pointer disabled:cursor-default ${cls}`}
              >
                {opt}
              </button>
            )
          })}
        </div>

        {picked !== null && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-200">
            <p className="text-xs text-slate-600">{current.fact}</p>
            <button
              type="button"
              onClick={handleNext}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 shrink-0 cursor-pointer"
            >
              {idx + 1 >= questions.length ? 'Finish & Save Score' : 'Next Question →'}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// 4. Word Scramble Sprint (5 words, 60-second clock)
// ---------------------------------------------------------------------------
const WORD_BANK = [
  { word: 'FASTAPI', hint: 'Modern Python web framework powering this backend' },
  { word: 'DOCKER', hint: 'Packs apps into portable containers' },
  { word: 'BRANCH', hint: 'Isolated line of Git commits' },
  { word: 'DEPLOY', hint: 'Push your app live for judges' },
  { word: 'GITHUB', hint: 'Where your team repos and PRs live' },
  { word: 'PROMPT', hint: 'Instruction you send to an AI model' },
  { word: 'SCHEMA', hint: 'Blueprint of database tables or JSON' },
  { word: 'SERVER', hint: 'Listens for HTTP requests and sends responses' },
  { word: 'MATRIX', hint: '2D grid of numbers in linear algebra' },
  { word: 'TOKEN', hint: 'Signed string proving you are logged in' },
  { word: 'DEBUG', hint: 'Hunt down why something broke at 2 AM' },
  { word: 'CACHE', hint: 'Fast temporary storage to speed things up' },
]

function scrambleWord(word) {
  let chars = shuffle(word.split(''))
  if (chars.join('') === word) chars = word.split('').reverse()
  return chars.join('')
}

function buildWordRound() {
  return shuffle(WORD_BANK)
    .slice(0, 5)
    .map((item) => ({ ...item, scrambled: scrambleWord(item.word) }))
}

export function WordScrambleGame({ onFinish }) {
  const [words, setWords] = useState(() => buildWordRound())
  const [idx, setIdx] = useState(0)
  const [guess, setGuess] = useState('')
  const [showHint, setShowHint] = useState(false)
  const [score, setScore] = useState(0)
  const [solved, setSolved] = useState(0)
  const [timeLeft, setTimeLeft] = useState(60)
  const [feedback, setFeedback] = useState('')
  const [done, setDone] = useState(false)
  const finishedRef = useRef(false)

  const finishGame = (finalScore, finalSolved) => {
    if (finishedRef.current) return
    finishedRef.current = true
    setDone(true)
    onFinish?.({
      game_key: 'scramble',
      score: Math.min(1000, finalScore),
      detail: `${finalSolved}/5 solved · ${timeLeft}s left`,
    })
  }

  useEffect(() => {
    if (done) return undefined
    const id = setInterval(() => {
      setTimeLeft((t) => {
        if (t <= 1) {
          clearInterval(id)
          finishGame(score, solved)
          return 0
        }
        return t - 1
      })
    }, 1000)
    return () => clearInterval(id)
  }, [done, score, solved]) // eslint-disable-line react-hooks/exhaustive-deps

  const current = words[idx]

  const advance = (nextScore, nextSolved) => {
    setGuess('')
    setShowHint(false)
    if (idx + 1 >= words.length) {
      finishGame(nextScore, nextSolved)
    } else {
      setIdx((i) => i + 1)
    }
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    if (!current || done) return
    if (guess.trim().toUpperCase() === current.word) {
      const gained = showHint ? 120 : 180
      const nextScore = score + gained
      const nextSolved = solved + 1
      setScore(nextScore)
      setSolved(nextSolved)
      setFeedback(`Nice! "${current.word}" (+${gained} pts)`)
      setTimeout(() => setFeedback(''), 1200)
      advance(nextScore, nextSolved)
    } else {
      setFeedback('Not quite — try again!')
    }
  }

  const reset = () => {
    setWords(buildWordRound())
    setIdx(0)
    setGuess('')
    setShowHint(false)
    setScore(0)
    setSolved(0)
    setTimeLeft(60)
    setFeedback('')
    setDone(false)
    finishedRef.current = false
  }

  if (done) {
    return (
      <div className="rounded-2xl border border-teal-200 bg-teal-50/60 p-8 text-center space-y-3">
        <div className="font-mono text-4xl font-extrabold text-teal-700">{score} pts</div>
        <p className="text-xs text-slate-600">
          Solved <strong>{solved} / 5</strong> words — score saved to the Team Board!
        </p>
        <button
          type="button"
          onClick={reset}
          className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700 cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5" /> Play Again
        </button>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between text-xs text-slate-600">
        <span className="font-semibold">Word {idx + 1} / 5</span>
        <div className="flex items-center gap-3 font-mono font-bold">
          <span className={timeLeft <= 10 ? 'text-rose-600' : 'text-slate-700'}>
            <Timer className="h-3.5 w-3.5 inline mr-1" />
            {timeLeft}s
          </span>
          <span className="text-teal-700">{score} pts</span>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-6 text-center space-y-4">
        <div className="font-mono text-3xl sm:text-4xl font-extrabold tracking-[0.25em] text-indigo-700 select-none">
          {current.scrambled}
        </div>
        {showHint && (
          <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5 inline-block">
            Hint: {current.hint}
          </p>
        )}
        <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2 max-w-sm mx-auto">
          <input
            type="text"
            value={guess}
            onChange={(e) => {
              setGuess(e.target.value)
              setFeedback('')
            }}
            placeholder="Type unscrambled word..."
            className="flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm uppercase font-mono tracking-wider focus:border-indigo-500 focus:outline-none"
            autoComplete="off"
          />
          <button
            type="submit"
            className="rounded-xl bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700 cursor-pointer"
          >
            Submit
          </button>
        </form>
        {feedback && <p className="text-xs font-semibold text-indigo-700">{feedback}</p>}
        <div className="flex items-center justify-center gap-3 pt-1">
          {!showHint && (
            <button
              type="button"
              onClick={() => setShowHint(true)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 hover:text-amber-800 cursor-pointer"
            >
              <HelpCircle className="h-3.5 w-3.5" /> Show Hint (-60 pts)
            </button>
          )}
          <button
            type="button"
            onClick={() => advance(score, solved)}
            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
          >
            <SkipForward className="h-3.5 w-3.5" /> Skip Word
          </button>
        </div>
      </div>
    </div>
  )
}
