const TOKEN_KEY = 'hackpulse_token'
const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '')

export function getStoredToken() {
  return localStorage.getItem(TOKEN_KEY)
}

export function setStoredToken(token) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token)
  } else {
    localStorage.removeItem(TOKEN_KEY)
  }
}

export async function apiRequest(path, { method = 'GET', body, token } = {}) {
  const headers = { 'Content-Type': 'application/json' }
  const authToken = token ?? getStoredToken()
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`
  }

  const url = path.startsWith('http') ? path : `${API_BASE}${path}`
  const res = await fetch(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })

  if (res.status === 204) return null

  let data = null
  const text = await res.text()
  if (text) {
    try {
      data = JSON.parse(text)
    } catch {
      data = { detail: text }
    }
  }

  if (!res.ok) {
    const err = new Error(data?.detail || `Request failed (${res.status})`)
    err.status = res.status
    err.data = data
    throw err
  }
  return data
}

export const apiBaseUrl = API_BASE

export function resolveAssetUrl(url = '') {
  const s = String(url || '').trim()
  if (!s) return ''
  if (s.startsWith('/api/')) return `${API_BASE}${s}`
  return s
}

export const api = {
  health: () => apiRequest('/api/health'),
  oauthProviders: () => apiRequest('/api/auth/oauth/providers'),
  oauthLoginUrl: (provider, inviteCode) => {
    const qs = new URLSearchParams({ frontend_url: window.location.origin })
    if (inviteCode) qs.set('invite_code', inviteCode)
    return `${API_BASE}/api/auth/oauth/${provider}/login?${qs.toString()}`
  },
  oauthLinkUrl: (provider) => {
    const qs = new URLSearchParams({ frontend_url: window.location.origin })
    return apiRequest(`/api/auth/oauth/${provider}/link-url?${qs.toString()}`, { method: 'POST' })
  },
  disconnectOAuth: (provider) =>
    apiRequest(`/api/auth/oauth/${provider}`, { method: 'DELETE' }),
  login: (email, password) =>
    apiRequest('/api/auth/login', { method: 'POST', body: { email, password } }),
  register: (payload) =>
    apiRequest('/api/auth/register', { method: 'POST', body: payload }),
  me: () => apiRequest('/api/auth/me'),
  updateMe: (payload) =>
    apiRequest('/api/auth/me', { method: 'PATCH', body: payload }),
  uploadAvatar: (data) =>
    apiRequest('/api/auth/me/avatar', { method: 'POST', body: { data } }),
  deleteAvatar: () =>
    apiRequest('/api/auth/me/avatar', { method: 'DELETE' }),
  logoutAll: () =>
    apiRequest('/api/auth/logout-all', { method: 'POST' }),
  users: () => apiRequest('/api/users'),
  deleteUser: (userId) =>
    apiRequest(`/api/users/${userId}`, { method: 'DELETE' }),

  overview: () => apiRequest('/api/dashboard/overview'),
  leaderboard: () => apiRequest('/api/leaderboard'),
  digest: (eventId) =>
    apiRequest(eventId ? `/api/digest?event_id=${eventId}` : '/api/digest'),

  events: (params = {}) => {
    const qs = new URLSearchParams()
    if (params.event_type) qs.set('event_type', params.event_type)
    if (params.status) qs.set('status', params.status)
    if (params.search) qs.set('search', params.search)
    const str = qs.toString()
    return apiRequest(`/api/events${str ? `?${str}` : ''}`)
  },
  event: (id) => apiRequest(`/api/events/${id}`),
  createEvent: (payload) =>
    apiRequest('/api/events', { method: 'POST', body: payload }),
  extractEventFromUrl: (url) =>
    apiRequest('/api/events/extract-from-url', { method: 'POST', body: { url } }),
  updateEvent: (id, payload) =>
    apiRequest(`/api/events/${id}`, { method: 'PATCH', body: payload }),
  deleteEvent: (id) =>
    apiRequest(`/api/events/${id}`, { method: 'DELETE' }),
  addMember: (eventId, payload) =>
    apiRequest(`/api/events/${eventId}/members`, { method: 'POST', body: payload }),
  removeMember: (eventId, userId) =>
    apiRequest(`/api/events/${eventId}/members/${userId}`, { method: 'DELETE' }),

  deliverables: (params = {}) => {
    const qs = new URLSearchParams()
    if (params.event_id) qs.set('event_id', String(params.event_id))
    if (params.status) qs.set('status', params.status)
    if (params.category) qs.set('category', params.category)
    if (params.owner_id) qs.set('owner_id', String(params.owner_id))
    const str = qs.toString()
    return apiRequest(`/api/deliverables${str ? `?${str}` : ''}`)
  },
  createDeliverable: (eventId, payload) =>
    apiRequest(`/api/events/${eventId}/deliverables`, { method: 'POST', body: payload }),
  updateDeliverable: (id, payload) =>
    apiRequest(`/api/deliverables/${id}`, { method: 'PATCH', body: payload }),
  deleteDeliverable: (id) =>
    apiRequest(`/api/deliverables/${id}`, { method: 'DELETE' }),

  updates: (params = {}) => {
    const qs = new URLSearchParams()
    if (params.event_id) qs.set('event_id', String(params.event_id))
    if (params.category) qs.set('category', params.category)
    if (params.status_tag) qs.set('status_tag', params.status_tag)
    if (params.search) qs.set('search', params.search)
    if (params.limit) qs.set('limit', String(params.limit))
    const str = qs.toString()
    return apiRequest(`/api/updates${str ? `?${str}` : ''}`)
  },
  createUpdate: (payload) =>
    apiRequest('/api/updates', { method: 'POST', body: payload }),
  patchUpdate: (id, payload) =>
    apiRequest(`/api/updates/${id}`, { method: 'PATCH', body: payload }),
  deleteUpdate: (id) =>
    apiRequest(`/api/updates/${id}`, { method: 'DELETE' }),
  toggleReaction: (id, emoji) =>
    apiRequest(`/api/updates/${id}/reactions`, { method: 'POST', body: { emoji } }),
  addComment: (id, content) =>
    apiRequest(`/api/updates/${id}/comments`, { method: 'POST', body: { content } }),

  praises: (params = {}) => {
    const qs = new URLSearchParams()
    if (params.event_id) qs.set('event_id', String(params.event_id))
    if (params.to_user_id) qs.set('to_user_id', String(params.to_user_id))
    const str = qs.toString()
    return apiRequest(`/api/praises${str ? `?${str}` : ''}`)
  },
  createPraise: (payload) =>
    apiRequest('/api/praises', { method: 'POST', body: payload }),

  reminders: (params = {}) => {
    const qs = new URLSearchParams()
    if (params.event_id) qs.set('event_id', String(params.event_id))
    if (params.status) qs.set('status', params.status)
    if (params.only_mine) qs.set('only_mine', 'true')
    if (params.sent_by_me) qs.set('sent_by_me', 'true')
    if (params.assignee_id) qs.set('assignee_id', String(params.assignee_id))
    const str = qs.toString()
    return apiRequest(`/api/reminders${str ? `?${str}` : ''}`)
  },
  createReminder: (payload) =>
    apiRequest('/api/reminders', { method: 'POST', body: payload }).then((res) => {
      window.dispatchEvent(new Event('hackpulse:reminders-changed'))
      return res
    }),
  updateReminder: (id, payload) =>
    apiRequest(`/api/reminders/${id}`, { method: 'PATCH', body: payload }).then((res) => {
      window.dispatchEvent(new Event('hackpulse:reminders-changed'))
      return res
    }),
  deleteReminder: (id) =>
    apiRequest(`/api/reminders/${id}`, { method: 'DELETE' }).then((res) => {
      window.dispatchEvent(new Event('hackpulse:reminders-changed'))
      return res
    }),
  generateSmartReminders: () =>
    apiRequest('/api/reminders/generate-smart', { method: 'POST' }).then((res) => {
      window.dispatchEvent(new Event('hackpulse:reminders-changed'))
      return res
    }),

  invites: (eventId) =>
    apiRequest(eventId ? `/api/invites?event_id=${eventId}` : '/api/invites'),
  createInvite: (payload) =>
    apiRequest('/api/invites', { method: 'POST', body: payload }),
  deleteInvite: (id) =>
    apiRequest(`/api/invites/${id}`, { method: 'DELETE' }),
  previewInvite: (code) =>
    apiRequest(`/api/invites/preview/${encodeURIComponent(code)}`),

  githubSync: (eventId) =>
    apiRequest(`/api/events/${eventId}/github`),
  importGitHubCommit: (eventId, payload) =>
    apiRequest(`/api/events/${eventId}/github/import-commit`, { method: 'POST', body: payload }),

  assistantStatus: () => apiRequest('/api/assistant/status'),
  assistantChat: (payload) =>
    apiRequest('/api/assistant/chat', { method: 'POST', body: payload }),

  googleCalendarLinkUrl: () => {
    const qs = new URLSearchParams({ frontend_url: window.location.origin })
    return apiRequest(`/api/auth/oauth/google/calendar-link-url?${qs.toString()}`, { method: 'POST' })
  },
  meetingsMeta: () => apiRequest('/api/meetings/meta'),
  meetings: (eventId) =>
    apiRequest(eventId ? `/api/meetings?event_id=${eventId}` : '/api/meetings'),
  createMeeting: (payload) =>
    apiRequest('/api/meetings', { method: 'POST', body: payload }).then((res) => {
      window.dispatchEvent(new Event('hackpulse:reminders-changed'))
      return res
    }),
  updateMeeting: (id, payload) =>
    apiRequest(`/api/meetings/${id}`, { method: 'PATCH', body: payload }),
  deleteMeeting: (id) =>
    apiRequest(`/api/meetings/${id}`, { method: 'DELETE' }),
  sendMeetingReminder: (id) =>
    apiRequest(`/api/meetings/${id}/send-reminder`, { method: 'POST' }),

  // Team Leadership System
  teams: () => apiRequest('/api/teams'),
  team: (id) => apiRequest(`/api/teams/${id}`),
  createTeam: (payload) => apiRequest('/api/teams', { method: 'POST', body: payload }),
  updateTeam: (id, payload) => apiRequest(`/api/teams/${id}`, { method: 'PATCH', body: payload }),
  deleteTeam: (id) => apiRequest(`/api/teams/${id}`, { method: 'DELETE' }),
  addTeamMember: (teamId, userId) =>
    apiRequest(`/api/teams/${teamId}/members`, { method: 'POST', body: { user_id: userId } }),
  removeTeamMember: (teamId, userId) =>
    apiRequest(`/api/teams/${teamId}/members/${userId}`, { method: 'DELETE' }),
  transferLeadership: (teamId, payload) =>
    apiRequest(`/api/teams/${teamId}/transfer-leadership`, { method: 'POST', body: payload }),
  leadershipHistory: (teamId) => apiRequest(`/api/teams/${teamId}/leadership-history`),
  leaderDashboard: (teamId) => apiRequest(`/api/teams/${teamId}/leader-dashboard`),

  teamTasks: (teamId, params = {}) => {
    const qs = new URLSearchParams()
    if (params.status) qs.set('status', params.status)
    if (params.priority) qs.set('priority', params.priority)
    if (params.assignee_id) qs.set('assignee_id', String(params.assignee_id))
    const str = qs.toString()
    return apiRequest(`/api/teams/${teamId}/tasks${str ? `?${str}` : ''}`)
  },
  createTeamTask: (teamId, payload) =>
    apiRequest(`/api/teams/${teamId}/tasks`, { method: 'POST', body: payload }),
  updateTeamTask: (taskId, payload) =>
    apiRequest(`/api/team-tasks/${taskId}`, { method: 'PATCH', body: payload }),
  updateTaskProgress: (taskId, payload) =>
    apiRequest(`/api/team-tasks/${taskId}/progress`, { method: 'PATCH', body: payload }),
  deleteTeamTask: (taskId) =>
    apiRequest(`/api/team-tasks/${taskId}`, { method: 'DELETE' }),

  teamBlockers: (teamId, status) =>
    apiRequest(status ? `/api/teams/${teamId}/blockers?status=${status}` : `/api/teams/${teamId}/blockers`),
  reportBlocker: (teamId, payload) =>
    apiRequest(`/api/teams/${teamId}/blockers`, { method: 'POST', body: payload }),
  updateBlocker: (blockerId, payload) =>
    apiRequest(`/api/blockers/${blockerId}`, { method: 'PATCH', body: payload }),
  commentBlocker: (blockerId, content) =>
    apiRequest(`/api/blockers/${blockerId}/comments`, { method: 'POST', body: { content } }),

  teamAnnouncements: (teamId) => apiRequest(`/api/teams/${teamId}/announcements`),
  publishAnnouncement: (teamId, payload) =>
    apiRequest(`/api/teams/${teamId}/announcements`, { method: 'POST', body: payload }),
  markAnnouncementRead: (announcementId) =>
    apiRequest(`/api/announcements/${announcementId}/read`, { method: 'POST' }),
  deleteAnnouncement: (announcementId) =>
    apiRequest(`/api/announcements/${announcementId}`, { method: 'DELETE' }),

  leadershipAnalytics: (teamId) => apiRequest(`/api/teams/${teamId}/analytics`),
  adminPlatformAnalytics: () => apiRequest('/api/leadership/admin/analytics'),

  // Team Break Mini-Games
  gamesLeaderboard: () => apiRequest('/api/games/leaderboard'),
  submitGameScore: (payload) =>
    apiRequest('/api/games/scores', { method: 'POST', body: payload }),
}
