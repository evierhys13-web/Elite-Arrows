import { useState, useMemo, Fragment, useCallback, useEffect } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContextInternal'
import { getResultPlayerId, isLeagueResult, isPlayoffResult, isSuperLeagueResult, isFriendlyLeagueResult } from '../utils/leagueResults'
import UserSearchSelect from '../components/UserSearchSelect'
import { db, doc, setDoc, getDocs, collection, deleteDoc, addDoc } from '../firebase'
import { useToast } from '../context/ToastContext'
import { ADMIN_EMAILS } from '../config'

export default function MatchLog() {
  const { user, getAllUsers, getFixtures, getResults, getCups, adminData, getSeasons, triggerDataRefresh, updateFixtures, searchUsers } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const { showToast } = useToast()

  const queryParams = new URLSearchParams(location.search)
  const queryPlayerId = queryParams.get('playerId')
  const queryCompetition = queryParams.get('competition')

  const isAdmin = user?.isAdmin || user?.isTournamentAdmin || user?.isCupAdmin || (user?.email && ADMIN_EMAILS.includes(user.email.toLowerCase()))

  const logAudit = async (action, details) => {
    try {
      await addDoc(collection(db, 'auditLogs'), {
        adminId: user.id,
        adminName: user.username,
        action,
        details,
        timestamp: new Date().toISOString()
      })
    } catch (e) { console.error('Audit log failed', e) }
  }
  const [activeTab, setActiveTab] = useState('toPlay')
  const [competition, setCompetition] = useState(queryCompetition || 'League') // 'League', 'Friendly Singles'
  const [targetPlayerId, setTargetPlayerId] = useState(queryPlayerId || user?.id)

  useEffect(() => {
    if (queryPlayerId) setTargetPlayerId(queryPlayerId)
    if (queryCompetition) setCompetition(queryCompetition)
  }, [queryPlayerId, queryCompetition])

  const [openSinglesEntries, setOpenSinglesEntries] = useState([])
  const [openDuoEntries, setOpenDuoEntries] = useState([])

  const cups = useMemo(() => {
    if (typeof getCups !== 'function') return []
    const data = getCups()
    return Array.isArray(data) ? data : []
  }, [getCups])

  useMemo(() => {
    const fetchData = async () => {
      try {
        const [sSnap, dSnap] = await Promise.all([
          getDocs(collection(db, 'openLeagueSingles')),
          getDocs(collection(db, 'openLeagueDuos'))
        ])
        setOpenSinglesEntries(sSnap.docs.map(d => ({ id: d.id, ...d.data() })))
        setOpenDuoEntries(dSnap.docs.map(d => ({ id: d.id, ...d.data() })))
      } catch (e) { console.error(e) }
    }
    fetchData()
  }, [])

  const allResults = getResults()
  const allUsers = getAllUsers()
  const baseFixtures = getFixtures() || []

  const getCompetitorDisplayName = (id, cup) => {
    if (!id) return 'Unknown'
    const targetCup = (cup?.id ? cups.find(c => String(c.id) === String(cup.id)) : null) || cups.find(c => c && Array.isArray(c.customTeams) && c.customTeams.some(t => String(t.id) === String(id)))

    const searchCustomTeams = (cObj) => {
      if (!cObj || !Array.isArray(cObj.customTeams)) return null
      const t = cObj.customTeams.find(team => String(team.id) === String(id))
      if (!t) return null
      if (t.teamName) return t.teamName
      const u1 = allUsers.find(u => String(u.id) === String(t.p1Id))
      const u2 = allUsers.find(u => String(u.id) === String(t.p2Id))
      if (u1 && u2) return `${u1.username} & ${u2.username}`
      return 'Doubles Team'
    }

    if (targetCup) {
      const name = searchCustomTeams(targetCup)
      if (name) return name
    }

    for (const c of cups) {
      const name = searchCustomTeams(c)
      if (name) return name
    }

    const duo = openDuoEntries.find(d => String(d.id) === String(id))
    if (duo) {
      if (duo.teamName) return duo.teamName
      const u1 = allUsers.find(u => String(u.id) === String(duo.p1Id))
      const u2 = allUsers.find(u => String(u.id) === String(duo.p2Id))
      if (u1 && u2) return `${u1.username} & ${u2.username}`
      return 'Doubles Team'
    }

    if (String(id).startsWith('team_')) return 'Doubles Team'

    const u = allUsers.find(user => String(user.id) === String(id))
    return u?.username || u?.name || (id.length > 20 ? 'Player' : id)
  }

  const activeCups = cups.filter(c => c && c.status !== 'completed')
  const activeCupIds = new Set(activeCups.map(c => String(c.id)))

  const explicitCupFixtures = baseFixtures.filter(f => f.cupId && activeCupIds.has(String(f.cupId)))
  const syntheticCupFixtures = []
  activeCups.forEach(cup => {
    if (!Array.isArray(cup.matches)) return
    cup.matches.forEach(m => {
      if (!m || !m.player1 || !m.player2 || m.winner) return
      const matchIdStr = String(m.id)
      const cupIdStr = String(cup.id)
      const hasFixture = explicitCupFixtures.some(f => String(f.cupId) === cupIdStr && String(f.matchId || f.id).includes(matchIdStr))
      if (!hasFixture) {
        const fmt = cup.roundFormats?.[m.round || 1] || { startScore: 501, bestOf: 3, firstTo: 2 }
        syntheticCupFixtures.push({
          id: `cup_${cup.id}_match_${m.id}`,
          cupId: cup.id,
          cupName: cup.name,
          matchId: m.id,
          round: m.round || 1,
          stage: m.stage || 'knockout',
          group: m.group || null,
          player1: m.player1,
          player1Id: m.player1,
          player2: m.player2,
          player2Id: m.player2,
          startScore: fmt.startScore || 501,
          bestOf: fmt.bestOf || 3,
          firstTo: fmt.firstTo || Math.ceil((fmt.bestOf || 3) / 2),
          status: 'accepted',
          isSynthetic: true
        })
      }
    })
  })

  const fixtures = [...baseFixtures.filter(f => !f.cupId), ...explicitCupFixtures, ...syntheticCupFixtures]
  const seasons = getSeasons()
  const fixturesById = Object.fromEntries(fixtures.map(fixture => [String(fixture.id), fixture]))
  
  const currentSeasonName = adminData?.currentSeason || 'Elite Arrows Season 6'
  const activeSeasonDoc = seasons.find(s => s.name === currentSeasonName)

  // Calculate effective user (with division for the active season)
  const targetRaw = allUsers.find(u => String(u.id) === String(targetPlayerId)) || user || {}
  const targetUser = useMemo(() => {
    if (!targetRaw.id) return {}
    const stagedDiv = activeSeasonDoc?.stagedDivisions?.[String(targetRaw.id)]
    return {
      ...targetRaw,
      division: stagedDiv || targetRaw.division || 'Unassigned'
    }
  }, [targetRaw, activeSeasonDoc])

  const isMe = String(targetUser.id) === String(user?.id)

  const handleRemoveFixture = async (fixtureId, opponentName) => {
    if (!window.confirm(`Are you sure you want to remove the scheduled game against ${opponentName}?`)) return
    try {
      await deleteDoc(doc(db, 'fixtures', String(fixtureId)))

      // Update local state
      const updatedFixtures = fixtures.filter(f => String(f.id) !== String(fixtureId))
      updateFixtures(updatedFixtures)

      await logAudit('REMOVE_FIXTURE_MATCHLOG', `Removed fixture ${fixtureId} between ${targetUser.username} and ${opponentName}`)
      showToast('Scheduled game removed', 'info')
      triggerDataRefresh('fixtures')
    } catch (e) {
      showToast('Error removing fixture: ' + e.message, 'error')
    }
  }

  const competitionResults = useMemo(() => {
    if (!targetUser.id) return []
    const userDuo = openDuoEntries.find(d => String(d.p1Id) === String(targetUser.id) || String(d.p2Id) === String(targetUser.id))
    const duoId = userDuo ? String(userDuo.id) : null

    return allResults
      .filter(r => {
        const p1Id = String(r.player1Id || '')
        const p2Id = String(r.player2Id || '')
        const t1Id = String(r.team1Id || r.player1Id || '')
        const t2Id = String(r.team2Id || r.player2Id || '')

        let isTargetMatch = false
        if (competition === 'League' || competition === 'Cup') {
          isTargetMatch = (p1Id === String(targetUser.id) || p2Id === String(targetUser.id))
        } else if (competition === 'Doubles League') {
          if (!duoId) return false
          isTargetMatch = (t1Id === duoId || t2Id === duoId)
        }

        const isApproved = String(r.status || '').toLowerCase() === 'approved'

        // Robust season matching
        const resSeason = String(r.season || '').trim()
        const isSeasonMatch = resSeason === currentSeasonName || (!resSeason && currentSeasonName === 'Season 1')

        const isOpen = isFriendlyLeagueResult(r)

        if (!isApproved || (!isSeasonMatch && !isOpen) || !isTargetMatch) return false

        if (competition === 'League') {
          return isLeagueResult(r, fixturesById) || isPlayoffResult(r, fixturesById)
        } else if (competition === 'Cup') {
          return String(r.gameType || '').toLowerCase() === 'cup' || !!r.cupId
        } else if (competition === 'Doubles League') {
          return String(r.gameType || '').toLowerCase().includes('doubles') || !!r.team1Id || !!r.team2Id
        }
        return false
      })
      .map(r => {
        const p1Id = String(r.player1Id || '')
        const p2Id = String(r.player2Id || '')
        const t1Id = String(r.team1Id || r.player1Id || '')
        const t2Id = String(r.team2Id || r.player2Id || '')

        let isTeam1 = false
        let opponentName = ''
        let opponentId = ''

        if (competition === 'Doubles League') {
          isTeam1 = (t1Id === duoId)
          opponentId = isTeam1 ? t2Id : t1Id
          const oppDuo = openDuoEntries.find(d => String(d.id) === String(opponentId))
          const oppP1 = oppDuo ? allUsers.find(u => String(u.id) === String(oppDuo.p1Id)) : null
          const oppP2 = oppDuo ? allUsers.find(u => String(u.id) === String(oppDuo.p2Id)) : null
          opponentName = oppDuo?.teamName || (oppP1 && oppP2 ? `${oppP1.username} & ${oppP2.username}` : null) || (isTeam1 ? r.player2 : r.player1) || 'Unknown Team'
        } else {
          isTeam1 = p1Id === String(targetUser.id)
          opponentId = isTeam1 ? p2Id : p1Id
          const opponentUser = allUsers.find(u => String(u.id) === String(opponentId))
          opponentName = opponentUser?.username || (isTeam1 ? r.player2 : r.player1) || 'Unknown'
        }

        const win = Number(r.score1) > Number(r.score2) ? (isTeam1 ? true : false) : (Number(r.score2) > Number(r.score1) ? (isTeam1 ? false : true) : null)

        let resultLabel = 'Draw'
        if (win === true) resultLabel = 'Win'
        if (win === false) resultLabel = 'Loss'

        return {
          id: r.id,
          opponentId: String(opponentId),
          opponent: opponentName,
          result: resultLabel,
          score: r.forfeit ? '🏳️ Forfeit' : (isTeam1 ? `${r.score1}-${r.score2}` : `${r.score2}-${r.score1}`),
          date: r.date,
          season: r.season,
          gameType: r.gameType,
          approvedBy: r.approvedBy || (String(r.status).toLowerCase() === 'approved' ? 'Admin' : null)
        }
      })
      .sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0))
  }, [allResults, allUsers, fixturesById, targetUser.id, competition, currentSeasonName, openDuoEntries])

  const playedOpponentCounts = useMemo(() => {
    const counts = {}
    if (!targetUser.id) return counts
    const userDuo = openDuoEntries.find(d => String(d.p1Id) === String(targetUser.id) || String(d.p2Id) === String(targetUser.id))
    const duoId = userDuo ? String(userDuo.id) : null

    allResults.forEach(r => {
      const p1Id = String(r.player1Id || '')
      const p2Id = String(r.player2Id || '')
      const t1Id = String(r.team1Id || r.player1Id || '')
      const t2Id = String(r.team2Id || r.player2Id || '')

      let isTargetMatch = false
      if (competition === 'League' || competition === 'Cup') {
        isTargetMatch = (p1Id === String(targetUser.id) || p2Id === String(targetUser.id))
      } else if (competition === 'Doubles League') {
        if (!duoId) return
        isTargetMatch = (t1Id === duoId || t2Id === duoId)
      }
      if (!isTargetMatch) return

      const isRejected = String(r.status || '').toLowerCase() === 'rejected'
      if (isRejected) return

      const resSeason = String(r.season || '').trim()
      const isSeasonMatch = resSeason === currentSeasonName || (!resSeason && currentSeasonName === 'Season 1')

      const isOpen = isFriendlyLeagueResult(r)
      if (!isSeasonMatch && !isOpen) return

      let isCompetitionMatch = false
      if (competition === 'League') {
        isCompetitionMatch = isLeagueResult(r, fixturesById) || isPlayoffResult(r, fixturesById)
      } else if (competition === 'Cup') {
        isCompetitionMatch = String(r.gameType || '').toLowerCase() === 'cup' || !!r.cupId
      } else if (competition === 'Doubles League') {
        isCompetitionMatch = String(r.gameType || '').toLowerCase().includes('doubles') || !!r.team1Id || !!r.team2Id
      }
      if (!isCompetitionMatch) return

      const opponentId = competition === 'Doubles League'
        ? (t1Id === duoId ? t2Id : t1Id)
        : (p1Id === String(targetUser.id) ? p2Id : p1Id)

      if (opponentId) counts[String(opponentId)] = (counts[String(opponentId)] || 0) + 1
    })
    return counts
  }, [allResults, fixturesById, targetUser.id, competition, currentSeasonName, openDuoEntries])
  
  const getPlayoffOpponent = useCallback(() => {
    if (!targetUser.id || competition !== 'League') return null
    const allPlayoffs = fixtures.filter(f => {
      if (f._deleted) return false
      return String(f.gameType || '').toLowerCase() === 'playoff'
    })
    const playoff = allPlayoffs.find(f => {
      const status = (f.status || '').toLowerCase()
      const proposal = (f.proposalStatus || '').toLowerCase()
      if (status !== 'accepted' && proposal !== 'accepted') return false
      const p1 = String(f.player1Id || f.player1 || '')
      const p2 = String(f.player2Id || f.player2 || '')
      return p1 === String(targetUser.id) || p2 === String(targetUser.id)
    })
    if (!playoff) return null
    const p1 = String(playoff.player1Id || playoff.player1 || '')
    const p2 = String(playoff.player2Id || playoff.player2 || '')
    const opponentId = p1 === String(targetUser.id) ? p2 : p1
    const u = allUsers.find(u => String(u.id) === opponentId)
    return u ? { ...u, _playoff: true, _fixtureId: playoff.id } : null
  }, [targetUser.id, competition, fixtures, allUsers])

  const playoffOpponent = getPlayoffOpponent()

  const playoffAlreadyPlayed = useMemo(() => {
    if (!playoffOpponent) return false
    return allResults.some(r => {
      if (String(r.status || '').toLowerCase() !== 'approved') return false
      if (!r.fixtureId) return false
      return String(r.fixtureId) === String(playoffOpponent._fixtureId)
    })
  }, [allResults, playoffOpponent])

  const opponentsToPlay = useMemo(() => {
    if (!targetUser.id) return []

    // Specifically clear "To Play" list for Tom Beaumont in Season 4 as requested
    if (currentSeasonName === "Season 4" && (targetUser.username === "Tom Beaumont" || targetUser.name === "Tom Beaumont")) {
      return []
    }

    if (competition === 'League') {
      const divisionOpponents = targetUser.division && targetUser.division !== 'Unassigned'
        ? allUsers.map(u => {
            const sDiv = activeSeasonDoc?.stagedDivisions?.[String(u.id)]
            return { ...u, effectiveDiv: sDiv || u.division || 'Unassigned' }
          }).filter(u => {
            if (u.id === targetUser.id) return false;
            // Specifically remove Tom Beaumont from Season 4 as requested
            if (currentSeasonName === "Season 4" && (u.username === "Tom Beaumont" || u.name === "Tom Beaumont")) return false;

            return u.effectiveDiv === targetUser.division && !playedOpponentCounts[String(u.id)]
          })
          .map(u => {
            // Find existing fixture
            const fixture = fixtures.find(f =>
              !f._deleted &&
              String(f.gameType || '').toLowerCase() === 'league' &&
              ((String(f.player1Id) === String(targetUser.id) && String(f.player2Id) === String(u.id)) ||
               (String(f.player1Id) === String(u.id) && String(f.player2Id) === String(targetUser.id)))
            )
            return { ...u, _fixtureId: fixture?.id }
          })
        : []

      const seen = new Set()
      return [...divisionOpponents, ...(playoffOpponent && !playoffAlreadyPlayed ? [playoffOpponent] : [])].filter(u => {
        if (seen.has(String(u.id))) return false
        seen.add(String(u.id))
        return true
      })
    } else if (competition === 'Cup') {
      // Cup logic: show active fixtures
      const isAdmin = targetUser?.isAdmin || targetUser?.isTournamentAdmin || targetUser?.isCupAdmin
      return fixtures
        .filter(f => {
          if (!f.cupId || f._deleted) return false
          const status = String(f.status).toLowerCase()
          if (['approved', 'result_submitted', 'completed'].includes(status)) return false

          const cup = cups.find(c => String(c.id) === String(f.cupId))
          if (!cup || cup.status === 'completed') return false

          const p1Id = f.player1Id || f.player1
          const p2Id = f.player2Id || f.player2
          if (!p1Id || !p2Id) return false
          if (String(p1Id).toLowerCase() === 'tbd' || String(p2Id).toLowerCase() === 'tbd') return false

          if (String(p1Id) === String(targetUser.id) || String(p2Id) === String(targetUser.id)) return true

          if (cup?.isDoubles || cup?.customTeams) {
            const team1 = openDuoEntries.find(d => String(d.id) === String(p1Id)) || (cup.customTeams || []).find(t => String(t.id) === String(p1Id))
            const team2 = openDuoEntries.find(d => String(d.id) === String(p2Id)) || (cup.customTeams || []).find(t => String(t.id) === String(p2Id))
            const isUserInTeam1 = team1 && (String(team1.p1Id) === String(targetUser.id) || String(team1.p2Id) === String(targetUser.id))
            const isUserInTeam2 = team2 && (String(team2.p1Id) === String(targetUser.id) || String(team2.p2Id) === String(targetUser.id))
            if (isUserInTeam1 || isUserInTeam2) return true
          }
          return false
        })
        .map(f => {
          const p1Id = f.player1Id || f.player1
          const p2Id = f.player2Id || f.player2
          const cup = cups.find(c => String(c.id) === String(f.cupId))

          let isUserInTeam1 = false
          let isUserInTeam2 = false
          if (cup?.isDoubles || cup?.customTeams) {
            const team1 = openDuoEntries.find(d => String(d.id) === String(p1Id)) || (cup?.customTeams || []).find(t => String(t.id) === String(p1Id))
            const team2 = openDuoEntries.find(d => String(d.id) === String(p2Id)) || (cup?.customTeams || []).find(t => String(t.id) === String(p2Id))
            isUserInTeam1 = team1 && (String(team1.p1Id) === String(targetUser.id) || String(team1.p2Id) === String(targetUser.id))
            isUserInTeam2 = team2 && (String(team2.p1Id) === String(targetUser.id) || String(team2.p2Id) === String(targetUser.id))
          }

          const isP1 = String(p1Id) === String(targetUser.id) || isUserInTeam1
          const opponentId = isP1 ? p2Id : p1Id
          const opponentName = getCompetitorDisplayName(opponentId, cup)
          const opponent = allUsers.find(u => String(u.id) === String(opponentId))

          return {
            ...opponent,
            id: opponentId,
            username: opponentName,
            _isCup: true,
            _cupName: cup?.name || f.cupName || 'Cup',
            _round: f.round,
            _fixtureId: f.id
          }
        })
    } else if (competition === 'Doubles League') {
      const userDuo = openDuoEntries.find(d =>
        String(d.p1Id) === String(targetUser.id) || String(d.p2Id) === String(targetUser.id)
      )
      if (!userDuo) return []

      const remainingDoublesFixtures = []

      openDuoEntries.filter(d => String(d.id) !== String(userDuo.id)).forEach(oppDuo => {
        const oppP1 = allUsers.find(u => String(u.id) === String(oppDuo.p1Id))
        const oppP2 = allUsers.find(u => String(u.id) === String(oppDuo.p2Id))
        const oppName = oppDuo.teamName || `${oppP1?.username || 'P1'} & ${oppP2?.username || 'P2'}`

        const homePlayed = allResults.some(r =>
          (String(r.gameType || '').toLowerCase().includes('doubles') || r.team1Id || r.team2Id) &&
          String(r.status).toLowerCase() === 'approved' &&
          String(r.team1Id || r.player1Id) === String(userDuo.id) &&
          String(r.team2Id || r.player2Id) === String(oppDuo.id)
        )

        const awayPlayed = allResults.some(r =>
          (String(r.gameType || '').toLowerCase().includes('doubles') || r.team1Id || r.team2Id) &&
          String(r.status).toLowerCase() === 'approved' &&
          String(r.team1Id || r.player1Id) === String(oppDuo.id) &&
          String(r.team2Id || r.player2Id) === String(userDuo.id)
        )

        if (!homePlayed) {
          remainingDoublesFixtures.push({
            id: `to_play_home_${userDuo.id}_${oppDuo.id}`,
            username: `🏠 vs ${oppName} (Home Game)`,
            oppTeamId: oppDuo.id,
            _isHome: true,
            _isDoubles: true
          })
        }

        if (!awayPlayed) {
          remainingDoublesFixtures.push({
            id: `to_play_away_${userDuo.id}_${oppDuo.id}`,
            username: `✈️ @ ${oppName} (Away Game)`,
            oppTeamId: oppDuo.id,
            _isHome: false,
            _isDoubles: true
          })
        }
      })

      return remainingDoublesFixtures
    } else if (competition === 'Open Singles') {
      const isInOpenSingles = openSinglesEntries.some(e => String(e.userId) === String(targetUser.id))
      if (!isInOpenSingles) return []

      return allUsers
        .filter(u => {
          if (String(u.id) === String(targetUser.id)) return false;
          // Specifically remove Tom Beaumont from Season 4 as requested
          if (currentSeasonName === "Season 4" && (u.username === "Tom Beaumont" || u.name === "Tom Beaumont")) return false;

          return openSinglesEntries.some(e => String(e.userId) === String(u.id)) && !playedOpponentCounts[String(u.id)];
        })
        .map(u => {
          const fixture = fixtures.find(f =>
            !f._deleted &&
            String(f.gameType || '').toLowerCase().includes('friendly league singles') &&
            ((String(f.player1Id) === String(targetUser.id) && String(f.player2Id) === String(u.id)) ||
             (String(f.player1Id) === String(u.id) && String(f.player2Id) === String(targetUser.id)))
          )
          return { ...u, _fixtureId: fixture?.id }
        })
    }
    return []
  }, [allUsers, targetUser.id, targetUser.division, targetUser.superLeagueDivision, playedOpponentCounts, playoffOpponent, playoffAlreadyPlayed, activeSeasonDoc, competition, openSinglesEntries, allResults])

  return (
    <div className="page animate-fade-in">
      <style>{`
        @keyframes twinkleBulb {
          0%, 100% { opacity: 0.35; transform: scale(0.9); box-shadow: 0 0 3px currentColor; }
          50% { opacity: 1; transform: scale(1.15); box-shadow: 0 0 12px currentColor, 0 0 24px currentColor; }
        }
        @keyframes tinselShimmer {
          0% { filter: hue-rotate(0deg) brightness(1) drop-shadow(0 0 15px rgba(239,68,68,0.7)); }
          50% { filter: hue-rotate(25deg) brightness(1.35) drop-shadow(0 0 28px rgba(16,185,129,0.9)); }
          100% { filter: hue-rotate(0deg) brightness(1) drop-shadow(0 0 15px rgba(239,68,68,0.7)); }
        }
      `}</style>

      <div className="page-header" style={{ marginBottom: '24px' }}>
        <h1 className="page-title text-gradient">Match Log & Schedule 🎄</h1>
        <p style={{ color: 'var(--text-muted)' }}>Track progress and remaining fixtures for {currentSeasonName}</p>
      </div>

      <div className="card glass" style={{ marginBottom: '24px', padding: '16px' }}>
        <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '8px', display: 'block' }}>Viewing schedule for:</label>
        <UserSearchSelect
          users={allUsers}
          selectedId={targetPlayerId}
          onSelect={setTargetPlayerId}
          label="Select Player"
          onQueryChange={searchUsers}
        />
      </div>

      <div style={{ display: 'flex', gap: '8px', marginBottom: '20px', overflowX: 'auto', paddingBottom: '4px' }}>
        <button
          className={`btn btn-sm ${competition === 'League' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setCompetition('League')}
          style={{ borderRadius: '99px', minWidth: '120px' }}
        >
          Singles League
        </button>
        <button
          className={`btn btn-sm ${competition === 'Doubles League' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setCompetition('Doubles League')}
          style={{ borderRadius: '99px', minWidth: '120px' }}
        >
          Doubles League
        </button>
        <button
          className={`btn btn-sm ${competition === 'Cup' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setCompetition('Cup')}
          style={{ borderRadius: '99px', minWidth: '120px' }}
        >
          Cups
        </button>
      </div>

      <div className="division-tabs" style={{ marginBottom: '20px' }}>
        <button 
          className={`division-tab ${activeTab === 'played' ? 'active' : ''}`}
          onClick={() => setActiveTab('played')}
        >
          Played ({competitionResults.length})
        </button>
        <button 
          className={`division-tab ${activeTab === 'toPlay' ? 'active' : ''}`}
          onClick={() => setActiveTab('toPlay')}
        >
          To Play ({opponentsToPlay.length})
        </button>
      </div>

      {activeTab === 'played' && (
        <div className="card glass animate-fade-in" style={{
          padding: '0',
          borderRadius: '20px',
          overflow: 'hidden',
          position: 'relative',
          background: 'linear-gradient(135deg, rgba(26, 11, 11, 0.95), rgba(11, 41, 28, 0.95), rgba(26, 11, 11, 0.95))',
          border: '4px solid',
          borderImage: 'linear-gradient(90deg, #ef4444, #34d399, #fbbf24, #38bdf8, #ec4899, #ef4444) 1',
          animation: 'tinselShimmer 3s ease-in-out infinite',
          boxShadow: '0 20px 60px rgba(0,0,0,0.8), 0 0 40px rgba(239, 68, 68, 0.3)'
        }}>
          {/* Realistic Glowing Christmas Lights across top of schedule box */}
          <div style={{ position: 'relative', background: 'rgba(5, 10, 8, 0.85)', padding: '8px 14px', borderBottom: '1px solid rgba(255,255,255,0.15)', overflow: 'hidden', zIndex: 11 }}>
            <div style={{ position: 'absolute', top: '8px', left: 0, right: 0, height: '2px', background: 'rgba(255,255,255,0.25)' }} />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', position: 'relative', zIndex: 2, padding: '0 6px' }}>
              {['#ef4444', '#10b981', '#38bdf8', '#fbbf24', '#ec4899', '#ef4444', '#10b981', '#38bdf8', '#fbbf24', '#ec4899'].map((color, idx) => (
                <div key={idx} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                  <div style={{ width: '2px', height: '4px', background: 'rgba(255,255,255,0.4)' }} />
                  <div style={{
                    width: '10px',
                    height: '14px',
                    borderRadius: '50% 50% 45% 45%',
                    backgroundColor: color,
                    boxShadow: '0 0 6px ' + color + ', 0 0 12px ' + color,
                    animation: 'twinkleBulb 1.2s ease-in-out infinite',
                    animationDelay: (idx * 0.12) + 's'
                  }} />
                </div>
              ))}
            </div>
          </div>
          <div style={{ position: 'absolute', right: '20px', bottom: '20px', fontSize: '8rem', opacity: 0.04, pointerEvents: 'none', userSelect: 'none' }}>🎄</div>
          <div style={{ padding: '16px', position: 'relative', zIndex: 2 }}>
            {competitionResults.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
                <p>No {competition} games recorded for this player.</p>
              </div>
            ) : (
              competitionResults.map(match => (
                <div key={match.id} style={{
                  padding: '16px',
                  borderBottom: '1px solid rgba(255,255,255,0.05)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center'
                }}>
                  <div>
                    <div style={{ fontWeight: '700', fontSize: '1rem' }}>vs {match.opponent}</div>
                    <div style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                      {match.season} • {match.date}
                      {match.approvedBy && (
                        <span style={{ color: 'var(--success)', display: 'block', fontSize: '0.7rem', fontWeight: 700, marginTop: '2px' }}>
                          ✓ Approved by Admin{match.approvedBy !== 'Admin' ? `: ${match.approvedBy}` : ''}
                        </span>
                      )}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div
                      style={{
                        fontWeight: '900',
                        color: match.result === 'Win' ? 'var(--success)' : (match.result === 'Draw' ? 'var(--warning)' : 'var(--error)')
                      }}
                    >
                      {match.result}
                    </div>
                    <div style={{ fontWeight: '700', fontSize: '1.1rem' }}>{match.score}</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {activeTab === 'toPlay' && (
        <div className="card glass animate-fade-in" style={{
          padding: '0',
          borderRadius: '20px',
          overflow: 'hidden',
          position: 'relative',
          background: 'linear-gradient(135deg, rgba(26, 11, 11, 0.95), rgba(11, 41, 28, 0.95), rgba(26, 11, 11, 0.95))',
          border: '4px solid',
          borderImage: 'linear-gradient(90deg, #ef4444, #34d399, #fbbf24, #38bdf8, #ec4899, #ef4444) 1',
          animation: 'tinselShimmer 3s ease-in-out infinite',
          boxShadow: '0 20px 60px rgba(0,0,0,0.8), 0 0 40px rgba(239, 68, 68, 0.3)'
        }}>
          {/* Realistic Glowing Christmas Lights across top of schedule box */}
          <div style={{ position: 'relative', background: 'rgba(5, 10, 8, 0.85)', padding: '8px 14px', borderBottom: '1px solid rgba(255,255,255,0.15)', overflow: 'hidden', zIndex: 11 }}>
            <div style={{ position: 'absolute', top: '8px', left: 0, right: 0, height: '2px', background: 'rgba(255,255,255,0.25)' }} />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', position: 'relative', zIndex: 2, padding: '0 6px' }}>
              {['#ef4444', '#10b981', '#38bdf8', '#fbbf24', '#ec4899', '#ef4444', '#10b981', '#38bdf8', '#fbbf24', '#ec4899'].map((color, idx) => (
                <div key={idx} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                  <div style={{ width: '2px', height: '4px', background: 'rgba(255,255,255,0.4)' }} />
                  <div style={{
                    width: '10px',
                    height: '14px',
                    borderRadius: '50% 50% 45% 45%',
                    backgroundColor: color,
                    boxShadow: '0 0 6px ' + color + ', 0 0 12px ' + color,
                    animation: 'twinkleBulb 1.2s ease-in-out infinite',
                    animationDelay: (idx * 0.12) + 's'
                  }} />
                </div>
              ))}
            </div>
          </div>
          <div style={{ position: 'absolute', right: '20px', bottom: '20px', fontSize: '8rem', opacity: 0.04, pointerEvents: 'none', userSelect: 'none' }}>🎄</div>
          <div style={{ padding: '16px', position: 'relative', zIndex: 2 }}>
            {opponentsToPlay.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '40px' }}>
              <p style={{ color: 'var(--success)', fontWeight: 700 }}>{competition} schedule complete!</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {opponentsToPlay.map(player => (
                <Fragment key={player.id}>
                  <div className="glass" style={{
                    padding: '16px',
                    borderRadius: '12px',
                    background: 'rgba(255,255,255,0.02)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    border: '1px solid rgba(255,255,255,0.05)'
                  }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <div className="avatar-ring" style={{ width: '40px', height: '40px', padding: '2px' }}>
                      <div className="avatar-inner" style={{ background: '#050816', fontSize: '0.9rem' }}>
                        {player.profilePicture ? (
                          <img src={player.profilePicture} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        ) : (
                          <span>{(player?.username || '?').charAt(0).toUpperCase()}</span>
                        )}
                      </div>
                    </div>
                    <div>
                      <div style={{ fontWeight: '700', fontSize: '0.95rem' }}>{player?.username || player?.name || 'Unknown'}</div>
                      <div style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>
                        {player._isCup
                          ? `${player._cupName} - Round ${player._round}`
                          : (competition === 'League'
                              ? `${player.division} Division`
                              : 'Friendly League')}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                    {isMe && (
                      <button
                        className="btn btn-primary btn-sm"
                        style={{ padding: '6px 12px', fontSize: '0.75rem' }}
                        onClick={() => {
                          if (competition === 'Friendly Singles') {
                            navigate(`/submit-result?opponent=${player.id}&gameType=Friendly League Singles&season=${currentSeasonName}`)
                          } else if (competition === 'Cup') {
                            navigate(`/submit-result?fixtureId=${player._fixtureId}&gameType=Cup&season=${currentSeasonName}`)
                          } else if (competition === 'Doubles League') {
                            navigate(`/submit-result?opponent=${player.id}&gameType=Doubles League&season=${currentSeasonName}&isHome=${player._isHome}`)
                          } else {
                            navigate(`/submit-result?opponent=${player.id}&gameType=${player._playoff ? 'Playoff' : competition}&season=${currentSeasonName}`)
                          }
                        }}
                      >
                        Submit Score
                      </button>
                    )}

                    {isAdmin && player._fixtureId && (
                      <button
                        className="btn btn-danger btn-sm"
                        style={{ padding: '6px 12px', fontSize: '0.75rem' }}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRemoveFixture(player._fixtureId, player.username);
                        }}
                      >
                        🗑️ Remove Schedule
                      </button>
                    )}

                    <span style={{
                      color: player._playoff ? 'var(--warning)' : 'var(--accent-cyan)',
                      fontSize: '0.65rem',
                      fontWeight: 800,
                      textTransform: 'uppercase',
                      background: player._playoff ? 'rgba(245, 158, 11, 0.1)' : 'rgba(0, 212, 255, 0.05)',
                      padding: '4px 8px',
                      borderRadius: '4px',
                      border: `1px solid ${player._playoff ? 'rgba(245, 158, 11, 0.2)' : 'rgba(0, 212, 255, 0.2)'}`
                    }}>{player._playoff ? 'Playoff' : (player._isCup ? 'Cup' : competition)}</span>
                  </div>
                </div>

              </Fragment>

              ))}
            </div>
          )}
          </div>
        </div>
      )}
    </div>
  )
}
