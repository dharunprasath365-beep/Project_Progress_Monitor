import { useEffect, useState } from 'react'
import { Rocket } from 'lucide-react'
import { api } from '../lib/api'
import { EVENT_STAGES, toLocalDateTimeInput } from '../lib/constants'
import { useToast } from './Toast'
import Modal from './Modal'

export default function EventModal({
  open,
  onClose,
  users = [],
  existingEvent = null,
  onSaved,
}) {
  const toast = useToast()
  const isEdit = Boolean(existingEvent)
  const [form, setForm] = useState({
    title: '',
    event_type: 'hackathon',
    organizer: '',
    description: '',
    venue: '',
    status: 'active',
    stage: 'Ideation',
    submission_deadline: '',
    repo_url: '',
    deck_url: '',
    paper_url: '',
    add_starter_checklist: true,
    member_ids: [],
  })
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!open) return
    if (existingEvent) {
      setForm({
        title: existingEvent.title || '',
        event_type: existingEvent.event_type || 'hackathon',
        organizer: existingEvent.organizer || '',
        description: existingEvent.description || '',
        venue: existingEvent.venue || '',
        status: existingEvent.status || 'active',
        stage: existingEvent.stage || 'Ideation',
        submission_deadline: existingEvent.submission_deadline
          ? toLocalDateTimeInput(existingEvent.submission_deadline)
          : '',
        repo_url: existingEvent.repo_url || '',
        deck_url: existingEvent.deck_url || '',
        paper_url: existingEvent.paper_url || '',
        add_starter_checklist: false,
        member_ids: [],
      })
    } else {
      const fiveDays = new Date(Date.now() + 5 * 864e5).toISOString()
      setForm({
        title: '',
        event_type: 'hackathon',
        organizer: '',
        description: '',
        venue: '',
        status: 'active',
        stage: 'Ideation',
        submission_deadline: toLocalDateTimeInput(fiveDays),
        repo_url: '',
        deck_url: '',
        paper_url: '',
        add_starter_checklist: true,
        member_ids: users.map((u) => u.id),
      })
    }
  }, [open, existingEvent, users])

  const toggleMember = (id) => {
    setForm((prev) => ({
      ...prev,
      member_ids: prev.member_ids.includes(id)
        ? prev.member_ids.filter((m) => m !== id)
        : [...prev.member_ids, id],
    }))
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (form.title.trim().length < 2) {
      toast.error('Enter an event name')
      return
    }
    setSubmitting(true)
    try {
      const payload = {
        title: form.title.trim(),
        event_type: form.event_type,
        organizer: form.organizer.trim(),
        description: form.description.trim(),
        venue: form.venue.trim(),
        status: form.status,
        stage: form.stage,
        submission_deadline: form.submission_deadline
          ? new Date(form.submission_deadline).toISOString()
          : null,
        repo_url: form.repo_url.trim(),
        deck_url: form.deck_url.trim(),
        paper_url: form.paper_url.trim(),
      }
      let saved
      if (isEdit) {
        saved = await api.updateEvent(existingEvent.id, payload)
        toast.success('Event updated')
      } else {
        saved = await api.createEvent({
          ...payload,
          member_ids: form.member_ids,
          add_starter_checklist: form.add_starter_checklist,
        })
        toast.success(`Created "${saved.title}"!`)
      }
      onSaved?.(saved)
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
      size="lg"
      title={isEdit ? 'Edit Participation Track' : 'New Hackathon, Competition or Paper'}
      subtitle={isEdit ? 'Update links, deadline, stage, or status.' : 'Track deliverables, frequent updates, team praise, and reminders in one workspace.'}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Title</label>
            <input
              type="text"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="e.g. Global GenAI Hackathon 2027"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Track Type</label>
            <select
              value={form.event_type}
              onChange={(e) => setForm({ ...form, event_type: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            >
              <option value="hackathon">Hackathon</option>
              <option value="competition">Competition</option>
              <option value="paper">Paper Presentation</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Organizer</label>
            <input
              type="text"
              value={form.organizer}
              onChange={(e) => setForm({ ...form, organizer: e.target.value })}
              placeholder="e.g. IEEE / Devpost"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Submission Deadline</label>
            <input
              type="datetime-local"
              value={form.submission_deadline}
              onChange={(e) => setForm({ ...form, submission_deadline: e.target.value })}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Stage</label>
            <select
              value={form.stage}
              onChange={(e) => setForm({ ...form, stage: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            >
              {EVENT_STAGES.map((st) => (
                <option key={st} value={st}>{st}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Venue / Mode</label>
            <input
              type="text"
              value={form.venue}
              onChange={(e) => setForm({ ...form, venue: e.target.value })}
              placeholder="Online / Campus Hall"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            >
              <option value="upcoming">Upcoming</option>
              <option value="active">Active</option>
              <option value="submitted">Submitted</option>
              <option value="completed">Completed</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Description / Goal</label>
          <textarea
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            rows={2}
            placeholder="Brief problem statement, judging focus, or paper scope..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm focus:border-indigo-500 focus:bg-white focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">GitHub / Code URL</label>
            <input
              type="url"
              value={form.repo_url}
              onChange={(e) => setForm({ ...form, repo_url: e.target.value })}
              placeholder="https://github.com/..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">PPT / Deck URL</label>
            <input
              type="url"
              value={form.deck_url}
              onChange={(e) => setForm({ ...form, deck_url: e.target.value })}
              placeholder="https://docs.google.com/..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Paper / Overleaf URL</label>
            <input
              type="url"
              value={form.paper_url}
              onChange={(e) => setForm({ ...form, paper_url: e.target.value })}
              placeholder="https://overleaf.com/..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>

        {!isEdit && (
          <>
            {users.length > 0 && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Participating Team Members</label>
                <div className="flex flex-wrap gap-2">
                  {users.map((u) => {
                    const checked = form.member_ids.includes(u.id)
                    return (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => toggleMember(u.id)}
                        className={`rounded-full border px-3 py-1 text-xs font-medium transition cursor-pointer ${
                          checked
                            ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
                            : 'border-slate-200 bg-white text-slate-600'
                        }`}
                      >
                        {checked ? '✓ ' : '+ '}
                        {u.name}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            <label className="flex items-center gap-2 rounded-xl border border-indigo-100 bg-indigo-50/60 px-3.5 py-2.5 text-xs font-medium text-indigo-900 cursor-pointer">
              <input
                type="checkbox"
                checked={form.add_starter_checklist}
                onChange={(e) => setForm({ ...form, add_starter_checklist: e.target.checked })}
                className="rounded border-indigo-300 text-indigo-600 focus:ring-indigo-500"
              />
              Auto-generate starter deliverables checklist (PPT, codebase, API tests, demo/paper)
            </label>
          </>
        )}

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
            <Rocket className="h-4 w-4" />
            {submitting ? 'Saving...' : isEdit ? 'Save Changes' : 'Launch Event'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
