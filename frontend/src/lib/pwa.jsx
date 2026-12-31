import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'

const PwaContext = createContext(null)
const INSTALL_DISMISS_KEY = 'hackpulse_pwa_install_dismissed_at'
const DISMISS_COOLDOWN_MS = 14 * 24 * 60 * 60 * 1000 // 14 days

function detectStandalone() {
  if (typeof window === 'undefined') return false
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.navigator?.standalone === true ||
    document.referrer?.startsWith('android-app://')
  )
}

function wasDismissedRecently() {
  try {
    const raw = Number(localStorage.getItem(INSTALL_DISMISS_KEY) || 0)
    return raw > 0 && Date.now() - raw < DISMISS_COOLDOWN_MS
  } catch {
    return false
  }
}

export function PwaProvider({ children }) {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  )
  const [justReconnected, setJustReconnected] = useState(false)
  const [isInstalled, setIsInstalled] = useState(detectStandalone)
  const [deferredPrompt, setDeferredPrompt] = useState(null)
  const [showInstallPromptBanner, setShowInstallPromptBanner] = useState(false)
  const [installGuideOpen, setInstallGuideOpen] = useState(false)
  const [updateReady, setUpdateReady] = useState(false)
  const [updateDismissed, setUpdateDismissed] = useState(false)
  const registrationRef = useRef(null)
  const reloadingRef = useRef(false)
  const reconnectTimerRef = useRef(null)
  const lastUpdateCheckRef = useRef(0)

  // Online / Offline transitions
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true)
      setJustReconnected(true)
      clearTimeout(reconnectTimerRef.current)
      reconnectTimerRef.current = setTimeout(() => setJustReconnected(false), 3800)
    }
    const handleOffline = () => {
      clearTimeout(reconnectTimerRef.current)
      setJustReconnected(false)
      setIsOnline(false)
    }
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      clearTimeout(reconnectTimerRef.current)
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])

  // Detect install status & capture beforeinstallprompt
  useEffect(() => {
    const mq = window.matchMedia?.('(display-mode: standalone)')
    const onMqChange = () => setIsInstalled(detectStandalone())
    mq?.addEventListener?.('change', onMqChange)

    const onBeforeInstall = (e) => {
      e.preventDefault()
      setDeferredPrompt(e)
      if (!detectStandalone() && !wasDismissedRecently()) {
        setShowInstallPromptBanner(true)
      }
    }
    const onInstalled = () => {
      setIsInstalled(true)
      setDeferredPrompt(null)
      setShowInstallPromptBanner(false)
      setInstallGuideOpen(false)
    }
    window.addEventListener('beforeinstallprompt', onBeforeInstall)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      mq?.removeEventListener?.('change', onMqChange)
      window.removeEventListener('beforeinstallprompt', onBeforeInstall)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  // Register production service worker & listen for updates safely
  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return undefined

    let active = true

    const onControllerChange = () => {
      if (reloadingRef.current) return
      reloadingRef.current = true
      window.location.reload()
    }
    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange)

    const watchRegistration = (reg) => {
      registrationRef.current = reg
      if (reg.waiting && navigator.serviceWorker.controller) {
        setUpdateReady(true)
      }
      reg.addEventListener('updatefound', () => {
        const newWorker = reg.installing
        if (!newWorker) return
        newWorker.addEventListener('statechange', () => {
          if (newWorker.state === 'installed' && navigator.serviceWorker.controller && active) {
            setUpdateReady(true)
            setUpdateDismissed(false)
          }
        })
      })
    }

    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((reg) => {
        if (!active) return
        watchRegistration(reg)
      })
      .catch(() => {
        // Non-blocking: app continues working normally as a website
      })

    const checkForUpdates = () => {
      const now = Date.now()
      if (now - lastUpdateCheckRef.current < 15 * 60 * 1000) return
      lastUpdateCheckRef.current = now
      registrationRef.current?.update?.().catch(() => {})
    }
    const onVisibility = () => {
      if (document.visibilityState === 'visible') checkForUpdates()
    }
    document.addEventListener('visibilitychange', onVisibility)
    const intervalId = setInterval(checkForUpdates, 30 * 60 * 1000)

    return () => {
      active = false
      clearInterval(intervalId)
      document.removeEventListener('visibilitychange', onVisibility)
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange)
    }
  }, [])

  const promptInstall = useCallback(async () => {
    if (isInstalled) return
    if (deferredPrompt) {
      try {
        deferredPrompt.prompt()
        const choice = await deferredPrompt.userChoice
        if (choice?.outcome === 'accepted') {
          setShowInstallPromptBanner(false)
        } else {
          try {
            localStorage.setItem(INSTALL_DISMISS_KEY, String(Date.now()))
          } catch {
            // Ignore storage errors
          }
          setShowInstallPromptBanner(false)
        }
      } catch {
        setInstallGuideOpen(true)
      } finally {
        setDeferredPrompt(null)
      }
    } else {
      setInstallGuideOpen(true)
    }
  }, [deferredPrompt, isInstalled])

  const dismissInstallBanner = useCallback(() => {
    setShowInstallPromptBanner(false)
    try {
      localStorage.setItem(INSTALL_DISMISS_KEY, String(Date.now()))
    } catch {
      // Ignore storage errors
    }
  }, [])

  const applyUpdate = useCallback(() => {
    const waiting = registrationRef.current?.waiting
    if (waiting) {
      waiting.postMessage({ type: 'SKIP_WAITING' })
    } else {
      window.location.reload()
    }
  }, [])

  const dismissUpdate = useCallback(() => {
    setUpdateDismissed(true)
  }, [])

  return (
    <PwaContext.Provider
      value={{
        isOnline,
        justReconnected,
        isInstalled,
        canPromptInstall: Boolean(deferredPrompt),
        showInstallPromptBanner,
        installGuideOpen,
        setInstallGuideOpen,
        promptInstall,
        dismissInstallBanner,
        updateReady: updateReady && !updateDismissed,
        applyUpdate,
        dismissUpdate,
      }}
    >
      {children}
    </PwaContext.Provider>
  )
}

export function usePwa() {
  const ctx = useContext(PwaContext)
  if (!ctx) {
    return {
      isOnline: true,
      justReconnected: false,
      isInstalled: false,
      canPromptInstall: false,
      showInstallPromptBanner: false,
      installGuideOpen: false,
      setInstallGuideOpen: () => {},
      promptInstall: () => {},
      dismissInstallBanner: () => {},
      updateReady: false,
      applyUpdate: () => {},
      dismissUpdate: () => {},
    }
  }
  return ctx
}
