import { Crown } from 'lucide-react'

export const TASK_STATUS_META = {
  TODO: { label: 'To Do', className: 'bg-slate-100 text-slate-700 border-slate-200' },
  IN_PROGRESS: { label: 'In Progress', className: 'bg-blue-50 text-blue-700 border-blue-200' },
  BLOCKED: { label: 'Blocked', className: 'bg-rose-50 text-rose-700 border-rose-200' },
  UNDER_REVIEW: { label: 'Under Review', className: 'bg-amber-50 text-amber-700 border-amber-200' },
  COMPLETED: { label: 'Completed', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
}

export const PRIORITY_META = {
  LOW: { label: 'Low', className: 'bg-slate-100 text-slate-600 border-slate-200' },
  MEDIUM: { label: 'Medium', className: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  HIGH: { label: 'High', className: 'bg-amber-50 text-amber-700 border-amber-200' },
  CRITICAL: { label: 'Critical', className: 'bg-rose-50 text-rose-700 border-rose-200' },
}

export const BLOCKER_STATUS_META = {
  OPEN: { label: 'Open', className: 'bg-rose-50 text-rose-700 border-rose-200' },
  IN_REVIEW: { label: 'In Review', className: 'bg-amber-50 text-amber-700 border-amber-200' },
  RESOLVED: { label: 'Resolved', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
}

export function TeamLeaderBadge({ className = '' }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800 ${className}`}
    >
      <Crown className="h-3 w-3 shrink-0" />
      Team Leader
    </span>
  )
}

export function TaskStatusBadge({ status }) {
  const m = TASK_STATUS_META[status] || TASK_STATUS_META.TODO
  return (
    <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${m.className}`}>
      {m.label}
    </span>
  )
}

export function TaskPriorityBadge({ priority }) {
  const m = PRIORITY_META[priority] || PRIORITY_META.MEDIUM
  return (
    <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${m.className}`}>
      {m.label}
    </span>
  )
}

export function BlockerStatusBadge({ status }) {
  const m = BLOCKER_STATUS_META[status] || BLOCKER_STATUS_META.OPEN
  return (
    <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${m.className}`}>
      {m.label}
    </span>
  )
}
