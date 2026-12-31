import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import {
  ArrowUpRight,
  Bot,
  MessageSquareText,
  RotateCcw,
  Send,
  Sparkles,
  X,
} from 'lucide-react'
import { api } from '../lib/api'
import { MiniPandaPeek, PandaWalker } from './PandaMascot'

const QUICK_PROMPTS = [
  "What's due soon?",
  'Any overdue reminders?',
  'Summarize my workspace',
  'How do I invite teammates?',
]

function renderInline(text) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g)
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={i} className="font-semibold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      )
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code
          key={i}
          className="rounded bg-slate-200/70 px-1 py-0.5 font-mono text-[11px] text-slate-800"
        >
          {part.slice(1, -1)}
        </code>
      )
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={i} className="italic">
          {part.slice(1, -1)}
        </em>
      )
    }
    return <span key={i}>{part}</span>
  })
}

function RichMessage({ text }) {
  const lines = (text || '').split('\n')
  return (
    <div className="space-y-1 leading-relaxed text-[13px] text-slate-700">
      {lines.map((raw, idx) => {
        const line = raw.trimEnd()
        if (!line.trim()) {
          return <div key={idx} className="h-1.5" />
        }
        if (line.startsWith('- ') || line.startsWith('• ')) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-0.5">
              <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-indigo-500 shrink-0" />
              <div className="min-w-0">{renderInline(line.slice(2))}</div>
            </div>
          )
        }
        const numMatch = line.match(/^(\d+)\.\s+(.*)$/)
        if (numMatch) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-0.5">
              <span className="font-mono text-[11px] font-semibold text-indigo-600 mt-0.5 shrink-0">
                {numMatch[1]}.
              </span>
              <div className="min-w-0">{renderInline(numMatch[2])}</div>
            </div>
          )
        }
        return <p key={idx}>{renderInline(line)}</p>
      })}
    </div>
  )
}

const WELCOME_MSG = {
  id: 'welcome',
  role: 'assistant',
  content:
    "Hi! I'm your **HackPulse Assistant**. Ask me anything about your events, deadlines, PPT/code/API progress, reminders, teammates, or how to use the site.",
  sources: [],
}

