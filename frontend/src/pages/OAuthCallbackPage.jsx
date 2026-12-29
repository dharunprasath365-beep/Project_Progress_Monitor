import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { useToast } from '../components/Toast'

export default function OAuthCallbackPage() {
  const { setSessionToken } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const [error, setError] = useState('')

  useEffect(() => {
    const hash = window.location.hash.replace(/^#/, '')
    const params = new URLSearchParams(hash)
    const token = params.get('token')
    const err = params.get('error')

    // Scrub fragment immediately so token never lingers in browser history
    window.history.replaceState(null, '', window.location.pathname)

    if (err) {
      setError(decodeURIComponent(err))
      toast.error(decodeURIComponent(err))
      setTimeout(() => navigate('/auth', { replace: true }), 1800)
      return
    }

    if (!token) {
      setError('No authentication token returned. Please try again.')
      setTimeout(() => navigate('/auth', { replace: true }), 1500)
      return
    }

    setSessionToken(token)
      .then(() => {
        toast.success('Signed in successfully!')
        navigate('/', { replace: true })
      })
      .catch((e) => {
        setError(e.message || 'Sign-in failed')
        toast.error(e.message || 'Sign-in failed')
        setTimeout(() => navigate('/auth', { replace: true }), 1800)
      })
  }, [setSessionToken, navigate, toast])

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F6F7FB] px-4">
      <div className="card-surface rounded-2xl p-8 max-w-sm w-full text-center">
        {error ? (
          <>
            <div className="text-base font-bold text-rose-600">Sign-in error</div>
            <p className="mt-2 text-xs text-slate-600">{error}</p>
            <p className="mt-3 text-[11px] text-slate-400">Redirecting back to sign-in...</p>
          </>
        ) : (
          <>
            <div className="h-9 w-9 mx-auto rounded-full border-3 border-indigo-200 border-t-indigo-600 animate-spin" />
            <div className="mt-4 text-sm font-semibold text-slate-800">
              Completing secure sign-in...
            </div>
            <p className="mt-1 text-xs text-slate-500">Syncing your HackPulse workspace</p>
          </>
        )}
      </div>
    </div>
  )
}
