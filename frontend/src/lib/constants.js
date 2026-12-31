export const EVENT_TYPES = {
  hackathon: {
    label: 'Hackathon',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    accent: '#4F46E5',
    barClass: 'bg-indigo-600',
  },
  competition: {
    label: 'Competition',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
    accent: '#D97706',
    barClass: 'bg-amber-500',
  },
  paper: {
    label: 'Paper Presentation',
    badgeClass: 'bg-teal-50 text-teal-700 border-teal-200',
    accent: '#0D9488',
    barClass: 'bg-teal-600',
  },
}

export const CATEGORIES = {
  ppt: { label: 'PPT Deck', chipClass: 'bg-orange-50 text-orange-700 border-orange-200', dot: '#EA580C' },
  codebase: { label: 'Codebase', chipClass: 'bg-indigo-50 text-indigo-700 border-indigo-200', dot: '#4F46E5' },
  api: { label: 'API & Tests', chipClass: 'bg-emerald-50 text-emerald-700 border-emerald-200', dot: '#059669' },
  design: { label: 'UI / Design', chipClass: 'bg-pink-50 text-pink-700 border-pink-200', dot: '#DB2777' },
  research: { label: 'Research / Paper', chipClass: 'bg-teal-50 text-teal-700 border-teal-200', dot: '#0D9488' },
  demo: { label: 'Demo & Pitch', chipClass: 'bg-violet-50 text-violet-700 border-violet-200', dot: '#7C3AED' },
  blocker: { label: 'Blocker', chipClass: 'bg-rose-50 text-rose-700 border-rose-200', dot: '#E11D48' },
  milestone: { label: 'Milestone', chipClass: 'bg-sky-50 text-sky-700 border-sky-200', dot: '#0284C7' },
  general: { label: 'General', chipClass: 'bg-slate-100 text-slate-700 border-slate-200', dot: '#64748B' },
}

