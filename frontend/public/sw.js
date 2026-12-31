/* HackPulse Production Service Worker
 * Security-first caching:
 * - Caches ONLY public static app-shell assets (HTML, JS, CSS, icons, manifest, offline fallback).
 * - NEVER caches /api/*, cross-origin backend data, OAuth callbacks, Authorization requests,
 *   passwords, tokens, avatars, or confidential team/event data.
 * - Never fakes success for offline mutations (POST/PATCH/PUT/DELETE).
 */

const CACHE_VERSION = '__HACKPULSE_CACHE_VERSION__'
const SHELL_CACHE = `hackpulse-shell-${CACHE_VERSION}`
const ASSET_CACHE = `hackpulse-assets-${CACHE_VERSION}`
const FONT_CACHE = `hackpulse-fonts-${CACHE_VERSION}`
const KEEP_CACHES = new Set([SHELL_CACHE, ASSET_CACHE, FONT_CACHE])

const PRECACHE_URLS = [
  '/',
  '/index.html',
  '/offline.html',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/maskable-192.png',
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(PRECACHE_URLS))
  )
  // Do NOT auto-call skipWaiting() so active user work is never interrupted mid-session.
  // Activation happens when the user clicks "Update Now" (SKIP_WAITING message).
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.map((key) => {
            if (!KEEP_CACHES.has(key)) {
              return caches.delete(key)
            }
            return Promise.resolve(false)
          })
        )
      )
      .then(() => self.clients.claim())
  )
})

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting()
  }
})

function isFontRequest(url) {
  return (
    url.origin === 'https://fonts.googleapis.com' ||
    url.origin === 'https://fonts.gstatic.com'
  )
}

function isSensitiveOrDynamic(request, url) {
  // Never cache non-GET requests or authenticated requests
  if (request.method !== 'GET') return true
  if (request.headers.has('Authorization')) return true
  // Never cache backend API routes, OAuth redirects, or site verification HTML
  if (url.pathname.startsWith('/api/')) return true
  if (url.pathname.startsWith('/auth/callback')) return true
  if (/^\/google[a-z0-9]+\.html$/i.test(url.pathname)) return true
  return false
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return

  let url
  try {
    url = new URL(request.url)
  } catch {
    return
  }

  // Only handle http/https requests
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return

  // Public Google Fonts: Stale-While-Revalidate
  if (isFontRequest(url)) {
    event.respondWith(
      caches.open(FONT_CACHE).then(async (cache) => {
        const cached = await cache.match(request)
        const networkPromise = fetch(request)
          .then((res) => {
            if (res && res.ok) {
              cache.put(request, res.clone())
            }
            return res
          })
          .catch(() => cached)
        return cached || networkPromise
      })
    )
    return
  }

  // Never intercept or cache cross-origin APIs (e.g. Render backend, GitHub, Google)
  if (url.origin !== self.location.origin) return

  // API / Auth / Sensitive same-origin requests: Network-only with honest offline error
  if (isSensitiveOrDynamic(request, url)) {
    if (url.pathname.startsWith('/api/')) {
      event.respondWith(
        fetch(request).catch(
          () =>
            new Response(
              JSON.stringify({
                detail: 'You are offline. Reconnect to load or save data.',
              }),
              {
                status: 503,
                headers: { 'Content-Type': 'application/json' },
              }
            )
        )
      )
    }
    return
  }

  // SPA Navigation requests: Network-First -> cached app shell -> offline.html
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request, { cache: 'no-cache' })
        .then((res) => {
          if (res && res.ok && res.headers.get('content-type')?.includes('text/html')) {
            const clone = res.clone()
            caches.open(SHELL_CACHE).then((cache) => cache.put('/index.html', clone))
          }
          return res
        })
        .catch(async () => {
          const shell = await caches.match('/index.html')
          if (shell) return shell
          const offline = await caches.match('/offline.html')
          return (
            offline ||
            new Response('You are offline. Please reconnect to use HackPulse.', {
              status: 503,
              headers: { 'Content-Type': 'text/plain; charset=utf-8' },
            })
          )
        })
    )
    return
  }

  // Hashed immutable Vite build assets (/assets/*): Cache-First
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.open(ASSET_CACHE).then(async (cache) => {
        const cached = await cache.match(request)
        if (cached) return cached
        const res = await fetch(request)
        if (res && res.ok && res.type === 'basic') {
          cache.put(request, res.clone())
        }
        return res
      })
    )
    return
  }

  // Icons, manifest, offline.html: Stale-While-Revalidate
  if (
    url.pathname.startsWith('/icons/') ||
    url.pathname === '/manifest.webmanifest' ||
    url.pathname === '/offline.html'
  ) {
    event.respondWith(
      caches.open(SHELL_CACHE).then(async (cache) => {
        const cached = await cache.match(request)
        const networkPromise = fetch(request)
          .then((res) => {
            if (res && res.ok && res.type === 'basic') {
              cache.put(request, res.clone())
            }
            return res
          })
          .catch(() => cached)
        return cached || networkPromise
      })
    )
  }
})
