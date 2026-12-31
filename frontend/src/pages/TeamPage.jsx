import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Award,
  BellRing,
  Check,
  Copy,
  ExternalLink,
  Link2,
  Mail,
  Plus,
  Trash2,
  Unlink,
  Users,
} from 'lucide-react'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { buildGmailComposeUrl, buildWhatsAppUrl, formatRelativeTime } from '../lib/constants'
import { useToast } from '../components/Toast'
import Avatar from '../components/Avatar'
import { GitHubIcon, GoogleIcon } from '../components/OAuthButtons'
import WhatsAppIcon from '../components/WhatsAppIcon'
import PraiseModal from '../components/PraiseModal'
import ReminderModal from '../components/ReminderModal'

export default function TeamPage() {
  const { user, refreshMe, logout } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const [users, setUsers] = useState([])
  const [events, setEvents] = useState([])
  const [invites, setInvites] = useState([])
  const [providers, setProviders] = useState({
    google: { enabled: false },
    github: { enabled: false },
  })
  const [copiedId, setCopiedId] = useState(null)
  const [creatingInvite, setCreatingInvite] = useState(false)
  const [inviteForm, setInviteForm] = useState({
    event_id: '',
    email: '',
    role_suggestion: 'Builder',
  })
  const [praiseCtx, setPraiseCtx] = useState({ open: false })
  const [nudgeCtx, setNudgeCtx] = useState({ open: false })

  const loadAll = useCallback(async () => {
    try {
      const [uList, evList, invList, prov] = await Promise.all([
        api.users(),
        api.events(),
        api.invites(),
        api.oauthProviders(),
      ])
      setUsers(uList)
      setEvents(evList)
      setInvites(invList)
      setProviders(prov)
    } catch (err) {
      toast.error(err.message)
    }
  }, [toast])

  useEffect(() => {
    loadAll()
  }, [loadAll])

  // Handle #linked=google or #error=... after returning from OAuth link flow
  useEffect(() => {
    const hash = window.location.hash.replace(/^#/, '')
    if (!hash) return
    const params = new URLSearchParams(hash)
    const linked = params.get('linked')
    const err = params.get('error')
    if (!linked && !err) return
    window.history.replaceState(null, '', window.location.pathname)
    if (linked) {
      toast.success(`${linked === 'google' ? 'Google' : 'GitHub'} account connected!`)
      refreshMe().catch(() => {})
      loadAll()
    } else if (err) {
      toast.error(decodeURIComponent(err))
    }
  }, [refreshMe, loadAll, toast])

  const handleConnect = async (provider) => {
    if (!providers[provider]?.enabled) {
      const envHint =
        provider === 'google'
          ? 'GOOGLE_CLIENT_ID & GOOGLE_CLIENT_SECRET'
          : 'GITHUB_CLIENT_ID & GITHUB_CLIENT_SECRET'
      toast.info(`Add ${envHint} in Render Environment Variables to enable linking.`)
      return
    }
    try {
      const res = await api.oauthLinkUrl(provider)
      window.location.href = res.auth_url
    } catch (err) {
      toast.error(err.message)
    }
  }

  const handleDisconnect = async (provider) => {
    try {
      await api.disconnectOAuth(provider)
      await refreshMe()
      toast.info(`${provider === 'google' ? 'Google' : 'GitHub'} disconnected`)
      loadAll()
    } catch (err) {
      toast.error(err.message)
    }
  }

  const handleCreateInvite = async (e) => {
    e.preventDefault()
    setCreatingInvite(true)
    try {
      const inv = await api.createInvite({
        event_id: inviteForm.event_id ? Number(inviteForm.event_id) : null,
        email: inviteForm.email.trim(),
        role_suggestion: inviteForm.role_suggestion.trim() || 'Builder',
      })
      setInviteForm({ event_id: '', email: '', role_suggestion: 'Builder' })
      toast.success('Invite link generated — copy or send via Gmail!')
      setInvites((prev) => [inv, ...prev])
    } catch (err) {
      toast.error(err.message)
    } finally {
      setCreatingInvite(false)
    }
  }

  const handleCopyInvite = async (inv) => {
    try {
      await navigator.clipboard.writeText(inv.invite_url)
      setCopiedId(inv.id)
      toast.success('Invite link copied!')
      setTimeout(() => setCopiedId(null), 1800)
    } catch {
      toast.error('Copy failed — copy link manually')
    }
  }

  const handleDeleteInvite = async (id) => {
    try {
      await api.deleteInvite(id)
      setInvites((prev) => prev.filter((x) => x.id !== id))
      toast.info('Invite revoked')
    } catch (err) {
      toast.error(err.message)
    }
  }

  const handleDeleteUser = async (member) => {
    const isSelf = member.id === user?.id
    const promptMsg = isSelf
      ? 'Permanently delete YOUR account from HackPulse? Your events and deliverables will stay, and you will be signed out.'
      : `Permanently delete "${member.name}" (${member.email}) from the database?\n\nTheir events and deliverables stay preserved; their memberships, updates, reactions, praises, and assigned reminders will be removed.`
    if (!window.confirm(promptMsg)) return
    try {
      await api.deleteUser(member.id)
      if (isSelf) {
        logout()
        toast.info('Your account has been deleted.')
        navigate('/auth', { replace: true })
        return
      }
      setUsers((prev) => prev.filter((x) => x.id !== member.id))
      toast.success(`Removed ${member.name} from the team and database.`)
      loadAll()
    } catch (err) {
      toast.error(err.message)
    }
  }

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
          Team &amp; Connected Accounts
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Connect Google &amp; GitHub for one-click sign-in, repo sync, Calendar reminders, and direct teammate invites.
        </p>
      </div>

      {/* Connected Accounts */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="card-surface rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white shadow-xs">
              <GoogleIcon className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-slate-900">Google</h2>
                {user?.google_connected ? (
                  <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                    Connected
                  </span>
                ) : (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500">
                    {providers.google?.enabled ? 'Not linked' : 'Needs OAuth keys'}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-slate-500 truncate">
                {user?.google_connected
                  ? 'Continue with Google enabled for your account.'
                  : 'Link Google for SSO, Gmail invites & Calendar shortcuts.'}
              </p>
            </div>
          </div>

          {user?.google_connected ? (
            <button
              onClick={() => handleDisconnect('google')}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 cursor-pointer shrink-0"
            >
              <Unlink className="h-3.5 w-3.5" /> Disconnect
            </button>
          ) : (
            <button
              onClick={() => handleConnect('google')}
              className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer shrink-0"
            >
              Connect
            </button>
          )}
        </div>

        <div className="card-surface rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white shadow-xs">
              <GitHubIcon className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-slate-900">GitHub</h2>
                {user?.github_connected ? (
                  <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                    @{user.github_username}
                  </span>
                ) : (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500">
                    {providers.github?.enabled ? 'Not linked' : 'Needs OAuth keys'}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-slate-500 truncate">
                {user?.github_connected
                  ? 'Private repo sync & contributor matching active.'
                  : 'Link GitHub to match contributors & import commits to feed.'}
              </p>
            </div>
          </div>

          {user?.github_connected ? (
            <button
              onClick={() => handleDisconnect('github')}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 cursor-pointer shrink-0"
            >
              <Unlink className="h-3.5 w-3.5" /> Disconnect
            </button>
          ) : (
            <button
              onClick={() => handleConnect('github')}
              className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer shrink-0"
            >
              Connect
            </button>
          )}
        </div>
      </div>

      {/* Invite Teammates */}
      <div className="card-surface rounded-2xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Link2 className="h-4 w-4 text-indigo-600" />
          <h2 className="font-display text-base font-bold text-slate-900">Invite Teammates Directly</h2>
        </div>

        <form onSubmit={handleCreateInvite} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <input
            type="email"
            value={inviteForm.email}
            onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })}
            placeholder="Teammate email (optional, for Gmail shortcut)"
            className="sm:col-span-4 rounded-xl border border-slate-200 px-3.5 py-2 text-xs focus:border-indigo-500 focus:outline-none"
          />
          <select
            value={inviteForm.event_id}
            onChange={(e) => setInviteForm({ ...inviteForm, event_id: e.target.value })}
            className="sm:col-span-4 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium"
          >
            <option value="">Join workspace (all tracks)</option>
            {events.map((ev) => (
              <option key={ev.id} value={ev.id}>
                Auto-join: {ev.title}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={inviteForm.role_suggestion}
            onChange={(e) => setInviteForm({ ...inviteForm, role_suggestion: e.target.value })}
            placeholder="Role (e.g. Builder)"
            className="sm:col-span-2 rounded-xl border border-slate-200 px-3 py-2 text-xs"
          />
          <button
            type="submit"
            disabled={creatingInvite}
            className="sm:col-span-2 inline-flex items-center justify-center gap-1 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" /> Create Link
          </button>
        </form>

        {invites.length > 0 && (
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 overflow-hidden">
            {invites.map((inv) => (
              <div key={inv.id} className="p-3 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-semibold text-slate-800">{inv.code}</span>
                    {inv.event_title && (
                      <span className="rounded-md bg-indigo-50 text-indigo-700 px-2 py-0.5 text-[11px] font-medium">
                        {inv.event_title}
                      </span>
                    )}
                    <span className="text-slate-500">as {inv.role_suggestion}</span>
                    {inv.is_used ? (
                      <span className="rounded-full bg-emerald-50 text-emerald-700 px-2 py-0.5 text-[10px] font-semibold">
                        Used by {inv.used_by?.name}
                      </span>
                    ) : inv.is_expired ? (
                      <span className="rounded-full bg-rose-50 text-rose-700 px-2 py-0.5 text-[10px] font-semibold">
                        Expired
                      </span>
                    ) : (
                      <span className="text-[11px] text-slate-400">
                        {inv.email || 'Anyone with link'} · created {formatRelativeTime(inv.created_at)}
                      </span>
                    )}
                  </div>
                </div>

                {!inv.is_used && (
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      onClick={() => handleCopyInvite(inv)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      {copiedId === inv.id ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                      {copiedId === inv.id ? 'Copied' : 'Copy'}
                    </button>
                    <a
                      href={buildWhatsAppUrl({
                        text: `Join ${inv.event_title || 'our team'} on HackPulse!\n${inv.invite_url}\n\nSign in with Google, GitHub, or email.`,
                      })}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                    >
                      <WhatsAppIcon className="h-3 w-3" /> WhatsApp
                    </a>
                    <a
                      href={buildGmailComposeUrl({
                        to: inv.email,
                        subject: `Join ${inv.event_title || 'our team'} on HackPulse`,
                        body: `Hey!\n\nJoin me on HackPulse to track progress, share PPT/code/API updates, react, and stay aligned on deadlines:\n${inv.invite_url}\n\nYou can sign in with Google, GitHub, or email.`,
                      })}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                    >
                      <Mail className="h-3 w-3" /> Send via Gmail
                    </a>
                    <button
                      onClick={() => handleDeleteInvite(inv.id)}
                      className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                      title="Revoke invite"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Team Directory */}
      <div>
        <div className="flex items-center gap-2 mb-3">
          <Users className="h-4 w-4 text-slate-600" />
          <h2 className="font-display text-lg font-bold text-slate-900">Team Directory ({users.length})</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {users.map((u) => (
            <div key={u.id} className="card-surface rounded-2xl p-4 flex flex-col justify-between gap-3">
              <div className="flex items-start gap-3">
                <Avatar user={u} size="lg" />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-sm font-bold text-slate-900 truncate">{u.name}</span>
                    {u.is_admin && (
                      <span className="rounded-md bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 shrink-0">
                        Admin
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500 truncate">{u.role_title}</div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    {u.google_connected && (
                      <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                        <GoogleIcon className="h-3 w-3" /> Google
                      </span>
                    )}
                    {u.github_username && (
                      <a
                        href={`https://github.com/${u.github_username}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-1.5 py-0.5 text-[10px] font-semibold text-white hover:bg-slate-700"
                      >
                        <GitHubIcon className="h-3 w-3" /> @{u.github_username}
                        <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pt-2.5 border-t border-slate-100">
                <a
                  href={buildWhatsAppUrl({
                    phone: u.whatsapp_number || '',
                    text: `Hey ${u.name}! Quick sync on HackPulse:\n${window.location.origin}`,
                  })}
                  target="_blank"
                  rel="noreferrer"
                  title={
                    u.whatsapp_number
                      ? `Message ${u.name} on WhatsApp (${u.whatsapp_number})`
                      : 'Share on WhatsApp (add phone number in My Profile for direct DM)'
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                >
                  <WhatsAppIcon className="h-3 w-3" /> WhatsApp
                </a>
                <a
                  href={buildGmailComposeUrl({
                    to: u.email,
                    subject: 'HackPulse team sync',
                    body: `Hi ${u.name},\n\n`,
                  })}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Mail className="h-3 w-3" /> Gmail
                </a>
                <button
                  onClick={() => setPraiseCtx({ open: true, defaultRecipientId: u.id })}
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 cursor-pointer"
                >
                  <Award className="h-3 w-3" /> Praise
                </button>
                <button
                  onClick={() =>
                    setNudgeCtx({
                      open: true,
                      defaults: {
                        assigneeId: u.id,
                        title: `Quick sync with ${u.name}`,
                        message: 'Share a quick pulse update when you have a minute!',
                        kind: 'nudge',
                      },
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 cursor-pointer"
                >
                  <BellRing className="h-3 w-3" /> Nudge
                </button>
                {(user?.is_admin || u.id === user?.id) && (
                  <button
                    onClick={() => handleDeleteUser(u)}
                    title={u.id === user?.id ? 'Delete your account' : `Delete ${u.name} from database`}
                    className="ml-auto inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1.5 text-slate-400 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 transition cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      <PraiseModal
        open={praiseCtx.open}
        onClose={() => setPraiseCtx({ open: false })}
        users={users}
        events={events}
        defaultRecipientId={praiseCtx.defaultRecipientId}
      />
      <ReminderModal
        open={nudgeCtx.open}
        onClose={() => setNudgeCtx({ open: false })}
        users={users}
        events={events}
        defaults={nudgeCtx.defaults}
      />
    </div>
  )
}
