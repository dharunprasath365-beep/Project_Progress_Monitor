import {
  Blocks,
  Brain,
  Flame,
  Gamepad2,
  Grid2x2,
  Shuffle,
  Zap,
} from 'lucide-react'

export const GAMES = [
  {
    key: 'snake',
    category: 'arcade',
    label: 'Snake Dash',
    short: 'Classic grid snake with smooth Arrow/WASD and touch controls.',
    icon: Flame,
    tone: 'text-indigo-600 bg-indigo-50 border-indigo-200',
    unit: 'pts',
    lowerIsBetter: false,
  },
  {
    key: 'g2048',
    category: 'arcade',
    label: '2048 Merge',
    short: 'Slide and combine matching numbers to reach the highest tile.',
    icon: Grid2x2,
    tone: 'text-amber-600 bg-amber-50 border-amber-200',
    unit: 'pts',
    lowerIsBetter: false,
  },
  {
    key: 'flappy',
    category: 'arcade',
    label: 'Flappy Pulse',
    short: 'One-tap gate jumper — time your jumps to clear as many gates as possible.',
    icon: Zap,
    tone: 'text-teal-600 bg-teal-50 border-teal-200',
    unit: 'gates',
    lowerIsBetter: false,
  },
  {
    key: 'breakout',
    category: 'arcade',
    label: 'Brick Breaker',
    short: 'Bounce the pulse ball with your paddle to smash every brick row.',
    icon: Blocks,
    tone: 'text-rose-600 bg-rose-50 border-rose-200',
    unit: 'pts',
    lowerIsBetter: false,
  },
  {
    key: 'reaction',
    category: 'brain',
    label: 'Reaction Rush',
    short: '3-round reflex test measuring your average click speed in milliseconds.',
    icon: Zap,
    tone: 'text-emerald-600 bg-emerald-50 border-emerald-200',
    unit: 'ms',
    lowerIsBetter: true,
  },
  {
    key: 'memory',
    category: 'brain',
    label: 'Memory Match',
    short: 'Flip and match all 8 hackathon-themed emoji pairs in fewest moves.',
    icon: Brain,
    tone: 'text-violet-600 bg-violet-50 border-violet-200',
    unit: 'pts',
    lowerIsBetter: false,
  },
  {
    key: 'trivia',
    category: 'brain',
    label: 'Tech Blitz',
    short: '5 rapid-fire dev, Git, HTTP, and CS trivia questions with streak bonuses.',
    icon: Gamepad2,
    tone: 'text-sky-600 bg-sky-50 border-sky-200',
    unit: 'pts',
    lowerIsBetter: false,
  },
  {
    key: 'scramble',
    category: 'brain',
    label: 'Word Scramble',
    short: 'Unscramble 5 tech & hackathon words before the 60-second timer runs out.',
    icon: Shuffle,
    tone: 'text-orange-600 bg-orange-50 border-orange-200',
    unit: 'pts',
    lowerIsBetter: false,
  },
]

export const GAME_CATEGORIES = [
  { key: 'all', label: 'All Games (8)' },
  { key: 'arcade', label: 'Arcade Classics (4)' },
  { key: 'brain', label: 'Brain & Team (4)' },
]

export function getGameMeta(key) {
  return GAMES.find((g) => g.key === key) || null
}
