import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  Award,
  Camera,
  CheckCircle2,
  Loader2,
  LogOut,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
  TrendingUp,
  Upload,
  Users,
} from 'lucide-react'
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

const ALLOWED_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif'])
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024 // 2 MB

export default function ProfilePage() {
  const { user, refreshMe, logout } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const fileInputRef = useRef(null)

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
  const [uploadingPhoto, setUploadingPhoto] = useState(false)
  const [dragOver, setDragOver] = useState(false)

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

  const processSelectedFile = async (file) => {
    if (!file) return
    if (!ALLOWED_IMAGE_TYPES.has((file.type || '').toLowerCase())) {
      toast.error('Please pick a PNG, JPG, WebP, or GIF image (SVG is blocked for security).')
      return
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      toast.error('Image must be 2 MB or smaller.')
      return
    }
    setUploadingPhoto(true)
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result || ''))
        reader.onerror = () => reject(new Error('Could not read the selected file.'))
        reader.readAsDataURL(file)
      })
      const updated = await api.uploadAvatar(dataUrl)
      setForm((prev) => ({ ...prev, avatar_url: updated.avatar_url || '' }))
      await refreshMe()
      toast.success('Profile photo uploaded safely (metadata stripped & resized)!')
    } catch (err) {
      toast.error(err.message)
    } finally {
      setUploadingPhoto(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const handleRemovePhoto = async () => {
    setUploadingPhoto(true)
    try {
      if ((form.avatar_url || '').startsWith('/api/users/')) {
        await api.deleteAvatar()
      } else {
        await api.updateMe({ avatar_url: '' })
      }
      setForm((prev) => ({ ...prev, avatar_url: '' }))
      await refreshMe()
      toast.info('Profile photo removed — reverted to initials.')
    } catch (err) {
      toast.error(err.message)
    } finally {
      setUploadingPhoto(false)
    }
  }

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

  const isUploadedAvatar = (form.avatar_url || '').startsWith('/api/users/')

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

      {/* Live Preview Header with Safe Photo Upload */}
      <div
        onDragOver={(e) => {
          e.preventDefault()
          setDragOver(true)
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragOver(false)
          processSelectedFile(e.dataTransfer?.files?.[0])
        }}
        className={`card-surface rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition ${
          dragOver ? 'ring-2 ring-indigo-500 bg-indigo-50/40' : ''
        }`}
      >
        <div className="flex items-center gap-4 min-w-0">
          <div className="relative group shrink-0">
            <Avatar user={previewUser} size="xl" />
            <button
              type="button"
              disabled={uploadingPhoto}
              onClick={() => fileInputRef.current?.click()}
              title="Upload profile photo"
              className="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full bg-indigo-600 text-white shadow-md hover:bg-indigo-700 disabled:opacity-60 transition cursor-pointer"
            >
              {uploadingPhoto ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Camera className="h-3.5 w-3.5" />
              )}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="hidden"
              onChange={(e) => processSelectedFile(e.target.files?.[0])}
            />
          </div>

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

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-center shrink-0">
          <button
            type="button"
            disabled={uploadingPhoto}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
          >
            {uploadingPhoto ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Upload className="h-3.5 w-3.5" />
            )}
            {uploadingPhoto ? 'Uploading...' : 'Upload Photo'}
          </button>
          {form.avatar_url && (
            <button
              type="button"
              disabled={uploadingPhoto}
              onClick={handleRemovePhoto}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" /> Remove
            </button>
          )}
          <Link
            to="/team"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Users className="h-3.5 w-3.5" /> Accounts
          </Link>
        </div>
      </div>

      {/* Subtle safety reassurance */}
      <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-2.5 text-xs text-emerald-900">
        <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
        <span>
          <strong>Safe photo upload:</strong> PNG, JPG, WebP, or GIF up to 2 MB. You can also drag &amp; drop onto your avatar card above. Uploaded files are signature-verified, resized to 256×256 WebP, stripped of EXIF/location metadata, and SVG/HTML files are blocked.
        </span>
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
            <label className="text-xs font-semibold text-slate-700">
              External Avatar URL <span className="font-normal text-slate-400">(optional alternative to upload)</span>
            </label>
            {form.avatar_url && (
              <button
                type="button"
                onClick={handleRemovePhoto}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 hover:text-indigo-700 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" /> Use initials
              </button>
            )}
          </div>
          <input
            type="url"
            value={isUploadedAvatar ? '' : form.avatar_url}
            onChange={(e) => setForm({ ...form, avatar_url: e.target.value })}
            placeholder={
              isUploadedAvatar
                ? 'Using securely uploaded photo (paste https:// URL to replace)'
                : 'https://... (optional)'
            }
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
