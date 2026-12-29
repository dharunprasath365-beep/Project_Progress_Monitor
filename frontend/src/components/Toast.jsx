import { createContext, useCallback, useContext, useState } from 'react'
import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-react'

const ToastContext = createContext(null)

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])

  const dismiss = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  const push = useCallback((message, variant = 'success') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    setToasts((prev) => [...prev, { id, message, variant }])
    setTimeout(() => dismiss(id), 3600)
  }, [dismiss])

  return (
    <ToastContext.Provider value={{ push, success: (m) => push(m, 'success'), error: (m) => push(m, 'error'), info: (m) => push(m, 'info') }}>
      {children}
      <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0">
        {toasts.map((t) => {
          const Icon = t.variant === 'error' ? AlertTriangle : t.variant === 'info' ? Info : CheckCircle2
          const styles =
            t.variant === 'error'
              ? 'bg-rose-950 text-white border-rose-800'
              : t.variant === 'info'
                ? 'bg-slate-900 text-white border-slate-700'
                : 'bg-slate-900 text-white border-emerald-500/40'
          return (
            <div
              key={t.id}
              className={`pointer-events-auto animate-slide-up flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm shadow-xl ${styles}`}
            >
              <Icon className={`h-4 w-4 shrink-0 ${t.variant === 'error' ? 'text-rose-400' : t.variant === 'info' ? 'text-indigo-400' : 'text-emerald-400'}`} />
              <span className="flex-1 leading-snug">{t.message}</span>
              <button
                onClick={() => dismiss(t.id)}
                className="text-slate-400 hover:text-white transition"
                aria-label="Dismiss"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )
        })}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used inside ToastProvider')
  return ctx
}
