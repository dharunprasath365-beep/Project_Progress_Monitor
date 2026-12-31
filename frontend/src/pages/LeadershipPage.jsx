import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  ArrowLeftRight,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  Clock,
  Edit3,
  History,
  LayoutDashboard,
  Megaphone,
  MessageSquare,
  Pin,
  Plus,
  Send,
  Shield,
  ShieldAlert,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { useTheme } from '../lib/theme'
import {
  formatDateTime,
  formatRelativeTime,
  toLocalDateTimeInput,
} from '../lib/constants'
import { useToast } from '../components/Toast'
import Avatar from '../components/Avatar'
import Modal from '../components/Modal'
import {
  BlockerStatusBadge,
  PRIORITY_META,
  TASK_STATUS_META,
  TaskPriorityBadge,
  TaskStatusBadge,
  TeamLeaderBadge,
} from '../components/LeadershipBadges'
import LeadershipAnalyticsTab from '../components/LeadershipAnalyticsTab'

const STATUS_BAR_COLORS = {
  TODO: '#64748B',
  IN_PROGRESS: '#3B82F6',
  BLOCKED: '#E11D48',
  UNDER_REVIEW: '#D97706',
  COMPLETED: '#059669',
}

const PRIORITY_BAR_COLORS = {
  LOW: '#64748B',
  MEDIUM: '#4F46E5',
  HIGH: '#D97706',
  CRITICAL: '#E11D48',
}

