import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './lib/auth'
import { ThemeProvider } from './lib/theme'
import { PwaProvider } from './lib/pwa'
import { ToastProvider } from './components/Toast'
import PwaManager from './components/PwaManager'
import Layout from './components/Layout'
import AuthPage from './pages/AuthPage'
import OAuthCallbackPage from './pages/OAuthCallbackPage'
import OverviewPage from './pages/OverviewPage'
import FeedPage from './pages/FeedPage'
import EventsPage from './pages/EventsPage'
import EventDetailPage from './pages/EventDetailPage'
import RemindersPage from './pages/RemindersPage'
import PraisePage from './pages/PraisePage'
import TeamPage from './pages/TeamPage'
import ProfilePage from './pages/ProfilePage'
import MeetingsPage from './pages/MeetingsPage'
import LeadershipPage from './pages/LeadershipPage'
import GamesPage from './pages/GamesPage'
import GamePlayPage from './pages/GamePlayPage'
import GamesLeaderboardPage from './pages/GamesLeaderboardPage'
import GamesRecentPage from './pages/GamesRecentPage'
import { PrivacyPolicyPage, TermsPage } from './pages/LegalPages'

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth()
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F6F7FB]">
        <div className="flex flex-col items-center gap-3">
          <div className="h-9 w-9 rounded-full border-3 border-indigo-200 border-t-indigo-600 animate-spin" />
          <span className="text-sm font-medium text-slate-500">Loading HackPulse...</span>
        </div>
      </div>
    )
  }
  if (!user) return <Navigate to="/auth" replace />
  return children
}

function PublicOnly({ children }) {
  const { user, loading } = useAuth()
  if (loading) return null
  if (user) return <Navigate to="/" replace />
  return children
}

export default function App() {
  return (
    <ThemeProvider>
      <PwaProvider>
        <ToastProvider>
          <AuthProvider>
            <BrowserRouter>
              <PwaManager />
              <Routes>
              <Route
                path="/auth"
                element={
                  <PublicOnly>
                    <AuthPage />
                  </PublicOnly>
                }
              />
              <Route path="/auth/callback" element={<OAuthCallbackPage />} />
              <Route path="/privacy" element={<PrivacyPolicyPage />} />
              <Route path="/terms" element={<TermsPage />} />
              <Route
                element={
                  <ProtectedRoute>
                    <Layout />
                  </ProtectedRoute>
                }
              >
                <Route path="/" element={<OverviewPage />} />
                <Route path="/feed" element={<FeedPage />} />
                <Route path="/events" element={<EventsPage />} />
                <Route path="/events/:id" element={<EventDetailPage />} />
                <Route path="/reminders" element={<RemindersPage />} />
                <Route path="/meetings" element={<MeetingsPage />} />
                <Route path="/praise" element={<PraisePage />} />
                <Route path="/games" element={<GamesPage />} />
                <Route path="/games/leaderboard" element={<GamesLeaderboardPage />} />
                <Route path="/games/recent" element={<GamesRecentPage />} />
                <Route path="/games/:gameKey" element={<GamePlayPage />} />
                <Route path="/leadership" element={<LeadershipPage />} />
                <Route path="/team" element={<TeamPage />} />
                <Route path="/profile" element={<ProfilePage />} />
              </Route>
              <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </BrowserRouter>
          </AuthProvider>
        </ToastProvider>
      </PwaProvider>
    </ThemeProvider>
  )
}
