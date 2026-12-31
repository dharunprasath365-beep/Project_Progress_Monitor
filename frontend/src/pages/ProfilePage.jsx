import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useNavigate } from 'react-router-dom'
import { Award, CheckCircle2, LogOut, RotateCcw, Save, TrendingUp, Users } from 'lucide-react'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { useToast } from '../components/Toast'
import Avatar from '../components/Avatar'
import { GitHubIcon, GoogleIcon } from '../components/OAuthButtons'

const AVATAR_SWATCHES = [
  '#4F46E5',
  '#0D9488',
  '#D97706',
  '#E11D48',
  '#7C3AED',
  '#0284C7',
  '#059669',
  '#475569',
]

export default function ProfilePage() {
  const { user, refreshMe, logout } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const [form, setForm] = useState({
    name: '',
    role_title: '',
    bio: '',
    github_username: '',
    whatsapp_number: '',
    avatar_url: '',
    avatar_color: '#4F46E5',
  })
  const [stats, setStats] = useState(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!user) return
    setForm({
      name: user.name || '',
      role_title: user.role_title || '',
      bio: user.bio || '',
      github_username: user.github_username || '',
      whatsapp_number: user.whatsapp_number || '',
      avatar_url: user.avatar_url || '',
      avatar_color: user.avatar_color || '#4F46E5',
    })
  }, [user])

  useEffect(() => {
    if (!user) return
    api
      .leaderboard()
      .then((rows) => {
        const mine = rows.find((r) => r.user?.id === user.id)
        setStats(mine || null)
      })
      .catch(() => {})
  }, [user])

  const handleSave = async (e) => {
    e.preventDefault()
    if (form.name.trim().length < 2) {
      toast.error('Display name must be at least 2 characters')
      return
    }
    setSaving(true)
    try {
      await api.updateMe({
        name: form.name.trim(),
        role_title: form.role_title.trim() || 'Team Member',
        bio: form.bio.trim(),
        github_username: form.github_username.trim().replace(/^@+/, ''),
        whatsapp_number: form.whatsapp_number.trim(),
        avatar_url: form.avatar_url.trim(),
        avatar_color: form.avatar_color,
      })
      await refreshMe()
      toast.success('Profile updated!')
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSaving(false)
    }
  }

  const previewUser = {
    ...user,
    name: form.name || user?.name,
    role_title: form.role_title || user?.role_title,
    avatar_color: form.avatar_color,
    avatar_url: form.avatar_url,
  }

  const joinedLabel = user?.created_at
    ? new Date(user.created_at).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    : '—'

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
          My Profile
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Update how teammates see you across updates, checklists, reminders, and the scoreboard.
        </p>
      </div>

      {/* Live Preview Header */}
      <div className="card-surface rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <Avatar user={previewUser} size="xl" />
          <div className="min-w-0">
            <h2 className="font-display text-xl font-bold text-slate-900 truncate">
              {form.name || 'Your Name'}
            </h2>
            <p className="text-sm text-slate-500 truncate">{form.role_title || 'Team Member'}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
              <span className="text-slate-400">{user?.email}</span>
              {user?.google_connected && (
                <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 font-semibold text-slate-700">
                  <GoogleIcon className="h-3 w-3" /> Google
                </span>
              )}
              {form.github_username && (
                <span className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2 py-0.5 font-semibold text-white">
                  <GitHubIcon className="h-3 w-3" /> @{form.github_username.replace(/^@+/, '')}
                </span>
              )}
            </div>
          </div>
        </div>

        <Link
          to="/team"
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 self-start sm:self-center shrink-0"
        >
          <Users className="h-3.5 w-3.5" /> Connected Accounts
        </Link>
      </div>

      {/* Activity Snapshot */}
      {stats && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="card-surface rounded-2xl p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Updates</div>
            <div className="mt-1.5 font-mono text-2xl font-bold text-slate-900">{stats.updates_count}</div>
          </div>
          <div className="card-surface rounded-2xl p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 flex items-center gap-1">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> Done
            </div>
            <div className="mt-1.5 font-mono text-2xl font-bold text-slate-900">{stats.deliverables_done}</div>
          </div>
          <div className="card-surface rounded-2xl p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 flex items-center gap-1">
              <Award className="h-3.5 w-3.5 text-amber-500" /> Kudos
            </div>
            <div className="mt-1.5 font-mono text-2xl font-bold text-slate-900">{stats.praise_received}</div>
          </div>
          <div className="card-surface rounded-2xl p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 flex items-center gap-1">
              <TrendingUp className="h-3.5 w-3.5 text-indigo-500" /> Points
            </div>
            <div className="mt-1.5 font-mono text-2xl font-bold text-indigo-600">{stats.score}</div>
          </div>
        </div>
      )}

      {/* Edit Form */}
      <form onSubmit={handleSave} className="card-surface rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Display Name</label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
              minLength={2}
              maxLength={100}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Role / Title</label>
            <input
              type="text"
              value={form.role_title}
              onChange={(e) => setForm({ ...form, role_title: e.target.value })}
              placeholder="e.g. Frontend Lead, ML Engineer, Pitch"
              maxLength={100}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Bio</label>
          <textarea
            value={form.bio}
            onChange={(e) => setForm({ ...form, bio: e.target.value })}
            rows={3}
            maxLength={240}
            placeholder="Share your skills or what you're focusing on for upcoming events..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
          />
          <div className="mt-1 text-right text-[11px] text-slate-400">
            {form.bio.length}/240
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">GitHub Username</label>
            <input
              type="text"
              value={form.github_username}
              onChange={(e) => setForm({ ...form, github_username: e.target.value })}
              placeholder="octocat"
              maxLength={100}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
            />
            <p className="mt-1 text-[11px] text-slate-400">
              Helps match your commits in the GitHub Sync tab.
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              WhatsApp Number <span className="font-normal text-slate-400">(with country code)</span>
            </label>
            <input
              type="tel"
              value={form.whatsapp_number}
              onChange={(e) => setForm({ ...form, whatsapp_number: e.target.value })}
              placeholder="+91 98765 43210"
              maxLength={32}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
            />
            <p className="mt-1 text-[11px] text-slate-400">
              Lets teammates send reminders directly to your WhatsApp in one click.
            </p>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-xs font-semibold text-slate-700">Avatar Image URL</label>
              {form.avatar_url && (
                <button
                  type="button"
                  onClick={() => setForm({ ...form, avatar_url: '' })}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 hover:text-indigo-700 cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" /> Use initials
                </button>
              )}
            </div>
            <input
              type="url"
              value={form.avatar_url}
              onChange={(e) => setForm({ ...form, avatar_url: e.target.value })}
              placeholder="https://... (optional)"
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
            />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-2">Avatar Color</label>
          <div className="flex flex-wrap gap-2.5">
            {AVATAR_SWATCHES.map((hex) => {
              const selected = form.avatar_color.toUpperCase() === hex.toUpperCase()
              return (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setForm({ ...form, avatar_color: hex })}
                  style={{ backgroundColor: hex }}
                  aria-label={`Select color ${hex}`}
                  className={`h-8 w-8 rounded-full transition cursor-pointer ${
                    selected
                      ? 'ring-2 ring-offset-2 ring-indigo-500 dark:ring-offset-slate-900 scale-110'
                      : 'opacity-85 hover:opacity-100 hover:scale-105'
                  }`}
                />
              )
            })}
          </div>
        </div>

        <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs text-slate-400">
              Joined {joinedLabel} · Sign-in: {user?.auth_provider || 'email'}
              {user?.is_admin ? ' · Admin' : ''}
            </span>
            <button
              type="button"
              onClick={async () => {
                if (!window.confirm('Sign out from all devices and revoke all active login tokens?')) return
                try {
                  await api.logoutAll()
                  logout()
                  toast.info('Signed out of all devices.')
                  navigate('/auth', { replace: true })
                } catch (err) {
                  toast.error(err.message)
                }
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 transition cursor-pointer"
            >
              <LogOut className="h-3 w-3" /> Sign out all devices
            </button>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50 transition cursor-pointer"
          >
            <Save className="h-4 w-4" />
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </form>
    </div>
  )
}
