import { useState, useEffect, useMemo, useCallback } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContextInternal'
import { db, doc, setDoc } from '../firebase'
import NewsFeed from '../components/NewsFeed'
import Breadcrumbs from '../components/Breadcrumbs'
import { getResultPlayerId, isLeagueResult, getResultEffectiveTime } from '../utils/leagueResults'
import { derivePlayerStatsFromResults } from '../utils/playerStats'
import GlobalHighlightReel from '../components/GlobalHighlightReel'
import { collection, getDocs } from '../firebase'
import { useToast } from '../context/ToastContext'
import { ADMIN_EMAILS } from '../config'
import { computeDivisionStandings, ACTIVE_LEAGUE_DIVISIONS, getPlayersWithEffectiveDivisions } from '../utils/leagueStandings'
import FireworksFX from '../components/FireworksFX'
import Confetti from '../components/Confetti'


const festiveCardStyle = {
  position: 'relative',
  overflow: 'hidden',
  background: 'linear-gradient(135deg, rgba(26, 11, 11, 0.95), rgba(11, 41, 28, 0.95), rgba(26, 11, 11, 0.95))',
  border: '4px solid',
  borderImage: 'linear-gradient(90deg, #ef4444, #34d399, #fbbf24, #38bdf8, #ec4899, #ef4444) 1',
  animation: 'tinselShimmer 3s ease-in-out infinite',
  boxShadow: '0 20px 60px rgba(0,0,0,0.8), 0 0 40px rgba(239, 68, 68, 0.3)'
}
export default function Home() {
  const { user, getAllUsers, getFixtures, getResults, loading, adminData, getSeasons, fetchResultsBySeason, fetchUsersByDivision } = useAuth()
  const { showToast } = useToast()
  const navigate = useNavigate()

  const [pollVotes, setPollVotes] = useState([])
  const [submittingPoll, setSubmittingPoll] = useState(false)
  const isAdmin = Boolean(
    user?.isAdmin || user?.isTournamentAdmin || user?.isCupAdmin ||
    (user?.email && ADMIN_EMAILS.includes(user.email.toLowerCase()))
  )

  useEffect(() => {
    const fetchPollVotes = async () => {
      try {
        const snap = await getDocs(collection(db, 'festiveSeason8Poll'))
        setPollVotes(snap.docs.map(d => ({ id: d.id, ...d.data() })))
      } catch (e) { console.error(e) }
    }
    fetchPollVotes()
  }, [])

  const myPollVote = useMemo(() => {
    const found = pollVotes.find(v => String(v.userId) === String(user?.id))
    return found ? found.vote : null
  }, [pollVotes, user?.id])

  const handleVote = async (voteVal) => {
    if (!user?.id) return showToast('Please sign in to vote', 'error')
    setSubmittingPoll(true)
    try {
      const voteId = `poll_${user.id}`
      const voteDoc = {
        userId: user.id,
        username: user.username || user.name || 'Player',
        division: user.division || 'Unassigned',
        vote: voteVal,
        updatedAt: new Date().toISOString()
      }
      await setDoc(doc(db, 'festiveSeason8Poll', voteId), voteDoc, { merge: true })
      showToast('Vote recorded! Thanks for letting us know.', 'success')
      const snap = await getDocs(collection(db, 'festiveSeason8Poll'))
      setPollVotes(snap.docs.map(d => ({ id: d.id, ...d.data() })))
    } catch (err) {
      showToast('Error recording vote: ' + err.message, 'error')
    } finally {
      setSubmittingPoll(false)
    }
  }

  const yesCount = pollVotes.filter(v => v.vote === 'yes').length
  const noCount = pollVotes.filter(v => v.vote === 'no').length
  const totalVotes = yesCount + noCount
  const yesPercent = totalVotes > 0 ? Math.round((yesCount / totalVotes) * 100) : 0
  const noPercent = totalVotes > 0 ? Math.round((noCount / totalVotes) * 100) : 0

  const allUsers = getAllUsers()
  const fixtures = getFixtures()
  const allResults = getResults()

  const [visible, setVisible] = useState(false)
  const [surveyAnswers, setSurveyAnswers] = useState({})
  const [submittingSurvey, setSubmittingSurvey] = useState(null)
  const [openSinglesEntries, setOpenSinglesEntries] = useState([])
  const [hallOfFame, setHallOfFame] = useState([])
  const [tournaments, setTournaments] = useState([])

  useEffect(() => {
    const fetchOpenLeagueData = async () => {
      try {
        const [sSnap] = await Promise.all([
          getDocs(collection(db, 'openLeagueSingles'))
        ])
        setOpenSinglesEntries(sSnap.docs.map(d => ({ id: d.id, ...d.data() })))
      } catch (e) { console.error(e) }
    }
    fetchOpenLeagueData()
    const fetchHallOfFame = async () => {
      try {
        const snap = await getDocs(collection(db, 'hallOfFame'))
        setHallOfFame(snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(e => e.visible !== false))
      } catch (e) { console.error(e) }
    }
    fetchHallOfFame()
    const fetchTournaments = async () => {
      try {
        const snap = await getDocs(collection(db, 'homeTournaments'))
        setTournaments(snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(t => t.visible !== false))
      } catch (e) { console.error(e) }
    }
    fetchTournaments()
  }, [])

  const currentSeasonName = useMemo(() => {
    return adminData?.currentSeason || 'Elite Arrows Season 9'
  }, [adminData?.currentSeason])

  const seasons = useMemo(() => (getSeasons ? getSeasons() : []), [getSeasons])
  const activeSeasonDoc = useMemo(() => {
    return seasons.find(s => s.name === currentSeasonName)
  }, [seasons, currentSeasonName])

  const seasonLabel = useMemo(() => {
    if (currentSeasonName.toLowerCase().includes('season 9')) return 'Season 9'
    if (currentSeasonName.toLowerCase().includes('season 8')) return 'Season 8'
    if (currentSeasonName.toLowerCase().includes('season 7')) return 'Season 7'
    if (currentSeasonName.toLowerCase().includes('season 6')) return 'Season 6'
    return currentSeasonName.replace('Elite Arrows ', '')
  }, [currentSeasonName])

  const [now, setNow] = useState(new Date())

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(timer)
  }, [])

  const isNewYear = now >= new Date('2027-01-01T00:00:00')

  useEffect(() => {
    setVisible(true)
  }, [])

  useEffect(() => {
    if (loading || !user?.id) return
    const division = user.division && user.division !== 'Unassigned' && user.division !== 'Admin' ? user.division : 'Overall'
    Promise.all([
      fetchResultsBySeason(currentSeasonName),
      fetchUsersByDivision(division),
    ]).catch((e) => {
      console.error('Home live data sync failed:', e)
    })
  }, [loading, user?.id, user?.division, currentSeasonName, fetchResultsBySeason, fetchUsersByDivision])

  const fixturesById = useMemo(() =>
    Object.fromEntries(fixtures.map(fixture => [String(fixture.id), fixture])),
  [fixtures])

  const approvedResults = useMemo(() =>
    allResults.filter(r => String(r.status).toLowerCase() === 'approved'),
  [allResults])

  const usersWithCorrectDivisions = useMemo(() => {
    return getPlayersWithEffectiveDivisions(allUsers, activeSeasonDoc, currentSeasonName, adminData)
  }, [allUsers, activeSeasonDoc, currentSeasonName, adminData])

  const userDivision = user?.division && user.division !== 'Unassigned' && user.division !== 'Admin' ? user.division : 'Elite'
  const divisionStandings = useMemo(() => {
    if (!allUsers || !allResults) return []
    return computeDivisionStandings({
      allUsers,
      results: allResults,
      fixtures,
      adminData,
      seasonName: currentSeasonName,
      seasonDoc: activeSeasonDoc,
      division: userDivision
    })
  }, [allUsers, allResults, fixtures, adminData, currentSeasonName, activeSeasonDoc, userDivision])

  const userStandingIndex = divisionStandings.findIndex(p => String(p.id) === String(user?.id))
  const userStanding = userStandingIndex !== -1 ? `${userStandingIndex + 1} of ${divisionStandings.length}` : 'Unranked'

  const [selectedTableDivision, setSelectedTableDivision] = useState('Premier')
  const tableDivisionStandings = useMemo(() => {
    if (!allUsers || !allResults) return []
    return computeDivisionStandings({
      allUsers,
      results: allResults,
      fixtures,
      adminData,
      seasonName: currentSeasonName,
      seasonDoc: activeSeasonDoc,
      division: selectedTableDivision
    }).slice(0, 5)
  }, [allUsers, allResults, fixtures, adminData, currentSeasonName, activeSeasonDoc, selectedTableDivision])

  const allPlayerStats = useMemo(() => {
    if (!allUsers || !allResults) return {}
    return derivePlayerStatsFromResults(usersWithCorrectDivisions, allResults, {
      fixtures,
      adminData,
      leagueOnly: true,
      currentSeason: currentSeasonName,
      includePlayoffs: false
    })
  }, [usersWithCorrectDivisions, allResults, fixtures, adminData, currentSeasonName])

  const statLeaders = useMemo(() => {
    const statsArr = usersWithCorrectDivisions
      .map(u => {
        const id = String(u.id)
        const st = allPlayerStats[id] || {}
        const uname = String(u.username || u.name || '').trim()
        const rawDiv = u.division || 'Unassigned'
        const divName = rawDiv === 'Premier' ? 'Premier Division' : rawDiv === 'Elite' ? 'Elite Division' : rawDiv === 'Emerald 1' ? 'Emerald 1 Division' : rawDiv === 'Emerald 2' ? 'Emerald 2 Division' : rawDiv === 'Diamond' ? 'Diamond Division' : `${rawDiv} Division`
        return {
          id,
          username: uname,
          division: rawDiv,
          divisionName: divName,
          average: Number(st.average) || Number(u.threeDartAverage) || 0,
          oneEighties: Number(st['180s'] || st.oneEighties || 0),
          highestCheckout: Number(st.highestCheckout || 0),
          played: Number(st.played || 0)
        }
      })
      .filter(p => p.username && p.username.toLowerCase() !== 'player 8' && p.username.toLowerCase() !== 'blank' && p.username.toLowerCase() !== 'tom beaumont' && p.division && p.division !== 'Unassigned' && p.division !== 'Admin' && ACTIVE_LEAGUE_DIVISIONS.includes(p.division))

    const highestAvg = [...statsArr].sort((a, b) => b.average - a.average).slice(0, 3)
    const most180s = [...statsArr].filter(p => p.oneEighties > 0).sort((a, b) => b.oneEighties - a.oneEighties).slice(0, 3)
    const highestCheckout = [...statsArr].filter(p => p.highestCheckout > 0).sort((a, b) => b.highestCheckout - a.highestCheckout).slice(0, 3)
    return { highestAvg, most180s, highestCheckout }
  }, [usersWithCorrectDivisions, allPlayerStats])

  const totalPlayersCount = useMemo(() => allUsers.filter(u => u.division && u.division !== 'Unassigned' && u.division !== 'Admin').length, [allUsers])

  const latestResults = useMemo(() => approvedResults.slice(0, 5), [approvedResults])

  const userResults = useMemo(() =>
    approvedResults.filter(r => (
      String(getResultPlayerId(r, 1, allUsers)) === String(user?.id) ||
      String(getResultPlayerId(r, 2, allUsers)) === String(user?.id)
    )),
  [approvedResults, allUsers, user?.id])

  const userRecentActivity = useMemo(() => {
    return userResults.slice(0, 3).map(res => {
      const p1Id = String(getResultPlayerId(res, 1, allUsers))
      const p2Id = String(getResultPlayerId(res, 2, allUsers))
      const isP1 = p1Id === String(user?.id)
      const opponentId = isP1 ? p2Id : p1Id
      const opponent = allUsers.find(u => String(u.id) === String(opponentId))
      const opponentName = opponent?.username || opponent?.name || (isP1 ? res.player2Name : res.player1Name) || 'Opponent'
      const myScore = isP1 ? res.score1 : res.score2
      const oppScore = isP1 ? res.score2 : res.score1
      const won = Number(myScore) > Number(oppScore)
      return {
        id: res.id,
        opponentName,
        scoreText: `${myScore} - ${oppScore}`,
        resultLabel: won ? 'Won' : Number(myScore) === Number(oppScore) ? 'Draw' : 'Lost',
        resultColor: won ? '#10b981' : Number(myScore) === Number(oppScore) ? '#fbbf24' : '#ef4444',
      }
    })
  }, [userResults, allUsers, user?.id])

  const stats = useMemo(() => {
    if (!user?.id) return { played: 0, wins: 0, draws: 0, losses: 0, points: 0, average: 0 }
    const st = allPlayerStats[String(user.id)]
    return {
      played: st?.played || 0,
      wins: st?.wins || 0,
      draws: st?.draws || 0,
      losses: st?.losses || 0,
      points: st?.points || 0,
      average: (st?.average && st.average > 0) ? st.average : (user.threeDartAverage ? Number(user.threeDartAverage) : 0),
    }
  }, [allPlayerStats, user])

  const currentWeekMilestone = useMemo(() => {
    const Jan7 = new Date('2027-01-07T23:59:59')
    const Jan14 = new Date('2027-01-14T23:59:59')
    const Jan21 = new Date('2027-01-21T23:59:59')
    const Jan29 = new Date('2027-01-29T18:00:00')

    let target = 2
    let weekNum = 1
    let deadlineLabel = '7th Jan at 11:59 PM'
    let weekStart = new Date('2027-01-01T00:00:00')
    let weekEnd = Jan7

    if (now <= Jan7) {
      target = 2
      weekNum = 1
      deadlineLabel = '7th Jan at 11:59 PM'
      weekStart = new Date('2027-01-01T00:00:00')
      weekEnd = Jan7
    } else if (now <= Jan14) {
      target = 4
      weekNum = 2
      deadlineLabel = '14th Jan at 11:59 PM'
      weekStart = new Date('2027-01-08T00:00:00')
      weekEnd = Jan14
    } else if (now <= Jan21) {
      target = 6
      weekNum = 3
      deadlineLabel = '21st Jan at 11:59 PM'
      weekStart = new Date('2027-01-15T00:00:00')
      weekEnd = Jan21
    } else {
      target = 8
      weekNum = 4
      deadlineLabel = '29th Jan at 6:00 PM (Season Finish)'
      weekStart = new Date('2027-01-22T00:00:00')
      weekEnd = Jan29
    }

    const season9LeagueResults = userResults.filter(r => {
      if (!isLeagueResult(r)) return false
      if (r.season && r.season !== currentSeasonName && !r.season.includes('Season 9')) return false
      return true
    })

    const gamesThisWeek = season9LeagueResults.filter(r => {
      const d = new Date(r.date || r.approvedAt || r.submittedAt || 0)
      return d >= weekStart && d <= weekEnd
    }).length

    const totalLeagueGames = season9LeagueResults.length
    const weekMet = gamesThisWeek >= 2

    return {
      gamesThisWeek,
      weekMet,
      totalLeagueGames,
      target,
      weekNum,
      deadlineLabel
    }
  }, [now, userResults])

  if (loading) return <div className="page glass"><div style={{ padding: '60px', textAlign: 'center' }}><div className="spinner"></div></div></div>
  if (!user) return <div className="page glass"><div style={{ padding: '60px', textAlign: 'center' }}>Please sign in.</div></div>

  return (
    <div className="page">
      <style>{`@keyframes twinkleBulb{0%,100%{opacity:.35;transform:scale(.9)}50%{opacity:1;transform:scale(1.15)}}@keyframes tinselShimmer{0%{filter:hue-rotate(0deg) brightness(1) drop-shadow(0 0 15px rgba(239,68,68,.7))}50%{filter:hue-rotate(25deg) brightness(1.35) drop-shadow(0 0 28px rgba(16,185,129,.9))}100%{filter:hue-rotate(0deg) brightness(1) drop-shadow(0 0 15px rgba(239,68,68,.7))}}`}</style>
      <Breadcrumbs items={[{ label: 'Home', path: '/home' }]} />

      {isNewYear && (
        <div className="card animate-fade-in-up" style={{
          background: 'linear-gradient(135deg, rgba(234, 179, 8, 0.25), rgba(168, 85, 247, 0.35))',
          border: '2px solid rgba(251, 191, 36, 0.6)',
          borderRadius: '20px',
          padding: '20px 24px',
          marginBottom: '20px',
          textAlign: 'center',
          boxShadow: '0 0 35px rgba(251, 191, 36, 0.3)'
        }}>
          <div style={{ fontSize: '2.5rem', marginBottom: '4px' }}>🎆 🥳 🥂</div>
          <h2 style={{ color: '#fbbf24', fontSize: '1.8rem', fontWeight: 900, margin: '0 0 6px' }}>
            HAPPY NEW YEAR 2027!
          </h2>
          <p style={{ color: '#fff', fontSize: '0.95rem', margin: 0, fontWeight: 700 }}>
            Welcome to 2027! Elite Arrows is officially open — Season 9 finishes on Friday 29th January at 6:00 PM! 🎯
          </p>
        </div>
      )}

      {/* 1. Welcome Back (Top Header) */}
      <div className={`animate-fade-in-up ${visible ? '' : 'opacity-0'}`} style={{ marginBottom: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1 style={{ color: 'var(--accent-cyan)', fontSize: '2rem', fontWeight: 800, margin: 0 }}>Welcome back, {user.username}!</h1>
          <p style={{ color: 'var(--text-muted)', marginTop: '4px' }}>Here's your darts overview</p>
        </div>
        <a
          href={adminData?.whatsappGroupLink || 'https://chat.whatsapp.com/LsH5bhL3NJ7IrfZNgEnEBW?s=cl&p=a&mlu=us'}
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn-secondary btn-sm"
          style={{ background: 'rgba(37, 211, 102, 0.15)', color: '#25D366', borderColor: 'rgba(37, 211, 102, 0.3)', fontWeight: 800 }}
        >
          💬 WhatsApp Group
        </a>
      </div>

      {/* SEASON 9 COUNTDOWN TIMER */}
      <Season9CountdownCard />

      {/* MY DASHBOARD & PRO OVERVIEW */}
      <div className="card animate-fade-in-up" style={{ background: 'linear-gradient(135deg, rgba(15, 23, 42, 0.96), rgba(24, 32, 54, 0.98))', border: '1px solid rgba(56, 189, 248, 0.4)', borderRadius: '20px', padding: '24px', marginBottom: '24px', boxShadow: '0 12px 35px rgba(0, 0, 0, 0.5)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '10px' }}>
          <div>
            <h2 style={{ color: '#fff', fontSize: '1.4rem', fontWeight: 900, margin: 0 }}>📊 My Dashboard & Pro Overview</h2>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', margin: '2px 0 0' }}>{currentSeasonName} Personal Performance & Stats</p>
          </div>
          <div style={{ display: 'flex', gap: '10px' }}>
            <span className="badge" style={{ background: 'rgba(139, 92, 246, 0.35)', color: '#d8b4fe', fontWeight: 800, padding: '6px 14px', borderRadius: '999px', border: '1px solid rgba(139, 92, 246, 0.4)' }}>Division: {user?.division || 'Unassigned'}</span>
            <span className="badge" style={{ background: 'rgba(251, 191, 36, 0.25)', color: '#fbbf24', fontWeight: 800, padding: '6px 14px', borderRadius: '999px', border: '1px solid rgba(251, 191, 36, 0.4)' }}>Standing: {userStanding}</span>
          </div>
        </div>

        {/* Pro Overview Stats */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '12px', marginBottom: '16px' }}>
          <div className="glass" style={{ padding: '14px', borderRadius: '12px', textAlign: 'center', background: 'rgba(30, 41, 59, 0.85)', border: '1px solid rgba(255,255,255,0.12)' }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 700 }}>Matches Played</div>
            <div style={{ fontSize: '1.3rem', fontWeight: 900, color: '#fff' }}>{stats.played}</div>
          </div>
          <div className="glass" style={{ padding: '14px', borderRadius: '12px', textAlign: 'center', background: 'rgba(30, 41, 59, 0.85)', border: '1px solid rgba(255,255,255,0.12)' }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 700 }}>Wins / Losses</div>
            <div style={{ fontSize: '1.3rem', fontWeight: 900, color: '#10b981' }}>{stats.wins}W - {stats.losses}L</div>
          </div>
          <div className="glass" style={{ padding: '14px', borderRadius: '12px', textAlign: 'center', background: 'rgba(30, 41, 59, 0.85)', border: '1px solid rgba(255,255,255,0.12)' }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 700 }}>League Points</div>
            <div style={{ fontSize: '1.3rem', fontWeight: 900, color: '#7dd3fc' }}>{stats.points} PTS</div>
          </div>
          <div className="glass" style={{ padding: '14px', borderRadius: '12px', textAlign: 'center', background: 'rgba(30, 41, 59, 0.85)', border: '1px solid rgba(255,255,255,0.12)' }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 700 }}>3-Dart Average</div>
            <div style={{ fontSize: '1.3rem', fontWeight: 900, color: '#e879f9' }}>{stats.average > 0 ? stats.average.toFixed(2) : '0.00'}</div>
          </div>
        </div>

        {/* WEEKLY MINIMUM GAMES TRACKER (/2 BAR) */}
        <div style={{
          background: 'rgba(15, 23, 42, 0.95)',
          border: currentWeekMilestone.weekMet ? '1px solid rgba(16, 185, 129, 0.45)' : '1px solid rgba(251, 191, 36, 0.5)',
          borderRadius: '14px',
          padding: '16px 20px',
          marginBottom: '16px',
          boxShadow: '0 8px 25px rgba(0, 0, 0, 0.4)'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', flexWrap: 'wrap', gap: '8px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '1.1rem' }}>{currentWeekMilestone.weekMet ? '✅' : '⏳'}</span>
              <span style={{ color: '#ffffff', fontWeight: 900, fontSize: '0.95rem' }}>
                Week {currentWeekMilestone.weekNum} Minimum League Games
              </span>
            </div>
            <span style={{
              fontSize: '0.78rem',
              fontWeight: 800,
              padding: '4px 10px',
              borderRadius: '8px',
              background: currentWeekMilestone.weekMet ? 'rgba(16, 185, 129, 0.2)' : 'rgba(251, 191, 36, 0.2)',
              color: currentWeekMilestone.weekMet ? '#10b981' : '#fbbf24',
              border: currentWeekMilestone.weekMet ? '1px solid rgba(16, 185, 129, 0.4)' : '1px solid rgba(251, 191, 36, 0.4)'
            }}>
              {currentWeekMilestone.weekMet ? '✓ Minimum Target Met' : '⚠️ Target Incomplete'}
            </span>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap', gap: '6px' }}>
            <div style={{ color: 'var(--text-muted)', fontSize: '0.82rem', fontWeight: 700 }}>
              Played This Week: <strong style={{ color: currentWeekMilestone.weekMet ? '#10b981' : '#fbbf24', fontSize: '1rem' }}>{currentWeekMilestone.gamesThisWeek} / 2</strong> Games
              &nbsp;•&nbsp; (Season Total: <strong style={{ color: '#fff' }}>{currentWeekMilestone.totalLeagueGames} / {currentWeekMilestone.target} Target</strong>)
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--accent-cyan)', fontWeight: 800 }}>
              Deadline: {currentWeekMilestone.deadlineLabel}
            </div>
          </div>

          {/* Progress Bar */}
          <div style={{ width: '100%', height: '10px', background: 'rgba(255,255,255,0.08)', borderRadius: '999px', overflow: 'hidden', position: 'relative' }}>
            <div style={{
              width: `${Math.min(100, (currentWeekMilestone.gamesThisWeek / 2) * 100)}%`,
              height: '100%',
              background: currentWeekMilestone.weekMet
                ? 'linear-gradient(90deg, #10b981 0%, #34d399 100%)'
                : 'linear-gradient(90deg, #f59e0b 0%, #fbbf24 100%)',
              boxShadow: currentWeekMilestone.weekMet ? '0 0 12px rgba(16, 185, 129, 0.6)' : '0 0 12px rgba(251, 191, 36, 0.6)',
              transition: 'width 0.4s ease'
            }} />
          </div>
        </div>

        {/* Recent Personal Activity */}
        <div style={{ borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: '14px' }}>
          <div style={{ fontSize: '0.85rem', fontWeight: 800, color: '#fff', marginBottom: '8px' }}>⚡ Recent Personal League Activity</div>
          {userRecentActivity.length === 0 ? (
            <p style={{ color: 'var(--text-muted)', fontSize: '0.8rem', margin: 0 }}>No recent matches recorded yet.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {userRecentActivity.map(act => (
                <div key={act.id} className="glass" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', borderRadius: '10px', fontSize: '0.8rem', background: 'rgba(30, 41, 59, 0.85)', border: '1px solid rgba(255,255,255,0.1)' }}>
                  <span style={{ color: 'white', fontWeight: 700 }}>vs {act.opponentName}</span>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <span style={{ color: act.resultColor, fontWeight: 800 }}>{act.resultLabel}</span>
                    <span style={{ color: 'var(--accent-cyan)', fontWeight: 800 }}>{act.scoreText}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* TOP KPI CARDS (3 Cards) */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '16px', marginBottom: '24px' }}>
        {/* Card 1: Active divisions */}
        <div className="card animate-fade-in-up" style={{ padding: '20px', borderRadius: '16px', background: 'linear-gradient(135deg, rgba(15, 23, 42, 0.96), rgba(30, 41, 59, 0.98))', border: '1px solid rgba(255, 255, 255, 0.16)', boxShadow: '0 10px 30px rgba(0,0,0,0.4)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: 700 }}>Active divisions</span>
            <span style={{ fontSize: '1.1rem' }}>🏆</span>
          </div>
          <div style={{ fontSize: '2.2rem', fontWeight: 900, color: '#fff', lineHeight: 1.1 }}>5</div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '6px' }}>Premier, Elite, Emerald 1 & 2, Diamond</div>
        </div>

        {/* Card 2: Season players */}
        <div className="card animate-fade-in-up" style={{ padding: '20px', borderRadius: '16px', background: 'linear-gradient(135deg, rgba(15, 23, 42, 0.96), rgba(30, 41, 59, 0.98))', border: '1px solid rgba(255, 255, 255, 0.16)', boxShadow: '0 10px 30px rgba(0,0,0,0.4)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: 700 }}>{seasonLabel} players</span>
            <span style={{ fontSize: '1.1rem' }}>👥</span>
          </div>
          <div style={{ fontSize: '2.2rem', fontWeight: 900, color: '#fff', lineHeight: 1.1 }}>{totalPlayersCount}</div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '6px' }}>Across 5 competitive divisions</div>
        </div>

        {/* Card 3: Total Season Prize Pool */}
        <div className="card animate-fade-in-up" style={{ padding: '20px', borderRadius: '16px', background: 'linear-gradient(135deg, rgba(22, 14, 46, 0.92), rgba(15, 9, 34, 0.94))', border: '1px solid rgba(16, 185, 129, 0.45)', boxShadow: '0 8px 25px rgba(0, 0, 0, 0.4), inset 0 1px 0 rgba(255, 255, 255, 0.1)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: 700 }}>Total Season Prize Pool</span>
            <span style={{ fontSize: '1.1rem' }}>💰</span>
          </div>
          <div style={{ fontSize: '2.2rem', fontWeight: 900, color: '#10b981', lineHeight: 1.1 }}>£355</div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '6px', lineHeight: '1.4' }}>
            <strong>5 Leagues:</strong> 1st £30 · 2nd £15 · 3rd £10<br />
            <strong>2 Cups:</strong> £30 winner each · <strong>Highout:</strong> £20 max
          </div>
        </div>
      </div>

      {/* TOP OF THE TABLE & LATEST RESULTS (2 Cards Grid) */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '20px', marginBottom: '24px' }}>
        {/* Top of table */}
        <div className="card animate-fade-in-up" style={{ background: 'linear-gradient(135deg, rgba(15, 23, 42, 0.96), rgba(30, 41, 59, 0.98))', border: '1px solid rgba(255, 255, 255, 0.16)', borderRadius: '20px', padding: '24px', boxShadow: '0 10px 30px rgba(0, 0, 0, 0.5)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '1.2rem' }}>🏆</span>
                <h3 style={{ color: '#fff', fontSize: '1.2rem', fontWeight: 900, margin: 0 }}>Top of the table</h3>
              </div>
              <Link to="/table" style={{ fontSize: '0.85rem', color: '#38bdf8', fontWeight: 700, textDecoration: 'none' }}>Full table</Link>
            </div>

            <div style={{ marginBottom: '14px' }}>
              <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 700, marginBottom: '6px' }}>Division</label>
              <select
                value={selectedTableDivision}
                onChange={(e) => setSelectedTableDivision(e.target.value)}
                style={{ width: '100%', padding: '10px 14px', borderRadius: '10px', color: '#fff', background: 'rgba(30, 41, 59, 0.9)', border: '1px solid rgba(139, 92, 246, 0.4)', fontWeight: 700, outline: 'none' }}
              >
                {['Premier', 'Elite', 'Emerald 1', 'Emerald 2', 'Diamond'].map(d => (
                  <option key={d} value={d} style={{ background: '#111827', color: '#fff' }}>{d}</option>
                ))}
              </select>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {tableDivisionStandings.length === 0 ? (
                <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>No standings data for this division yet.</p>
              ) : (
                tableDivisionStandings.map((p, idx) => (
                  <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', borderRadius: '10px', background: 'rgba(30, 41, 59, 0.85)', borderLeft: idx < 2 ? '3px solid #10b981' : idx === 2 ? '3px solid #38bdf8' : '3px solid transparent' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <span style={{ fontWeight: 800, fontSize: '0.85rem', color: idx < 2 ? '#34d399' : idx === 2 ? '#38bdf8' : 'var(--text-muted)', width: '20px' }}>{idx + 1}</span>
                      <span style={{ fontWeight: 800, color: '#fff', fontSize: '0.95rem' }}>{p.username || p.name}</span>
                    </div>
                    <span style={{ fontWeight: 900, color: '#fff', fontSize: '0.95rem' }}>{p.stats.points} <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 700 }}>pts</span></span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div style={{ marginTop: '16px', paddingTop: '12px', borderTop: '1px solid rgba(255,255,255,0.08)', fontSize: '0.78rem', color: '#34d399', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span>▲</span> Green: Promotion (Top 2) • 💰 Top 3 Earn Prize Money
          </div>
        </div>

        {/* Latest results */}
        <div className="card animate-fade-in-up" style={{ background: 'linear-gradient(135deg, rgba(15, 23, 42, 0.96), rgba(30, 41, 59, 0.98))', border: '1px solid rgba(255, 255, 255, 0.16)', borderRadius: '20px', padding: '24px', boxShadow: '0 10px 30px rgba(0,0,0,0.4)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '1.2rem' }}>📊</span>
              <h3 style={{ color: '#fff', fontSize: '1.2rem', fontWeight: 900, margin: 0 }}>Latest results</h3>
            </div>
            <Link to="/results" style={{ fontSize: '0.85rem', color: '#38bdf8', fontWeight: 700, textDecoration: 'none' }}>All results</Link>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {latestResults.length === 0 ? (
              <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>No recent results.</p>
            ) : (
              latestResults.map(res => {
                const p1 = allUsers.find(u => String(u.id) === String(getResultPlayerId(res, 1, allUsers)))
                const p2 = allUsers.find(u => String(u.id) === String(getResultPlayerId(res, 2, allUsers)))
                const name1 = p1?.username || p1?.name || res.player1Name || 'Player 1'
                const name2 = p2?.username || p2?.name || res.player2Name || 'Player 2'
                const rawDiv = res.division || p1?.division || 'League'
                return (
                  <div key={res.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 14px', borderRadius: '12px', background: 'rgba(30, 41, 59, 0.85)', border: '1px solid rgba(255,255,255,0.08)' }}>
                    <div>
                      <div style={{ fontWeight: 800, color: '#fff', fontSize: '0.92rem' }}>
                        <span>{name1}</span> <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>v</span> <span>{name2}</span>
                      </div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                        {rawDiv} · Verified
                      </div>
                    </div>
                    <div style={{ padding: '6px 14px', borderRadius: '8px', background: 'rgba(15, 23, 42, 0.9)', color: '#fff', fontWeight: 900, fontSize: '0.95rem', border: '1px solid rgba(139, 92, 246, 0.3)' }}>
                      {res.score1}–{res.score2}
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </div>
      </div>

      {/* Season stat leaders */}
      <div style={{ marginBottom: '24px' }}>
        <h2 style={{ color: '#fff', fontSize: '1.4rem', fontWeight: 900, marginBottom: '16px' }}>{seasonLabel} stat leaders</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '20px' }}>
          {/* Highest Average */}
          <div className="card animate-fade-in-up" style={{ background: 'linear-gradient(135deg, rgba(15, 23, 42, 0.96), rgba(30, 41, 59, 0.98))', border: '1px solid rgba(255, 255, 255, 0.16)', borderRadius: '20px', padding: '20px', boxShadow: '0 8px 25px rgba(0, 0, 0, 0.4)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
              <span style={{ fontSize: '1.1rem' }}>📊</span>
              <h3 style={{ color: '#fff', fontSize: '1.05rem', fontWeight: 900, margin: 0 }}>Highest Average</h3>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {statLeaders.highestAvg.map((p, idx) => (
                <div key={p.id || idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', borderRadius: '10px', background: 'rgba(255,255,255,0.03)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <span style={{ fontWeight: 800, color: '#38bdf8', fontSize: '0.85rem' }}>{idx + 1}</span>
                    <div>
                      <div style={{ fontWeight: 800, color: '#fff', fontSize: '0.9rem', textDecoration: 'underline' }}>{p.username}</div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{p.divisionName}</div>
                    </div>
                  </div>
                  <span style={{ fontWeight: 900, color: '#38bdf8', fontSize: '1.05rem' }}>{p.average.toFixed(2)}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Most 180s */}
          <div className="card animate-fade-in-up" style={{ background: 'linear-gradient(135deg, rgba(139, 92, 246, 0.15), rgba(76, 29, 149, 0.25))', border: '1px solid rgba(139, 92, 246, 0.35)', borderRadius: '20px', padding: '20px', boxShadow: '0 8px 25px rgba(139, 92, 246, 0.15)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
              <span style={{ fontSize: '1.1rem' }}>⚡</span>
              <h3 style={{ color: '#fff', fontSize: '1.05rem', fontWeight: 900, margin: 0 }}>Most 180s</h3>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {statLeaders.most180s.map((p, idx) => (
                <div key={p.id || idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', borderRadius: '10px', background: 'rgba(255,255,255,0.03)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <span style={{ fontWeight: 800, color: '#38bdf8', fontSize: '0.85rem' }}>{idx + 1}</span>
                    <div>
                      <div style={{ fontWeight: 800, color: '#fff', fontSize: '0.9rem', textDecoration: 'underline' }}>{p.username}</div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{p.divisionName}</div>
                    </div>
                  </div>
                  <span style={{ fontWeight: 900, color: '#38bdf8', fontSize: '1.1rem' }}>{p.oneEighties}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Highest Checkout */}
          <div className="card animate-fade-in-up" style={{ background: 'linear-gradient(135deg, rgba(139, 92, 246, 0.15), rgba(76, 29, 149, 0.25))', border: '1px solid rgba(139, 92, 246, 0.35)', borderRadius: '20px', padding: '20px', boxShadow: '0 8px 25px rgba(139, 92, 246, 0.15)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
              <span style={{ fontSize: '1.1rem' }}>🎯</span>
              <h3 style={{ color: '#fff', fontSize: '1.05rem', fontWeight: 900, margin: 0 }}>Highest Checkout</h3>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {statLeaders.highestCheckout.map((p, idx) => (
                <div key={p.id || idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', borderRadius: '10px', background: 'rgba(255,255,255,0.03)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <span style={{ fontWeight: 800, color: '#38bdf8', fontSize: '0.85rem' }}>{idx + 1}</span>
                    <div>
                      <div style={{ fontWeight: 800, color: '#fff', fontSize: '0.9rem', textDecoration: 'underline' }}>{p.username}</div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{p.divisionName}</div>
                    </div>
                  </div>
                  <span style={{ fontWeight: 900, color: '#38bdf8', fontSize: '1.05rem' }}>{p.highestCheckout}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function Season9CountdownCard() {
  const [timeLeft, setTimeLeft] = useState({ days: 0, hours: 0, minutes: 0, seconds: 0, isEnded: false });

  useEffect(() => {
    const updateCountdown = () => {
      const now = new Date();
      const target = new Date('2027-01-29T18:00:00');

      const diff = target - now;
      if (diff <= 0) {
        setTimeLeft({ days: 0, hours: 0, minutes: 0, seconds: 0, isEnded: true });
      } else {
        const days = Math.floor(diff / (1000 * 60 * 60 * 24));
        const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
        const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
        const seconds = Math.floor((diff % (1000 * 60)) / 1000);
        setTimeLeft({ days, hours, minutes, seconds, isEnded: false });
      }
    };

    updateCountdown();
    const timer = setInterval(updateCountdown, 1000);
    return () => clearInterval(timer);
  }, []);

  const format2Digits = (n) => String(n).padStart(2, '0');

  return (
    <div className="card animate-fade-in-up" style={{
      background: 'linear-gradient(135deg, rgba(28, 16, 56, 0.94), rgba(18, 11, 40, 0.96))',
      border: '1px solid rgba(168, 85, 247, 0.45)',
      borderRadius: '20px',
      padding: '20px 24px',
      marginBottom: '24px',
      boxShadow: '0 12px 36px rgba(0, 0, 0, 0.5), 0 0 25px rgba(139, 92, 246, 0.18), inset 0 1px 0 rgba(255, 255, 255, 0.12)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
      gap: '16px'
    }}>
      <div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
          <span style={{ fontSize: '1.2rem' }}>⏳</span>
          <h3 style={{ color: '#fff', fontSize: '1.25rem', fontWeight: 900, margin: 0 }}>
            Season 9 Countdown
          </h3>
          <span className="badge" style={{ background: 'rgba(56, 189, 248, 0.25)', color: '#7dd3fc', border: '1px solid rgba(56, 189, 248, 0.4)', fontWeight: 800 }}>
            Season 9 Live • Closes 29th Jan @ 6:00 PM
          </span>
        </div>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', margin: 0 }}>
          Season 9 is now live! Submit all league match results before Friday 29th January 2027 at 6:00 PM.
        </p>
      </div>

      <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
        {timeLeft.isEnded ? (
          <div style={{ fontSize: '1.4rem', fontWeight: 900, color: '#ef4444' }}>
            🏁 Season 9 Closed!
          </div>
        ) : (
          <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
            <div style={{ background: 'rgba(15, 23, 42, 0.75)', borderRadius: '12px', padding: '10px 14px', textAlign: 'center', minWidth: '60px', border: '1px solid rgba(139, 92, 246, 0.4)' }}>
              <div style={{ fontSize: '1.5rem', fontWeight: 900, color: '#38bdf8', fontFamily: 'monospace', lineHeight: 1.1 }}>{format2Digits(timeLeft.days)}</div>
              <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase', marginTop: '2px' }}>Days</div>
            </div>
            <div style={{ fontSize: '1.2rem', fontWeight: 900, color: 'rgba(255,255,255,0.4)' }}>:</div>
            <div style={{ background: 'rgba(15, 23, 42, 0.75)', borderRadius: '12px', padding: '10px 14px', textAlign: 'center', minWidth: '60px', border: '1px solid rgba(139, 92, 246, 0.4)' }}>
              <div style={{ fontSize: '1.5rem', fontWeight: 900, color: '#38bdf8', fontFamily: 'monospace', lineHeight: 1.1 }}>{format2Digits(timeLeft.hours)}</div>
              <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase', marginTop: '2px' }}>Hours</div>
            </div>
            <div style={{ fontSize: '1.2rem', fontWeight: 900, color: 'rgba(255,255,255,0.4)' }}>:</div>
            <div style={{ background: 'rgba(15, 23, 42, 0.75)', borderRadius: '12px', padding: '10px 14px', textAlign: 'center', minWidth: '60px', border: '1px solid rgba(139, 92, 246, 0.4)' }}>
              <div style={{ fontSize: '1.5rem', fontWeight: 900, color: '#38bdf8', fontFamily: 'monospace', lineHeight: 1.1 }}>{format2Digits(timeLeft.minutes)}</div>
              <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase', marginTop: '2px' }}>Mins</div>
            </div>
            <div style={{ fontSize: '1.2rem', fontWeight: 900, color: 'rgba(255,255,255,0.4)' }}>:</div>
            <div style={{ background: 'rgba(15, 23, 42, 0.75)', borderRadius: '12px', padding: '10px 14px', textAlign: 'center', minWidth: '60px', border: '1px solid rgba(139, 92, 246, 0.4)' }}>
              <div style={{ fontSize: '1.5rem', fontWeight: 900, color: '#fbbf24', fontFamily: 'monospace', lineHeight: 1.1 }}>{format2Digits(timeLeft.seconds)}</div>
              <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase', marginTop: '2px' }}>Secs</div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
