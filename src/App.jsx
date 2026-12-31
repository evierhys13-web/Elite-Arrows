import { Suspense, lazy, useEffect, useState } from 'react'
import { BrowserRouter, Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import { useAuth } from './context/AuthContextInternal'
import { ThemeProvider, useTheme } from './context/ThemeContext'
import { ToastProvider } from './context/ToastContext'
import { BackgroundProvider } from './context/BackgroundContext'
import { SponsorshipProvider } from './context/SponsorshipContext'
import Sidebar from './components/Sidebar'
import BottomNav from './components/BottomNav'
import InstallPrompt from './components/InstallPrompt'
import DataRefreshToast from './components/DataRefreshToast'
import BackgroundDecor from './components/BackgroundDecor'
import NotificationPermissionPrompt from './components/NotificationPermissionPrompt'
import CookieConsentBanner from './components/CookieConsentBanner'
import { logPageView } from './utils/analytics'
import OnboardingTour, { useOnboarding } from './components/OnboardingTour'
import WhatsNewPopup, { useWhatsNew } from './components/WhatsNewPopup'
import SurveyPopup from './components/SurveyPopup'
import PullToRefresh from './components/PullToRefresh'
import ErrorBoundary from './components/ErrorBoundary'
import { Skeleton } from './components/Skeleton'
import { Capacitor } from '@capacitor/core'
import { ADMIN_EMAILS } from './config'
import { useToast } from './context/ToastContext'
import { doc, setDoc, db } from './firebase'

const Auth = lazy(() => import('./pages/Auth'))
const Welcome = lazy(() => import('./pages/Welcome'))
const Home = lazy(() => import('./pages/Home'))
const Subscription = lazy(() => import('./pages/Subscription'))
const Table = lazy(() => import('./pages/Table'))
const Results = lazy(() => import('./pages/Results'))
const MatchLog = lazy(() => import('./pages/MatchLog'))
const Players = lazy(() => import('./pages/Players'))
const SubmitResult = lazy(() => import('./pages/SubmitResult'))
const Chat = lazy(() => import('./pages/Chat'))
const Profile = lazy(() => import('./pages/Profile'))
const Settings = lazy(() => import('./pages/Settings'))
const Admin = lazy(() => import('./pages/Admin'))
const Contact = lazy(() => import('./pages/Contact'))
const Support = lazy(() => import('./pages/Support'))
const Tournaments = lazy(() => import('./pages/Tournaments'))
const Cups = lazy(() => import('./pages/Cups'))
const Community = lazy(() => import('./pages/Community'))
const CupBracket = lazy(() => import('./pages/CupBrackets'))
const Leaderboards = lazy(() => import('./pages/Leaderboards'))
const Rewards = lazy(() => import('./pages/Rewards'))
const CupFixtures = lazy(() => import('./pages/CupFixtures'))
const Guide = lazy(() => import('./pages/Guide'))
const Rules = lazy(() => import('./pages/Rules'))
const Conduct = lazy(() => import('./pages/Conduct'))
const PrivacyPolicy = lazy(() => import('./pages/PrivacyPolicy'))
const DeleteAccount = lazy(() => import('./pages/DeleteAccount'))
const Donations = lazy(() => import('./pages/Donations'))
const Install = lazy(() => import('./pages/Install'))
const Statistics = lazy(() => import('./pages/Statistics'))
const SeedData = lazy(() => import('./pages/SeedData'))
const SeasonManagement = lazy(() => import('./pages/SeasonManagement'))
const Notifications = lazy(() => import('./pages/Notifications'))
const Challenges = lazy(() => import('./pages/Challenges'))
const Giveaways = lazy(() => import('./pages/Giveaways'))
const LiveMatch = lazy(() => import('./pages/LiveMatch'))
const OpenLeague = lazy(() => import('./pages/OpenLeague'))
const DoublesLeague = lazy(() => import('./pages/DoublesLeague'))
const PlayerCareer = lazy(() => import('./pages/PlayerCareer'))
const JDCChallenge = lazy(() => import('./pages/JDCChallenge'))
const PlayOnline = lazy(() => import('./pages/PlayOnline'))
const HallOfFame = lazy(() => import('./pages/HallOfFame'))
const News = lazy(() => import('./pages/News'))
const Suggestions = lazy(() => import('./pages/Suggestions'))
const LeaguePage = lazy(() => import('./pages/LeaguePage'))
const PlayerOfMonth = lazy(() => import('./pages/PlayerOfMonth'))

const SPLASH_STATUS = {
  account: 'Signing you in',
  roster: 'Loading player roster',
  results: 'Loading match results',
  seasons: 'Loading season data',
  fixtures: 'Loading fixtures',
  settings: 'Loading league settings',
  news: 'Loading league news',
  cups: 'Loading cup data'
}

function EliteArrowsLogo() {
  return (
    <div className="splash-logo" aria-hidden="true">
      <span className="splash-logo-glow" />
      <span className="splash-logo-frame">
        <img className="splash-logo-img" src="/elite arrows.jpg" alt="" />
      </span>
    </div>
  )
}

function LoadingScreen({ progress, label = 'Loading league data', showRefresh = false, testID }) {
  const isDeterminate = typeof progress === 'number'
  const value = Math.max(0, Math.min(100, isDeterminate ? progress : 0))

  return (
    <div
      className="splash-screen"
      data-testid={testID}
      role="status"
      aria-live="polite"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '32px 24px calc(32px + var(--safe-bottom))',
        overflow: 'hidden',
        background: 'radial-gradient(circle at 50% 32%, rgba(239, 68, 68, 0.25), transparent 58%), radial-gradient(circle at 82% 82%, rgba(16, 185, 129, 0.22), transparent 52%), linear-gradient(135deg, #090d16 0%, #0f172a 50%, #061a14 100%)'
      }}
    >
      {/* Full-Screen Falling Snowflakes */}
      <div style={{ position: 'fixed', inset: 0, pointerEvents: 'none', overflow: 'hidden', zIndex: 999 }}>
        {['❄', '❅', '❆', '❄', '❅', '❆', '❄', '❅', '❄', '❅', '❆', '❄', '❅', '❆', '❄', '❅'].map((flake, i) => (
          <div key={i} style={{
            position: 'absolute',
            top: '-20px',
            left: `${(i * 6.25) + 2}%`,
            color: 'rgba(255,255,255,0.9)',
            fontSize: `${Math.random() * 16 + 10}px`,
            animation: `fullScreenSnowFall ${Math.random() * 3 + 4}s linear infinite`,
            animationDelay: `${Math.random() * 3}s`
          }}>
            {flake}
          </div>
        ))}
      </div>

      {/* Full-Viewport Glowing Christmas String Lights Frame */}
      <div style={{ position: 'fixed', top: 0, left: 0, right: 0, display: 'flex', justifyContent: 'space-around', background: 'rgba(5, 10, 8, 0.85)', padding: '8px 12px', borderBottom: '1px solid rgba(255,255,255,0.15)', zIndex: 1000, overflow: 'hidden' }}>
        {['#ef4444', '#10b981', '#38bdf8', '#fbbf24', '#ec4899', '#ef4444', '#10b981', '#38bdf8', '#fbbf24', '#ec4899', '#ef4444', '#10b981', '#38bdf8', '#fbbf24', '#ec4899', '#ef4444', '#10b981', '#38bdf8'].map((color, idx) => (
          <div key={idx} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <div style={{ width: '2px', height: '4px', background: 'rgba(255,255,255,0.4)' }} />
            <div style={{
              width: '10px',
              height: '14px',
              borderRadius: '50% 50% 45% 45%',
              backgroundColor: color,
              boxShadow: `0 0 8px ${color}, 0 0 16px ${color}`,
              animation: `twinkleBulb 1.2s ease-in-out infinite`,
              animationDelay: `${idx * 0.1}s`
            }} />
          </div>
        ))}
      </div>

      <style>{`
        @keyframes fullScreenSnowFall {
          0% { transform: translateY(-10px) translateX(0); opacity: 0; }
          50% { opacity: 0.95; }
          100% { transform: translateY(105vh) translateX(40px); opacity: 0.2; }
        }
        @keyframes twinkleBulb {
          0%, 100% { opacity: 0.35; transform: scale(0.9); box-shadow: 0 0 3px currentColor; }
          50% { opacity: 1; transform: scale(1.15); box-shadow: 0 0 12px currentColor, 0 0 24px currentColor; }
        }
      `}</style>

      <div className="splash-grid" />
      <div className="splash-inner" style={{ position: 'relative', zIndex: 11, border: '2px solid rgba(239, 68, 68, 0.4)', boxShadow: '0 0 50px rgba(239, 68, 68, 0.25), 0 0 80px rgba(16, 185, 129, 0.2)', background: 'rgba(10, 20, 15, 0.85)', padding: '32px', borderRadius: '24px', backdropFilter: 'blur(16px)' }}>
        <div style={{ fontSize: '1.4rem', marginBottom: '6px', textAlign: 'center' }}>🎄🎁</div>
        <EliteArrowsLogo />
        <div className="splash-brand">
          <h1 className="splash-title">Elite Arrows</h1>
          <p className="splash-subtitle" style={{ color: '#f87171', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '1px' }}>🎄 Festive Season Incoming 🎁</p>
        </div>
        <div
          className="splash-track"
          role="progressbar"
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={isDeterminate ? value : undefined}
          style={{ background: 'rgba(0,0,0,0.5)', border: '1px solid rgba(255,255,255,0.15)' }}
        >
          <div
            className={`splash-fill${isDeterminate ? '' : ' splash-fill-indeterminate'}`}
            style={isDeterminate ? { width: `${value}%`, background: 'linear-gradient(90deg, #ef4444, #10b981, #fbbf24)' } : { background: 'linear-gradient(90deg, #ef4444, #10b981, #fbbf24)' }}
          />
        </div>
        <div className="splash-meta">
          <span style={{ color: '#cbd5e1' }}>{label}</span>
          {isDeterminate && <span className="splash-pct">{value}%</span>}
        </div>
        {showRefresh && (
          <div className="splash-help animate-fade-in">
            <span>Still loading?</span>
            <button className="splash-help-btn" onClick={() => window.location.reload()}>
              Reload
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

function PageLoader({ label = 'Loading league data' }) {
  const [showRefresh, setShowRefresh] = useState(false)

  useEffect(() => {
    const timer = setTimeout(() => {
      setShowRefresh(true)
    }, 8000)
    return () => clearTimeout(timer)
  }, [])

  return <LoadingScreen label={label} showRefresh={showRefresh} />
}

// Shown once on a cold page load so the realtime listeners have a moment to
// hydrate fresh data before content paints (avoids flashing stale cache).
// It never blocks longer than MAX_SPLASH_MS, so a slow/offline network can't
// trap the user on the loading screen.
const MIN_SPLASH_MS = 450
const SHOW_HELP_MS = 5000
const MAX_SPLASH_MS = 9000
// Hold the finished splash briefly so the bar can visibly run to 100% before
// the app paints. 650ms covers the bar's 380ms width transition and leaves
// ~270ms with the bar sitting full.
const COMPLETE_HOLD_MS = 650

function StartupSplash({ children }) {
  const {
    user,
    loading,
    isAuthenticated,
    newsLoaded,
    usersLoaded,
    resultsLoaded,
    fixturesLoaded,
    seasonsLoaded,
    cupsLoaded,
    adminDataLoaded
  } = useAuth()
  const [completed, setCompleted] = useState(() => sessionStorage.getItem('eliteArrowsSplashDone') === 'true')

  useEffect(() => {
    if (completed) return
    const timer = setTimeout(() => {
      setCompleted(true)
      sessionStorage.setItem('eliteArrowsSplashDone', 'true')
    }, 2000)
    return () => clearTimeout(timer)
  }, [completed])

  const checks = [
    { id: 'account', ready: !loading },
    { id: 'roster', ready: usersLoaded },
    { id: 'results', ready: resultsLoaded },
    { id: 'seasons', ready: seasonsLoaded },
    { id: 'fixtures', ready: fixturesLoaded },
    { id: 'settings', ready: adminDataLoaded },
    { id: 'news', ready: newsLoaded },
    { id: 'cups', ready: cupsLoaded }
  ]

  const required = isAuthenticated
    ? ['account', 'roster', 'results', 'seasons', 'fixtures', 'settings', 'news', 'cups']
    : ['account', 'news']
  const activeChecks = checks.filter(c => required.includes(c.id))
  const resolved = activeChecks.filter(c => c.ready).length
  const progress = Math.round((resolved / activeChecks.length) * 100)
  const pending = activeChecks.find(c => !c.ready)
  const statusLabel = pending ? SPLASH_STATUS[pending.id] : 'Finalising the lineup'
  const ready = resolved === activeChecks.length

  useEffect(() => {
    if (ready && !completed) {
      const timer = setTimeout(() => {
        setCompleted(true)
        sessionStorage.setItem('eliteArrowsSplashDone', 'true')
      }, 250)
      return () => clearTimeout(timer)
    }
  }, [ready, completed])

  if (completed || sessionStorage.getItem('eliteArrowsSplashDone') === 'true') return children

  return (
    <LoadingScreen
      testID="startup-splash"
      progress={ready ? 100 : progress}
      label={ready ? 'Ready' : statusLabel}
    />
  )
}

function isOnboardingPending(user) {
  const isEmailAdmin = user?.email && ADMIN_EMAILS.includes(user.email.toLowerCase())
  const isAdmin = isEmailAdmin || user?.isAdmin === true || user?.isTournamentAdmin === true || user?.isCupAdmin === true
  if (isAdmin) return false
  return user?.onboardingComplete === false
}

function ProtectedRoute({ children }) {
  const { isAuthenticated, loading, user } = useAuth()
  const location = useLocation()

  if (loading) {
    return <PageLoader />
  }

  if (!isAuthenticated) {
    if (location.pathname !== '/auth' && location.pathname !== '/' && location.pathname !== '/home') {
      sessionStorage.setItem('eliteArrowsRedirect', location.pathname + location.search)
    }
    return <Navigate to="/auth" replace />
  }

  const needsOnboarding = user?.isGuest ? false : isOnboardingPending(user)
  const isOnWelcome = location.pathname === '/welcome'

  if (needsOnboarding && !isOnWelcome) {
    return <Navigate to="/welcome" replace />
  }

  if (!needsOnboarding && isOnWelcome) {
    return <Navigate to="/home" replace />
  }

  return children
}

function MemberOnlyRoute({ children }) {
  return children
}

function SubscribedRoute({ children }) {
  const { user, isAuthenticated, loading } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  if (loading) {
    return <PageLoader />
  }

  if (!isAuthenticated) {
    if (location.pathname !== '/auth' && location.pathname !== '/' && location.pathname !== '/home') {
      sessionStorage.setItem('eliteArrowsRedirect', location.pathname + location.search)
    }
    return <Navigate to="/auth" replace />
  }

  if (user?.isGuest) {
    return children
  }

  if (isOnboardingPending(user) && location.pathname !== '/welcome') {
    return <Navigate to="/welcome" replace />
  }

  const isFreeTier = !user?.division || user?.division === 'Unassigned'
  const isEmailAdmin = ADMIN_EMAILS.includes(user?.email?.toLowerCase())
  const isDbAdmin = user?.isAdmin === true
  const isAdmin = isEmailAdmin || isDbAdmin
  const isSubscribed = user?.isSubscribed === true

  if (!isAdmin && !isSubscribed && isFreeTier) {
    return (
      <div
        style={{
          padding: '40px',
          textAlign: 'center',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: '50vh'
        }}
      >
        <div
          style={{
            background: 'var(--bg-secondary)',
            padding: '30px',
            borderRadius: '12px',
            maxWidth: '400px'
          }}
        >
          <h2 style={{ color: 'var(--accent-cyan)', marginBottom: '15px' }}>Full Access Required</h2>
          <p style={{ color: 'var(--text-muted)', marginBottom: '20px' }}>
            You need an Elite Arrows Pass subscription to access this feature.
          </p>
          <button
            className="btn btn-primary btn-block"
            onClick={() => navigate('/subscription')}
            style={{ marginBottom: '10px' }}
          >
            Get Full Access - Subscribe Now
          </button>
          <button
            className="btn btn-secondary btn-block"
            onClick={() => navigate('/home')}
          >
            Go Home
          </button>
        </div>
      </div>
    )
  }

  return children
}

function PhonePromptModal({ user }) {
  const { showToast } = useToast()
  const [phone, setPhone] = useState('')
  const [saving, setSaving] = useState(false)

  const handleSave = async (e) => {
    e.preventDefault()
    if (!phone || phone.trim().length < 6 || phone.includes('@') || !/[0-9]/.test(phone)) {
      showToast('Please enter a valid phone number (not an email address)', 'error')
      return
    }
    setSaving(true)
    try {
      await setDoc(doc(db, 'users', String(user.id)), { phoneNumber: phone.trim() }, { merge: true })
      showToast('Phone number updated successfully!', 'success')
      window.location.reload()
    } catch (err) {
      showToast('Error saving phone number: ' + err.message, 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 99999, background: 'rgba(0,0,0,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
      <div className="card glass" style={{ maxWidth: '420px', width: '100%', padding: '32px', border: '2px solid var(--accent-cyan)', textAlign: 'center' }}>
        <div style={{ fontSize: '2.5rem', marginBottom: '12px' }}>📱</div>
        <h2 style={{ color: 'white', marginBottom: '8px' }}>Phone Number Required</h2>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', marginBottom: '24px' }}>
          Elite Arrows requires all players to provide a phone number for admin tracking and communication regarding fixtures and league updates.
        </p>
        <form onSubmit={handleSave}>
          <div className="form-group" style={{ textAlign: 'left', marginBottom: '20px' }}>
            <label>Phone Number *</label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="e.g. 07123456789"
              required
              style={{ width: '100%', padding: '12px', borderRadius: '10px' }}
            />
          </div>
          <button type="submit" className="btn btn-primary btn-block" disabled={saving} style={{ height: '48px', fontWeight: 800 }}>
            {saving ? 'Saving...' : 'Save & Continue'}
          </button>
        </form>
      </div>
    </div>
  )
}

function MaintenanceScreen({ reopenDate, user }) {
  const navigate = useNavigate()
  const { logout } = useAuth()
  const [timeLeft, setTimeLeft] = useState({ days: 0, hours: 0, minutes: 0, seconds: 0 })

  useEffect(() => {
    const updateCountdown = () => {
      const now = new Date()
      const target = reopenDate || new Date('2027-01-01T00:00:00')
      const diff = target - now

      if (diff <= 0) {
        setTimeLeft({ days: 0, hours: 0, minutes: 0, seconds: 0 })
      } else {
        const days = Math.floor(diff / (1000 * 60 * 60 * 24))
        const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60))
        const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60))
        const seconds = Math.floor((diff % (1000 * 60)) / 1000)
        setTimeLeft({ days, hours, minutes, seconds })
      }
    }

    updateCountdown()
    const timer = setInterval(updateCountdown, 1000)
    return () => clearInterval(timer)
  }, [reopenDate])

  const format2Digits = (n) => String(n).padStart(2, '0')

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 99999,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '30px 20px',
        overflowY: 'auto',
        background: 'radial-gradient(circle at 50% 30%, rgba(139, 92, 246, 0.35), transparent 60%), linear-gradient(135deg, #090d16 0%, #0f172a 50%, #1e1b4b 100%)',
        color: '#fff',
        textAlign: 'center'
      }}
    >
      <div
        className="card animate-fade-in"
        style={{
          maxWidth: '620px',
          width: '100%',
          padding: '40px 28px',
          borderRadius: '24px',
          background: 'rgba(15, 23, 42, 0.85)',
          border: '1px solid rgba(139, 92, 246, 0.5)',
          boxShadow: '0 25px 80px rgba(139, 92, 246, 0.3), inset 0 0 30px rgba(139, 92, 246, 0.15)',
          backdropFilter: 'blur(16px)'
        }}
      >
        <div style={{ fontSize: '3.5rem', marginBottom: '12px' }}>🛠️</div>

        <h1 style={{ fontSize: '2.2rem', fontWeight: 900, color: 'var(--accent-cyan)', marginBottom: '8px' }}>
          Maintenance Mode
        </h1>

        <div
          className="badge"
          style={{
            display: 'inline-block',
            background: 'rgba(239, 68, 68, 0.2)',
            color: '#fca5a5',
            border: '1px solid rgba(239, 68, 68, 0.4)',
            padding: '6px 16px',
            borderRadius: '999px',
            fontWeight: 800,
            fontSize: '0.85rem',
            marginBottom: '20px'
          }}
        >
          Season 8 Concluded • Reopening 1st Jan 00:00 AM
        </div>

        <p style={{ color: '#cbd5e1', fontSize: '1rem', lineHeight: '1.6', marginBottom: '28px' }}>
          Season 8 has officially closed at 11:59 PM. The app is currently under maintenance while we process standings and prepare for Season 9.
        </p>

        {/* Live Countdown Block */}
        <div style={{ marginBottom: '32px' }}>
          <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '1px', marginBottom: '14px' }}>
            ⏳ App Reopens In:
          </div>

          <div style={{ display: 'flex', justifyContent: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <div style={{ background: 'rgba(30, 20, 50, 0.85)', padding: '14px 16px', borderRadius: '16px', border: '1px solid rgba(139, 92, 246, 0.4)', minWidth: '75px' }}>
              <div style={{ fontSize: '2.2rem', fontWeight: 900, color: '#38bdf8', fontFamily: 'monospace', lineHeight: 1 }}>{format2Digits(timeLeft.days)}</div>
              <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase', marginTop: '4px' }}>Days</div>
            </div>
            <div style={{ fontSize: '1.8rem', fontWeight: 900, color: 'rgba(255,255,255,0.3)', alignSelf: 'center' }}>:</div>
            <div style={{ background: 'rgba(30, 20, 50, 0.85)', padding: '14px 16px', borderRadius: '16px', border: '1px solid rgba(139, 92, 246, 0.4)', minWidth: '75px' }}>
              <div style={{ fontSize: '2.2rem', fontWeight: 900, color: '#38bdf8', fontFamily: 'monospace', lineHeight: 1 }}>{format2Digits(timeLeft.hours)}</div>
              <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase', marginTop: '4px' }}>Hours</div>
            </div>
            <div style={{ fontSize: '1.8rem', fontWeight: 900, color: 'rgba(255,255,255,0.3)', alignSelf: 'center' }}>:</div>
            <div style={{ background: 'rgba(30, 20, 50, 0.85)', padding: '14px 16px', borderRadius: '16px', border: '1px solid rgba(139, 92, 246, 0.4)', minWidth: '75px' }}>
              <div style={{ fontSize: '2.2rem', fontWeight: 900, color: '#38bdf8', fontFamily: 'monospace', lineHeight: 1 }}>{format2Digits(timeLeft.minutes)}</div>
              <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase', marginTop: '4px' }}>Mins</div>
            </div>
            <div style={{ fontSize: '1.8rem', fontWeight: 900, color: 'rgba(255,255,255,0.3)', alignSelf: 'center' }}>:</div>
            <div style={{ background: 'rgba(30, 20, 50, 0.85)', padding: '14px 16px', borderRadius: '16px', border: '1px solid rgba(139, 92, 246, 0.4)', minWidth: '75px' }}>
              <div style={{ fontSize: '2.2rem', fontWeight: 900, color: '#fbbf24', fontFamily: 'monospace', lineHeight: 1 }}>{format2Digits(timeLeft.seconds)}</div>
              <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase', marginTop: '4px' }}>Secs</div>
            </div>
          </div>
        </div>

        <div style={{ borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: '20px', display: 'flex', flexDirection: 'column', gap: '12px', alignItems: 'center' }}>
          <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)', margin: 0 }}>
            App will be fully available on <strong>1st January 2027 at 00:00 AM</strong>.
          </p>

          <div style={{ display: 'flex', gap: '12px', marginTop: '8px', flexWrap: 'wrap', justifyContent: 'center' }}>
            <button
              className="btn btn-secondary btn-sm"
              onClick={() => navigate('/auth')}
              style={{ fontWeight: 800, padding: '10px 20px', borderRadius: '10px' }}
            >
              🔐 Admin Sign In
            </button>
            {user && (
              <button
                className="btn btn-secondary btn-sm"
                onClick={async () => {
                  if (logout) await logout()
                  window.location.reload()
                }}
                style={{ fontWeight: 800, padding: '10px 20px', borderRadius: '10px', background: 'rgba(239, 68, 68, 0.2)', color: '#fca5a5' }}
              >
                Sign Out ({user.username || 'User'})
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

function AdminRoute({ children }) {
  const { user, isAuthenticated, loading } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  if (loading) {
    return <PageLoader />
  }

  if (!isAuthenticated) {
    if (location.pathname !== '/auth' && location.pathname !== '/' && location.pathname !== '/home') {
      sessionStorage.setItem('eliteArrowsRedirect', location.pathname + location.search)
    }
    return <Navigate to="/auth" replace />
  }

  if (isOnboardingPending(user) && location.pathname !== '/welcome') {
    return <Navigate to="/welcome" replace />
  }

  const isEmailAdmin = user?.email && ADMIN_EMAILS.includes(user.email.toLowerCase())
  const isAdmin = isEmailAdmin || user?.isAdmin || user?.isTournamentAdmin || user?.isCupAdmin

  if (!isAdmin) {
    return (
      <div
        style={{
          padding: '40px',
          textAlign: 'center',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: '50vh'
        }}
      >
        <div
          style={{
            background: 'var(--bg-secondary)',
            padding: '30px',
            borderRadius: '12px',
            maxWidth: '400px'
          }}
        >
          <h2 style={{ color: 'var(--accent-cyan)', marginBottom: '15px' }}>Admin Access Required</h2>
          <p style={{ color: 'var(--text-muted)', marginBottom: '20px' }}>
            You need admin permissions to access this feature.
          </p>
          <button
            className="btn btn-secondary btn-block"
            onClick={() => navigate('/home')}
          >
            Go Home
          </button>
        </div>
      </div>
    )
  }

  return children
}

function PlayerCareerRoute({ children }) {
  const { user, isAuthenticated, loading } = useAuth()
  const navigate = useNavigate()

  if (loading) {
    return <PageLoader />
  }

  if (!isAuthenticated) {
    return <Navigate to="/auth" replace />
  }

  const isEmailAdmin = user?.email && ADMIN_EMAILS.includes(user.email.toLowerCase())
  const isAdmin = isEmailAdmin || user?.isAdmin || user?.isTournamentAdmin || user?.isCupAdmin
  const isUnlockedDate = new Date() >= new Date('2027-01-03T00:00:00')

  if (!isAdmin && !isUnlockedDate) {
    return (
      <div
        style={{
          padding: '40px',
          textAlign: 'center',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: '50vh'
        }}
      >
        <div
          style={{
            background: 'var(--bg-secondary)',
            padding: '30px',
            borderRadius: '16px',
            maxWidth: '440px',
            border: '1px solid rgba(139, 92, 246, 0.4)'
          }}
        >
          <div style={{ fontSize: '2.5rem', marginBottom: '10px' }}>🔒</div>
          <h2 style={{ color: 'var(--accent-cyan)', marginBottom: '10px' }}>Player Career Locked</h2>
          <p style={{ color: 'var(--text-muted)', marginBottom: '20px', lineHeight: '1.5' }}>
            Player Career Mode is currently locked for all members except admins while final preparation is completed. It will officially open on <strong>3rd January 2027</strong>!
          </p>
          <button
            className="btn btn-secondary btn-block"
            onClick={() => navigate('/home')}
          >
            Go Home
          </button>
        </div>
      </div>
    )
  }

  return children
}

function AppLayout({ children }) {
  const { user, dataRefreshTrigger, adminData, forceFetchResults } = useAuth()
  const { showOnboarding, completeOnboarding } = useOnboarding()
  const { showWhatsNew } = useWhatsNew()
  const [whatsNewOpen, setWhatsNewOpen] = useState(showWhatsNew)
  const [now, setNow] = useState(new Date())

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(timer)
  }, [])

  // Maintenance Window: 11:59 PM today (Dec 28 2026) -> Jan 1st 2027 00:00 AM
  const maintenanceStart = new Date('2026-12-28T23:59:00')
  const maintenanceEnd = new Date('2027-01-01T00:00:00')

  const isTimeLocked = now >= maintenanceStart && now < maintenanceEnd
  const isMaintenanceActive = isTimeLocked || adminData?.isMaintenanceMode === true

  // Full reload rather than a data-only refresh: it pulls the latest build
  // from the service worker/network so stale bundles and stale data both go.
  const handleRefresh = () => window.location.reload()

  const isEmailAdmin = user?.email && ADMIN_EMAILS.includes(user.email.toLowerCase())
  const isDbAdmin = user?.isAdmin || user?.isTournamentAdmin || user?.isCupAdmin
  const isAdmin = isEmailAdmin || isDbAdmin

  if (isMaintenanceActive && !isAdmin) {
    return <MaintenanceScreen reopenDate={maintenanceEnd} user={user} />
  }

  return (
    <div className="app-layout">
      {/* App-Wide Glowing Christmas String Lights Frame */}
      <div style={{ position: 'fixed', top: 0, left: 0, right: 0, display: 'flex', justifyContent: 'space-around', background: 'rgba(5, 10, 8, 0.85)', padding: '6px 10px', borderBottom: '1px solid rgba(255,255,255,0.15)', zIndex: 1000, overflow: 'hidden', pointerEvents: 'none' }}>
        {['#ef4444', '#10b981', '#38bdf8', '#fbbf24', '#ec4899', '#ef4444', '#10b981', '#38bdf8', '#fbbf24', '#ec4899', '#ef4444', '#10b981', '#38bdf8', '#fbbf24', '#ec4899', '#ef4444', '#10b981', '#38bdf8'].map((color, idx) => (
          <div key={idx} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <div style={{ width: '2px', height: '4px', background: 'rgba(255,255,255,0.4)' }} />
            <div style={{
              width: '10px',
              height: '14px',
              borderRadius: '50% 50% 45% 45%',
              backgroundColor: color,
              boxShadow: `0 0 8px ${color}, 0 0 16px ${color}`,
              animation: `twinkleBulb 1.2s ease-in-out infinite`,
              animationDelay: `${idx * 0.1}s`
            }} />
          </div>
        ))}
      </div>

      {user && !user.isGuest && !user.phoneNumber && <PhonePromptModal user={user} />}
      <Sidebar />
      <main id="main-content" className="main-content" tabIndex={-1}>
        <PullToRefresh onRefresh={async () => {
          if (forceFetchResults) await forceFetchResults()
        }}>
          <Suspense fallback={<PageLoader />}>
            {children}
          </Suspense>
        </PullToRefresh>
      </main>

      {isMaintenanceActive && isAdmin && (
        <div style={{
          background: 'var(--warning)',
          color: '#000',
          padding: '10px 16px',
          textAlign: 'center',
          fontSize: '0.75rem',
          fontWeight: 900,
          position: 'fixed',
          bottom: 'calc(var(--bottom-nav-height) + var(--safe-bottom))',
          left: 0,
          right: 0,
          zIndex: 1003,
          boxShadow: '0 -4px 15px rgba(0,0,0,0.3)',
          textTransform: 'uppercase',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '8px'
        }}>
          <span>⚠️</span>
          {adminData?.maintenanceMessage || 'Maintenance mode is active — non-admins are locked out until Jan 1st 00:00 AM.'}
        </div>
      )}

      <BottomNav />
      <InstallPrompt />
      <button
        onClick={handleRefresh}
        title="Reload page"
        aria-label="Reload page"
        style={{
          position: 'fixed',
          top: '76px',
          right: '16px',
          zIndex: 9999,
          width: '44px',
          height: '44px',
          borderRadius: '50%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          border: '1px solid var(--accent-cyan)',
          background: 'rgba(0,0,0,0.55)',
          color: 'var(--accent-cyan)',
          cursor: 'pointer',
          fontSize: '20px',
          boxShadow: '0 4px 15px rgba(0,212,255,0.25)'
        }}
      >
        <span style={{ display: 'inline-block' }}>⟳</span>
      </button>
      <DataRefreshToast refreshTrigger={dataRefreshTrigger} />
      <NotificationPermissionPrompt />
      {showOnboarding && <OnboardingTour onComplete={completeOnboarding} />}
      <WhatsNewPopup isOpen={whatsNewOpen} onClose={() => setWhatsNewOpen(false)} />
      <SurveyPopup />
    </div>
  )
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/auth" element={<Suspense fallback={<PageLoader />}><Auth /></Suspense>} />
      <Route path="/league/:leagueId" element={<Suspense fallback={<PageLoader />}><LeaguePage /></Suspense>} />
      <Route path="/welcome" element={<ProtectedRoute><Suspense fallback={<PageLoader />}><Welcome /></Suspense></ProtectedRoute>} />
      <Route path="/home" element={<ProtectedRoute><AppLayout><Home /></AppLayout></ProtectedRoute>} />
      <Route path="/subscription" element={<ProtectedRoute><AppLayout><Subscription /></AppLayout></ProtectedRoute>} />
      <Route path="/open-league" element={<ProtectedRoute><AppLayout><OpenLeague /></AppLayout></ProtectedRoute>} />
      <Route path="/doubles-league" element={<ProtectedRoute><AppLayout><DoublesLeague /></AppLayout></ProtectedRoute>} />
      <Route path="/player-career" element={<ProtectedRoute><PlayerCareerRoute><AppLayout><PlayerCareer /></AppLayout></PlayerCareerRoute></ProtectedRoute>} />
      <Route path="/table" element={<ProtectedRoute><AppLayout><Table /></AppLayout></ProtectedRoute>} />
      <Route path="/match-log" element={<ProtectedRoute><AppLayout><MatchLog /></AppLayout></ProtectedRoute>} />
      <Route path="/results" element={<ProtectedRoute><AppLayout><Results /></AppLayout></ProtectedRoute>} />
      <Route path="/players" element={<ProtectedRoute><AppLayout><Players /></AppLayout></ProtectedRoute>} />
      <Route path="/submit-result" element={<ProtectedRoute><MemberOnlyRoute><AppLayout><SubmitResult /></AppLayout></MemberOnlyRoute></ProtectedRoute>} />
      <Route path="/chat" element={<ProtectedRoute><MemberOnlyRoute><AppLayout><Chat /></AppLayout></MemberOnlyRoute></ProtectedRoute>} />
      <Route path="/profile" element={<ProtectedRoute><MemberOnlyRoute><AppLayout><Profile /></AppLayout></MemberOnlyRoute></ProtectedRoute>} />
      <Route path="/profile/:id" element={<ProtectedRoute><MemberOnlyRoute><AppLayout><Profile /></AppLayout></MemberOnlyRoute></ProtectedRoute>} />
      <Route path="/settings" element={<ProtectedRoute><MemberOnlyRoute><AppLayout><Settings /></AppLayout></MemberOnlyRoute></ProtectedRoute>} />
      <Route path="/contact" element={<ProtectedRoute><AppLayout><Contact /></AppLayout></ProtectedRoute>} />
      <Route path="/support" element={<ProtectedRoute><AppLayout><Support /></AppLayout></ProtectedRoute>} />
      <Route path="/tournaments" element={<ProtectedRoute><AppLayout><Tournaments /></AppLayout></ProtectedRoute>} />
      <Route path="/cups" element={<ProtectedRoute><AppLayout><Cups /></AppLayout></ProtectedRoute>} />
      <Route path="/community" element={<ProtectedRoute><MemberOnlyRoute><AppLayout><Community /></AppLayout></MemberOnlyRoute></ProtectedRoute>} />
      <Route path="/championship" element={<ProtectedRoute><AppLayout><Cups defaultTab="championship" /></AppLayout></ProtectedRoute>} />
      <Route path="/cups/:cupId" element={<ProtectedRoute><AppLayout><CupBracket /></AppLayout></ProtectedRoute>} />
      <Route path="/leaderboards" element={<ProtectedRoute><AppLayout><Leaderboards /></AppLayout></ProtectedRoute>} />
      <Route path="/hall-of-fame" element={<ProtectedRoute><AppLayout><HallOfFame /></AppLayout></ProtectedRoute>} />
      <Route path="/player-of-month" element={<ProtectedRoute><AppLayout><PlayerOfMonth /></AppLayout></ProtectedRoute>} />
      <Route path="/news" element={<ProtectedRoute><AppLayout><News /></AppLayout></ProtectedRoute>} />
      <Route path="/suggestions" element={<ProtectedRoute><AppLayout><Suggestions /></AppLayout></ProtectedRoute>} />
      <Route path="/rewards" element={<ProtectedRoute><AppLayout><Rewards /></AppLayout></ProtectedRoute>} />
      <Route path="/cup-fixtures" element={<ProtectedRoute><AppLayout><CupFixtures /></AppLayout></ProtectedRoute>} />
      <Route path="/guide" element={<ProtectedRoute><AppLayout><Guide /></AppLayout></ProtectedRoute>} />
      <Route path="/rules" element={<ProtectedRoute><AppLayout><Rules /></AppLayout></ProtectedRoute>} />
      <Route path="/conduct" element={<ProtectedRoute><AppLayout><Conduct /></AppLayout></ProtectedRoute>} />
      <Route path="/privacy-policy" element={<ProtectedRoute><AppLayout><PrivacyPolicy /></AppLayout></ProtectedRoute>} />
      <Route path="/delete-account" element={<ProtectedRoute><AppLayout><DeleteAccount /></AppLayout></ProtectedRoute>} />
      <Route path="/donations" element={<ProtectedRoute><AppLayout><Donations /></AppLayout></ProtectedRoute>} />
      <Route path="/install" element={<ProtectedRoute><AppLayout><Install /></AppLayout></ProtectedRoute>} />
      <Route path="/analytics" element={<ProtectedRoute><AppLayout><Statistics /></AppLayout></ProtectedRoute>} />
      <Route path="/statistics" element={<ProtectedRoute><AppLayout><Statistics /></AppLayout></ProtectedRoute>} />
      <Route path="/statistics/:id" element={<ProtectedRoute><AppLayout><Statistics /></AppLayout></ProtectedRoute>} />
      <Route path="/notifications" element={<ProtectedRoute><MemberOnlyRoute><AppLayout><Notifications /></AppLayout></MemberOnlyRoute></ProtectedRoute>} />
      <Route path="/live-match" element={<SubscribedRoute><AppLayout><LiveMatch /></AppLayout></SubscribedRoute>} />
      <Route path="/play-online" element={<SubscribedRoute><AppLayout><PlayOnline /></AppLayout></SubscribedRoute>} />
      <Route path="/challenges" element={<ProtectedRoute><MemberOnlyRoute><AppLayout><Challenges /></AppLayout></MemberOnlyRoute></ProtectedRoute>} />
      <Route path="/weekly-challenges" element={<ProtectedRoute><MemberOnlyRoute><AppLayout><JDCChallenge /></AppLayout></MemberOnlyRoute></ProtectedRoute>} />
      <Route path="/jdc-challenge" element={<ProtectedRoute><MemberOnlyRoute><AppLayout><JDCChallenge /></AppLayout></MemberOnlyRoute></ProtectedRoute>} />
      <Route path="/giveaways" element={<ProtectedRoute><MemberOnlyRoute><AppLayout><Giveaways /></AppLayout></MemberOnlyRoute></ProtectedRoute>} />
      <Route path="/season-management" element={<AdminRoute><AppLayout><SeasonManagement /></AppLayout></AdminRoute>} />
      <Route path="/seed-data" element={<AdminRoute><AppLayout><SeedData /></AppLayout></AdminRoute>} />
      <Route path="/admin" element={<AdminRoute><AppLayout><Admin /></AppLayout></AdminRoute>} />
      <Route path="/" element={<Navigate to="/home" replace />} />
      <Route path="*" element={<Navigate to="/home" replace />} />
    </Routes>
  )
}

