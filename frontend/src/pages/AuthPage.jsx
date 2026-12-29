import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowRight, Award, BellRing, CheckCircle2, Users, Zap } from 'lucide-react'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { useToast } from '../components/Toast'
import Avatar from '../components/Avatar'
import OAuthButtons from '../components/OAuthButtons'
import ThemeToggle from '../components/ThemeToggle'

export default function AuthPage() {
  const { login, register } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const inviteCode = searchParams.get('invite') || ''
  const [inviteInfo, setInviteInfo] = useState(null)
  const [mode, setMode] = useState(inviteCode ? 'register' : 'login')
  const [demos, setDemos] = useState([])
  const [name, setName] = useState('')
  const [roleTitle, setRoleTitle] = useState('')
  const [bio, setBio] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api.demoAccounts().then(setDemos).catch(() => {})
  }, [])

  useEffect(() => {
    if (!inviteCode) return
    api
      .previewInvite(inviteCode)
      .then((info) => {
        setInviteInfo(info)
        if (info.email) setEmail(info.email)
        if (info.role_suggestion) setRoleTitle(info.role_suggestion)
      })
      .catch((err) => {
        toast.error(err.message)
      })
  }, [inviteCode, toast])

  const handleSubmit = async (e) => {
    e.preventDefault()
    setBusy(true)
    try {
      if (mode === 'login') {
        await login(email, password)
        toast.success('Welcome back!')
      } else {
        await register({
          name,
          email,
          password,
          role_title: roleTitle || 'Team Member',
          bio: bio.trim(),
          invite_code: inviteCode || null,
        })
        toast.success(
          inviteInfo?.event_title
            ? `Joined ${inviteInfo.event_title}!`
            : 'Account created — let’s ship!'
        )
      }
      navigate('/')
    } catch (err) {
      toast.error(err.message)
    } finally {
      setBusy(false)
    }
  }

  const handleDemoLogin = async (demoEmail) => {
    setBusy(true)
    try {
      await login(demoEmail, 'demo1234')
      toast.success('Signed into demo workspace')
      navigate('/')
    } catch (err) {
      toast.error(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-[#F6F7FB]">
      {/* Brand hero panel */}
      <div className="hidden lg:flex lg:col-span-6 xl:col-span-7 flex-col justify-between p-12 bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 text-white relative overflow-hidden">
        <div
          className="absolute inset-0 opacity-20"
          style={{
            backgroundImage:
              'radial-gradient(circle at 20% 25%, #6366F1 0%, transparent 45%), radial-gradient(circle at 80% 75%, #0D9488 0%, transparent 45%)',
          }}
        />
        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500 shadow-lg shadow-indigo-500/30">
            <Zap className="h-5 w-5 text-white" />
          </div>
          <div>
            <div className="font-display text-xl font-extrabold tracking-tight">HackPulse</div>
            <div className="text-xs text-indigo-200">Hackathons · Competitions · Paper Presentations</div>
          </div>
        </div>

        <div className="relative z-10 max-w-xl my-auto py-12">
          <h1 className="font-display text-4xl xl:text-5xl font-extrabold tracking-tight leading-[1.1]">
            Keep every PPT, build, API test &amp; deadline in sync.
          </h1>
          <p className="mt-5 text-base text-slate-300 leading-relaxed">
            Post quick participation updates as you ship, react and praise teammates when milestones land, and trigger smart reminders before submission crunch hits.
          </p>

          <div className="mt-10 grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur-sm">
              <CheckCircle2 className="h-5 w-5 text-emerald-400 mb-2" />
              <div className="text-sm font-semibold">Frequent Pulse</div>
              <p className="mt-1 text-xs text-slate-400">One-click PPT ready, codebase ready &amp; API tested check-ins.</p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur-sm">
              <Award className="h-5 w-5 text-amber-400 mb-2" />
              <div className="text-sm font-semibold">React &amp; Praise</div>
              <p className="mt-1 text-xs text-slate-400">Emoji reactions, threaded replies &amp; team kudos badges.</p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur-sm">
              <BellRing className="h-5 w-5 text-indigo-400 mb-2" />
              <div className="text-sm font-semibold">Smart Reminders</div>
              <p className="mt-1 text-xs text-slate-400">Overdue scans, teammate nudges &amp; WhatsApp digests.</p>
            </div>
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between text-xs text-slate-400">
          <span>HackPulse</span>
          <span>Team Progress Workspace</span>
        </div>
      </div>

      {/* Auth form panel */}
      <div className="lg:col-span-6 xl:col-span-5 flex flex-col justify-center px-6 py-10 sm:px-12 relative">
        <div className="absolute top-4 right-4 sm:top-6 sm:right-6">
          <ThemeToggle compact />
        </div>
        <div className="w-full max-w-md mx-auto">
          <div className="flex lg:hidden items-center gap-2.5 mb-8">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white">
              <Zap className="h-5 w-5" />
            </div>
            <span className="font-display text-lg font-extrabold text-slate-900">HackPulse</span>
          </div>

          <h2 className="font-display text-2xl font-extrabold text-slate-900">
            {mode === 'login' ? 'Sign in to your team hub' : 'Create your teammate account'}
          </h2>
          <p className="mt-1.5 text-sm text-slate-500">
            {mode === 'login'
              ? 'Continue with Google, GitHub, email, or one of the demo team roles below.'
              : 'Join the workspace to post updates, praise teammates, and track deliverables.'}
          </p>

          {inviteInfo && (
            <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2.5 text-xs text-indigo-900">
              <Users className="h-4 w-4 shrink-0 text-indigo-600 mt-0.5" />
              <div>
                <strong>{inviteInfo.invited_by}</strong> invited you
                {inviteInfo.event_title ? (
                  <>
                    {' '}
                    to join <strong>{inviteInfo.event_title}</strong>
                  </>
                ) : (
                  ' to HackPulse'
                )}{' '}
                as <strong>{inviteInfo.role_suggestion}</strong>.
              </div>
            </div>
          )}

          {/* Google & GitHub OAuth */}
          <div className="mt-5">
            <OAuthButtons inviteCode={inviteCode || null} />
          </div>

          <div className="my-5 flex items-center gap-3">
            <div className="h-px flex-1 bg-slate-200" />
            <span className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
              or with email
            </span>
            <div className="h-px flex-1 bg-slate-200" />
          </div>

          {/* Toggle tabs */}
          <div className="grid grid-cols-2 rounded-xl bg-slate-200/60 p-1">
            <button
              type="button"
              onClick={() => setMode('login')}
              className={`rounded-lg py-2 text-xs font-semibold transition cursor-pointer ${
                mode === 'login' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => setMode('register')}
              className={`rounded-lg py-2 text-xs font-semibold transition cursor-pointer ${
                mode === 'register' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Create Account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
            {mode === 'register' && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Alex Kim"
                      required
                      className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Role</label>
                    <input
                      type="text"
                      value={roleTitle}
                      onChange={(e) => setRoleTitle(e.target.value)}
                      placeholder="Full-stack / ML"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Short Bio <span className="font-normal text-slate-400">(optional)</span>
                  </label>
                  <input
                    type="text"
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="What do you usually own on the team?"
                    maxLength={240}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
                  />
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@team.dev"
                required
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'login' ? 'Enter password' : 'Minimum 6 characters'}
                required
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-indigo-500/25 hover:bg-indigo-700 disabled:opacity-50 transition cursor-pointer"
            >
              {busy ? 'Please wait...' : mode === 'login' ? 'Sign In' : 'Create Account'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          {demos.length > 0 && (
            <div className="mt-7 pt-6 border-t border-slate-200">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Quick Demo Team Sign-In
                </span>
                <span className="font-mono text-[11px] text-slate-400">pw: demo1234</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {demos.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    disabled={busy}
                    onClick={() => handleDemoLogin(d.email)}
                    className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-left hover:border-indigo-300 hover:bg-indigo-50/50 transition cursor-pointer"
                  >
                    <Avatar user={d} size="sm" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 truncate">{d.name}</div>
                      <div className="text-[11px] text-slate-500 truncate">{d.role_title}</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
