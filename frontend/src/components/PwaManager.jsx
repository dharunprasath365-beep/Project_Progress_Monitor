import { useLocation } from 'react-router-dom'
import { Download, RefreshCw, Share, Smartphone, Wifi, WifiOff, X } from 'lucide-react'
import { usePwa } from '../lib/pwa'
import Modal from './Modal'

const PUBLIC_PATHS = new Set(['/auth', '/auth/callback', '/privacy', '/terms'])

export default function PwaManager() {
  const { pathname } = useLocation()
  const isPublicPage = PUBLIC_PATHS.has(pathname)
  const {
    isOnline,
    justReconnected,
    showInstallPromptBanner,
    installGuideOpen,
    setInstallGuideOpen,
    promptInstall,
    dismissInstallBanner,
    updateReady,
    applyUpdate,
    dismissUpdate,
  } = usePwa()

  const bannerPositionClass = isPublicPage
    ? 'bottom-[max(1rem,env(safe-area-inset-bottom))] left-4 right-4 sm:left-auto sm:right-5 sm:max-w-sm'
    : 'bottom-[calc(5rem+env(safe-area-inset-bottom))] lg:bottom-5 left-4 right-4 lg:left-[17rem] lg:right-auto lg:max-w-sm'

  return (
    <>
      {/* Offline Banner */}
      {!isOnline && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-0 inset-x-0 z-50 bg-amber-600 text-white px-3 sm:px-4 py-1.5 sm:py-2 text-[11px] sm:text-xs leading-snug font-medium shadow-md flex items-center justify-center gap-2 text-center pt-[max(0.45rem,env(safe-area-inset-top))]"
        >
          <WifiOff className="h-3.5 w-3.5 shrink-0" />
          <span>
            You&apos;re offline — cached screens stay open, but updates, tasks, reminders, and logins require internet and are not saved yet.
          </span>
        </div>
      )}

      {/* Connection Restored Banner */}
      {isOnline && justReconnected && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-[max(0.75rem,env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-50 rounded-full bg-emerald-600 text-white px-4 py-2 text-xs font-semibold shadow-lg flex items-center gap-2 animate-slide-up whitespace-nowrap"
        >
          <Wifi className="h-3.5 w-3.5 shrink-0" />
          Back online — connection restored
        </div>
      )}

      {/* Safe Update Available Banner */}
      {updateReady && (
        <div className={`fixed ${bannerPositionClass} z-40 rounded-2xl border border-indigo-200 bg-white p-4 shadow-xl flex items-start gap-3 animate-slide-up`}>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
            <RefreshCw className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold text-slate-900">Update available</div>
            <p className="mt-0.5 text-[11px] text-slate-500">
              A newer version of HackPulse is ready. Update when you finish your current edit.
            </p>
            <div className="mt-2.5 flex items-center gap-2">
              <button
                type="button"
                onClick={applyUpdate}
                className="rounded-lg bg-indigo-600 px-3 py-2 text-[11px] font-semibold text-white hover:bg-indigo-700 cursor-pointer"
              >
                Update Now
              </button>
              <button
                type="button"
                onClick={dismissUpdate}
                className="rounded-lg border border-slate-200 px-3 py-2 text-[11px] font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Later
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Subtle Install Banner (only shown when supported & not dismissed recently) */}
      {showInstallPromptBanner && !updateReady && isOnline && (
        <div className={`fixed ${bannerPositionClass} z-40 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xl flex items-center justify-between gap-3 animate-slide-up`}>
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/icons/icon-192.png"
              alt="HackPulse"
              className="h-10 w-10 rounded-xl shrink-0"
            />
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900">Install HackPulse</div>
              <div className="text-[11px] leading-tight text-slate-500">Add to your home screen</div>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={promptInstall}
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-2 text-[11px] font-semibold text-white hover:bg-indigo-700 cursor-pointer"
            >
              <Download className="h-3 w-3" /> Install
            </button>
            <button
              type="button"
              onClick={dismissInstallBanner}
              aria-label="Dismiss install prompt"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Install Guide Modal (for iOS Safari / browsers without beforeinstallprompt) */}
      <Modal
        open={installGuideOpen}
        onClose={() => setInstallGuideOpen(false)}
        title="Install HackPulse"
        subtitle="Add HackPulse to your home screen for quick standalone access."
        size="sm"
      >
        <div className="space-y-4 text-xs text-slate-700">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-1.5">
            <div className="font-bold text-slate-900 flex items-center gap-1.5">
              <Smartphone className="h-4 w-4 text-indigo-600" />
              Android (Chrome / Edge)
            </div>
            <ol className="list-decimal pl-5 space-y-1 text-slate-600">
              <li>Tap the <strong>⋮ menu</strong> in the top-right corner of Chrome.</li>
              <li>Select <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li>
              <li>Tap <strong>Install</strong> to launch HackPulse in standalone mode.</li>
            </ol>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-1.5">
            <div className="font-bold text-slate-900 flex items-center gap-1.5">
              <Share className="h-4 w-4 text-indigo-600" />
              iPhone / iPad (Safari)
            </div>
            <ol className="list-decimal pl-5 space-y-1 text-slate-600">
              <li>Tap the <strong>Share</strong> icon in Safari&apos;s toolbar.</li>
              <li>Scroll down and choose <strong>Add to Home Screen</strong>.</li>
              <li>Tap <strong>Add</strong> in the top-right corner.</li>
            </ol>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setInstallGuideOpen(false)}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      </Modal>
    </>
  )
}
