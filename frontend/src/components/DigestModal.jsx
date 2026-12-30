import { useEffect, useState } from 'react'
import { Check, Copy, FileText } from 'lucide-react'
import { api } from '../lib/api'
import { useToast } from './Toast'
import { buildWhatsAppUrl } from '../lib/constants'
import WhatsAppIcon from './WhatsAppIcon'
import Modal from './Modal'

export default function DigestModal({ open, onClose, eventId = null }) {
  const toast = useToast()
  const [digest, setDigest] = useState(null)
  const [mode, setMode] = useState('markdown')
  const [copied, setCopied] = useState(false)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!open) return
    setLoading(true)
    setCopied(false)
    api
      .digest(eventId)
      .then((res) => setDigest(res))
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false))
  }, [open, eventId, toast])

  const content = digest ? (mode === 'markdown' ? digest.markdown : digest.plain_text) : ''

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content)
      setCopied(true)
      toast.success('Digest copied — paste straight into WhatsApp, Slack, or Discord!')
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.error('Copy failed — select text manually')
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title="Standup & Reminder Digest"
      subtitle="Share latest progress and pending reminders in WhatsApp, Discord, or Slack."
    >
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="inline-flex rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setMode('markdown')}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
              mode === 'markdown' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Discord / Slack (Markdown)
          </button>
          <button
            type="button"
            onClick={() => setMode('plain')}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
              mode === 'plain' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            WhatsApp / Plain Text
          </button>
        </div>

        <div className="flex items-center gap-2">
          <a
            href={
              digest
                ? buildWhatsAppUrl({ text: digest.plain_text })
                : undefined
            }
            target="_blank"
            rel="noreferrer"
            className={`inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 transition ${
              !digest ? 'pointer-events-none opacity-40' : ''
            }`}
          >
            <WhatsAppIcon className="h-3.5 w-3.5" />
            WhatsApp
          </a>
          <button
            type="button"
            onClick={handleCopy}
            disabled={!content}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-40 cursor-pointer"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copied!' : 'Copy Digest'}
          </button>
        </div>
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <FileText className="h-4 w-4 animate-pulse" /> Building digest...
        </div>
      ) : (
        <pre className="rounded-xl border border-slate-200 bg-slate-950 p-4 text-xs leading-relaxed text-slate-100 font-mono whitespace-pre-wrap overflow-x-auto max-h-[55vh]">
          {content}
        </pre>
      )}
    </Modal>
  )
}
