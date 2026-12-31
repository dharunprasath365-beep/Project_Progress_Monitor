import { useCallback, useEffect, useState } from 'react'
import {
  AlertTriangle,
  BellRing,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { api } from '../lib/api'
import {
  PRIORITIES,
  buildGoogleCalendarUrl,
  buildReminderWhatsAppText,
  buildWhatsAppUrl,
  formatCountdown,
  formatDateTime,
} from '../lib/constants'
import { useToast } from '../components/Toast'
import Avatar from '../components/Avatar'
import ReminderModal from '../components/ReminderModal'
import WhatsAppIcon from '../components/WhatsAppIcon'

const FILTERS = [
  { key: 'open', label: 'My Open' },
  { key: 'sent', label: 'Sent by Me' },
  { key: 'done', label: 'Completed' },
  { key: 'all', label: 'All Mine' },
]

export default function RemindersPage() {
  const toast = useToast()
  const [reminders, setReminders] = useState([])
  const [events, setEvents] = useState([])
  const [users, setUsers] = useState([])
  const [filter, setFilter] = useState('open')
  const [modalOpen, setModalOpen] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    try {
      const params =
        filter === 'sent'
          ? { sent_by_me: true }
          : filter === 'all'
            ? { only_mine: true }
            : { status: filter, only_mine: true }
      const [remList, evList, uList] = await Promise.all([
        api.reminders(params),
        api.events(),
        api.users(),
      ])
      setReminders(remList)
      setEvents(evList)
      setUsers(uList)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setLoading(false)
    }
  }, [filter, toast])

  useEffect(() => {
    load()
  }, [load])

  const handleSmartScan = async () => {
    setScanning(true)
    try {
      const res = await api.generateSmartReminders()
      if (res.created_count > 0) {
        toast.success(`Smart check generated ${res.created_count} new reminder(s)!`)
      } else {
        toast.info('Everything is already covered — no new reminders needed.')
      }
      load()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setScanning(false)
    }
  }

  const handleDone = async (rem) => {
    try {
      await api.updateReminder(rem.id, { status: 'done', post_update: Boolean(rem.event_id) })
      toast.success(
        rem.event_id
          ? 'Reminder completed & shared to the progress feed!'
          : 'Reminder marked complete!'
      )
      load()
    } catch (err) {
      toast.error(err.message)
    }
  }

  const handleSnooze = async (rem, minutes) => {
    try {
      await api.updateReminder(rem.id, { snooze_minutes: minutes })
      toast.info(minutes === 120 ? 'Snoozed for 2 hours' : 'Snoozed for 1 day')
      load()
    } catch (err) {
      toast.error(err.message)
    }
  }

  const handleDelete = async (id) => {
    try {
      await api.deleteReminder(id)
      toast.info('Reminder deleted')
      load()
    } catch (err) {
      toast.error(err.message)
    }
  }

  const overdueCount = reminders.filter((r) => r.is_overdue).length

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
            Reminders &amp; Team Nudges
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Auto-detect overdue deliverables, nudge silent teammates, and keep submission crunch under control.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={handleSmartScan}
            disabled={scanning}
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50 cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {scanning ? 'Scanning...' : 'Run Smart Check'}
          </button>
          <button
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
          >
            <Plus className="h-4 w-4" /> New Reminder / Nudge
          </button>
        </div>
      </div>

      {overdueCount > 0 && filter !== 'done' && (
        <div className="flex items-center gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">
          <AlertTriangle className="h-5 w-5 text-rose-600 shrink-0" />
          <span>
            <strong>{overdueCount}</strong> overdue reminder{overdueCount === 1 ? '' : 's'} {overdueCount === 1 ? 'needs' : 'need'} attention right now.
          </span>
        </div>
      )}

      {/* Filter pills */}
      <div className="flex flex-wrap gap-1.5">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            onClick={() => setFilter(f.key)}
            className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
              filter === f.key
                ? 'border-indigo-600 bg-indigo-600 text-white'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-24 rounded-2xl bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : reminders.length === 0 ? (
        <div className="card-surface rounded-2xl py-16 text-center">
          <BellRing className="h-10 w-10 text-slate-300 mx-auto mb-3" />
          <div className="font-display text-base font-bold text-slate-800">All clear!</div>
          <p className="mt-1 text-sm text-slate-500">No reminders in this view. Try running Smart Check or creating a nudge.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {reminders.map((r) => {
            const prio = PRIORITIES[r.priority] || PRIORITIES.medium
            const cd = formatCountdown(r.snoozed_until || r.due_at)
            const kindBadge =
              r.kind === 'nudge'
                ? 'bg-violet-50 text-violet-700 border-violet-200'
                : r.kind.startsWith('smart')
                  ? 'bg-sky-50 text-sky-700 border-sky-200'
                  : 'bg-slate-100 text-slate-700 border-slate-200'
            const kindLabel =
              r.kind === 'nudge'
                ? 'Nudge'
                : r.kind === 'smart_deadline'
                  ? 'Auto · Deadline'
                  : r.kind === 'smart_checkin'
                    ? 'Auto · Check-in'
                    : 'Reminder'

            return (
              <div
                key={r.id}
                className={`card-surface rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                  r.is_overdue ? 'border-rose-200 bg-rose-50/25' : ''
                }`}
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${kindBadge}`}>
                      {kindLabel}
                    </span>
                    <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${prio.className}`}>
                      {prio.label}
                    </span>
                    {r.is_overdue && (
                      <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-700">
                        Overdue
                      </span>
                    )}
                    {r.status === 'snoozed' && (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                        Snoozed
                      </span>
                    )}
                  </div>

                  <h3 className={`text-sm font-bold ${r.status === 'done' ? 'line-through text-slate-400' : 'text-slate-900'}`}>
                    {r.title}
                  </h3>
                  {r.message && <p className="text-xs text-slate-600 leading-relaxed">{r.message}</p>}

                  <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] text-slate-500">
                    {r.assignee && (
                      <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                        <Avatar user={r.assignee} size="xs" /> {r.assignee.name}
                      </span>
                    )}
                    {r.event_title && <span>· {r.event_title}</span>}
                    <span className={`inline-flex items-center gap-1 font-mono ${r.is_overdue ? 'font-semibold text-rose-600' : ''}`}>
                      <Clock className="h-3 w-3" /> {formatDateTime(r.snoozed_until || r.due_at)} ({cd.label})
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {r.status !== 'done' && (
                    <>
                      <a
                        href={buildWhatsAppUrl({
                          phone: r.assignee?.whatsapp_number || '',
                          text: buildReminderWhatsAppText(r),
                        })}
                        target="_blank"
                        rel="noreferrer"
                        title={
                          r.assignee?.whatsapp_number
                            ? `Send on WhatsApp to ${r.assignee.name}`
                            : 'Share reminder on WhatsApp (choose contact or group)'
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 transition"
                      >
                        <WhatsAppIcon className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">WhatsApp</span>
                      </a>
                      <a
                        href={buildGoogleCalendarUrl({
                          title: r.title,
                          startIso: r.snoozed_until || r.due_at,
                          description: r.message || `Reminder from HackPulse${r.event_title ? ` (${r.event_title})` : ''}`,
                        })}
                        target="_blank"
                        rel="noreferrer"
                        title="Add to Google Calendar"
                        className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700 transition"
                      >
                        <CalendarPlus className="h-3.5 w-3.5" />
                      </a>
                      <button
                        onClick={() => handleSnooze(r, 120)}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                      >
                        +2h
                      </button>
                      <button
                        onClick={() => handleSnooze(r, 1440)}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                      >
                        +1d
                      </button>
                      <button
                        onClick={() => handleDone(r)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Done
                      </button>
                    </>
                  )}
                  <button
                    onClick={() => handleDelete(r.id)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                    title="Delete reminder"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      <ReminderModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        events={events}
        users={users}
        onCreated={load}
      />
    </div>
  )
}
