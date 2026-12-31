import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  Check,
  Copy,
  History,
  Info,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react'
import { useState } from 'react'
import { useTheme } from '../lib/theme'
import { formatDateTime } from '../lib/constants'
import Avatar from './Avatar'
import { TeamLeaderBadge } from './LeadershipBadges'

export default function LeadershipAnalyticsTab({
  analytics,
  performance,
  history,
  loading,
  error,
  onRetry,
  onCopySummary,
}) {
  const { isDark } = useTheme()
  const [copied, setCopied] = useState(false)

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-44 rounded-2xl bg-white border border-slate-200 animate-pulse" />
        <div className="h-64 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      </div>
    )
  }

  if (error) {
    return (
      <div className="card-surface rounded-2xl p-8 text-center">
        <ShieldAlert className="h-8 w-8 text-rose-500 mx-auto mb-2" />
        <p className="text-sm font-semibold text-slate-900">Could not load leadership analytics</p>
        <p className="mt-1 text-xs text-slate-500">{error}</p>
        <button
          type="button"
          onClick={onRetry}
          className="mt-4 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
        >
          Retry
        </button>
      </div>
    )
  }

  if (!analytics) {
    return (
      <div className="card-surface rounded-2xl p-10 text-center text-sm text-slate-500">
        No analytics data available yet. Create tasks and log updates to populate leadership insights.
      </div>
    )
  }

  const score = Math.round(analytics.leadership_score)
  const scoreTone =
    score >= 80
      ? 'text-emerald-600'
      : score >= 55
        ? 'text-indigo-600'
        : 'text-amber-600'

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(analytics.weekly_summary?.summary_text || '')
      setCopied(true)
      onCopySummary?.()
      setTimeout(() => setCopied(false), 1800)
    } catch {
      onCopySummary?.('Clipboard blocked — select and copy manually.')
    }
  }

  const axisColor = isDark ? '#94A3B8' : '#64748B'
  const gridColor = isDark ? '#263248' : '#E2E8F0'
  const tooltipStyle = {
    borderRadius: '12px',
    border: isDark ? '1px solid #2A3750' : '1px solid #E2E8F0',
    backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
    color: isDark ? '#F1F5F9' : '#0F172A',
    fontSize: '12px',
  }

  return (
    <div className="space-y-6">
      {/* Top KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="card-surface rounded-2xl p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Task Balance
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-slate-900">
            {analytics.task_distribution_balance}%
          </div>
        </div>
        <div className="card-surface rounded-2xl p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Completion Rate
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-emerald-600">
            {analytics.completion_rate}%
          </div>
        </div>
        <div className="card-surface rounded-2xl p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Deadline Adherence
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-indigo-600">
            {analytics.deadline_adherence}%
          </div>
        </div>
        <div className="card-surface rounded-2xl p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Blocker Resolution
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-slate-900">
            {analytics.avg_blocker_resolution_hours != null
              ? `${analytics.avg_blocker_resolution_hours}h`
              : '—'}
          </div>
        </div>
        <div className="card-surface rounded-2xl p-4 col-span-2 lg:col-span-1">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Participation (14d)
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-slate-900">
            {analytics.member_participation_pct}%
          </div>
        </div>
      </div>

      {/* Leadership Score + Weekly Summary */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-7 card-surface rounded-2xl p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-indigo-600" />
                Leadership Score Breakdown
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Weighted composite across five operational signals (total 100%).
              </p>
            </div>
            <div className="text-right">
              <div className={`font-mono text-3xl font-extrabold leading-none ${scoreTone}`}>
                {analytics.leadership_score}
              </div>
              <div className="mt-1 text-[11px] font-medium text-slate-500">out of 100</div>
            </div>
          </div>

          <div className="mt-5 space-y-4">
            {analytics.score_components.map((comp) => (
              <div key={comp.name}>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-900">
                    {comp.name}{' '}
                    <span className="font-normal text-slate-500">({comp.weight_pct}% weight)</span>
                  </span>
                  <span className="font-mono font-semibold text-slate-700">
                    {comp.score}/100 · +{comp.weighted_points} pts
                  </span>
                </div>
                <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-indigo-600 transition-all duration-500"
                    style={{ width: `${Math.min(100, Math.max(0, comp.score))}%` }}
                  />
                </div>
                <p className="mt-1 text-[11px] text-slate-500">{comp.explanation}</p>
              </div>
            ))}
          </div>

          <div className="mt-5 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-[11px] text-amber-800">
            <Info className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{analytics.disclaimer}</span>
          </div>
        </div>

        {/* Weekly Summary */}
        <div className="xl:col-span-5 card-surface rounded-2xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  Weekly Progress Summary
                </h3>
                <p className="text-[11px] text-slate-500">
                  {analytics.weekly_summary?.period_label}
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                <div className="text-slate-500 text-[11px]">Tasks Completed</div>
                <div className="mt-1 font-mono text-lg font-bold text-emerald-600">
                  {analytics.weekly_summary?.tasks_completed_7d}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                <div className="text-slate-500 text-[11px]">Tasks Created</div>
                <div className="mt-1 font-mono text-lg font-bold text-slate-900">
                  {analytics.weekly_summary?.tasks_created_7d}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                <div className="text-slate-500 text-[11px]">Blockers Resolved</div>
                <div className="mt-1 font-mono text-lg font-bold text-indigo-600">
                  {analytics.weekly_summary?.blockers_resolved_7d} / {analytics.weekly_summary?.blockers_opened_7d}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                <div className="text-slate-500 text-[11px]">Overdue Risks</div>
                <div className="mt-1 font-mono text-lg font-bold text-rose-600">
                  {analytics.weekly_summary?.overdue_risks}
                </div>
              </div>
            </div>

            <pre className="mt-4 whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] leading-relaxed text-slate-700 overflow-x-auto">
              {analytics.weekly_summary?.summary_text}
            </pre>
          </div>
        </div>
      </div>

      {/* Workload Chart */}
      {analytics.workload_series && analytics.workload_series.length > 0 && (
        <div className="card-surface rounded-2xl p-5">
          <h3 className="font-display text-base font-bold text-slate-900">
            Member Workload Balance
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Pending weighted workload (priority x complexity) compared to complexity completed.
          </p>
          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics.workload_series} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridColor} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: axisColor }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: axisColor }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar dataKey="Workload" name="Pending Workload" fill="#4F46E5" radius={[4, 4, 0, 0]} />
                <Bar dataKey="ComplexityDone" name="Complexity Completed" fill="#059669" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Member Performance Overview */}
      <div className="card-surface rounded-2xl p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900">
              Member Performance Overview
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Evaluated across task complexity, weighted pending workload, blockers, and collaboration — not completed task count alone.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <th className="py-2.5 pr-4">Member</th>
                <th className="py-2.5 px-2 text-right">Assigned</th>
                <th className="py-2.5 px-2 text-right">Done</th>
                <th className="py-2.5 px-2 text-right">Pending</th>
                <th className="py-2.5 px-2 text-right">Overdue</th>
                <th className="py-2.5 px-2 text-right">Complexity Done</th>
                <th className="py-2.5 px-2 text-right">Workload</th>
                <th className="py-2.5 px-2 text-right">Open Blockers</th>
                <th className="py-2.5 pl-2 text-right">Collaboration</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {performance.map((row) => (
                <tr key={row.user.id} className="hover:bg-slate-50/70 transition">
                  <td className="py-3 pr-4">
                    <div className="flex items-center gap-2.5">
                      <Avatar user={row.user} size="sm" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-semibold text-slate-900">{row.user.name}</span>
                          {row.role === 'TEAM_LEADER' && <TeamLeaderBadge />}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {row.user.role_title || 'Member'}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-2 text-right font-mono text-slate-700">{row.assigned_tasks}</td>
                  <td className="py-3 px-2 text-right font-mono font-semibold text-emerald-600">{row.completed_tasks}</td>
                  <td className="py-3 px-2 text-right font-mono text-slate-700">{row.pending_tasks}</td>
                  <td className={`py-3 px-2 text-right font-mono font-semibold ${row.overdue_tasks > 0 ? 'text-rose-600' : 'text-slate-400'}`}>
                    {row.overdue_tasks}
                  </td>
                  <td className="py-3 px-2 text-right font-mono font-semibold text-indigo-600">{row.complexity_completed}</td>
                  <td className="py-3 px-2 text-right font-mono text-slate-700">{row.current_workload}</td>
                  <td className={`py-3 px-2 text-right font-mono font-semibold ${row.open_blockers > 0 ? 'text-rose-600' : 'text-slate-400'}`}>
                    {row.open_blockers}
                  </td>
                  <td className="py-3 pl-2 text-right font-mono text-slate-700">{row.collaboration_signals}</td>
                </tr>
              ))}
              {performance.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-500">
                    No members found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Leadership Transfer History */}
      <div className="card-surface rounded-2xl p-5">
        <h3 className="font-display text-base font-bold text-slate-900 flex items-center gap-2 mb-4">
          <History className="h-4 w-4 text-slate-500" />
          Leadership Transfer History
        </h3>
        {history.length === 0 ? (
          <p className="text-xs text-slate-500">No leadership events recorded yet.</p>
        ) : (
          <div className="space-y-3">
            {history.map((item) => (
              <div
                key={item.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-semibold text-slate-900">
                      {item.from_user ? `${item.from_user.name} → ${item.to_user?.name || 'Member'}` : `Initial leader: ${item.to_user?.name || 'Member'}`}
                    </span>
                    {item.is_admin_override && (
                      <span className="rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                        Admin Override
                      </span>
                    )}
                  </div>
                  {item.reason && (
                    <p className="mt-1 text-xs text-slate-600">{item.reason}</p>
                  )}
                  <p className="mt-1 text-[11px] text-slate-400">
                    By {item.transferred_by?.name || 'System'}
                  </p>
                </div>
                <span className="shrink-0 font-mono text-[11px] text-slate-500">
                  {formatDateTime(item.created_at)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
