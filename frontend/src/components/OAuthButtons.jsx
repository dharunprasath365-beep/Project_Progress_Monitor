import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import { useToast } from './Toast'

export function GoogleIcon({ className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  )
}

export function GitHubIcon({ className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.55 0-.27-.01-1.17-.02-2.13-3.2.7-3.88-1.36-3.88-1.36-.52-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.71 1.26 3.37.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.68 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a10.9 10.9 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.41-2.69 5.39-5.26 5.67.41.36.78 1.06.78 2.13 0 1.54-.01 2.78-.01 3.16 0 .31.21.67.8.55C20.21 21.39 23.5 17.08 23.5 12 23.5 5.65 18.35.5 12 .5z" />
    </svg>
  )
}

export default function OAuthButtons({ inviteCode = null }) {
  const toast = useToast()
  const [providers, setProviders] = useState({
    google: { enabled: false },
    github: { enabled: false },
  })
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    let active = true
    api
      .oauthProviders()
      .then((res) => {
        if (active) setProviders(res)
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoaded(true)
      })
    return () => {
      active = false
    }
  }, [])

  const handleOAuth = (provider) => {
    const enabled = providers[provider]?.enabled
    if (!enabled) {
      const envHint =
        provider === 'google'
          ? 'GOOGLE_CLIENT_ID & GOOGLE_CLIENT_SECRET'
          : 'GITHUB_CLIENT_ID & GITHUB_CLIENT_SECRET'
      toast.info(
        `${provider === 'google' ? 'Google' : 'GitHub'} sign-in needs ${envHint} added in Render Environment Variables.`
      )
      return
    }
    window.location.href = api.oauthLoginUrl(provider, inviteCode)
  }

  return (
    <div className="space-y-2.5">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => handleOAuth('google')}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-800 hover:border-slate-300 hover:bg-slate-50 transition cursor-pointer shadow-xs"
        >
          <GoogleIcon className="h-4 w-4 shrink-0" />
          <span>Continue with Google</span>
        </button>

        <button
          type="button"
          onClick={() => handleOAuth('github')}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-900 bg-slate-900 px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 transition cursor-pointer shadow-xs"
        >
          <GitHubIcon className="h-4 w-4 shrink-0" />
          <span>Continue with GitHub</span>
        </button>
      </div>

      {loaded && (!providers.google?.enabled || !providers.github?.enabled) && (
        <p className="text-[11px] text-center text-slate-400 leading-snug">
          {!providers.google?.enabled && !providers.github?.enabled
            ? 'Add Google/GitHub OAuth keys on Render to activate one-click SSO.'
            : !providers.google?.enabled
              ? 'Google SSO awaits Render OAuth keys.'
              : 'GitHub SSO awaits Render OAuth keys.'}
        </p>
      )}
    </div>
  )
}
