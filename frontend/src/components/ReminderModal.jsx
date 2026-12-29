import { useEffect, useState } from 'react'
import { BellRing } from 'lucide-react'
import { api } from '../lib/api'
import { toLocalDateTimeInput } from '../lib/constants'
import { useToast } from './Toast'
import Modal from './Modal'

export default function ReminderModal({
  open,
  onClose,
  events = [],
  users = [],
  defaults = {},
  onCreated,
}) {
  const toast = useToast()
  const [title, setTitle] = useState('')
  const [message, setMessage] = useState('')
  const [eventId, setEventId] = useState('')
  const [assigneeId, setAssigneeId] = useState('')
  const [priority, setPriority] = useState('high')
  const [kind, setKind] = useState('reminder')
  const [dueAt, setDueAt] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!open) return
    setTitle(defaults.title || '')
    setMessage(defaults.message || '')
    setEventId(defaults.eventId ? String(defaults.eventId) : '')
    setAssigneeId(defaults.assigneeId ? String(defaults.assigneeId) : '')
    setPriority(defaults.priority || 'high')
    setKind(defaults.kind || 'reminder')
    setDueAt(toLocalDateTimeInput(defaults.dueAt))
  }, [open, defaults])

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!title.trim() || !dueAt) {
      toast.error('Enter a reminder title and due time')
      return
    }
    setSubmitting(true)
    try {
      const rem = await api.createReminder({
        title: title.trim(),
        message: message.trim(),
        event_id: eventId ? Number(eventId) : null,
        deliverable_id: defaults.deliverableId || null,
        assignee_id: assigneeId ? Number(assigneeId) : null,
        priority,
        kind,
        due_at: new Date(dueAt).toISOString(),
      })
      toast.success(
        kind === 'nudge'
          ? `Nudge sent to ${rem.assignee?.name || 'the team'}!`
          : 'Reminder scheduled!'
      )
      onCreated?.(rem)
      onClose?.()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={kind === 'nudge' ? 'Nudge Teammate' : 'Create Reminder'}
      subtitle="Keep everyone on track before deadlines hit."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Reminder Title</label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Finish slide 9 architecture chart & post update"
            className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
            required
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Assign To</label>
            <select
              value={assigneeId}
              onChange={(e) => setAssigneeId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            >
              <option value="">Whole team</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} · {u.role_title}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Event</label>
            <select
              value={eventId}
              onChange={(e) => setEventId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            >
              <option value="">General</option>
              {events.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.title}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Due Time</label>
            <input
              type="datetime-local"
              value={dueAt}
              onChange={(e) => setDueAt(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Priority</label>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="critical">Critical</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Type</label>
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            >
              <option value="reminder">Reminder</option>
              <option value="nudge">Teammate Nudge</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Note / Context</label>
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            rows={2}
            placeholder="Quick friendly nudge or link to what's needed..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
          >
            <BellRing className="h-4 w-4" />
            {submitting ? 'Saving...' : kind === 'nudge' ? 'Send Nudge' : 'Save Reminder'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
