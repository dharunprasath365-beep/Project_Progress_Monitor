import { useEffect, useMemo, useState } from 'react'
import { Award, Star } from 'lucide-react'
import { api } from '../lib/api'
import { PRAISE_BADGES } from '../lib/constants'
import { useAuth } from '../lib/auth'
import { useToast } from './Toast'
import Modal from './Modal'
import { StarRatingInput } from './StarRating'

export default function PraiseModal({
  open,
  onClose,
  users = [],
  events = [],
  defaultRecipientId = null,
  defaultEventId = null,
  updateId = null,
  onCreated,
}) {
  const { user } = useAuth()
  const toast = useToast()
  const [toUserId, setToUserId] = useState('')
  const [eventId, setEventId] = useState('')
  const [rating, setRating] = useState(5)
  const [badge, setBadge] = useState(PRAISE_BADGES[0])
  const [message, setMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const eligibleUsers = useMemo(
    () => users.filter((u) => u.id !== user?.id),
    [users, user?.id]
  )

  useEffect(() => {
    if (!open) return
    const validDefault =
      defaultRecipientId && defaultRecipientId !== user?.id ? defaultRecipientId : null
    const fallbackRecipient = validDefault || eligibleUsers[0]?.id || ''
    setToUserId(fallbackRecipient ? String(fallbackRecipient) : '')
    setEventId(defaultEventId ? String(defaultEventId) : '')
    setRating(5)
    setBadge(PRAISE_BADGES[0])
    setMessage('')
  }, [open, defaultRecipientId, defaultEventId, eligibleUsers, user?.id])

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!toUserId) {
      toast.error('Select a teammate to rate')
      return
    }
    if (message.trim().length < 2) {
      toast.error('Add a short note explaining your rating')
      return
    }
    setSubmitting(true)
    try {
      const praise = await api.createPraise({
        to_user_id: Number(toUserId),
        event_id: eventId ? Number(eventId) : null,
        update_id: updateId || null,
        rating,
        badge,
        message: message.trim(),
      })
      toast.success(`Gave ${rating}★ rating to ${praise.to_user?.name}!`)
      onCreated?.(praise)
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
      title="Rate Teammate (1–5 Stars)"
      subtitle="Recognize great work or share constructive feedback based on their contribution."
    >
      {eligibleUsers.length === 0 ? (
        <div className="py-6 text-center text-sm text-slate-500">
          Invite a teammate first — you cannot rate your own account.
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Teammate</label>
              <select
                value={toUserId}
                onChange={(e) => setToUserId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
                required
              >
                {eligibleUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} · {u.role_title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Event (optional)</label>
              <select
                value={eventId}
                onChange={(e) => setEventId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
              >
                <option value="">General team</option>
                {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3.5">
            <label className="block text-xs font-semibold text-amber-900 mb-1.5">
              Work Rating (1–5 Stars)
            </label>
            <StarRatingInput value={rating} onChange={setRating} />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Work Category / Tag</label>
            <div className="flex flex-wrap gap-2">
              {PRAISE_BADGES.map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => setBadge(b)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                    badge === b
                      ? 'border-amber-400 bg-amber-100 text-amber-900 shadow-xs'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-amber-300 hover:bg-amber-50'
                  }`}
                >
                  <Award className="h-3.5 w-3.5" />
                  {b}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Review / Feedback Note</label>
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={3}
              placeholder="e.g. Delivered the complete API integration ahead of schedule with clean tests."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
              required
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
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-amber-600 disabled:opacity-50 cursor-pointer"
            >
              <Star className="h-4 w-4 fill-white" />
              {submitting ? 'Submitting...' : `Submit ${rating}★ Rating`}
            </button>
          </div>
        </form>
      )}
    </Modal>
  )
}