export const STATUS_TAGS = {
  done: { label: 'Ready / Done', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  in_progress: { label: 'In Progress', className: 'bg-blue-50 text-blue-700 border-blue-200' },
  review: { label: 'Needs Review', className: 'bg-amber-50 text-amber-700 border-amber-200' },
  blocked: { label: 'Blocked', className: 'bg-rose-50 text-rose-700 border-rose-200' },
}

export const PRIORITIES = {
  critical: { label: 'Critical', className: 'bg-rose-50 text-rose-700 border-rose-200' },
  high: { label: 'High', className: 'bg-amber-50 text-amber-700 border-amber-200' },
  medium: { label: 'Medium', className: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  low: { label: 'Low', className: 'bg-slate-100 text-slate-600 border-slate-200' },
}

export const EVENT_STAGES = [
  'Ideation',
  'Prototype',
  'Testing',
  'Pitch Prep',
  'Ready to Submit',
  'Submitted',
]

export const QUICK_REACTIONS = ['🔥', '🎉', '👏', '🚀', '💯', '❤️']

export const PRAISE_BADGES = [
  'PPT Wizard',
  'Ship Fast',
  'Bug Slayer',
  'Research Star',
  'Design Ace',
  'Clutch Move',
  'Team Anchor',
]

export const UPDATE_TEMPLATES = [
  {
    label: 'PPT Ready',
    category: 'ppt',
    status_tag: 'done',
    content: 'PPT deck is ready! Slides updated with problem framing, solution architecture, and key metrics.',
  },
  {
    label: 'Codebase Ready',
    category: 'codebase',
    status_tag: 'done',
    content: 'Codebase is ready on main branch and setup docs are updated for the team.',
  },
  {
    label: 'API Tested',
    category: 'api',
    status_tag: 'done',
    content: 'API endpoints are tested and verified end-to-end — zero failing checks.',
  },
  {
    label: 'UI Polished',
    category: 'design',
    status_tag: 'done',
    content: 'UI flow polished and responsive layouts checked for live judge demos.',
  },
  {
    label: 'Paper Draft Ready',
    category: 'research',
    status_tag: 'review',
    content: 'Paper draft and citations are ready for teammate review before submission.',
  },
  {
    label: 'Demo Rehearsed',
    category: 'demo',
    status_tag: 'done',
    content: 'Ran a full pitch and demo rehearsal — timing is tight and backup video is planned.',
  },
  {
    label: 'Need Help / Blocker',
    category: 'blocker',
    status_tag: 'blocked',
    content: 'Blocked right now — need a quick review or handoff from the team to move forward.',
  },
]

export function getInitials(name = '') {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

export function formatRelativeTime(iso) {
  if (!iso) return 'never'
  const date = new Date(iso)
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000)
  if (diffSec < 45) return 'just now'
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h ago`
  const diffDay = Math.floor(diffHr / 24)
  if (diffDay < 7) return `${diffDay}d ago`
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

export function formatCountdown(iso) {
  if (!iso) return { label: 'No deadline', urgent: false, past: false }
  const target = new Date(iso).getTime()
  const diffMs = target - Date.now()
  if (diffMs <= 0) {
    const hrsAgo = Math.abs(Math.round(diffMs / 36e5))
    return { label: hrsAgo < 24 ? `${hrsAgo}h past due` : `${Math.round(hrsAgo / 24)}d past due`, urgent: true, past: true }
  }
  const totalHours = Math.floor(diffMs / 36e5)
  const days = Math.floor(totalHours / 24)
  const hours = totalHours % 24
  const mins = Math.floor((diffMs % 36e5) / 60000)
  if (days >= 1) return { label: `${days}d ${hours}h left`, urgent: days < 2, past: false }
  if (hours >= 1) return { label: `${hours}h ${mins}m left`, urgent: true, past: false }
  return { label: `${mins}m left`, urgent: true, past: false }
}

export function formatDateTime(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export function toLocalDateTimeInput(iso) {
  const d = iso ? new Date(iso) : new Date(Date.now() + 6 * 36e5)
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function toGCalStamp(date) {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')
}

export function buildGoogleCalendarUrl({ title, startIso, description = '', location = '' }) {
  const start = startIso ? new Date(startIso) : new Date(Date.now() + 864e5)
  const end = new Date(start.getTime() + 60 * 60 * 1000)
  const qs = new URLSearchParams({
    action: 'TEMPLATE',
    text: title || 'HackPulse Deadline',
    dates: `${toGCalStamp(start)}/${toGCalStamp(end)}`,
    details: description,
  })
  if (location) qs.set('location', location)
  return `https://calendar.google.com/calendar/render?${qs.toString()}`
}

export function buildGmailComposeUrl({ to = '', subject = '', body = '' }) {
  const qs = new URLSearchParams({
    view: 'cm',
    fs: '1',
    to,
    su: subject,
    body,
  })
  return `https://mail.google.com/mail/?${qs.toString()}`
}

export function cleanWhatsAppDigits(phone = '') {
  return String(phone || '').replace(/\D/g, '')
}

export function safeHref(url = '') {
  const s = String(url || '').trim()
  if (!s) return ''
  try {
    const parsed = new URL(s)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : ''
  } catch {
    return ''
  }
}

export function normalizeOptionalUrl(raw = '') {
  const s = String(raw || '').trim()
  if (!s) return ''
  if (/^[a-zA-Z][a-zA-Z0-9+.\-]*:/.test(s)) {
    return s
  }
  return `https://${s}`
}

export function buildWhatsAppUrl({ phone = '', text = '' }) {
  const digits = cleanWhatsAppDigits(phone)
  const encoded = encodeURIComponent(text || '')
  return digits ? `https://wa.me/${digits}?text=${encoded}` : `https://wa.me/?text=${encoded}`
}

export function buildReminderWhatsAppText(rem, appUrl = typeof window !== 'undefined' ? window.location.origin : '') {
  const statusTag = rem.is_overdue ? '⚠️ *OVERDUE* ' : '🔔 '
  const lines = [
    `${statusTag}*HackPulse Reminder*`,
    `Task: *${rem.title}*`,
  ]
  if (rem.event_title) lines.push(`Track: ${rem.event_title}`)
  if (rem.assignee?.name) lines.push(`For: ${rem.assignee.name}`)
  lines.push(`Due: ${formatDateTime(rem.snoozed_until || rem.due_at)}`)
  if (rem.message) lines.push(`Note: ${rem.message}`)
  if (appUrl) lines.push(`\nOpen: ${appUrl}/reminders`)
  return lines.join('\n')
}