export default function LeadershipPage() {
  const { user } = useAuth()
  const { isDark } = useTheme()
  const toast = useToast()

  const [teams, setTeams] = useState([])
  const [users, setUsers] = useState([])
  const [events, setEvents] = useState([])
  const [selectedTeamId, setSelectedTeamId] = useState(null)
  const [activeTab, setActiveTab] = useState('tasks')

  const [loadingTeams, setLoadingTeams] = useState(true)
  const [teamsError, setTeamsError] = useState('')

  const [dashboard, setDashboard] = useState(null)
  const [tasks, setTasks] = useState([])
  const [blockers, setBlockers] = useState([])
  const [announcements, setAnnouncements] = useState([])
  const [analytics, setAnalytics] = useState(null)
  const [performance, setPerformance] = useState([])
  const [history, setHistory] = useState([])
  const [adminData, setAdminData] = useState(null)

  const [loadingTeamData, setLoadingTeamData] = useState(false)
  const [analyticsError, setAnalyticsError] = useState('')

  // Filters
  const [taskStatusFilter, setTaskStatusFilter] = useState('')
  const [taskPriorityFilter, setTaskPriorityFilter] = useState('')
  const [taskAssigneeFilter, setTaskAssigneeFilter] = useState('')

  // Modals
  const [createTeamOpen, setCreateTeamOpen] = useState(false)
  const [addMemberOpen, setAddMemberOpen] = useState(false)
  const [transferModal, setTransferModal] = useState({ open: false, team: null })
  const [historyModalOpen, setHistoryModalOpen] = useState(false)
  const [taskModal, setTaskModal] = useState({ open: false, mode: 'create', task: null })
  const [progressModal, setProgressModal] = useState({ open: false, task: null })
  const [blockerModalOpen, setBlockerModalOpen] = useState(false)
  const [resolveBlockerModal, setResolveBlockerModal] = useState({ open: false, blocker: null })
  const [announcementModalOpen, setAnnouncementModalOpen] = useState(false)

  // Form states
  const [teamForm, setTeamForm] = useState({ name: '', description: '', member_ids: [] })
  const [memberToAdd, setMemberToAdd] = useState('')
  const [transferForm, setTransferForm] = useState({ new_leader_id: '', reason: '' })
  const [taskForm, setTaskForm] = useState({
    title: '',
    description: '',
    event_id: '',
    assignee_id: '',
    priority: 'MEDIUM',
    complexity: 3,
    due_at: toLocalDateTimeInput(null),
    status: 'TODO',
    review_notes: '',
  })
  const [progressForm, setProgressForm] = useState({ status: 'IN_PROGRESS', completion_notes: '' })
  const [blockerForm, setBlockerForm] = useState({
    title: '',
    description: '',
    task_id: '',
    severity: 'MEDIUM',
  })
  const [resolveForm, setResolveForm] = useState({ status: 'RESOLVED', resolution_notes: '' })
  const [announcementForm, setAnnouncementForm] = useState({
    title: '',
    content: '',
    is_urgent: false,
    pinned: false,
  })
  const [commentDrafts, setCommentDrafts] = useState({})
  const [submitting, setSubmitting] = useState(false)

  const selectedTeam = useMemo(
    () => teams.find((t) => t.id === selectedTeamId) || null,
    [teams, selectedTeamId]
  )

  const canManageTeam = Boolean(user?.is_admin || selectedTeam?.is_leader)

  const loadBootstrap = useCallback(async (preferredTeamId) => {
    setTeamsError('')
    try {
      const [tList, uList, eList] = await Promise.all([
        api.teams(),
        api.users(),
        api.events(),
      ])
      setTeams(tList)
      setUsers(uList)
      setEvents(eList)
      const nextId =
        preferredTeamId && tList.some((t) => t.id === preferredTeamId)
          ? preferredTeamId
          : tList[0]?.id || null
      setSelectedTeamId((prev) =>
        preferredTeamId
          ? nextId
          : prev && tList.some((t) => t.id === prev)
            ? prev
            : nextId
      )
      return { tList, nextId }
    } catch (err) {
      setTeamsError(err.message)
      return { tList: [], nextId: null }
    } finally {
      setLoadingTeams(false)
    }
  }, [])

  const loadTeamWorkspace = useCallback(
    async (team) => {
      if (!team) {
        setDashboard(null)
        setTasks([])
        setBlockers([])
        setAnnouncements([])
        setAnalytics(null)
        setPerformance([])
        setHistory([])
        return
      }
      setLoadingTeamData(true)
      setAnalyticsError('')
      const manager = Boolean(user?.is_admin || team.is_leader)
      try {
        const basePromises = [
          api.teamTasks(team.id),
          api.teamBlockers(team.id),
          api.teamAnnouncements(team.id),
          api.leadershipHistory(team.id),
        ]
        const [tRows, bRows, aRows, hRows] = await Promise.all(basePromises)
        setTasks(tRows)
        setBlockers(bRows)
        setAnnouncements(aRows)
        setHistory(hRows)

        if (manager) {
          try {
            const [dOut, anaOut] = await Promise.all([
              api.leaderDashboard(team.id),
              api.leadershipAnalytics(team.id),
            ])
            setDashboard(dOut)
            setAnalytics(anaOut)
            setPerformance(dOut.member_performance || [])
          } catch (err) {
            setAnalyticsError(err.message)
          }
        } else {
          setDashboard(null)
          setAnalytics(null)
          setPerformance([])
        }
      } catch (err) {
        toast.error(err.message)
      } finally {
        setLoadingTeamData(false)
      }
    },
    [toast, user?.is_admin]
  )

  const loadAdminAnalytics = useCallback(async () => {
    if (!user?.is_admin) return
    try {
      const res = await api.adminPlatformAnalytics()
      setAdminData(res)
    } catch (err) {
      toast.error(err.message)
    }
  }, [toast, user?.is_admin])

  useEffect(() => {
    loadBootstrap()
    if (user?.is_admin) {
      loadAdminAnalytics()
    }
  }, [loadBootstrap, loadAdminAnalytics, user?.is_admin])

  useEffect(() => {
    if (selectedTeam) {
      loadTeamWorkspace(selectedTeam)
      const manager = Boolean(user?.is_admin || selectedTeam.is_leader)
      setActiveTab((prev) => {
        if ((prev === 'dashboard' || prev === 'analytics') && !manager) return 'tasks'
        if (prev === 'admin' && !user?.is_admin) return manager ? 'dashboard' : 'tasks'
        return prev
      })
    } else if (user?.is_admin && !loadingTeams) {
      setActiveTab('admin')
    }
  }, [selectedTeamId, loadingTeams]) // eslint-disable-line react-hooks/exhaustive-deps

  // Default leaders to dashboard on first load of a team
  const [initializedTabTeamId, setInitializedTabTeamId] = useState(null)
  useEffect(() => {
    if (selectedTeam && initializedTabTeamId !== selectedTeam.id) {
      setInitializedTabTeamId(selectedTeam.id)
      if (user?.is_admin || selectedTeam.is_leader) {
        setActiveTab('dashboard')
      } else {
        setActiveTab('tasks')
      }
    }
  }, [selectedTeam, initializedTabTeamId, user?.is_admin])

  const refreshAll = async (targetTeamId = selectedTeamId) => {
    const { tList, nextId } = await loadBootstrap(targetTeamId)
    const team = tList.find((t) => t.id === nextId) || null
    await loadTeamWorkspace(team)
    if (user?.is_admin) await loadAdminAnalytics()
  }

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (taskStatusFilter && t.status !== taskStatusFilter) return false
      if (taskPriorityFilter && t.priority !== taskPriorityFilter) return false
      if (taskAssigneeFilter && String(t.assignee?.id || '') !== taskAssigneeFilter) return false
      return true
    })
  }, [tasks, taskStatusFilter, taskPriorityFilter, taskAssigneeFilter])

  const tabs = useMemo(() => {
    const list = []
    if (canManageTeam && selectedTeam) {
      list.push({ id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard })
    }
    if (selectedTeam) {
      list.push(
        { id: 'tasks', label: `Tasks (${tasks.length})`, icon: ClipboardList },
        {
          id: 'blockers',
          label: `Blockers (${blockers.filter((b) => b.status !== 'RESOLVED').length})`,
          icon: AlertTriangle,
        },
        {
          id: 'announcements',
          label: 'Announcements',
          icon: Megaphone,
          badge: announcements.filter((a) => !a.is_read).length,
        }
      )
    }
    if (canManageTeam && selectedTeam) {
      list.push({ id: 'analytics', label: 'Analytics', icon: BarChart3 })
    }
    if (user?.is_admin) {
      list.push({ id: 'admin', label: 'Admin', icon: Shield })
    }
    return list
  }, [canManageTeam, selectedTeam, tasks.length, blockers, announcements, user?.is_admin])

  // Action handlers
  const handleCreateTeam = async (e) => {
    e.preventDefault()
    if (!teamForm.name.trim()) return
    setSubmitting(true)
    try {
      const created = await api.createTeam({
        name: teamForm.name.trim(),
        description: teamForm.description.trim(),
        member_ids: teamForm.member_ids,
      })
      toast.success(`Created team "${created.name}". You are assigned as Team Leader.`)
      setCreateTeamOpen(false)
      setTeamForm({ name: '', description: '', member_ids: [] })
      setActiveTab('dashboard')
      await refreshAll(created.id)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  const handleAddMember = async (e) => {
    e.preventDefault()
    if (!selectedTeam || !memberToAdd) return
    setSubmitting(true)
    try {
      await api.addTeamMember(selectedTeam.id, Number(memberToAdd))
      toast.success('Member added to team.')
      setMemberToAdd('')
      setAddMemberOpen(false)
      await refreshAll(selectedTeam.id)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  const handleRemoveMember = async (member) => {
    if (!selectedTeam) return
    const label = member.user.id === user?.id ? 'leave this team' : `remove ${member.user.name}`
    if (!window.confirm(`Are you sure you want to ${label}?`)) return
    try {
      await api.removeTeamMember(selectedTeam.id, member.user.id)
      toast.success(member.user.id === user?.id ? 'You left the team.' : 'Member removed.')
      await refreshAll(member.user.id === user?.id ? null : selectedTeam.id)
    } catch (err) {
      toast.error(err.message)
    }
  }

  const openTransferModal = async (teamRef) => {
    try {
      const fullTeam = teamRef.members ? teamRef : await api.team(teamRef.team_id || teamRef.id)
      const candidates = fullTeam.members.filter((m) => m.role !== 'TEAM_LEADER')
      setTransferForm({ new_leader_id: candidates[0]?.user.id ? String(candidates[0].user.id) : '', reason: '' })
      setTransferModal({ open: true, team: fullTeam })
    } catch (err) {
      toast.error(err.message)
    }
  }

  const handleTransferLeadership = async (e) => {
    e.preventDefault()
    if (!transferModal.team || !transferForm.new_leader_id) return
    setSubmitting(true)
    try {
      const updated = await api.transferLeadership(transferModal.team.id, {
        new_leader_id: Number(transferForm.new_leader_id),
        reason: transferForm.reason.trim(),
      })
      toast.success(`Leadership transferred to ${updated.leader?.name}.`)
      setTransferModal({ open: false, team: null })
      window.dispatchEvent(new Event('hackpulse:reminders-changed'))
      await refreshAll(selectedTeamId || updated.id)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  const openCreateTask = () => {
    setTaskForm({
      title: '',
      description: '',
      event_id: '',
      assignee_id: selectedTeam?.members[0]?.user.id ? String(selectedTeam.members[0].user.id) : '',
      priority: 'MEDIUM',
      complexity: 3,
      due_at: toLocalDateTimeInput(null),
      status: 'TODO',
      review_notes: '',
    })
    setTaskModal({ open: true, mode: 'create', task: null })
  }

  const openEditTask = (task, forceStatus) => {
    setTaskForm({
      title: task.title,
      description: task.description || '',
      event_id: task.event_id ? String(task.event_id) : '',
      assignee_id: task.assignee?.id ? String(task.assignee.id) : '',
      priority: task.priority,
      complexity: task.complexity || 3,
      due_at: task.due_at ? toLocalDateTimeInput(task.due_at) : '',
      status: forceStatus || task.status,
      review_notes: task.review_notes || '',
    })
    setTaskModal({ open: true, mode: 'edit', task })
  }

  const handleSaveTask = async (e) => {
    e.preventDefault()
    if (!selectedTeam || !taskForm.title.trim()) return
    setSubmitting(true)
    try {
      const payload = {
        title: taskForm.title.trim(),
        description: taskForm.description.trim(),
        event_id: taskForm.event_id ? Number(taskForm.event_id) : null,
        assignee_id: taskForm.assignee_id ? Number(taskForm.assignee_id) : null,
        priority: taskForm.priority,
        complexity: Number(taskForm.complexity),
        due_at: taskForm.due_at ? new Date(taskForm.due_at).toISOString() : null,
      }
      if (taskModal.mode === 'create') {
        await api.createTeamTask(selectedTeam.id, payload)
        toast.success('Task created and assigned.')
        window.dispatchEvent(new Event('hackpulse:reminders-changed'))
      } else {
        await api.updateTeamTask(taskModal.task.id, {
          ...payload,
          status: taskForm.status,
          review_notes: taskForm.review_notes.trim(),
        })
        toast.success('Task updated.')
      }
      setTaskModal({ open: false, mode: 'create', task: null })
      await refreshAll(selectedTeam.id)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  const handleDeleteTask = async (task) => {
    if (!window.confirm(`Delete task "${task.title}"?`)) return
    try {
      await api.deleteTeamTask(task.id)
      toast.success('Task deleted.')
      await refreshAll(selectedTeam.id)
    } catch (err) {
      toast.error(err.message)
    }
  }

  const openProgressModal = (task) => {
    setProgressForm({
      status: task.status === 'COMPLETED' ? 'UNDER_REVIEW' : task.status,
      completion_notes: task.completion_notes || '',
    })
    setProgressModal({ open: true, task })
  }

  const handleSaveProgress = async (e) => {
    e.preventDefault()
    if (!progressModal.task) return
    setSubmitting(true)
    try {
      await api.updateTaskProgress(progressModal.task.id, {
        status: progressForm.status,
        completion_notes: progressForm.completion_notes.trim(),
      })
      toast.success(
        progressForm.status === 'UNDER_REVIEW'
          ? 'Submitted for Team Leader review.'
          : 'Task progress updated.'
      )
      if (progressForm.status === 'UNDER_REVIEW') {
        window.dispatchEvent(new Event('hackpulse:reminders-changed'))
      }
      setProgressModal({ open: false, task: null })
      await refreshAll(selectedTeam.id)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  const handleReportBlocker = async (e) => {
    e.preventDefault()
    if (!selectedTeam || !blockerForm.title.trim()) return
    setSubmitting(true)
    try {
      await api.reportBlocker(selectedTeam.id, {
        title: blockerForm.title.trim(),
        description: blockerForm.description.trim(),
        task_id: blockerForm.task_id ? Number(blockerForm.task_id) : null,
        severity: blockerForm.severity,
      })
      toast.success('Blocker reported and Team Leader notified.')
      window.dispatchEvent(new Event('hackpulse:reminders-changed'))
      setBlockerModalOpen(false)
      setBlockerForm({ title: '', description: '', task_id: '', severity: 'MEDIUM' })
      await refreshAll(selectedTeam.id)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  const handleResolveBlocker = async (e) => {
    e.preventDefault()
    if (!resolveBlockerModal.blocker) return
    setSubmitting(true)
    try {
      await api.updateBlocker(resolveBlockerModal.blocker.id, {
        status: resolveForm.status,
        resolution_notes: resolveForm.resolution_notes.trim(),
      })
      toast.success(`Blocker marked ${resolveForm.status.replace('_', ' ').toLowerCase()}.`)
      setResolveBlockerModal({ open: false, blocker: null })
      await refreshAll(selectedTeam.id)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  const handleAddBlockerComment = async (blockerId) => {
    const content = (commentDrafts[blockerId] || '').trim()
    if (!content) return
    try {
      await api.commentBlocker(blockerId, content)
      setCommentDrafts((prev) => ({ ...prev, [blockerId]: '' }))
      await loadTeamWorkspace(selectedTeam)
    } catch (err) {
      toast.error(err.message)
    }
  }

  const handlePublishAnnouncement = async (e) => {
    e.preventDefault()
    if (!selectedTeam || !announcementForm.title.trim() || !announcementForm.content.trim()) return
    setSubmitting(true)
    try {
      await api.publishAnnouncement(selectedTeam.id, announcementForm)
      toast.success('Announcement published and team notified.')
      window.dispatchEvent(new Event('hackpulse:reminders-changed'))
      setAnnouncementModalOpen(false)
      setAnnouncementForm({ title: '', content: '', is_urgent: false, pinned: false })
      await refreshAll(selectedTeam.id)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  const handleMarkAnnouncementRead = async (annId) => {
    try {
      await api.markAnnouncementRead(annId)
      await refreshAll(selectedTeam.id)
    } catch (err) {
      toast.error(err.message)
    }
  }

  const handleDeleteAnnouncement = async (ann) => {
    if (!window.confirm(`Delete announcement "${ann.title}"?`)) return
    try {
      await api.deleteAnnouncement(ann.id)
      toast.success('Announcement removed.')
      await refreshAll(selectedTeam.id)
    } catch (err) {
      toast.error(err.message)
    }
  }

  const nonMemberUsers = useMemo(() => {
    if (!selectedTeam) return []
    const existing = new Set(selectedTeam.members.map((m) => m.user.id))
    return users.filter((u) => !existing.has(u.id))
  }, [selectedTeam, users])

  const axisColor = isDark ? '#94A3B8' : '#64748B'
  const gridColor = isDark ? '#263248' : '#E2E8F0'
  const tooltipStyle = {
    borderRadius: '12px',
    border: isDark ? '1px solid #2A3750' : '1px solid #E2E8F0',
    backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
    color: isDark ? '#F1F5F9' : '#0F172A',
    fontSize: '12px',
  }

  if (loadingTeams) {
    return (
      <div className="space-y-5">
        <div className="h-10 w-64 rounded-xl bg-slate-200/70 animate-pulse" />
        <div className="h-36 rounded-2xl bg-white border border-slate-200 animate-pulse" />
        <div className="h-64 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      </div>
    )
  }

  if (teamsError) {
    return (
      <div className="card-surface rounded-2xl p-10 text-center">
        <ShieldAlert className="h-10 w-10 text-rose-500 mx-auto mb-3" />
        <h2 className="font-display text-lg font-bold text-slate-900">Unable to load Team Leadership</h2>
        <p className="mt-1 text-xs text-slate-500">{teamsError}</p>
        <button
          type="button"
          onClick={() => loadBootstrap()}
          className="mt-4 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
        >
          Retry
        </button>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
            Team Leadership
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Assign one active leader per team, track tasks, resolve blockers, and review team health.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {teams.length > 0 && (
            <select
              value={selectedTeamId || ''}
              onChange={(e) => setSelectedTeamId(Number(e.target.value))}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              aria-label="Select team"
            >
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.member_count})
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => setCreateTeamOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm shadow-indigo-500/20 hover:bg-indigo-700 transition cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            New Team
          </button>
        </div>
      </div>

      {/* Empty state if user belongs to zero teams */}
      {!selectedTeam && !user?.is_admin && (
        <div className="card-surface rounded-2xl py-14 px-6 text-center">
          <Users className="h-10 w-10 text-slate-300 mx-auto mb-3" />
          <h2 className="font-display text-lg font-bold text-slate-900">No teams yet</h2>
          <p className="mt-1 max-w-md mx-auto text-xs text-slate-500">
            Create your first team to become its default Team Leader, assign tasks, track blockers, and publish updates.
          </p>
          <button
            type="button"
            onClick={() => setCreateTeamOpen(true)}
            className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Create Your First Team
          </button>
        </div>
      )}

      {/* Team Summary Banner */}
      {selectedTeam && (
        <div className="card-surface rounded-2xl p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="font-display text-xl font-bold text-slate-900">{selectedTeam.name}</h2>
                <span className="rounded-full bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 font-mono text-[11px] font-bold text-indigo-700">
                  {selectedTeam.progress_pct}% progress
                </span>
              </div>
              {selectedTeam.description && (
                <p className="mt-1 text-xs text-slate-500 max-w-2xl">{selectedTeam.description}</p>
              )}
              {selectedTeam.leader && (
                <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                  <Avatar user={selectedTeam.leader} size="xs" />
                  <span className="font-semibold text-slate-900">{selectedTeam.leader.name}</span>
                  <TeamLeaderBadge />
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setHistoryModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
              >
                <History className="h-3.5 w-3.5" />
                History
              </button>
              {canManageTeam && (
                <>
                  <button
                    type="button"
                    onClick={() => setAddMemberOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    Add Member
                  </button>
                  <button
                    type="button"
                    onClick={() => openTransferModal(selectedTeam)}
                    disabled={selectedTeam.members.length < 2}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50 transition cursor-pointer"
                  >
                    <ArrowLeftRight className="h-3.5 w-3.5" />
                    Transfer Lead
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Roster Chips */}
          <div className="flex flex-wrap gap-2 pt-3 border-t border-slate-100">
            {selectedTeam.members.map((m) => (
              <div
                key={m.id}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs"
              >
                <Avatar user={m.user} size="xs" />
                <span className="font-medium text-slate-800">{m.user.name}</span>
                {m.role === 'TEAM_LEADER' && <TeamLeaderBadge />}
                {(canManageTeam || m.user.id === user?.id) && m.role !== 'TEAM_LEADER' && (
                  <button
                    type="button"
                    onClick={() => handleRemoveMember(m)}
                    title={m.user.id === user?.id ? 'Leave team' : 'Remove member'}
                    className="ml-0.5 rounded p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition cursor-pointer"
                  >
                    <UserMinus className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Navigation Tabs */}
      {tabs.length > 0 && (
        <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2">
          {tabs.map(({ id, label, icon: Icon, badge }) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setActiveTab(id)
                if (id === 'admin') loadAdminAnalytics()
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
                activeTab === id
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
              {badge > 0 && (
                <span
                  className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                    activeTab === id ? 'bg-white/25 text-white' : 'bg-rose-100 text-rose-700'
                  }`}
                >
                  {badge}
                </span>
              )}
            </button>
          ))}
        </div>
      )}

      {/* TAB: LEADER DASHBOARD */}
      {activeTab === 'dashboard' && canManageTeam && selectedTeam && (
        loadingTeamData || !dashboard ? (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-28 rounded-2xl bg-white border border-slate-200 animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="space-y-6">
            <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3">
              {[
                { label: 'Members', value: dashboard.total_members, tone: 'text-slate-900' },
                { label: 'Assigned', value: dashboard.total_tasks, tone: 'text-slate-900' },
                { label: 'Completed', value: dashboard.completed_tasks, tone: 'text-emerald-600' },
                { label: 'Pending', value: dashboard.pending_tasks, tone: 'text-blue-600' },
                { label: 'Overdue', value: dashboard.overdue_tasks, tone: dashboard.overdue_tasks > 0 ? 'text-rose-600' : 'text-slate-900' },
                { label: 'Progress', value: `${dashboard.progress_pct}%`, tone: 'text-indigo-600' },
                { label: 'Blocked Members', value: dashboard.members_with_blockers.length, tone: dashboard.members_with_blockers.length > 0 ? 'text-amber-600' : 'text-slate-900' },
              ].map((kpi) => (
                <div key={kpi.label} className="card-surface rounded-2xl p-4">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    {kpi.label}
                  </div>
                  <div className={`mt-2 font-mono text-2xl font-bold ${kpi.tone}`}>{kpi.value}</div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="card-surface rounded-2xl p-5">
                <h3 className="font-display text-base font-bold text-slate-900 mb-3">
                  Tasks by Status
                </h3>
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={dashboard.status_breakdown.map((s) => ({
                        key: s.status,
                        name: TASK_STATUS_META[s.status]?.label || s.status,
                        count: s.count,
                      }))}
                      margin={{ top: 8, right: 8, left: -24, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridColor} />
                      <XAxis dataKey="name" tick={{ fontSize: 10, fill: axisColor }} axisLine={false} tickLine={false} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: axisColor }} axisLine={false} tickLine={false} />
                      <Tooltip contentStyle={tooltipStyle} />
                      <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                        {dashboard.status_breakdown.map((s) => (
                          <Cell key={s.status} fill={STATUS_BAR_COLORS[s.status] || '#4F46E5'} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="card-surface rounded-2xl p-5">
                <h3 className="font-display text-base font-bold text-slate-900 mb-3">
                  Tasks by Priority
                </h3>
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={dashboard.priority_breakdown.map((p) => ({
                        key: p.status,
                        name: PRIORITY_META[p.status]?.label || p.status,
                        count: p.count,
                      }))}
                      margin={{ top: 8, right: 8, left: -24, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridColor} />
                      <XAxis dataKey="name" tick={{ fontSize: 11, fill: axisColor }} axisLine={false} tickLine={false} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: axisColor }} axisLine={false} tickLine={false} />
                      <Tooltip contentStyle={tooltipStyle} />
                      <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                        {dashboard.priority_breakdown.map((p) => (
                          <Cell key={p.status} fill={PRIORITY_BAR_COLORS[p.status] || '#4F46E5'} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Under Review Queue */}
              <div className="card-surface rounded-2xl p-5">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-display text-base font-bold text-slate-900">
                    Awaiting Leader Review ({dashboard.under_review_tasks})
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      setTaskStatusFilter('UNDER_REVIEW')
                      setActiveTab('tasks')
                    }}
                    className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 cursor-pointer"
                  >
                    View all →
                  </button>
                </div>
                {tasks.filter((t) => t.status === 'UNDER_REVIEW').length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-500">
                    No tasks waiting for approval.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {tasks
                      .filter((t) => t.status === 'UNDER_REVIEW')
                      .slice(0, 5)
                      .map((t) => (
                        <div
                          key={t.id}
                          className="rounded-xl border border-amber-200 bg-amber-50/50 p-3 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-900 truncate">{t.title}</div>
                            <div className="mt-0.5 text-[11px] text-slate-500">
                              {t.assignee?.name || 'Unassigned'}
                              {t.completion_notes ? ` · ${t.completion_notes}` : ''}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => openEditTask(t, 'COMPLETED')}
                            className="shrink-0 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                          >
                            Review
                          </button>
                        </div>
                      ))}
                  </div>
                )}
              </div>

              {/* Members Facing Blockers */}
              <div className="card-surface rounded-2xl p-5">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-display text-base font-bold text-slate-900">
                    Open Blockers ({dashboard.open_blockers.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab('blockers')}
                    className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 cursor-pointer"
                  >
                    Manage →
                  </button>
                </div>
                {dashboard.members_with_blockers.length > 0 && (
                  <div className="mb-3 flex flex-wrap gap-2">
                    {dashboard.members_with_blockers.map((u) => (
                      <span
                        key={u.id}
                        className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700"
                      >
                        <Avatar user={u} size="xs" />
                        {u.name}
                      </span>
                    ))}
                  </div>
                )}
                {dashboard.open_blockers.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-500">
                    Zero open blockers right now.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {dashboard.open_blockers.slice(0, 5).map((b) => (
                      <div
                        key={b.id}
                        className="rounded-xl border border-rose-200 bg-rose-50/40 p-3 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 truncate">{b.title}</div>
                          <div className="mt-0.5 text-[11px] text-slate-500">
                            {b.reported_by?.name} · {b.severity}
                            {b.task_title ? ` · Task: ${b.task_title}` : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setResolveForm({ status: 'RESOLVED', resolution_notes: b.resolution_notes || '' })
                            setResolveBlockerModal({ open: true, blocker: b })
                          }}
                          className="shrink-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          Resolve
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )
      )}

      {/* TAB: TASKS */}
      {activeTab === 'tasks' && selectedTeam && (
        <div className="space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={taskStatusFilter}
                onChange={(e) => setTaskStatusFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700"
              >
                <option value="">All Statuses</option>
                {Object.entries(TASK_STATUS_META).map(([k, v]) => (
                  <option key={k} value={k}>{v.label}</option>
                ))}
              </select>
              <select
                value={taskPriorityFilter}
                onChange={(e) => setTaskPriorityFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700"
              >
                <option value="">All Priorities</option>
                {Object.entries(PRIORITY_META).map(([k, v]) => (
                  <option key={k} value={k}>{v.label}</option>
                ))}
              </select>
              <select
                value={taskAssigneeFilter}
                onChange={(e) => setTaskAssigneeFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700"
              >
                <option value="">All Assignees</option>
                {selectedTeam.members.map((m) => (
                  <option key={m.user.id} value={String(m.user.id)}>{m.user.name}</option>
                ))}
              </select>
              {(taskStatusFilter || taskPriorityFilter || taskAssigneeFilter) && (
                <button
                  type="button"
                  onClick={() => {
                    setTaskStatusFilter('')
                    setTaskPriorityFilter('')
                    setTaskAssigneeFilter('')
                  }}
                  className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 px-2 cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>

            {canManageTeam && (
              <button
                type="button"
                onClick={openCreateTask}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 transition cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                New Task
              </button>
            )}
          </div>

          {filteredTasks.length === 0 ? (
            <div className="card-surface rounded-2xl py-12 px-6 text-center">
              <ClipboardList className="h-9 w-9 text-slate-300 mx-auto mb-2" />
              <p className="text-sm font-semibold text-slate-800">No tasks match your filters</p>
              <p className="mt-1 text-xs text-slate-500">
                {canManageTeam
                  ? 'Create a task and assign it to a teammate to get started.'
                  : 'Your Team Leader has not assigned matching tasks yet.'}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredTasks.map((t) => {
                const isAssignee = t.assignee?.id === user?.id
                return (
                  <div
                    key={t.id}
                    className={`card-surface rounded-2xl p-4 flex flex-col lg:flex-row lg:items-start justify-between gap-4 ${
                      t.is_overdue ? 'border-rose-300' : ''
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <TaskStatusBadge status={t.status} />
                        <TaskPriorityBadge priority={t.priority} />
                        <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-600">
                          C{t.complexity}
                        </span>
                        {t.is_overdue && (
                          <span className="rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                            Overdue
                          </span>
                        )}
                        {t.open_blockers_count > 0 && (
                          <span className="rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                            {t.open_blockers_count} blocker{t.open_blockers_count > 1 ? 's' : ''}
                          </span>
                        )}
                        {t.event_title && (
                          <span className="text-[11px] font-medium text-indigo-600">{t.event_title}</span>
                        )}
                      </div>

                      <div>
                        <h4 className="text-sm font-bold text-slate-900">{t.title}</h4>
                        {t.description && (
                          <p className="mt-1 text-xs text-slate-600">{t.description}</p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-500">
                        <span className="inline-flex items-center gap-1.5">
                          {t.assignee ? (
                            <>
                              <Avatar user={t.assignee} size="xs" />
                              <span className="font-medium text-slate-700">{t.assignee.name}</span>
                            </>
                          ) : (
                            'Unassigned'
                          )}
                        </span>
                        {t.due_at && (
                          <span className={`inline-flex items-center gap-1 ${t.is_overdue ? 'text-rose-600 font-semibold' : ''}`}>
                            <Clock className="h-3 w-3" />
                            Due {formatDateTime(t.due_at)}
                          </span>
                        )}
                      </div>

                      {t.completion_notes && (
                        <div className="rounded-xl bg-blue-50/60 border border-blue-200 px-3 py-2 text-[11px] text-blue-900">
                          <span className="font-semibold">Completion note:</span> {t.completion_notes}
                        </div>
                      )}
                      {t.review_notes && (
                        <div className="rounded-xl bg-emerald-50/60 border border-emerald-200 px-3 py-2 text-[11px] text-emerald-900">
                          <span className="font-semibold">Leader review:</span> {t.review_notes}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {isAssignee && !canManageTeam && t.status !== 'COMPLETED' && (
                        <button
                          type="button"
                          onClick={() => openProgressModal(t)}
                          className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
                        >
                          Update Progress
                        </button>
                      )}
                      {canManageTeam && (
                        <>
                          {t.status === 'UNDER_REVIEW' && (
                            <button
                              type="button"
                              onClick={() => openEditTask(t, 'COMPLETED')}
                              className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Approve
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditTask(t)}
                            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteTask(t)}
                            className="rounded-xl border border-slate-200 bg-white p-1.5 text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                            aria-label="Delete task"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB: BLOCKERS */}
      {activeTab === 'blockers' && selectedTeam && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-slate-500">
              Reporting a blocker linked to a task flags it as Blocked and notifies the Team Leader.
            </p>
            <button
              type="button"
              onClick={() => setBlockerModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 shrink-0 cursor-pointer"
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              Report Blocker
            </button>
          </div>

          {blockers.length === 0 ? (
            <div className="card-surface rounded-2xl py-12 text-center text-sm text-slate-500">
              No blockers reported. Great flow!
            </div>
          ) : (
            <div className="space-y-4">
              {blockers.map((b) => (
                <div key={b.id} className="card-surface rounded-2xl p-5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <BlockerStatusBadge status={b.status} />
                        <TaskPriorityBadge priority={b.severity} />
                        {b.task_title && (
                          <span className="text-[11px] font-medium text-slate-500">
                            Task: <span className="text-slate-800">{b.task_title}</span>
                          </span>
                        )}
                      </div>
                      <h4 className="text-sm font-bold text-slate-900">{b.title}</h4>
                      {b.description && <p className="text-xs text-slate-600">{b.description}</p>}
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                        <Avatar user={b.reported_by} size="xs" />
                        <span>Reported by {b.reported_by?.name} · {formatRelativeTime(b.reported_at)}</span>
                        {b.resolved_by && (
                          <span className="text-emerald-600 font-medium">
                            · Resolved by {b.resolved_by.name} ({formatDateTime(b.resolved_at)})
                          </span>
                        )}
                      </div>
                    </div>

                    {canManageTeam && (
                      <button
                        type="button"
                        onClick={() => {
                          setResolveForm({
                            status: b.status === 'RESOLVED' ? 'OPEN' : 'RESOLVED',
                            resolution_notes: b.resolution_notes || '',
                          })
                          setResolveBlockerModal({ open: true, blocker: b })
                        }}
                        className="shrink-0 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        {b.status === 'RESOLVED' ? 'Reopen / Edit' : 'Update Status'}
                      </button>
                    )}
                  </div>

                  {b.resolution_notes && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 px-3 py-2 text-xs text-emerald-900">
                      <span className="font-semibold">Resolution note:</span> {b.resolution_notes}
                    </div>
                  )}

                  {/* Comments thread */}
                  <div className="pt-3 border-t border-slate-100 space-y-2.5">
                    {b.comments.length > 0 && (
                      <div className="space-y-2">
                        {b.comments.map((c) => (
                          <div key={c.id} className="flex items-start gap-2 text-xs">
                            <Avatar user={c.author} size="xs" />
                            <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-slate-900">{c.author?.name}</span>
                                <span className="text-[10px] text-slate-400">{formatRelativeTime(c.created_at)}</span>
                              </div>
                              <p className="mt-0.5 text-slate-700">{c.content}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    <div className="flex items-center gap-2">
                      <MessageSquare className="h-4 w-4 text-slate-400 shrink-0" />
                      <input
                        type="text"
                        value={commentDrafts[b.id] || ''}
                        onChange={(e) =>
                          setCommentDrafts((prev) => ({ ...prev, [b.id]: e.target.value }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleAddBlockerComment(b.id)
                        }}
                        placeholder="Add a comment or update on this blocker..."
                        className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                      />
                      <button
                        type="button"
                        onClick={() => handleAddBlockerComment(b.id)}
                        className="rounded-xl bg-indigo-600 p-1.5 text-white hover:bg-indigo-700 cursor-pointer"
                        aria-label="Post comment"
                      >
                        <Send className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB: ANNOUNCEMENTS */}
      {activeTab === 'announcements' && selectedTeam && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-slate-500">
              Announcements notify all team members through HackPulse Reminders.
            </p>
            {canManageTeam && (
              <button
                type="button"
                onClick={() => setAnnouncementModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 shrink-0 cursor-pointer"
              >
                <Megaphone className="h-3.5 w-3.5" />
                Publish Announcement
              </button>
            )}
          </div>

          {announcements.length === 0 ? (
            <div className="card-surface rounded-2xl py-12 text-center text-sm text-slate-500">
              No announcements published yet.
            </div>
          ) : (
            <div className="space-y-3">
              {announcements.map((a) => (
                <div
                  key={a.id}
                  className={`card-surface rounded-2xl p-5 ${
                    a.is_urgent ? 'border-rose-300 bg-rose-50/40' : ''
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        {a.is_urgent && (
                          <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white uppercase tracking-wide">
                            Urgent
                          </span>
                        )}
                        {a.pinned && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                            <Pin className="h-3 w-3" />
                            Pinned
                          </span>
                        )}
                        {!a.is_read && (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                            Unread
                          </span>
                        )}
                      </div>
                      <h4 className="text-sm font-bold text-slate-900">{a.title}</h4>
                      <p className="text-xs text-slate-700 whitespace-pre-wrap">{a.content}</p>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 pt-1">
                        {a.author && <Avatar user={a.author} size="xs" />}
                        <span>
                          {a.author?.name || 'Leader'} · {formatDateTime(a.created_at)} · Seen by {a.read_count}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {!a.is_read && (
                        <button
                          type="button"
                          onClick={() => handleMarkAnnouncementRead(a.id)}
                          className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 cursor-pointer"
                        >
                          Mark Read
                        </button>
                      )}
                      {canManageTeam && (
                        <button
                          type="button"
                          onClick={() => handleDeleteAnnouncement(a)}
                          className="rounded-xl border border-slate-200 bg-white p-1.5 text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                          aria-label="Delete announcement"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB: ANALYTICS */}
      {activeTab === 'analytics' && canManageTeam && selectedTeam && (
        <LeadershipAnalyticsTab
          analytics={analytics}
          performance={performance}
          history={history}
          loading={loadingTeamData}
          error={analyticsError}
          onRetry={() => loadTeamWorkspace(selectedTeam)}
          onCopySummary={(msg) =>
            msg ? toast.info(msg) : toast.success('Weekly summary copied to clipboard!')
          }
        />
      )}

      {/* TAB: ADMIN */}
      {activeTab === 'admin' && user?.is_admin && (
        <div className="space-y-6">
          {!adminData ? (
            <div className="h-40 rounded-2xl bg-white border border-slate-200 animate-pulse" />
          ) : (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                {[
                  { label: 'Total Teams', value: adminData.total_teams },
                  { label: 'Total Users', value: adminData.total_users },
                  { label: 'Avg Progress', value: `${adminData.avg_progress_pct}%` },
                  { label: 'Leadership Transfers', value: adminData.total_leadership_transfers },
                ].map((k) => (
                  <div key={k.label} className="card-surface rounded-2xl p-4">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      {k.label}
                    </div>
                    <div className="mt-2 font-mono text-2xl font-bold text-slate-900">{k.value}</div>
                  </div>
                ))}
              </div>

              <div className="card-surface rounded-2xl p-5">
                <h3 className="font-display text-base font-bold text-slate-900 mb-4">
                  Platform Teams &amp; Leadership Oversight
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[680px] text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        <th className="py-2.5 pr-4">Team</th>
                        <th className="py-2.5 px-2">Active Leader</th>
                        <th className="py-2.5 px-2 text-right">Members</th>
                        <th className="py-2.5 px-2 text-right">Tasks</th>
                        <th className="py-2.5 px-2 text-right">Progress</th>
                        <th className="py-2.5 px-2 text-right">Blockers</th>
                        <th className="py-2.5 px-2 text-right">Transfers</th>
                        <th className="py-2.5 pl-2 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {adminData.teams.map((row) => (
                        <tr key={row.team_id} className="hover:bg-slate-50/70">
                          <td className="py-3 pr-4 font-semibold text-slate-900">{row.name}</td>
                          <td className="py-3 px-2">
                            {row.leader ? (
                              <span className="inline-flex items-center gap-1.5">
                                <Avatar user={row.leader} size="xs" />
                                {row.leader.name}
                              </span>
                            ) : '—'}
                          </td>
                          <td className="py-3 px-2 text-right font-mono">{row.member_count}</td>
                          <td className="py-3 px-2 text-right font-mono">
                            {row.completed_tasks}/{row.total_tasks}
                          </td>
                          <td className="py-3 px-2 text-right font-mono font-semibold text-indigo-600">
                            {row.progress_pct}%
                          </td>
                          <td className={`py-3 px-2 text-right font-mono font-semibold ${row.open_blockers > 0 ? 'text-rose-600' : 'text-slate-400'}`}>
                            {row.open_blockers}
                          </td>
                          <td className="py-3 px-2 text-right font-mono">{row.transfer_count}</td>
                          <td className="py-3 pl-2 text-right">
                            <button
                              type="button"
                              onClick={() => openTransferModal(row)}
                              disabled={row.member_count < 2}
                              className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-40 cursor-pointer"
                            >
                              Override Leader
                            </button>
                          </td>
                        </tr>
                      ))}
                      {adminData.teams.length === 0 && (
                        <tr>
                          <td colSpan={8} className="py-8 text-center text-slate-500">
                            No teams created yet.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* MODALS */}
      <Modal
        open={createTeamOpen}
        onClose={() => setCreateTeamOpen(false)}
        title="Create Team"
        subtitle="You will be assigned as the single active Team Leader."
      >
        <form onSubmit={handleCreateTeam} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Team Name</label>
            <input
              required
              minLength={2}
              value={teamForm.name}
              onChange={(e) => setTeamForm((p) => ({ ...p, name: e.target.value }))}
              placeholder="e.g., Neural Builders"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
            <textarea
              rows={2}
              value={teamForm.description}
              onChange={(e) => setTeamForm((p) => ({ ...p, description: e.target.value }))}
              placeholder="Goals, event track, or focus area..."
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Invite Workspace Members
            </label>
            <div className="max-h-40 overflow-y-auto space-y-1.5 rounded-xl border border-slate-200 p-2">
              {users.filter((u) => u.id !== user?.id).length === 0 ? (
                <p className="text-xs text-slate-500 p-1">No other users registered yet — you can add teammates anytime.</p>
              ) : (
                users
                  .filter((u) => u.id !== user?.id)
                  .map((u) => {
                    const checked = teamForm.member_ids.includes(u.id)
                    return (
                      <label key={u.id} className="flex items-center gap-2 rounded-lg p-1.5 hover:bg-slate-50 text-xs cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setTeamForm((p) => ({
                              ...p,
                              member_ids: e.target.checked
                                ? [...p.member_ids, u.id]
                                : p.member_ids.filter((id) => id !== u.id),
                            }))
                          }
                        />
                        <Avatar user={u} size="xs" />
                        <span className="font-medium text-slate-800">{u.name}</span>
                        <span className="text-slate-400 truncate">{u.email}</span>
                      </label>
                    )
                  })
              )}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateTeamOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Creating...' : 'Create Team'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={addMemberOpen}
        onClose={() => setAddMemberOpen(false)}
        title="Add Team Member"
        size="sm"
      >
        <form onSubmit={handleAddMember} className="space-y-4">
          {nonMemberUsers.length === 0 ? (
            <p className="text-xs text-slate-500">Every workspace user is already in this team.</p>
          ) : (
            <select
              required
              value={memberToAdd}
              onChange={(e) => setMemberToAdd(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
            >
              <option value="">Select a user...</option>
              {nonMemberUsers.map((u) => (
                <option key={u.id} value={u.id}>{u.name} ({u.email})</option>
              ))}
            </select>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAddMemberOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 cursor-pointer">
              Cancel
            </button>
            <button type="submit" disabled={submitting || !memberToAdd} className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer">
              Add Member
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={transferModal.open}
        onClose={() => setTransferModal({ open: false, team: null })}
        title={`Transfer Leadership — ${transferModal.team?.name || ''}`}
        subtitle="Transactional handoff: the current leader is demoted to Team Member and the selected member becomes the sole Team Leader."
        size="sm"
      >
        <form onSubmit={handleTransferLeadership} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">New Team Leader</label>
            <select
              required
              value={transferForm.new_leader_id}
              onChange={(e) => setTransferForm((p) => ({ ...p, new_leader_id: e.target.value }))}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
            >
              <option value="">Select member...</option>
              {(transferModal.team?.members || [])
                .filter((m) => m.role !== 'TEAM_LEADER')
                .map((m) => (
                  <option key={m.user.id} value={m.user.id}>{m.user.name}</option>
                ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Reason</label>
            <textarea
              rows={2}
              value={transferForm.reason}
              onChange={(e) => setTransferForm((p) => ({ ...p, reason: e.target.value }))}
              placeholder="e.g., Rotating lead for final presentation..."
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setTransferModal({ open: false, team: null })} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 cursor-pointer">
              Cancel
            </button>
            <button type="submit" disabled={submitting || !transferForm.new_leader_id} className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50 cursor-pointer">
              Confirm Transfer
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={historyModalOpen}
        onClose={() => setHistoryModalOpen(false)}
        title={`Leadership History — ${selectedTeam?.name || ''}`}
      >
        <div className="space-y-3">
          {history.length === 0 ? (
            <p className="text-xs text-slate-500">No leadership transfers recorded.</p>
          ) : (
            history.map((item) => (
              <div key={item.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-900">
                    {item.from_user ? `${item.from_user.name} → ${item.to_user?.name}` : `Initial leader: ${item.to_user?.name}`}
                  </span>
                  <span className="font-mono text-[11px] text-slate-500">{formatDateTime(item.created_at)}</span>
                </div>
                {item.is_admin_override && (
                  <span className="mt-1 inline-block rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                    Admin Override
                  </span>
                )}
                {item.reason && <p className="mt-1 text-xs text-slate-600">{item.reason}</p>}
              </div>
            ))
          )}
        </div>
      </Modal>

      <Modal
        open={taskModal.open}
        onClose={() => setTaskModal({ open: false, mode: 'create', task: null })}
        title={taskModal.mode === 'create' ? 'Create Team Task' : 'Edit / Review Task'}
        size="lg"
      >
        <form onSubmit={handleSaveTask} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Task Title</label>
            <input
              required
              minLength={2}
              value={taskForm.title}
              onChange={(e) => setTaskForm((p) => ({ ...p, title: e.target.value }))}
              placeholder="e.g., Integrate OAuth callback tests"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
            <textarea
              rows={2}
              value={taskForm.description}
              onChange={(e) => setTaskForm((p) => ({ ...p, description: e.target.value }))}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Assignee</label>
              <select
                value={taskForm.assignee_id}
                onChange={(e) => setTaskForm((p) => ({ ...p, assignee_id: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
              >
                <option value="">Unassigned</option>
                {(selectedTeam?.members || []).map((m) => (
                  <option key={m.user.id} value={m.user.id}>{m.user.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Linked Event (optional)</label>
              <select
                value={taskForm.event_id}
                onChange={(e) => setTaskForm((p) => ({ ...p, event_id: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
              >
                <option value="">None</option>
                {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>{ev.title}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Priority</label>
              <select
                value={taskForm.priority}
                onChange={(e) => setTaskForm((p) => ({ ...p, priority: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
              >
                {Object.entries(PRIORITY_META).map(([k, v]) => (
                  <option key={k} value={k}>{v.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Complexity (1–5)</label>
              <select
                value={taskForm.complexity}
                onChange={(e) => setTaskForm((p) => ({ ...p, complexity: Number(e.target.value) }))}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
              >
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>{n} — {['Trivial', 'Light', 'Standard', 'Heavy', 'Deep'][n - 1]}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Deadline</label>
              <input
                type="datetime-local"
                value={taskForm.due_at}
                onChange={(e) => setTaskForm((p) => ({ ...p, due_at: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
              />
            </div>
          </div>
          {taskModal.mode === 'edit' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
                <select
                  value={taskForm.status}
                  onChange={(e) => setTaskForm((p) => ({ ...p, status: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  {Object.entries(TASK_STATUS_META).map(([k, v]) => (
                    <option key={k} value={k}>{v.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Review Notes</label>
                <input
                  value={taskForm.review_notes}
                  onChange={(e) => setTaskForm((p) => ({ ...p, review_notes: e.target.value }))}
                  placeholder="Feedback or approval note..."
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </div>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setTaskModal({ open: false, mode: 'create', task: null })} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 cursor-pointer">
              Cancel
            </button>
            <button type="submit" disabled={submitting} className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer">
              {submitting ? 'Saving...' : taskModal.mode === 'create' ? 'Create Task' : 'Save Changes'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={progressModal.open}
        onClose={() => setProgressModal({ open: false, task: null })}
        title="Update My Task Progress"
        subtitle="Submit as Under Review when done so your Team Leader can verify and mark Completed."
        size="sm"
      >
        <form onSubmit={handleSaveProgress} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
            <select
              value={progressForm.status}
              onChange={(e) => setProgressForm((p) => ({ ...p, status: e.target.value }))}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
            >
              <option value="TODO">To Do</option>
              <option value="IN_PROGRESS">In Progress</option>
              <option value="BLOCKED">Blocked</option>
              <option value="UNDER_REVIEW">Under Review (submit for approval)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Completion / Progress Notes</label>
            <textarea
              rows={3}
              value={progressForm.completion_notes}
              onChange={(e) => setProgressForm((p) => ({ ...p, completion_notes: e.target.value }))}
              placeholder="Share PR link, summary, or what's left..."
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setProgressModal({ open: false, task: null })} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 cursor-pointer">
              Cancel
            </button>
            <button type="submit" disabled={submitting} className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer">
              Save Progress
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={blockerModalOpen}
        onClose={() => setBlockerModalOpen(false)}
        title="Report a Blocker"
        subtitle="Explain what is blocking progress so the Team Leader can help resolve it."
      >
        <form onSubmit={handleReportBlocker} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Issue Title</label>
            <input
              required
              minLength={2}
              value={blockerForm.title}
              onChange={(e) => setBlockerForm((p) => ({ ...p, title: e.target.value }))}
              placeholder="e.g., Missing staging API credentials"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
            <textarea
              rows={3}
              value={blockerForm.description}
              onChange={(e) => setBlockerForm((p) => ({ ...p, description: e.target.value }))}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Related Task (optional)</label>
              <select
                value={blockerForm.task_id}
                onChange={(e) => setBlockerForm((p) => ({ ...p, task_id: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
              >
                <option value="">None</option>
                {tasks.map((t) => (
                  <option key={t.id} value={t.id}>{t.title}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Severity</label>
              <select
                value={blockerForm.severity}
                onChange={(e) => setBlockerForm((p) => ({ ...p, severity: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
              >
                {Object.entries(PRIORITY_META).map(([k, v]) => (
                  <option key={k} value={k}>{v.label}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setBlockerModalOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 cursor-pointer">
              Cancel
            </button>
            <button type="submit" disabled={submitting} className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer">
              Report Blocker
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={resolveBlockerModal.open}
        onClose={() => setResolveBlockerModal({ open: false, blocker: null })}
        title="Review Blocker"
        size="sm"
      >
        <form onSubmit={handleResolveBlocker} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
            <select
              value={resolveForm.status}
              onChange={(e) => setResolveForm((p) => ({ ...p, status: e.target.value }))}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
            >
              <option value="OPEN">Open</option>
              <option value="IN_REVIEW">In Review</option>
              <option value="RESOLVED">Resolved</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Resolution Notes</label>
            <textarea
              rows={3}
              value={resolveForm.resolution_notes}
              onChange={(e) => setResolveForm((p) => ({ ...p, resolution_notes: e.target.value }))}
              placeholder="Describe how it was unblocked..."
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setResolveBlockerModal({ open: false, blocker: null })} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 cursor-pointer">
              Cancel
            </button>
            <button type="submit" disabled={submitting} className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer">
              Save
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={announcementModalOpen}
        onClose={() => setAnnouncementModalOpen(false)}
        title="Publish Team Announcement"
        subtitle="All team members will receive a reminder notification."
      >
        <form onSubmit={handlePublishAnnouncement} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Title</label>
            <input
              required
              minLength={2}
              value={announcementForm.title}
              onChange={(e) => setAnnouncementForm((p) => ({ ...p, title: e.target.value }))}
              placeholder="e.g., Code freeze at 10 PM tonight"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Message</label>
            <textarea
              required
              minLength={2}
              rows={4}
              value={announcementForm.content}
              onChange={(e) => setAnnouncementForm((p) => ({ ...p, content: e.target.value }))}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
            />
          </div>
          <div className="flex flex-wrap gap-4 text-xs font-medium text-slate-700">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={announcementForm.is_urgent}
                onChange={(e) => setAnnouncementForm((p) => ({ ...p, is_urgent: e.target.checked }))}
              />
              Mark as Urgent
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={announcementForm.pinned}
                onChange={(e) => setAnnouncementForm((p) => ({ ...p, pinned: e.target.checked }))}
              />
              Pin to top
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAnnouncementModalOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 cursor-pointer">
              Cancel
            </button>
            <button type="submit" disabled={submitting} className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer">
              Publish
            </button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
