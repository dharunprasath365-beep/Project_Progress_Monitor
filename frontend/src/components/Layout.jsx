import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  Activity,
  Award,
  Bell,
  Database,
  LayoutDashboard,
  LogOut,
  Menu,
  Share2,
  Trophy,
  Users,
  X,
  Zap,
} from 'lucide-react'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import Avatar from './Avatar'
import DigestModal from './DigestModal'
import ThemeToggle from './ThemeToggle'

const NAV_ITEMS = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/feed', label: 'Progress Feed', icon: Activity },
  { to: '/events', label: 'Events & Tracks', icon: Trophy },
  { to: '/reminders', label: 'Reminders', icon: Bell, showBadge: true },
  { to: '/praise', label: 'Praise & Board', icon: Award },
  { to: '/team', label: 'Team & Connect', icon: Users },
]

export default function Layout() {
  const { user, dbInfo, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [openReminders, setOpenReminders] = useState(0)
  const [overdueReminders, setOverdueReminders] = useState(0)
  const [digestOpen, setDigestOpen] = useState(false)

  useEffect(() => {
    setMobileOpen(false)
  }, [location.pathname])

  useEffect(() => {
    let active = true
    const loadCounts = async () => {
      try {
        const list = await api.reminders({ status: 'open' })
        if (!active) return
        setOpenReminders(list.length)
        setOverdueReminders(list.filter((r) => r.is_overdue).length)
      } catch {
        // Ignore silent poll errors
      }
    }
    loadCounts()
    const timer = setInterval(loadCounts, 15000)
    const onChanged = () => loadCounts()
    window.addEventListener('hackpulse:reminders-changed', onChanged)
    return () => {
      active = false
      clearInterval(timer)
      window.removeEventListener('hackpulse:reminders-changed', onChanged)
    }
  }, [location.pathname])

  const handleLogout = () => {
    logout()
    navigate('/auth')
  }

  const sidebarContent = (
    <div className="flex h-full flex-col">
      {/* Brand */}
      <div className="flex items-center justify-between px-5 py-5 border-b border-slate-100">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-500/25">
            <Zap className="h-5 w-5" />
          </div>
          <div>
            <div className="font-display text-base font-extrabold tracking-tight text-slate-900 leading-none">
              HackPulse
            </div>
            <div className="mt-0.5 text-[11px] font-medium text-slate-500">
              Project &amp; Event Ops
            </div>
          </div>
        </div>
        <button
          onClick={() => setMobileOpen(false)}
          className="lg:hidden rounded-lg p-1 text-slate-400 hover:bg-slate-100"
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Nav links */}
      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map(({ to, label, icon: Icon, end, showBadge }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              `flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                isActive
                  ? 'bg-indigo-50 text-indigo-700 font-semibold'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`
            }
          >
            <span className="flex items-center gap-3">
              <Icon className="h-4 w-4 shrink-0" />
              {label}
            </span>
            {showBadge && openReminders > 0 && (
              <span
                className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold ${
                  overdueReminders > 0
                    ? 'bg-rose-100 text-rose-700'
                    : 'bg-indigo-100 text-indigo-700'
                }`}
              >
                {openReminders}
              </span>
            )}
          </NavLink>
        ))}

        <div className="pt-4 mt-4 border-t border-slate-100">
          <button
            type="button"
            onClick={() => setDigestOpen(true)}
            className="w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition cursor-pointer"
          >
            <Share2 className="h-4 w-4 shrink-0 text-indigo-500" />
            Share Digest
          </button>
        </div>
      </nav>

      {/* DB status & user footer */}
      <div className="p-3 border-t border-slate-100 space-y-2.5">
        <ThemeToggle />
        {dbInfo && (
          <div className="flex items-center gap-2 rounded-xl bg-slate-50 border border-slate-200/80 px-3 py-2 text-[11px] text-slate-600">
            <Database
              className={`h-3.5 w-3.5 shrink-0 ${
                dbInfo.provider === 'neon' ? 'text-emerald-600' : 'text-amber-600'
              }`}
            />
            <div className="min-w-0">
              <div className="font-semibold text-slate-800 truncate">{dbInfo.label}</div>
              <div className="text-[10px] text-slate-500">
                {dbInfo.provider === 'neon' ? 'Connected via SSL' : 'Set Neon URL in backend/.env'}
              </div>
            </div>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50/70 px-2.5 py-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <Avatar user={user} size="sm" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 truncate">{user?.name}</div>
              <div className="text-[11px] text-slate-500 truncate">{user?.role_title}</div>
            </div>
          </div>
          <button
            onClick={handleLogout}
            title="Sign out"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 transition cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  )

  return (
    <div className="min-h-screen flex bg-[#F6F7FB]">
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col bg-white border-r border-slate-200/80 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/40 backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-68 max-w-[82vw] bg-white h-full shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top bar (mobile + compact quick actions) */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-slate-200/80 bg-white/85 backdrop-blur-md px-4 sm:px-6 h-14 lg:hidden">
          <div className="flex items-center gap-2.5">
            <button
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="font-display text-base font-extrabold text-slate-900">HackPulse</span>
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle compact />
            <button
              onClick={() => setDigestOpen(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100"
              aria-label="Share digest"
            >
              <Share2 className="h-4 w-4" />
            </button>
            <NavLink
              to="/reminders"
              className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100"
            >
              <Bell className="h-4 w-4" />
              {openReminders > 0 && (
                <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
                  {openReminders}
                </span>
              )}
            </NavLink>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>

      <DigestModal open={digestOpen} onClose={() => setDigestOpen(false)} />
    </div>
  )
}
