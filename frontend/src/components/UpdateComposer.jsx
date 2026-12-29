import { useState } from 'react'
import { Link2, Pin, Send, Sparkles } from 'lucide-react'
import { api } from '../lib/api'
import { CATEGORIES, STATUS_TAGS, UPDATE_TEMPLATES } from '../lib/constants'
import { useAuth } from '../lib/auth'
import { useToast } from './Toast'
import Avatar from './Avatar'

export default function UpdateComposer({
  events = [],
  fixedEventId = null,
  onCreated,
  compact = false,
}) {
  const { user } = useAuth()
  const toast = useToast()
  const [eventId, setEventId] = useState(fixedEventId || events[0]?.id || '')
  const [category, setCategory] = useState('general')
  const [statusTag, setStatusTag] = useState('done')
  const [content, setContent] = useState('')
  const [linkUrl, setLinkUrl] = useState('')
  const [pinned, setPinned] = useState(false)
  const [showLink, setShowLink] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const activeEventId = fixedEventId || eventId || events[0]?.id

  const applyTemplate = (tpl) => {
    setCategory(tpl.category)
    setStatusTag(tpl.status_tag)
    setContent(tpl.content)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!activeEventId) {
      toast.error('Please pick an event first')
      return
    }
    if (content.trim().length < 2) {
      toast.error('Share a short progress update before posting')
      return
    }
    setSubmitting(true)
    try {
      const created = await api.createUpdate({
        event_id: Number(activeEventId),
        category,
        status_tag: statusTag,
        content: content.trim(),
        link_url: linkUrl.trim(),
        pinned,
      })
      setContent('')
      setLinkUrl('')
      setPinned(false)
      setShowLink(false)
      toast.success('Progress update posted to the team!')
      onCreated?.(created)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="card-surface rounded-2xl p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <Avatar user={user} size="md" className="hidden sm:inline-flex mt-0.5" />
        <div className="flex-1 min-w-0">
          {/* Quick one-click templates */}
          <div className="flex items-center gap-1.5 flex-wrap mb-3">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400 mr-1">
              <Sparkles className="h-3 w-3 text-indigo-500" />
              Quick
            </span>
            {(compact ? UPDATE_TEMPLATES.slice(0, 4) : UPDATE_TEMPLATES).map((tpl) => (
              <button
                key={tpl.label}
                type="button"
                onClick={() => applyTemplate(tpl)}
                className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 transition cursor-pointer"
              >
                {tpl.label}
              </button>
            ))}
          </div>

          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            rows={compact ? 2 : 3}
            placeholder="Share frequent progress... e.g. 'PPT is ready with 14 slides', 'Codebase is ready on main', or 'API tested — 24/24 green!'"
            className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-3 focus:ring-indigo-500/15 transition"
          />

          {showLink && (
            <div className="mt-2">
              <input
                type="url"
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                placeholder="Attach link (PPT deck, GitHub PR, Overleaf, demo URL)..."
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
              />
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              {!fixedEventId && events.length > 0 && (
                <select
                  value={activeEventId}
                  onChange={(e) => setEventId(Number(e.target.value))}
                  aria-label="Select event"
                  className="max-w-[175px] truncate rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none"
                >
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.title}
                    </option>
                  ))}
                </select>
              )}

              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                aria-label="Select category"
                className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none"
              >
                {Object.entries(CATEGORIES).map(([key, meta]) => (
                  <option key={key} value={key}>
                    {meta.label}
                  </option>
                ))}
              </select>

              <select
                value={statusTag}
                onChange={(e) => setStatusTag(e.target.value)}
                aria-label="Select status"
                className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none"
              >
                {Object.entries(STATUS_TAGS).map(([key, meta]) => (
                  <option key={key} value={key}>
                    {meta.label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setShowLink((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-xs font-medium transition cursor-pointer ${
                  showLink || linkUrl
                    ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Link2 className="h-3.5 w-3.5" />
                Link
              </button>

              <button
                type="button"
                onClick={() => setPinned((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-xs font-medium transition cursor-pointer ${
                  pinned
                    ? 'border-amber-300 bg-amber-50 text-amber-700'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Pin className="h-3.5 w-3.5" />
                Pin
              </button>
            </div>

            <button
              type="submit"
              disabled={submitting || !activeEventId}
              className="shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm shadow-indigo-500/20 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition cursor-pointer ml-auto"
            >
              <Send className="h-3.5 w-3.5" />
              {submitting ? 'Posting...' : 'Post Update'}
            </button>
          </div>
        </div>
      </div>
    </form>
  )
}