export default function AssistantWidget() {
  const location = useLocation()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState([WELCOME_MSG])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [statusLabel, setStatusLabel] = useState('Live Workspace Assistant')
  const listEndRef = useRef(null)
  const inputRef = useRef(null)

  useEffect(() => {
    if (!open) return
    api
      .assistantStatus()
      .then((s) => {
        if (s?.label) setStatusLabel(s.label)
      })
      .catch(() => {})
    setTimeout(() => inputRef.current?.focus(), 80)
  }, [open])

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, busy, open])

  useEffect(() => {
    if (!open) return
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  const sendMessage = async (rawText) => {
    const text = (rawText ?? input).trim()
    if (!text || busy) return
    const userMsg = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: text,
    }
    const historyForApi = messages
      .filter((m) => m.id !== 'welcome')
      .slice(-8)
      .map((m) => ({ role: m.role, content: m.content }))

    setMessages((prev) => [...prev, userMsg])
    setInput('')
    setBusy(true)

    try {
      const res = await api.assistantChat({
        message: text,
        history: historyForApi,
        current_path: location.pathname,
      })
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: res.reply,
          sources: res.sources || [],
        },
      ])
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          content: `Sorry, I couldn't answer that right now (${err.message}). Please try again.`,
          sources: [],
        },
      ])
    } finally {
      setBusy(false)
    }
  }

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      sendMessage()
    }
  }

  const handleClear = () => {
    setMessages([WELCOME_MSG])
  }

  return (
    <>
      {open && (
        <div className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] right-4 sm:right-5 z-50 w-[390px] max-w-[calc(100vw-2rem)] h-[540px] max-h-[calc(100dvh-8.5rem-env(safe-area-inset-bottom))] animate-slide-up">
          {/* Animated panda walking across the top edge of the AI chatbox */}
          <PandaWalker fast={busy} />

          <section
            aria-label="HackPulse AI Assistant"
            className="w-full h-full flex flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden"
          >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 px-4 py-3 bg-gradient-to-r from-indigo-600 to-violet-600 text-white shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/15 backdrop-blur-xs">
                <Bot className="h-4.5 w-4.5" />
              </div>
              <div className="min-w-0">
                <div className="font-display text-sm font-bold leading-tight truncate">
                  HackPulse Assistant
                </div>
                <div className="text-[11px] text-indigo-100/90 flex items-center gap-1 truncate">
                  <Sparkles className="h-3 w-3 shrink-0" />
                  {statusLabel}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handleClear}
                title="Clear conversation"
                className="rounded-lg p-1.5 text-indigo-100 hover:bg-white/15 hover:text-white transition cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                title="Close chat"
                className="rounded-lg p-1.5 text-indigo-100 hover:bg-white/15 hover:text-white transition cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-3 bg-slate-50/60">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {m.role === 'user' ? (
                  <div className="max-w-[82%] rounded-2xl rounded-br-md bg-indigo-600 px-3.5 py-2.5 text-[13px] text-white shadow-xs whitespace-pre-wrap">
                    {m.content}
                  </div>
                ) : (
                  <div className="max-w-[90%] rounded-2xl rounded-bl-md border border-slate-200 bg-white px-3.5 py-2.5 shadow-xs space-y-2">
                    <RichMessage text={m.content} />
                    {m.sources?.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1 border-t border-slate-100">
                        {m.sources.map((src) => (
                          <button
                            key={src.path}
                            type="button"
                            onClick={() => {
                              navigate(src.path)
                              if (window.innerWidth < 640) setOpen(false)
                            }}
                            className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 transition cursor-pointer"
                          >
                            {src.label}
                            <ArrowUpRight className="h-3 w-3" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}

            {messages.length === 1 && !busy && (
              <div className="pt-1 flex flex-wrap gap-1.5">
                {QUICK_PROMPTS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => sendMessage(q)}
                    className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-medium text-slate-700 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 transition cursor-pointer"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}

            {busy && (
              <div className="flex justify-start">
                <div className="rounded-2xl rounded-bl-md border border-slate-200 bg-white px-3.5 py-2.5 flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-indigo-500 animate-bounce" />
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-indigo-500 animate-bounce"
                    style={{ animationDelay: '120ms' }}
                  />
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-indigo-500 animate-bounce"
                    style={{ animationDelay: '240ms' }}
                  />
                </div>
              </div>
            )}
            <div ref={listEndRef} />
          </div>

          {/* Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault()
              sendMessage()
            }}
            className="p-3 border-t border-slate-200 bg-white flex items-end gap-2 shrink-0"
          >
            <textarea
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              rows={1}
              placeholder="Ask about deadlines, updates, team..."
              className="flex-1 resize-none rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[13px] text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15 max-h-24"
            />
            <button
              type="submit"
              disabled={busy || !input.trim()}
              aria-label="Send message"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-40 transition cursor-pointer"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </section>
        </div>
      )}

      {/* Floating launcher button with peeking mini panda */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={open ? 'Close AI assistant' : 'Open AI assistant'}
        className="fixed bottom-[calc(1.25rem+env(safe-area-inset-bottom))] right-4 sm:right-5 z-50 inline-flex h-12 items-center gap-2 rounded-full bg-gradient-to-r from-indigo-600 to-violet-600 px-4 text-sm font-semibold text-white shadow-lg shadow-indigo-500/30 hover:brightness-110 active:scale-95 transition cursor-pointer overflow-visible"
      >
        {!open && <MiniPandaPeek />}
        {open ? (
          <X className="h-5 w-5" />
        ) : (
          <>
            <MessageSquareText className="h-5 w-5" />
            <span className="hidden sm:inline">Ask AI</span>
          </>
        )}
      </button>
    </>
  )
}
