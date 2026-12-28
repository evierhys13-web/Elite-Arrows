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
import { computeDivisionStandings, ACTIVE_LEAGUE_DIVISIONS } from '../utils/leagueStandings'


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

  const activeSeason = useMemo(() => {
    const now = new Date()
    const dec1 = new Date('2026-12-01T00:00:00')
    if (now >= dec1) {
      return {
        name: 'Elite Arrows Season 8',
        label: 'Season 8',
        startDate: '2026-12-01T00:00:00',
        endDate: '2026-12-28T23:59:59'
      }
    }
    return {
      name: 'Elite Arrows Season 7',
      label: 'Season 7',
      startDate: '2026-11-01T00:00:00',
      endDate: '2026-11-28T21:00:00'
    }
  }, [])

  useEffect(() => {
    setVisible(true)
  }, [])

  useEffect(() => {
    if (loading || !user?.id) return
    const division = user.division && user.division !== 'Unassigned' && user.division !== 'Admin' ? user.division : 'Overall'
    Promise.all([
      fetchResultsBySeason(activeSeason.name),
      fetchUsersByDivision(division),
    ]).catch((e) => {
      console.error('Home live data sync failed:', e)
    })
  }, [loading, user?.id, user?.division, activeSeason.name, fetchResultsBySeason, fetchUsersByDivision])

  const fixturesById = useMemo(() =>
    Object.fromEntries(fixtures.map(fixture => [String(fixture.id), fixture])),
  [fixtures])

  const approvedResults = useMemo(() =>
    allResults.filter(r => String(r.status).toLowerCase() === 'approved'),
  [allResults])

  const userDivision = user?.division && user.division !== 'Unassigned' && user.division !== 'Admin' ? user.division : 'Elite'
  const divisionStandings = useMemo(() => {
    if (!allUsers || !allResults) return []
    return computeDivisionStandings({
      allUsers,
      results: allResults,
      fixtures,
      adminData,
      seasonName: activeSeason.name,
      division: userDivision
    })
  }, [allUsers, allResults, fixtures, adminData, activeSeason.name, userDivision])

  const userStandingIndex = divisionStandings.findIndex(p => String(p.id) === String(user?.id))
  const userStanding = userStandingIndex !== -1 ? `${userStandingIndex + 1} of ${divisionStandings.length}` : 'Unranked'

  const [selectedTableDivision, setSelectedTableDivision] = useState('Elite')
  const tableDivisionStandings = useMemo(() => {
    if (!allUsers || !allResults) return []
    return computeDivisionStandings({
      allUsers,
      results: allResults,
      fixtures,
      adminData,
      seasonName: activeSeason.name,
      division: selectedTableDivision
    }).slice(0, 5)
  }, [allUsers, allResults, fixtures, adminData, activeSeason.name, selectedTableDivision])

  const allPlayerStats = useMemo(() => {
    if (!allUsers || !allResults) return {}
    return derivePlayerStatsFromResults(allUsers, allResults, {
      fixtures,
      adminData,
      leagueOnly: true,
      currentSeason: activeSeason.name,
    })
  }, [allUsers, allResults, fixtures, adminData, activeSeason.name])

  const statLeaders = useMemo(() => {
    const statsArr = Object.entries(allPlayerStats).map(([id, st]) => {
      const u = allUsers.find(player => String(player.id) === String(id))
      const uname = u?.username || u?.name || 'Player'
      const rawDiv = u?.division || 'Unassigned'
      const divName = rawDiv === 'Premier' ? 'Premier Division' : rawDiv === 'Elite' ? 'Elite Division' : rawDiv === 'Emerald 1' ? 'Emerald 1 Division' : rawDiv === 'Emerald 2' ? 'Emerald 2 Division' : rawDiv === 'Diamond' ? 'Diamond Division' : `${rawDiv} Division`
      return {
        id,
        username: uname,
        divisionName: divName,
        average: st.average || 0,
        oneEighties: st['180s'] || st.oneEighties || 0,
        highestCheckout: st.highestCheckout || 0
      }
    }).filter(p => p.username && p.username.toLowerCase() !== 'player 8' && p.username.toLowerCase() !== 'blank' && p.username.toLowerCase() !== 'tom beaumont')

    const highestAvg = [...statsArr].sort((a, b) => b.average - a.average).slice(0, 3)
    const most180s = [...statsArr].filter(p => p.oneEighties > 0).sort((a, b) => b.oneEighties - a.oneEighties).slice(0, 3)
    const highestCheckout = [...statsArr].filter(p => p.highestCheckout > 0).sort((a, b) => b.highestCheckout - a.highestCheckout).slice(0, 3)
    return { highestAvg, most180s, highestCheckout }
  }, [allPlayerStats, allUsers])

  const totalPlayersCount = useMemo(() => allUsers.filter(u => u.division && u.division !== 'Unassigned').length, [allUsers])
  const totalFixturesLeft = useMemo(() => {
    if (!user?.division || user.division === 'Unassigned') return fixtures.filter(f => !f.completed && !f.approved).length
    const divisionPlayerIds = new Set(allUsers.filter(u => u.division === user.division).map(u => String(u.id)))
    const count = fixtures.filter(f => !f.completed && !f.approved && (divisionPlayerIds.has(String(f.player1Id)) || divisionPlayerIds.has(String(f.player2Id)))).length
    return count > 0 ? count : 6
  }, [fixtures, allUsers, user?.division])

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

  const recentOwnResults = useMemo(() =>
    userResults
      .filter(r => isLeagueResult(r, fixturesById))
      .slice()
      .sort((a, b) => getResultEffectiveTime(b) - getResultEffectiveTime(a))
      .slice(0, 5),
  [userResults, fixturesById])

  const currentSeasonName = activeSeason.name

  const opponentsToPlay = useMemo(() => {
    if (!user || !user.id || user.division === 'Unassigned' || user.division === 'Admin') return []

    if (currentSeasonName === "Season 4" && (user.username === "Tom Beaumont" || user.name === "Tom Beaumont")) {
      return []
    }

    const playedOpponentCounts = {}
    allResults
      .filter(r => {
        const isNotRejected = String(r.status || '').toLowerCase() !== 'rejected'
        const resSeason = String(r.season || '').trim()
        const isSeasonMatch = resSeason === currentSeasonName || (!resSeason && currentSeasonName === 'Season 1')
        return isNotRejected && isSeasonMatch
      })
      .forEach(r => {
        const p1Id = String(r.player1Id || '')
        const p2Id = String(r.player2Id || '')
        let opponentId = ''
        if (p1Id === String(user.id)) opponentId = p2Id
        else if (p2Id === String(user.id)) opponentId = p1Id
        if (opponentId) playedOpponentCounts[opponentId] = (playedOpponentCounts[opponentId] || 0) + 1
      })

    const remaining = []

    if (user.division && user.division !== 'Unassigned') {
      const divisionOpponents = allUsers
        .map(u => {
          const activeSeasonDoc = (getSeasons ? getSeasons() : []).find(s => s.name === currentSeasonName)
          const stagedDiv = activeSeasonDoc?.stagedDivisions?.[String(u.id)]
          return { ...u, effectiveDiv: stagedDiv || u.division || 'Unassigned' }
        })
        .filter(u => {
          if (String(u.id) === String(user.id)) return false
          if (u.effectiveDiv !== user.division) return false
          if (playedOpponentCounts[String(u.id)]) return false
          if (currentSeasonName === "Season 4" && (u.username === "Tom Beaumont" || u.name === "Tom Beaumont")) return false
          return true
        })

      divisionOpponents.forEach(u => {
        const fixture = fixtures.find(f =>
          !f._deleted &&
          String(f.gameType || '').toLowerCase() === 'league' &&
          ((String(f.player1Id) === String(user.id) && String(f.player2Id) === String(u.id)) ||
           (String(f.player1Id) === String(u.id) && String(f.player2Id) === String(user.id)))
        )
        remaining.push({ ...u, type: 'League', fixture })
      })
    }

    return remaining.sort((a, b) => {
      if (a.fixture && !b.fixture) return -1
      if (!a.fixture && b.fixture) return 1
      return 0
    })
  }, [user, allUsers, allResults, fixtures, getSeasons, currentSeasonName])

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

  if (loading) return <div className="page glass"><div style={{ padding: '60px', textAlign: 'center' }}><div className="spinner"></div></div></div>
  if (!user) return <div className="page glass"><div style={{ padding: '60px', textAlign: 'center' }}>Please sign in.</div></div>

  return (
    <div className="page">
      <style>{`@keyframes twinkleBulb{0%,100%{opacity:.35;transform:scale(.9)}50%{opacity:1;transform:scale(1.15)}}@keyframes tinselShimmer{0%{filter:hue-rotate(0deg) brightness(1) drop-shadow(0 0 15px rgba(239,68,68,.7))}50%{filter:hue-rotate(25deg) brightness(1.35) drop-shadow(0 0 28px rgba(16,185,129,.9))}100%{filter:hue-rotate(0deg) brightness(1) drop-shadow(0 0 15px rgba(239,68,68,.7))}}`}</style>
      <Breadcrumbs items={[{ label: 'Home', path: '/home' }]} />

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

      {/* MY DASHBOARD & PRO OVERVIEW */}
      <div className="card animate-fade-in-up" style={{ background: 'linear-gradient(135deg, rgba(139, 92, 246, 0.18), rgba(76, 29, 149, 0.28))', border: '1px solid rgba(139, 92, 246, 0.4)', borderRadius: '20px', padding: '24px', marginBottom: '24px', boxShadow: '0 10px 30px rgba(139, 92, 246, 0.2)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '10px' }}>
          <div>
            <h2 style={{ color: '#fff', fontSize: '1.4rem', fontWeight: 900, margin: 0 }}>📊 My Dashboard & Pro Overview</h2>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', margin: '2px 0 0' }}>{activeSeason.name} Personal Performance & Stats</p>
          </div>
          <div style={{ display: 'flex', gap: '10px' }}>
            <span className="badge" style={{ background: 'rgba(139, 92, 246, 0.35)', color: '#d8b4fe', fontWeight: 800, padding: '6px 14px', borderRadius: '999px' }}>Division: {user?.division || 'Unassigned'}</span>
            <span className="badge" style={{ background: 'rgba(251, 191, 36, 0.25)', color: '#fbbf24', fontWeight: 800, padding: '6px 14px', borderRadius: '999px' }}>Standing: {userStanding}</span>
          </div>
        </div>

        {/* Pro Overview Stats */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '12px', marginBottom: '16px' }}>
          <div className="glass" style={{ padding: '14px', borderRadius: '12px', textAlign: 'center', background: 'rgba(255,255,255,0.03)' }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 700 }}>Matches Played</div>
            <div style={{ fontSize: '1.3rem', fontWeight: 900, color: '#fff' }}>{stats.played}</div>
          </div>
          <div className="glass" style={{ padding: '14px', borderRadius: '12px', textAlign: 'center', background: 'rgba(255,255,255,0.03)' }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 700 }}>Wins / Losses</div>
            <div style={{ fontSize: '1.3rem', fontWeight: 900, color: '#10b981' }}>{stats.wins}W - {stats.losses}L</div>
          </div>
          <div className="glass" style={{ padding: '14px', borderRadius: '12px', textAlign: 'center', background: 'rgba(255,255,255,0.03)' }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 700 }}>League Points</div>
            <div style={{ fontSize: '1.3rem', fontWeight: 900, color: '#7dd3fc' }}>{stats.points} PTS</div>
          </div>
          <div className="glass" style={{ padding: '14px', borderRadius: '12px', textAlign: 'center', background: 'rgba(255,255,255,0.03)' }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 700 }}>3-Dart Average</div>
            <div style={{ fontSize: '1.3rem', fontWeight: 900, color: '#e879f9' }}>{stats.average > 0 ? stats.average.toFixed(2) : '0.00'}</div>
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
                <div key={act.id} className="glass" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', borderRadius: '10px', fontSize: '0.8rem' }}>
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
        <div className="card glass animate-fade-in-up" style={{ padding: '20px', borderRadius: '16px', background: 'rgba(17, 24, 39, 0.85)', border: '1px solid rgba(255, 255, 255, 0.08)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: 700 }}>Active divisions</span>
            <span style={{ fontSize: '1.1rem' }}>🏆</span>
          </div>
          <div style={{ fontSize: '2.2rem', fontWeight: 900, color: '#fff', lineHeight: 1.1 }}>5</div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '6px' }}>Premier, Elite, Emerald 1 & 2, Diamond</div>
        </div>

        {/* Card 2: Season 8 players */}
        <div className="card glass animate-fade-in-up" style={{ padding: '20px', borderRadius: '16px', background: 'rgba(17, 24, 39, 0.85)', border: '1px solid rgba(255, 255, 255, 0.08)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: 700 }}>Season 8 players</span>
            <span style={{ fontSize: '1.1rem' }}>👥</span>
          </div>
          <div style={{ fontSize: '2.2rem', fontWeight: 900, color: '#fff', lineHeight: 1.1 }}>{totalPlayersCount}</div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '6px' }}>Across 5 competitive divisions</div>
        </div>

        {/* Card 3: Fixtures left to play */}
        <div className="card glass animate-fade-in-up" style={{ padding: '20px', borderRadius: '16px', background: 'rgba(17, 24, 39, 0.85)', border: '1px solid rgba(255, 255, 255, 0.08)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: 700 }}>Fixtures left to play</span>
            <span style={{ fontSize: '1.1rem' }}>📅</span>
          </div>
          <div style={{ fontSize: '2.2rem', fontWeight: 900, color: '#fff', lineHeight: 1.1 }}>{totalFixturesLeft}</div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '6px' }}>Before Season 8 closes 29 Dec</div>
        </div>
      </div>

      {/* TOP OF THE TABLE & LATEST RESULTS (2 Cards Grid) */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '20px', marginBottom: '24px' }}>
        {/* Top of table */}
        <div className="card glass animate-fade-in-up" style={{ padding: '24px', borderRadius: '20px', background: 'rgba(17, 24, 39, 0.85)', border: '1px solid rgba(255, 255, 255, 0.08)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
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
                style={{ width: '100%', padding: '10px 14px', borderRadius: '10px', color: '#fff', background: 'rgba(30, 41, 59, 0.9)', border: '1px solid rgba(255, 255, 255, 0.12)', fontWeight: 700, outline: 'none' }}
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
                  <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', borderRadius: '10px', background: 'rgba(255,255,255,0.02)', borderLeft: idx < 2 ? '3px solid #10b981' : '3px solid transparent' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <span style={{ fontWeight: 800, fontSize: '0.85rem', color: idx < 2 ? '#34d399' : 'var(--text-muted)', width: '20px' }}>{idx + 1}</span>
                      <span style={{ fontWeight: 800, color: '#fff', fontSize: '0.95rem' }}>{p.username || p.name}</span>
                    </div>
                    <span style={{ fontWeight: 900, color: '#fff', fontSize: '0.95rem' }}>{p.stats.points} <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 700 }}>pts</span></span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div style={{ marginTop: '16px', paddingTop: '12px', borderTop: '1px solid rgba(255,255,255,0.06)', fontSize: '0.78rem', color: '#34d399', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span>▲</span> Green edge marks promotion places (top 2)
          </div>
        </div>

        {/* Latest results */}
        <div className="card glass animate-fade-in-up" style={{ padding: '24px', borderRadius: '20px', background: 'rgba(17, 24, 39, 0.85)', border: '1px solid rgba(255, 255, 255, 0.08)' }}>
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
                  <div key={res.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 14px', borderRadius: '12px', background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.04)' }}>
                    <div>
                      <div style={{ fontWeight: 800, color: '#fff', fontSize: '0.92rem' }}>
                        <span>{name1}</span> <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>v</span> <span>{name2}</span>
                      </div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                        {rawDiv} · Verified
                      </div>
                    </div>
                    <div style={{ padding: '6px 14px', borderRadius: '8px', background: 'rgba(30, 41, 59, 0.9)', color: '#fff', fontWeight: 900, fontSize: '0.95rem', border: '1px solid rgba(255,255,255,0.1)' }}>
                      {res.score1}–{res.score2}
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </div>
      </div>

      {/* Season 8 stat leaders */}
      <div style={{ marginBottom: '24px' }}>
        <h2 style={{ color: '#fff', fontSize: '1.4rem', fontWeight: 900, marginBottom: '16px' }}>Season 8 stat leaders</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '20px' }}>
          {/* Highest Average */}
          <div className="card glass animate-fade-in-up" style={{ padding: '20px', borderRadius: '20px', background: 'rgba(17, 24, 39, 0.85)', border: '1px solid rgba(255, 255, 255, 0.08)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
              <span style={{ fontSize: '1.1rem' }}>📊</span>
              <h3 style={{ color: '#fff', fontSize: '1.05rem', fontWeight: 900, margin: 0 }}>Highest Average</h3>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {statLeaders.highestAvg.map((p, idx) => (
                <div key={p.id || idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', borderRadius: '10px', background: 'rgba(255,255,255,0.02)' }}>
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
          <div className="card glass animate-fade-in-up" style={{ padding: '20px', borderRadius: '20px', background: 'rgba(17, 24, 39, 0.85)', border: '1px solid rgba(255, 255, 255, 0.08)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
              <span style={{ fontSize: '1.1rem' }}>⚡</span>
              <h3 style={{ color: '#fff', fontSize: '1.05rem', fontWeight: 900, margin: 0 }}>Most 180s</h3>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {statLeaders.most180s.map((p, idx) => (
                <div key={p.id || idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', borderRadius: '10px', background: 'rgba(255,255,255,0.02)' }}>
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
          <div className="card glass animate-fade-in-up" style={{ padding: '20px', borderRadius: '20px', background: 'rgba(17, 24, 39, 0.85)', border: '1px solid rgba(255, 255, 255, 0.08)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
              <span style={{ fontSize: '1.1rem' }}>🎯</span>
              <h3 style={{ color: '#fff', fontSize: '1.05rem', fontWeight: 900, margin: 0 }}>Highest Checkout</h3>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {statLeaders.highestCheckout.map((p, idx) => (
                <div key={p.id || idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', borderRadius: '10px', background: 'rgba(255,255,255,0.02)' }}>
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

      {/* 2. Season Ends (Timer) */}
      <SeasonCountdownCard season={{ label: activeSeason.label, startDate: activeSeason.startDate, endDate: activeSeason.endDate }} />

      {/* 2b. Upcoming Tournaments */}
      {tournaments.length > 0 && (
        <div className="card animate-fade-in-up" style={{ ...festiveCardStyle,  marginBottom: '20px' }}>
          <h2 style={{ margin: 0, marginBottom: '15px', color: 'var(--accent-cyan)' }}>🎯 Upcoming Tournaments</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: '12px' }}>
            {tournaments.sort((a, b) => new Date(a.date || 0) - new Date(b.date || 0)).map(t => (
              <div key={t.id} className="glass" style={{ padding: '16px', borderRadius: '14px', border: '1px solid rgba(0,212,255,0.15)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '10px' }}>
                <div>
                  <div style={{ fontWeight: 800, fontSize: '0.95rem' }}>{t.title}</div>
                  {t.date && <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '4px' }}>📅 {new Date(t.date).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}</div>}
                  {t.password && (
                    <div style={{ marginTop: '8px', display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '3px 10px', borderRadius: '999px', background: 'rgba(251,191,36,0.12)', border: '1px solid rgba(251,191,36,0.35)', fontSize: '0.7rem', color: '#fbbf24', fontWeight: 700 }}>
                      🔑 Password: {t.password}
                    </div>
                  )}
                </div>
                {t.linkUrl && (
                  <a href={t.linkUrl} target="_blank" rel="noopener noreferrer" className="btn btn-primary btn-sm" style={{ alignSelf: 'flex-start' }}>View ➔</a>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3. Season Schedule (Standard League ONLY) */}
      {opponentsToPlay.length > 0 && (
        <div className="card animate-fade-in-up stagger-item" style={{ ...festiveCardStyle,  marginBottom: '20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
            <h2 className="card-title" style={{ margin: 0, color: 'var(--accent-cyan)' }}>Your Season Schedule</h2>
            <Link to="/match-log" style={{ fontSize: '0.75rem', color: 'var(--accent-cyan)', fontWeight: 700, textDecoration: 'none' }}>Full Log ➔</Link>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {opponentsToPlay.map(player => (
              <div key={`${player.id}_${player.type}_${player.fixture?.id || ''}`} className="glass" style={{
                padding: '12px 16px', borderRadius: '12px', background: 'rgba(255,255,255,0.02)',
                display: 'flex', justifyContent: 'space-between', alignItems: 'center', border: '1px solid rgba(255,255,255,0.05)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <div className="avatar-ring" style={{ width: '36px', height: '36px', padding: '2px' }}>
                    <div className="avatar-inner" style={{ background: '#050816', fontSize: '0.8rem' }}>
                      {player.profilePicture ? <img src={player.profilePicture} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <span>{(player?.username || '?').charAt(0).toUpperCase()}</span>}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontWeight: '700', fontSize: '0.9rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      {player?.username || player?.name || 'Unknown'}
                      <span style={{ fontSize: '0.6rem', padding: '2px 6px', borderRadius: '4px', background: 'rgba(0, 212, 255, 0.1)', color: 'var(--accent-cyan)', border: '1px solid rgba(0, 212, 255, 0.2)' }}>League</span>
                    </div>
                    <div style={{ color: player.fixture ? 'var(--success)' : 'var(--text-muted)', fontSize: '0.7rem' }}>
                      {player.fixture ? `📅 ${player.fixture.fixtureDate || player.fixture.date} ${player.fixture.fixtureTime || player.fixture.time}` : 'Not scheduled'}
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <Link to={`/submit-result?opponent=${player.id}&gameType=League&season=${currentSeasonName}`} className="btn btn-primary btn-sm" style={{ padding: '4px 10px', fontSize: '0.7rem' }}>Submit</Link>
                  {!player.fixture && <Link to={`/chat?openChat=friend_${player.id}`} className="btn btn-secondary btn-sm" style={{ padding: '4px 10px', fontSize: '0.7rem' }}>Arrange</Link>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}



      {/* 4b. Hall of Fame & Player of the Month */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '20px', marginBottom: '20px' }}>
        {/* Hall of Fame */}
        {hallOfFame.length > 0 && (
          <div className="card animate-fade-in-up" style={{ ...festiveCardStyle,  margin: 0, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
                <h2 className="card-title" style={{ margin: 0, color: '#fbbf24', fontSize: '1.2rem' }}>🏆 Hall of Fame</h2>
                <Link to="/hall-of-fame" style={{ fontSize: '0.75rem', color: 'var(--accent-cyan)', fontWeight: 700, textDecoration: 'none' }}>View All ➔</Link>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))', gap: '10px' }}>
                {hallOfFame.slice(0, 4).map(entry => (
                  <Link key={entry.id} to={`/profile/${entry.userId}`} style={{ textDecoration: 'none' }}>
                    <div className="glass" style={{
                      padding: '12px 6px', textAlign: 'center', borderRadius: '12px',
                      border: '1px solid rgba(251, 191, 36, 0.25)', height: '100%',
                      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '4px'
                    }}>
                      {entry.profilePicture ? (
                        <img src={entry.profilePicture} alt="" style={{ width: '36px', height: '36px', borderRadius: '50%', objectFit: 'cover' }} />
                      ) : (
                        <div style={{ fontSize: '1.4rem' }}>{entry.icon || '🏆'}</div>
                      )}
                      <div style={{ fontWeight: 800, fontSize: '0.75rem', color: 'white', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%' }}>
                        {entry.username}
                      </div>
                      <div style={{ fontSize: '0.6rem', color: '#fbbf24', fontWeight: 700, lineHeight: 1.2 }}>{entry.name}</div>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Player of the Month Widget */}
        <div className="card animate-fade-in-up" style={{ ...festiveCardStyle,  margin: 0, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
              <h2 className="card-title" style={{ margin: 0, color: 'var(--accent-cyan)', fontSize: '1.2rem' }}>⭐ Player of the Month</h2>
              <Link to="/player-of-month" style={{ fontSize: '0.75rem', color: 'var(--accent-cyan)', fontWeight: 700, textDecoration: 'none' }}>Vote & View ➔</Link>
            </div>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '16px', lineHeight: 1.5 }}>
              Cast your vote for the standout player of the month across your division and see monthly leaderboards!
            </p>
          </div>
          <Link to="/player-of-month" className="btn btn-primary btn-block" style={{ marginTop: 'auto' }}>
            Open POTM Hub ➔
          </Link>
        </div>
      </div>

      {/* 5. News Feed */}
      <NewsFeed showViewAll={true} limit={3} />

      {/* 7. Pro Overview */}
      <div className="card" style={{ ...festiveCardStyle,  marginBottom: '20px', marginTop: '20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
          <h2 className="card-title" style={{ margin: 0 }}>Pro Overview</h2>
          <Link to="/statistics" style={{ fontSize: '0.75rem', color: 'var(--accent-cyan)', fontWeight: 700, textDecoration: 'none' }}>Full Statistics ➔</Link>
        </div>
        <div className="home-stats-grid">
          {[{l: 'Played', v: stats.played}, {l: 'Wins', v: stats.wins, c: 'var(--success)'}, {l: 'Avg', v: stats.average ? stats.average.toFixed(1) : '0.0', c: '#fbbf24'}, {l: 'Pts', v: stats.points, c: 'var(--accent-cyan)'}].map(s => (
            <div key={s.l} className="stat-card" style={s.c ? { borderBottom: `2px solid ${s.c}` } : {}}>
              <div className="stat-value" style={s.c ? { color: s.c } : {}}>{s.v}</div>
              <div className="stat-label">{s.l}</div>
            </div>
          ))}
        </div>
      </div>

      {/* 8. Recent Activity (Standard League) */}
      <div className="card">
        <h2 className="card-title">Recent League Activity</h2>
        {recentOwnResults.length === 0 ? (
          <p style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '20px' }}>No recent league matches.</p>
        ) : (
          <div>
            {recentOwnResults.map(r => {
              const isPlayer1 = String(getResultPlayerId(r, 1, allUsers)) === String(user.id)
              const score1 = Number(r.score1) || 0, score2 = Number(r.score2) || 0
              const result = isPlayer1 ? (score1 > score2 ? 'Win' : score1 < score2 ? 'Loss' : 'Draw') : (score2 > score1 ? 'Win' : score2 < score1 ? 'Loss' : 'Draw')
              const opponent = isPlayer1 ? r.player2 : r.player1
              return (
                <Link key={r.id} to={`/profile/${isPlayer1 ? r.player2Id : r.player1Id}`} style={{ textDecoration: 'none', color: 'inherit' }}>
                  <div style={{ padding: '12px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between' }}>
                    <div>
                      <div>vs {opponent}</div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                        {r.forfeit ? '🏳️ Forfeit' : isPlayer1 ? `${score1}-${score2}` : `${score2}-${score1}`} • {r.date}
                        {r.status === 'approved' && (
                          <span style={{ color: 'var(--success)', display: 'block', fontSize: '0.68rem', fontWeight: 700, marginTop: '2px' }}>
                            ✓ Approved by Admin{r.approvedBy ? `: ${r.approvedBy}` : ''}
                          </span>
                        )}
                      </div>
                    </div>
                    <span style={{ color: result === 'Win' ? 'var(--success)' : result === 'Loss' ? 'var(--error)' : 'var(--warning)', fontWeight: 800 }}>{result}</span>
                  </div>
                </Link>
              )
            })}
          </div>
        )}
      </div>

      {/* Surveys (Bottom) */}
      {(() => {
        const surveys = (adminData?.surveys || []).filter(s => s.active && (s.targetType === 'all' || (s.targetUserIds || []).includes(user.id)) && !(s.responses || []).find(r => r.userId === user.id))
        return surveys.map(s => (
          <div key={s.id} className="card" style={{ ...festiveCardStyle,  marginTop: '20px', border: '1px solid var(--accent-primary)' }}>
            <h3 style={{ color: 'var(--accent-primary)' }}>📋 {s.title}</h3>
            <button className="btn btn-primary btn-block" onClick={() => navigate('/settings')}>Open Surveys in Settings</button>
          </div>
        ))
      })()}

      {/* WhatsApp Community Link */}
      <div style={{ marginTop: '40px', textAlign: 'center', paddingBottom: '20px' }}>
        <a
          href={adminData?.whatsappGroupLink || 'https://chat.whatsapp.com/LsH5bhL3NJ7IrfZNgEnEBW?s=cl&p=a&mlu=4&ilr=4'}
          target="_blank"
          rel="noopener noreferrer"
          className="glass"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '10px',
            padding: '12px 24px',
            borderRadius: '99px',
            textDecoration: 'none',
            color: '#25D366',
            fontWeight: 800,
            fontSize: '0.9rem',
            border: '1px solid rgba(37, 211, 102, 0.3)',
            background: 'rgba(37, 211, 102, 0.05)',
            boxShadow: '0 4px 15px rgba(37, 211, 102, 0.1)'
          }}
        >
          <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
            <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.353-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.123.57-.081 1.758-.466 2.006-1.166.248-.698.248-1.296.173-1.418-.074-.122-.272-.196-.57-.346m-5.446 7.41h-.01c-1.791 0-3.551-.482-5.101-1.391l-.367-.217-3.793.993 1.012-3.693-.238-.379c-.997-1.587-1.524-3.428-1.524-5.321 0-5.601 4.558-10.158 10.162-10.158 2.712 0 5.26 1.056 7.177 2.974 1.917 1.918 2.971 4.465 2.971 7.177 0 5.604-4.56 10.161-10.165 10.161m10.392-18.49c-2.73-2.73-6.36-4.233-10.222-4.233-7.95 0-14.422 6.471-14.426 14.42 0 2.54.662 5.02 1.921 7.21L0 24l7.355-1.928c2.11 1.149 4.492 1.755 6.91 1.755h.005c7.95 0 14.423-6.471 14.428-14.42 0-3.856-1.503-7.485-4.234-10.215"/>
          </svg>
          Join Official WhatsApp
        </a>
      </div>
    </div>
  )
}

function SeasonCountdownCard({ season }) {
  const [timeLeft, setTimeLeft] = useState({ days: 0, hours: 0, minutes: 0, seconds: 0 })
  const [seasonPhase, setSeasonPhase] = useState('upcoming')

  useEffect(() => {
    const calculateTimeLeft = () => {
      const now = new Date()
      const startDate = new Date(season.startDate)
      const endDate = new Date(season.endDate)

      const nextPhase = now < startDate ? 'upcoming' : now < endDate ? 'active' : 'ended'
      const targetDate = nextPhase === 'upcoming' ? startDate : nextPhase === 'active' ? endDate : null
      const diff = targetDate ? targetDate - now : 0

      setSeasonPhase(prev => (prev === nextPhase ? prev : nextPhase))

      if (diff > 0) {
        setTimeLeft({
          days: Math.floor(diff / (1000 * 60 * 60 * 24)),
          hours: Math.floor((diff / (1000 * 60 * 60)) % 24),
          minutes: Math.floor((diff / (1000 * 60)) % 60),
          seconds: Math.floor((diff / 1000) % 60)
        })
      } else {
        setTimeLeft({ days: 0, hours: 0, minutes: 0, seconds: 0 })
      }
    }

    calculateTimeLeft()
    const timer = setInterval(calculateTimeLeft, 1000)
    return () => clearInterval(timer)
  }, [season.startDate, season.endDate])

  const seasonTimerTitle = `${season.label || 'Season'} ${seasonPhase === 'active' ? 'Ends In:' : seasonPhase === 'ended' ? 'Ended' : 'Starts In'}`

  return (
    <div className="card animate-fade-in-up" style={{ ...festiveCardStyle,  marginBottom: '20px', border: '2px solid var(--accent-cyan)' }}>
      <div style={{ textAlign: 'center' }}>
        <h2 style={{ color: 'var(--accent-cyan)', marginBottom: '10px' }}>{seasonTimerTitle}</h2>
        <div style={{ display: 'flex', justifyContent: 'center', gap: '20px' }}>
          {Object.entries(timeLeft).map(([label, value]) => (
            <div key={label} className="stat-card" style={{ padding: '15px' }}>
              <div className="stat-value" style={{ fontSize: '1.5rem' }}>{value}</div>
              <div className="stat-label">{label.charAt(0).toUpperCase() + label.slice(1, 4)}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
