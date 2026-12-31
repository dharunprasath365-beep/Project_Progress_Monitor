import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Award,
  ExternalLink,
  MessageSquare,
  Pin,
  Send,
  SmilePlus,
  Trash2,
} from 'lucide-react'
import { api } from '../lib/api'
import {
  CATEGORIES,
  EVENT_TYPES,
  QUICK_REACTIONS,
  STATUS_TAGS,
  formatRelativeTime,
  safeHref,
} from '../lib/constants'
import { useAuth } from '../lib/auth'
import { useToast } from './Toast'
import Avatar from './Avatar'

export default function UpdateCard({
  update,
  onUpdated,
  onDeleted,
  onPraise,
  showEventBadge = true,
}) {
  const { user } = useAuth()
  const toast = useToast()
  const [showPicker, setShowPicker] = useState(false)
  const [showComments, setShowComments] = useState(update.comments?.length > 0 && update.comments?.length <= 2)
  const [commentText, setCommentText] = useState('')
  const [commentBusy, setCommentBusy] = useState(false)

  const cat = CATEGORIES[update.category] || CATEGORIES.general
  const statusMeta = STATUS_TAGS[update.status_tag] || STATUS_TAGS.done
  const evMeta = EVENT_TYPES[update.event_type] || EVENT_TYPES.hackathon
  const isMine = user?.id === update.author?.id

  const handleReact = async (emoji) => {
    setShowPicker(false)
    try {
      const updated = await api.toggleReaction(update.id, emoji)
      onUpdated?.(updated)
    } catch (err) {
      toast.error(err.message)
    }
  }

  const handleTogglePin = async () => {
    try {
      const updated = await api.patchUpdate(update.id, { pinned: !update.pinned })
      onUpdated?.(updated)
      toast.info(updated.pinned ? 'Update pinned to top' : 'Update unpinned')
    } catch (err) {
      toast.error(err.message)
    }
  }

  const handleDelete = async () => {
    if (!window.confirm('Delete this progress update?')) return
    try {
      await api.deleteUpdate(update.id)
      onDeleted?.(update.id)
      toast.info('Update removed')
    } catch (err) {
      toast.error(err.message)
    }
  }

  const handleComment = async (e) => {
    e.preventDefault()
    if (!commentText.trim()) return
    setCommentBusy(true)
    try {
      const newComment = await api.addComment(update.id, commentText.trim())
      setCommentText('')
      setShowComments(true)
      onUpdated?.({
        ...update,
        comments: [...(update.comments || []), newComment],
      })
    } catch (err) {
      toast.error(err.message)
    } finally {
      setCommentBusy(false)
    }
  }

  return (
    <article
      className={`card-surface rounded-2xl p-4 sm:p-5 transition ${
        update.pinned ? 'border-amber-200/90 bg-gradient-to-b from-amber-50/35 to-white' : ''
      }`}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <Avatar user={update.author} size="md" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="font-semibold text-sm text-slate-900">{update.author?.name}</span>
              <span className="text-xs text-slate-400">· {update.author?.role_title}</span>
              <span className="text-xs text-slate-400">· {formatRelativeTime(update.created_at)}</span>
              {update.pinned && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                  <Pin className="h-3 w-3" />
                  Pinned
                </span>
              )}
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {showEventBadge && (
                <Link
                  to={`/events/${update.event_id}`}
                  className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold hover:opacity-85 transition ${evMeta.badgeClass}`}
                >
                  {update.event_title}
                </Link>
              )}
              <span className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${cat.chipClass}`}>
                <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: cat.dot }} />
                {cat.label}
              </span>
              <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${statusMeta.className}`}>
                {statusMeta.label}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handleTogglePin}
            title={update.pinned ? 'Unpin update' : 'Pin milestone'}
            className={`rounded-lg p-1.5 transition cursor-pointer ${
              update.pinned ? 'text-amber-600 bg-amber-50' : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'
            }`}
          >
            <Pin className="h-3.5 w-3.5" />
          </button>
          {isMine && (
            <button
              type="button"
              onClick={handleDelete}
              title="Delete update"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Body */}
      <p className="mt-3 text-[14.5px] leading-relaxed text-slate-800 whitespace-pre-wrap">
        {update.content}
      </p>

      {safeHref(update.link_url) && (
        <a
          href={safeHref(update.link_url)}
          target="_blank"
          rel="noreferrer"
          className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-indigo-600 hover:border-indigo-300 hover:bg-indigo-50 transition max-w-full"
        >
          <ExternalLink className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{update.link_url}</span>
        </a>
      )}

      {/* Linked Praises */}
      {update.praises?.length > 0 && (
        <div className="mt-3 space-y-1.5">
          {update.praises.map((p) => (
            <div
              key={p.id}
              className="flex items-start gap-2 rounded-xl border border-amber-200/80 bg-gradient-to-r from-amber-50 to-orange-50/60 px-3 py-2 text-xs text-amber-950"
            >
              <Award className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
              <div className="min-w-0">
                <span className="font-semibold">{p.from_user?.name}</span> praised{' '}
                <span className="font-semibold">{p.to_user?.name}</span> with{' '}
                <span className="rounded-full bg-amber-200/70 px-1.5 py-0.5 font-semibold text-amber-900">
                  {p.badge}
                </span>
                <p className="mt-0.5 text-amber-900/90">“{p.message}”</p>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Reactions & Actions bar */}
      <div className="mt-3.5 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 relative">
          {(update.reactions || []).map((rx) => (
            <button
              key={rx.emoji}
              type="button"
              onClick={() => handleReact(rx.emoji)}
              title={rx.users?.map((u) => u.name).join(', ')}
              className={`animate-pop inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                rx.reacted_by_me
                  ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <span>{rx.emoji}</span>
              <span className="font-mono text-[11px]">{rx.count}</span>
            </button>
          ))}

          <div className="relative">
            <button
              type="button"
              onClick={() => setShowPicker((v) => !v)}
              className="inline-flex items-center gap-1 rounded-full border border-dashed border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-500 hover:border-indigo-400 hover:text-indigo-600 transition cursor-pointer"
              title="Add reaction"
            >
              <SmilePlus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">React</span>
            </button>
            {showPicker && (
              <div className="absolute bottom-full left-0 mb-2 z-20 flex items-center gap-1 rounded-full border border-slate-200 bg-white p-1 shadow-xl animate-pop">
                {QUICK_REACTIONS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => handleReact(emoji)}
                    className="flex h-8 w-8 items-center justify-center rounded-full text-base hover:bg-indigo-50 hover:scale-115 transition cursor-pointer"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onPraise?.(update)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100 transition cursor-pointer"
          >
            <Award className="h-3.5 w-3.5" />
            Praise
          </button>
          <button
            type="button"
            onClick={() => setShowComments((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 transition cursor-pointer"
          >
            <MessageSquare className="h-3.5 w-3.5" />
            <span>{update.comments?.length || 0}</span>
          </button>
        </div>
      </div>

      {/* Comments */}
      {showComments && (
        <div className="mt-3 pt-3 border-t border-slate-100 space-y-2.5">
          {(update.comments || []).map((c) => (
            <div key={c.id} className="flex items-start gap-2.5">
              <Avatar user={c.author} size="xs" className="mt-0.5" />
              <div className="flex-1 rounded-xl bg-slate-50 border border-slate-100 px-3 py-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-slate-900">{c.author?.name}</span>
                  <span className="text-[11px] text-slate-400">{formatRelativeTime(c.created_at)}</span>
                </div>
                <p className="mt-0.5 text-xs text-slate-700 leading-relaxed">{c.content}</p>
              </div>
            </div>
          ))}

          <form onSubmit={handleComment} className="flex items-center gap-2 pt-1">
            <Avatar user={user} size="xs" />
            <input
              type="text"
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              placeholder="Write a reply or quick feedback..."
              className="flex-1 rounded-full border border-slate-200 bg-slate-50 px-3.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
            />
            <button
              type="submit"
              disabled={commentBusy || !commentText.trim()}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-40 transition cursor-pointer"
              aria-label="Send reply"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      )}
    </article>
  )
}
