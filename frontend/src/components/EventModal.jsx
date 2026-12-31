import { useCallback, useEffect, useRef, useState } from 'react'
import { Crown, Link2, Loader2, Rocket, Sparkles } from 'lucide-react'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { EVENT_STAGES, normalizeOptionalUrl, toLocalDateTimeInput } from '../lib/constants'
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
  const { user: currentUser } = useAuth()
  const isEdit = Boolean(existingEvent)
  const [form, setForm] = useState({
    event_url: '',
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
    leader_id: '',
    add_starter_checklist: true,
    member_ids: [],
  })
  const [submitting, setSubmitting] = useState(false)
  const [extracting, setExtracting] = useState(false)
  const [extractNote, setExtractNote] = useState(null) // { tone: 'ok' | 'warn', text: string }
  const lastExtractedUrlRef = useRef('')
  const wasOpenRef = useRef(false)
  const lastEventIdRef = useRef(null)
  const extractSeqRef = useRef(0)

  // Initialize form ONLY when the modal opens or switches to a different event.
  // Do NOT re-run when parent polling refreshes the `users` array reference,
  // otherwise auto-filled fields get wiped right after pasting an Event URL!
  useEffect(() => {
    const currentEventId = existingEvent?.id ?? null
    const justOpened = open && !wasOpenRef.current
    const switchedEvent = open && currentEventId !== lastEventIdRef.current
    wasOpenRef.current = open

    if (!open) {
      lastEventIdRef.current = null
      extractSeqRef.current += 1
      return
    }
    if (!justOpened && !switchedEvent) return

    lastEventIdRef.current = currentEventId
    setExtractNote(null)
    lastExtractedUrlRef.current = ''
    setExtracting(false)

    if (existingEvent) {
      setForm({
        event_url: existingEvent.event_url || '',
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
        leader_id: String(existingEvent.leader_id || existingEvent.owner_id || currentUser?.id || ''),
        add_starter_checklist: false,
        member_ids: [],
      })
    } else {
      const fiveDays = new Date(Date.now() + 5 * 864e5).toISOString()
      const defaultLeader = currentUser?.id || users[0]?.id || ''
      setForm({
        event_url: '',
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
        leader_id: defaultLeader ? String(defaultLeader) : '',
        add_starter_checklist: true,
        member_ids: currentUser?.id ? [currentUser.id] : [],
      })
    }
  }, [open, existingEvent, users, currentUser?.id])

  // If currentUser/users finish loading after opening a new-event modal, only fill empty defaults
  useEffect(() => {
    if (!open || isEdit || users.length === 0) return
    setForm((prev) => {
      const nextLeader = prev.leader_id || String(currentUser?.id || users[0]?.id || '')
      const nextMembers =
        prev.member_ids.length > 0
          ? prev.member_ids
          : currentUser?.id
            ? [currentUser.id]
            : []
      if (nextLeader === prev.leader_id && nextMembers === prev.member_ids) return prev
      return { ...prev, leader_id: nextLeader, member_ids: nextMembers }
    })
  }, [open, isEdit, users, currentUser?.id])

  const runAutoFill = useCallback(
    async (rawUrl, { forceOverwrite = true } = {}) => {
      const normalized = normalizeOptionalUrl(rawUrl)
      if (!normalized || normalized.length < 8) return
      if (!/^https?:\/\/[^/\s]+\.[^/\s]+/i.test(normalized)) {
        setExtractNote({ tone: 'warn', text: 'Enter a valid http:// or https:// event URL.' })
        return
      }
      if (!forceOverwrite && lastExtractedUrlRef.current === normalized) return
      lastExtractedUrlRef.current = normalized
      const seq = ++extractSeqRef.current
      setExtracting(true)
      setExtractNote(null)
      try {
        const res = await api.extractEventFromUrl(normalized)
        if (seq !== extractSeqRef.current) return
        setForm((prev) => {
          const pick = (nextVal, currentVal) => {
            if (!nextVal) return currentVal
            return forceOverwrite || !currentVal ? nextVal : currentVal
          }
          return {
            ...prev,
            event_url: res.event_url || normalized,
            title: pick(res.title, prev.title),
            event_type: forceOverwrite && res.event_type ? res.event_type : prev.event_type,
            organizer: pick(res.organizer, prev.organizer),
            description: pick(res.description, prev.description),
            venue: pick(res.venue, prev.venue),
            status: forceOverwrite && res.status ? res.status : prev.status,
            stage: forceOverwrite && res.stage ? res.stage : prev.stage,
            submission_deadline: res.submission_deadline
              ? pick(toLocalDateTimeInput(res.submission_deadline), prev.submission_deadline)
              : prev.submission_deadline,
            repo_url: pick(res.repo_url, prev.repo_url),
            deck_url: pick(res.deck_url, prev.deck_url),
            paper_url: pick(res.paper_url, prev.paper_url),
          }
        })
        const count = res.extracted_fields?.length || 0
        if (res.warning) {
          setExtractNote({ tone: 'warn', text: res.warning })
          toast.info('Partial auto-fill applied — review and adjust details.')
        } else {
          setExtractNote({
            tone: 'ok',
            text: `Auto-filled ${count} field${count === 1 ? '' : 's'} from event URL. Review before launching.`,
          })
          toast.success(`Auto-filled ${count} fields from event URL!`)
        }
      } catch (err) {
        if (seq !== extractSeqRef.current) return
        setExtractNote({ tone: 'warn', text: err.message })
        toast.error(err.message)
      } finally {
        if (seq === extractSeqRef.current) {
          setExtracting(false)
        }
      }
    },
    [toast]
  )

  const handleEventUrlPaste = (e) => {
    const pasted = (e.clipboardData?.getData('text') || '').trim()
    if (!pasted) return
    const looksLikeUrl = /^(?:https?:\/\/)?[a-z0-9.-]+\.[a-z]{2,}(?:\/.*)?$/i.test(pasted)
    if (looksLikeUrl) {
      setTimeout(() => {
        runAutoFill(pasted, { forceOverwrite: !isEdit })
      }, 40)
    }
  }

  const toggleMember = (id) => {
    setForm((prev) => {
      if (String(id) === String(prev.leader_id)) return prev // Leader is always a member
      return {
        ...prev,
        member_ids: prev.member_ids.includes(id)
          ? prev.member_ids.filter((m) => m !== id)
          : [...prev.member_ids, id],
      }
    })
  }

  const handleLeaderChange = (newLeaderId) => {
    setForm((prev) => {
      const numericId = newLeaderId ? Number(newLeaderId) : null
      const nextMembers =
        numericId && !prev.member_ids.includes(numericId)
          ? [...prev.member_ids, numericId]
          : prev.member_ids
      return { ...prev, leader_id: newLeaderId, member_ids: nextMembers }
    })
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
        event_url: normalizeOptionalUrl(form.event_url),
        repo_url: normalizeOptionalUrl(form.repo_url),
        deck_url: normalizeOptionalUrl(form.deck_url),
        paper_url: normalizeOptionalUrl(form.paper_url),
        leader_id: form.leader_id ? Number(form.leader_id) : null,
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
      subtitle={
        isEdit
          ? 'Update team leader, links, deadline, stage, or status.'
          : 'Paste an Event URL to auto-fill details, then choose your Team Leader.'
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Event URL Auto-fill */}
        <div className="rounded-2xl border border-indigo-200 bg-indigo-50/50 p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-900">
              <Link2 className="h-3.5 w-3.5 text-indigo-600" />
              Event URL (optional — paste to auto-fill)
            </label>
            {extracting && (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-700">
                <Loader2 className="h-3 w-3 animate-spin" />
                Fetching details...
              </span>
            )}
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              inputMode="url"
              value={form.event_url}
              onPaste={handleEventUrlPaste}
              onChange={(e) => setForm({ ...form, event_url: e.target.value })}
              placeholder="Paste Devpost, Unstop, Devfolio, Kaggle, IEEE, arXiv, or Luma URL..."
              className="flex-1 rounded-xl border border-indigo-200 bg-white px-3.5 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
            />
            <button
              type="button"
              onClick={() => runAutoFill(form.event_url, { forceOverwrite: true })}
              disabled={extracting || !form.event_url.trim()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 transition cursor-pointer shrink-0"
            >
              {extracting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              Auto-fill
            </button>
          </div>
          {extractNote && (
            <p
              className={`text-[11px] font-medium ${
                extractNote.tone === 'warn' ? 'text-amber-800' : 'text-emerald-700'
              }`}
            >
              {extractNote.text}
            </p>
          )}
        </div>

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

        {/* Team Leader selector */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 mb-1">
              <Crown className="h-3.5 w-3.5 text-amber-500" />
              Team Leader
            </label>
            <select
              value={form.leader_id}
              onChange={(e) => handleLeaderChange(e.target.value)}
              className="w-full rounded-xl border border-amber-300 bg-amber-50/40 px-3 py-2 text-sm font-medium text-slate-900 focus:border-amber-500 focus:outline-none"
            >
              {users.map((u) => (
                <option key={u.id} value={String(u.id)}>
                  {u.name}
                  {u.id === currentUser?.id ? ' (You)' : ''}
                </option>
              ))}
            </select>
          </div>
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
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              GitHub / Code URL <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <input
              type="text"
              inputMode="url"
              value={form.repo_url}
              onChange={(e) => setForm({ ...form, repo_url: e.target.value })}
              placeholder="https://github.com/..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              PPT / Deck URL <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <input
              type="text"
              inputMode="url"
              value={form.deck_url}
              onChange={(e) => setForm({ ...form, deck_url: e.target.value })}
              placeholder="https://docs.google.com/..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Paper / Overleaf URL <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <input
              type="text"
              inputMode="url"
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
                <label className="block text-xs font-semibold text-slate-700 mb-0.5">
                  Participating Team Members
                </label>
                <p className="text-[11px] text-slate-500 mb-2">
                  Confidentiality: only the selected teammates (and platform admins) can see this track&apos;s details, updates, deliverables, and reminders.
                </p>
                <div className="flex flex-wrap gap-2">
                  {users.map((u) => {
                    const isLeader = String(u.id) === String(form.leader_id)
                    const checked = isLeader || form.member_ids.includes(u.id)
                    return (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => toggleMember(u.id)}
                        title={isLeader ? 'Selected Team Leader is always included' : 'Toggle member'}
                        className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium transition cursor-pointer ${
                          isLeader
                            ? 'border-amber-300 bg-amber-50 text-amber-900 font-semibold'
                            : checked
                              ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
                              : 'border-slate-200 bg-white text-slate-600'
                        }`}
                      >
                        {isLeader ? (
                          <Crown className="h-3 w-3 text-amber-600" />
                        ) : checked ? (
                          '✓ '
                        ) : (
                          '+ '
                        )}
                        {u.name}
                        {isLeader ? ' (Lead)' : ''}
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