function AppShell() {
  const { user } = useAuth()
  const { navMode } = useTheme()
  const location = useLocation()

  const isEmailAdmin = user?.email && ADMIN_EMAILS.includes(user.email.toLowerCase())
  const isDbAdmin = user?.isAdmin || user?.isTournamentAdmin || user?.isCupAdmin
  const isAdmin = isEmailAdmin || isDbAdmin

  const now = new Date()
  const season7End = new Date('2026-11-28T21:00:00')
  const reopeningDate = new Date('2026-12-01T00:00:00')
  const isSeason7ConcludedLockout = now >= season7End && now < reopeningDate

  if (isSeason7ConcludedLockout && !isAdmin && user) {
    return (
      <div className="page" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', padding: '40px', background: '#090d16' }}>
        <div className="card glass" style={{ maxWidth: '520px', width: '100%', textAlign: 'center', padding: '50px 32px', border: '1px solid var(--accent-cyan)' }}>
          <div style={{ fontSize: '3.5rem', marginBottom: '16px' }}>🏆</div>
          <h1 style={{ color: 'var(--accent-cyan)', fontSize: '1.6rem', marginBottom: '16px', fontWeight: 900 }}>Season 7 Concluded</h1>
          <p style={{ color: 'var(--text-primary)', lineHeight: '1.7', fontSize: '1rem', marginBottom: '24px' }}>
            Elite Arrows Season 7 Singles League has concluded, and the site will be inaccessible until 1st December.
          </p>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>Thank you for playing! See you next season.</p>
        </div>
      </div>
    )
  }

  useEffect(() => {
    document.body.classList.remove('nav-mode-bottom', 'nav-mode-sidebar')
    document.body.classList.add(`nav-mode-${navMode}`)
  }, [navMode])

  useEffect(() => {
    logPageView(location.pathname)
  }, [location.pathname])

  return (
    <>
      <BackgroundDecor division={user?.division} />
      <StartupSplash>
        <AppRoutes />
      </StartupSplash>
      <CookieConsentBanner />
    </>
  )
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <BrowserRouter>
              <BackgroundProvider>
                <SponsorshipProvider>
                  <AppShell />
                </SponsorshipProvider>
              </BackgroundProvider>
            </BrowserRouter>
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </ErrorBoundary>
  )
}
