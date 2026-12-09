import { BrowserRouter, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { AuthProvider, useAuth } from './auth'
import { ConfirmProvider } from './components/Confirm'
import { configured } from './lib/supabase'
import Login from './pages/Login'
import Setup from './pages/Setup'
import ChooseUsername from './pages/ChooseUsername'
import Dashboard from './pages/Dashboard'
import Plan from './pages/Plan'
import Jars from './pages/Jars'
import Goals from './pages/Goals'
import Review from './pages/Review'
import SearchAll from './pages/SearchAll'
import Settings from './pages/Settings'
import ResetPassword from './pages/ResetPassword'

function TempCrash(): never { throw new Error('Sentry test crash (temporary)') }
import LoadError from './components/LoadError'
import Icon from './components/Icon'
import UserMenu from './components/UserMenu'
import ErrorBoundary from './components/ErrorBoundary'
import { ScreenFallback } from './components/ErrorFallback'
import { screenName } from './lib/errorScrub'
import { badgeText, useBadges } from './lib/badges'
import { useTrackScreens } from './lib/usage'

function Shell() {
  const { session, member, loading, recovering, loadError, refresh } = useAuth()
  if (!configured) return <main className="card narrow"><h1>Setup needed</h1><p>Copy <code>.env.example</code> to <code>.env</code> and add your Supabase URL and anon key.</p></main>
  if (loading) return <p className="muted center">Loading…</p>
  if (session && recovering) return <ResetPassword /> // followed a reset-password email: choose a new password first
  if (!session) return <Login />
  if (!member && loadError) return <main className="narrow"><LoadError what="your family" onRetry={() => void refresh()} /></main>
  if (!member) return <Setup />
  if (member.username === null) return <ChooseUsername /> // undefined = migration 003 not applied yet
  return <Frame />
}

const Badge = ({ n, what }: { n: number; what: string }) =>
  n > 0 ? <><span className="badge-dot" aria-hidden>{badgeText(n)}</span><span className="sr-only"> ({n} {what})</span></> : null

/** The signed-in screen: header, page and tab bar. Its own component so the badge counts load once a person is signed in. */
function Frame() {
  const { member, family } = useAuth()
  const badges = useBadges()
  useTrackScreens(member?.user_id)
  const { pathname } = useLocation()
  if (!member) return null
  return (
    <>
      <header className="topbar">
        <UserMenu />
        {family && <span className="muted small header-family">{family.name}</span>}
        <NavLink to="/search" className="header-search" aria-label="Search all months" title="Search all months"><Icon name="search" /></NavLink>
        {/* On a phone this bar is fixed to the bottom; from 900 px it becomes the top navigation, in words only. */}
        <nav className="tabs" aria-label="Main">
          <NavLink to="/" end><span className="tabicon"><Icon name="home" /></span>Home</NavLink>
          <NavLink to="/jars"><span className="tabicon"><Icon name="jar" /><Badge n={badges.jars} what={member.role === 'parent' ? 'waiting' : 'new answers'} /></span>Jars</NavLink>
          <NavLink to="/goals"><span className="tabicon"><Icon name="goal" /></span>Goals</NavLink>
          {member.role === 'parent' && <NavLink to="/review"><span className="tabicon"><Icon name="review" /></span>Review</NavLink>}
          {member.role === 'parent' && <NavLink to="/plan"><span className="tabicon"><Icon name="plan" /><Badge n={badges.plan} what="bills due" /></span>Plan</NavLink>}
        </nav>
      </header>
      <main>
        <ErrorBoundary screen={() => screenName(window.location.pathname)} resetKey={pathname} fallback={p => <ScreenFallback {...p} />}>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/jars" element={<Jars />} />
          <Route path="/goals" element={<Goals />} />
          <Route path="/__crash" element={<TempCrash />} />
          <Route path="/search" element={<SearchAll />} />
          <Route path="/review" element={<Review />} />
          <Route path="/settings" element={<Settings />} />
          {member.role === 'parent' && <Route path="/plan" element={<Plan />} />}
          <Route path="/budgets" element={<Navigate to="/plan" replace />} />
        </Routes>
        </ErrorBoundary>
      </main>
    </>
  )
}


export default function App() {
  return <BrowserRouter><AuthProvider><ConfirmProvider><Shell /></ConfirmProvider></AuthProvider></BrowserRouter>
}
