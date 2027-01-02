import { useState, useEffect, useMemo, useRef } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContextInternal'
import { db, doc, getDoc, setDoc, query, collection, where, getDocs, writeBatch, limit } from '../firebase'
import UserSearchSelect from '../components/UserSearchSelect'
import { useToast } from '../context/ToastContext'
import { ADMIN_EMAILS } from '../config'
import { getEffectiveCupMatches, isJediOrPadawanCup } from '../utils/cupFixtures'

export default function CupBracket() {
  const { cupId } = useParams()
  const navigate = useNavigate()
  const { user, getAllUsers, getCups, getFixtures, getResults, dataRefreshTrigger, triggerDataRefresh, searchUsers } = useAuth()
  const { showToast } = useToast()
  const [cup, setCup] = useState(null)
  const [fixtures, setFixtures] = useState([])
  const [results, setResults] = useState([])
  const [refreshKey, setRefreshKey] = useState(0)

  const [showSwapModal, setShowSwapModal] = useState(false)
  const [showSetPlayerModal, setShowSetPlayerModal] = useState(false)
  const [showPlayerActionModal, setShowPlayerActionModal] = useState(false)
  const [actionPlayer, setActionPlayer] = useState(null)
  const [targetMatch, setTargetMatch] = useState(null)
  const [targetPosition, setTargetPosition] = useState(null)
  const [playerToSet, setPlayerToSet] = useState('')
  const [isManualInput, setIsManualInput] = useState(false)
  const [manualPlayerName, setManualPlayerName] = useState('')
  const [isManualSwap, setIsManualSwap] = useState(false)
  const [manualSwapName, setManualSwapName] = useState('')
  const [playerToRemove, setPlayerToRemove] = useState('')
  const [playerToAdd, setPlayerToAdd] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [swapUserList, setSwapUserList] = useState([])
  const [openDuos, setOpenDuos] = useState([])

  // Manual participant entry: groups accept a player, a doubles team, or a BYE.
  const [showAddPlayerModal, setShowAddPlayerModal] = useState(false)
  const [addPlayerGroupId, setAddPlayerGroupId] = useState('')
  const [addMode, setAddMode] = useState('player')
  const [addPlayerName, setAddPlayerName] = useState('')
  const [addTeamP1Id, setAddTeamP1Id] = useState('')
  const [addTeamP2Id, setAddTeamP2Id] = useState('')

  // Match participant modal: player (search/manual), doubles team, or BYE.
  const [participantType, setParticipantType] = useState('player')
  const [matchTeamP1Id, setMatchTeamP1Id] = useState('')
  const [matchTeamP2Id, setMatchTeamP2Id] = useState('')

  useEffect(() => {
    getDocs(collection(db, 'openLeagueDuos')).then(snap => {
      setOpenDuos(snap.docs.map(d => ({ id: d.id, ...d.data() })))
    }).catch(() => {
      try {
        const saved = localStorage.getItem('eliteArrowsDoublesTeams')
        if (saved) setOpenDuos(JSON.parse(saved))
      } catch {}
    })
  }, [])

  useEffect(() => {
    if (!showSwapModal) return
    let active = true
    setSwapUserList([])
    getDocs(query(collection(db, 'users'), limit(1000)))
      .then((snap) => {
        if (!active) return
        setSwapUserList(snap.docs.map((d) => {
          const data = d.data()
          return {
            id: d.id,
            username: data.username,
            nickname: data.nickname,
            division: data.division,
            superLeagueDivision: data.superLeagueDivision,
            profilePicture: data.profilePicture,
            threeDartAverage: data.threeDartAverage,
          }
        }))
      })
      .catch(() => {
        if (active) setSwapUserList(allUsers)
      })
    return () => { active = false }
  }, [showSwapModal])

  const allUsers = getAllUsers()

  const isEmailAdmin = ADMIN_EMAILS.includes(user?.email?.toLowerCase())
  const isDbAdmin = user?.isAdmin === true
  const isTournamentAdmin = user?.isTournamentAdmin === true
  const isCupAdmin = user?.isCupAdmin === true
  const isAdmin = isEmailAdmin || isDbAdmin || isTournamentAdmin || isCupAdmin

  useEffect(() => {
    let isMounted = true
    const loadCup = async () => {
      try {
        const cupsData = (typeof getCups === 'function') ? getCups() : []
        const cups = Array.isArray(cupsData) ? cupsData : []
        const foundCup = cups.find(c => c && String(c.id) === String(cupId))
        if (foundCup && isMounted) setCup(foundCup)

        const snap = await getDoc(doc(db, 'cups', String(cupId)))
        if (snap.exists() && isMounted) {
          setCup({ id: snap.id, ...snap.data() })
        }

        const allFixtures = Array.isArray(getFixtures()) ? getFixtures() : []
        if (isMounted) {
          setFixtures(allFixtures.filter(f => f && String(f.cupId) === String(cupId)))
          setResults(Array.isArray(getResults()) ? getResults() : [])
        }
      } catch (e) {
        console.error('CupBracket load error:', e)
      }
    }
    loadCup()
    return () => { isMounted = false }
  }, [cupId, refreshKey, dataRefreshTrigger])

  useEffect(() => {
    setRefreshKey(prev => prev + 1)
  }, [dataRefreshTrigger])

  const activeStageSetRef = useRef(false)
  const [activeStage, setActiveStage] = useState('groups')
  const [selectedGroupTab, setSelectedGroupTab] = useState('ALL')

  const hasScore = (score) => score !== undefined && score !== null && score !== ''

  const getScoreForPlayer = (source, playerId, fallbackScore) => {
    const sourcePlayer1Id = source.player1Id || source.player1
    const sourcePlayer2Id = source.player2Id || source.player2
    if (String(playerId) === String(sourcePlayer1Id)) return source.score1
    if (String(playerId) === String(sourcePlayer2Id)) return source.score2
    return fallbackScore
  }

  const getScoresFromSource = (source, match) => {
    if (!source || !hasScore(source.score1) || !hasScore(source.score2)) return null
    return {
      score1: getScoreForPlayer(source, match.player1, source.score1),
      score2: getScoreForPlayer(source, match.player2, source.score2)
    }
  }

  const getMatchResult = (match) => {
    if (!match) return null
    const fixture = fixtures.find(f => f && String(f.matchId) === String(match.id))
    const validResult = results.find(result => result && (
      (String(result.cupId || '') === String(cup.id) && String(result.matchId || '') === String(match.id)) ||
      (fixture?.id && String(result.fixtureId || '') === String(fixture.id))
    ) && ['approved', 'result_submitted', 'completed'].includes(String(result.status || 'approved').toLowerCase()))

    const validResultScores = getScoresFromSource(validResult, match)
    if (validResultScores) return validResultScores

    const matchScores = getScoresFromSource(match, match)
    if (matchScores) return matchScores

    const fixtureScores = fixture && ['approved', 'result_submitted', 'completed'].includes(String(fixture?.status).toLowerCase())
      ? getScoresFromSource(fixture, match)
      : null

    return fixtureScores
  }

  const getFullMatchResult = (match) => {
    if (!match) return null
    const fixture = fixtures.find(f => f && String(f.matchId) === String(match.id))
    return results.find(result => result && (
      (String(result.cupId || '') === String(cup.id) && String(result.matchId || '') === String(match.id)) ||
      (fixture?.id && String(result.fixtureId || '') === String(fixture.id))
    ) && ['approved', 'result_submitted', 'completed'].includes(String(result.status || 'approved').toLowerCase()))
  }

  const groupStandings = useMemo(() => {
    if (!cup) return { sortedStandings: {}, bestThirdIds: [], sortedThirdPlaced: [], numThirdNeeded: 0, advanceCount: 2 }
    const safe = getEffectiveCupMatches(cup, m => Boolean(m?.winner || getMatchResult(m)))
    const standings = {};

    (cup.groups || []).forEach(g => {
      if (!g || !g.id) return
      if (!standings[g.id]) standings[g.id] = {};
      (g.players || []).forEach(pId => {
        if (pId && !standings[g.id][pId]) {
          standings[g.id][pId] = { id: pId, played: 0, won: 0, lost: 0, legsFor: 0, legsAgainst: 0, points: 0, avgSum: 0 }
        }
      })
    })

    const winPts = cup.pointSystem?.pointsPerWin !== undefined ? Number(cup.pointSystem.pointsPerWin) : 2;
    const legPts = cup.pointSystem?.pointsPerLeg !== undefined ? Number(cup.pointSystem.pointsPerLeg) : 1;
    const drawPts = cup.pointSystem?.pointsPerDraw !== undefined ? Number(cup.pointSystem.pointsPerDraw) : 0;

    safe.filter(m => m && m.stage === 'groups').forEach(match => {
      const gId = match.group
      if (!gId) return
      if (!standings[gId]) standings[gId] = {}

      const p1 = match.player1
      const p2 = match.player2

      if (p1 && !standings[gId][p1]) standings[gId][p1] = { id: p1, played: 0, won: 0, lost: 0, legsFor: 0, legsAgainst: 0, points: 0, avgSum: 0 }
      if (p2 && !standings[gId][p2]) standings[gId][p2] = { id: p2, played: 0, won: 0, lost: 0, legsFor: 0, legsAgainst: 0, points: 0, avgSum: 0 }

      const result = getMatchResult(match)
      const fullRes = getFullMatchResult(match)

      if (result && p1 && p2) {
        standings[gId][p1].played++
        standings[gId][p2].played++
        standings[gId][p1].legsFor += result.score1
        standings[gId][p1].legsAgainst += result.score2
        standings[gId][p2].legsFor += result.score2
        standings[gId][p2].legsAgainst += result.score1

        standings[gId][p1].points += result.score1 * legPts
        standings[gId][p2].points += result.score2 * legPts

        if (result.score1 > result.score2) {
          standings[gId][p1].won++
          standings[gId][p1].points += winPts
          standings[gId][p2].lost++
        } else if (result.score2 > result.score1) {
          standings[gId][p2].won++
          standings[gId][p2].points += winPts
          standings[gId][p1].lost++
        } else {
          standings[gId][p1].points += drawPts
          standings[gId][p2].points += drawPts
        }

        if (fullRes) {
          const p1Stats = fullRes.player1Stats || {}
          const p2Stats = fullRes.player2Stats || {}
          const isMatchP1ResultP1 = String(p1) === String(fullRes.player1Id)
          standings[gId][p1].avgSum += isMatchP1ResultP1 ? (p1Stats.avg || 0) : (p2Stats.avg || 0)
          standings[gId][p2].avgSum += isMatchP1ResultP1 ? (p2Stats.avg || 0) : (p1Stats.avg || 0)
        }
      }
    })

    const hasKnockout = cup.matches.some(m => m.stage === 'knockout')
    const advanceCount = (cup.type === 'group_knockout' || cup.type === 'world_cup' || cup.type === 'championship' || cup.type === 'season')
      ? (cup.advancePerGroup || 2)
      : 0
    const sortedStandings = {}
    const extraPlaced = []

    Object.keys(standings).forEach(gId => {
      const sorted = Object.values(standings[gId]).sort((a, b) => {
        if (b.points !== a.points) return b.points - a.points
        const diffA = a.legsFor - a.legsAgainst
        const diffB = b.legsFor - b.legsAgainst
        if (diffB !== diffA) return diffB - diffA
        return b.legsFor - a.legsFor
      })
      sortedStandings[gId] = sorted

      // RULE: Only consider if they are NOT the last placed player in the group
      if (hasKnockout && sorted[advanceCount] && advanceCount < sorted.length - 1) {
        extraPlaced.push({ ...sorted[advanceCount], group: gId })
      }
    })

    const round1Knockout = (cup.matches || []).filter(m => m && m.stage === 'knockout' && m.round === 1)
    const knockoutSlots = round1Knockout.length * 2
    const numThirdNeeded = hasKnockout ? Math.max(0, knockoutSlots - (Object.keys(standings).length * advanceCount)) : 0

    const sortedThirdPlaced = extraPlaced.sort((a, b) => (b.points - a.points) || (b.legsFor - b.legsAgainst) - (a.legsFor - a.legsAgainst) || (b.legsFor - a.legsFor))

    const bestThirdIds = sortedThirdPlaced.slice(0, numThirdNeeded).map(p => p.id)

    return { sortedStandings, bestThirdIds, sortedThirdPlaced, numThirdNeeded, advanceCount }
  }, [cup, results, fixtures])

  useEffect(() => {
    if (cup && !activeStageSetRef.current) {
      if (cup.type === 'knockout' || cup.groupsAdvanced || (cup.currentRound && cup.currentRound > 0)) {
        setActiveStage('knockout')
      } else {
        setActiveStage('groups')
      }
      activeStageSetRef.current = true
    }
  }, [cup])

  const isWorldCup = cup?.type === 'world_cup'
  const isGroupKnockout = cup?.type === 'group_knockout'
  const isWorldCupOrGroupKO = isWorldCup || isGroupKnockout || cup?.type === 'championship' || cup?.type === 'season'

  const safeCupMatches = useMemo(() => {
    return getEffectiveCupMatches(cup, m => Boolean(m?.winner || getMatchResult(m)))
  }, [cup, fixtures, results])

  const upcomingFixtures = useMemo(() => {
    if (!cup) return []
    const approvedResults = results.filter(r => String(r.status).toLowerCase() === 'approved')
    const singleRoundGroup = isJediOrPadawanCup(cup)

    return safeCupMatches
      .filter(m => {
        if (!m || m.winner || !m.player1 || !m.player2) return false
        const hasResult = approvedResults.some(r =>
          String(r.matchId) === String(m.id) ||
          (String(r.cupId) === String(cup.id) && (
            (String(r.player1Id) === String(m.player1) && String(r.player2Id) === String(m.player2)) ||
            (singleRoundGroup && m.stage === 'groups' && String(r.player1Id) === String(m.player2) && String(r.player2Id) === String(m.player1))
          ))
        )
        return !hasResult
      })
      .map(m => {
        const existingFixture = fixtures.find(f => f && String(f.matchId) === String(m.id))
        return {
          id: existingFixture?.id || `cupmatch_${m.id}`,
          matchId: m.id,
          round: m.round || 0,
          stage: m.stage,
          group: m.group,
          startScore: existingFixture?.startScore || 501,
          bestOf: existingFixture?.bestOf || 3,
          firstTo: existingFixture?.firstTo || 2,
          player1: m.player1,
          player1Id: m.player1,
          player2: m.player2,
          player2Id: m.player2,
          date: existingFixture?.date || '',
          time: existingFixture?.time || '',
          status: existingFixture?.status || 'accepted',
          isSynthetic: false
        }
      })
      .sort((a, b) => (a.round || 0) - (b.round || 0))
  }, [safeCupMatches, fixtures, results, cup])

  const myGroupInfo = useMemo(() => {
    if (!user?.id || !groupStandings?.sortedStandings) return null
    for (const [gId, players] of Object.entries(groupStandings.sortedStandings)) {
      const pIdx = players.findIndex(p => String(p.id) === String(user.id))
      if (pIdx !== -1) {
        return {
          groupId: gId,
          rank: pIdx + 1,
          points: players[pIdx].points,
          played: players[pIdx].played,
          won: players[pIdx].won
        }
      }
    }
    return null
  }, [user, groupStandings])

  if (!cup) {
    return (
      <div className="page">
        <div className="page-header">
          <Link to="/cups" className="btn btn-secondary">← Back to Cups</Link>
        </div>
        <div className="card">
          <p style={{ color: 'var(--text-muted)', textAlign: 'center' }}>Cup not found</p>
        </div>
      </div>
    )
  }

  const totalRounds = safeCupMatches.length > 0
    ? Math.max(...safeCupMatches.filter(m => m && m.round).map(m => m.round), 1)
    : 1
  const cupNameLower = String(cup.name || '').toLowerCase()
  const isJediOrPadawan = cupNameLower.includes('jedi') || cupNameLower.includes('padawan')
  const prizePot = isJediOrPadawan ? 30 : (cup.prizePool !== undefined ? cup.prizePool : (cup.entryFee || 0) * (cup.players?.length || 0))
  const cupWinner = safeCupMatches.find(m => m && m.round === totalRounds)?.winner

  const getRoundName = (round) => {
    if (round === totalRounds) return 'FINAL'
    if (round === totalRounds - 1 && totalRounds > 1) return 'SEMI-FINALS'
    if (round === totalRounds - 2 && totalRounds > 2) return 'QUARTER-FINALS'
    return `ROUND ${round}`
  }

  const handleRandomDrawForRound = async (targetRound) => {
    if (!isAdmin || !cup) return
    const matches = [...(cup.matches || [])]
    const prevRoundMatches = matches.filter(m => m.round === targetRound - 1 && m.stage === 'knockout')

    const allPrevComplete = prevRoundMatches.length > 0 && prevRoundMatches.every(m => m.winner)
    if (!allPrevComplete) {
      return showToast?.('Previous round is not fully complete yet!', 'warning')
    }

    if (!window.confirm(`Perform random draw for ${getRoundName(targetRound)}? This will randomly pair up the winners from the previous round.`)) return

    try {
      const winners = prevRoundMatches.map(m => m.winner).filter(Boolean)
      const shuffledWinners = [...winners].sort(() => Math.random() - 0.5)

      const targetMatches = matches.filter(m => m.round === targetRound && m.stage === 'knockout')

      let winnerIdx = 0
      targetMatches.forEach(tm => {
        const p1 = shuffledWinners[winnerIdx++] || null
        const p2 = (winnerIdx < shuffledWinners.length) ? shuffledWinners[winnerIdx++] : (p1 ? 'BYE' : null)

        const mIdx = matches.findIndex(m => String(m.id) === String(tm.id))
        if (mIdx !== -1) {
          const isBye = p1 && (!p2 || p2 === 'BYE')
          matches[mIdx] = {
            ...matches[mIdx],
            player1: p1,
            player2: p2,
            winner: isBye ? p1 : null,
            score1: isBye ? 1 : null,
            score2: isBye ? 0 : null
          }
        }
      })

      const cupRef = doc(db, 'cups', String(cup.id))
      await setDoc(cupRef, { matches, currentRound: targetRound }, { merge: true })

      const newFixtures = matches.filter(m => m.round === targetRound && m.player1 && m.player2 && m.player2 !== 'BYE').map(m => {
        const format = cup.roundFormats?.[targetRound] || { startScore: 501, bestOf: 3, firstTo: 2 }
        return {
          id: Date.now() + Math.random(),
          cupId: cup.id,
          cupName: cup.name,
          startScore: format.startScore || 501,
          bestOf: format.bestOf || 3,
          firstTo: format.firstTo || Math.ceil((format.bestOf || 3) / 2),
          player1: getPlayerName(m.player1),
          player1Id: m.player1,
          player2: getPlayerName(m.player2),
          player2Id: m.player2,
          matchId: m.id,
          round: targetRound,
          stage: 'knockout',
          group: null,
          date: '',
          time: '',
          scheduledBy: m.player1,
          status: 'accepted',
          proposalStatus: 'accepted',
          createdAt: new Date().toISOString()
        }
      })

      const batch = writeBatch(db)
      newFixtures.forEach(f => batch.set(doc(db, 'fixtures', String(f.id)), f))
      await batch.commit()

      showToast?.(`Random draw for ${getRoundName(targetRound)} completed successfully!`, 'success')
      triggerDataRefresh('all')
      setRefreshKey(prev => prev + 1)
    } catch (e) {
      showToast?.('Error performing random draw: ' + e.message, 'error')
    }
  }

  const rounds = []
  for (let i = 1; i <= totalRounds; i++) {
    rounds.push(i)
  }

  const canSaveMatchParticipant = participantType === 'bye' ||
    (participantType === 'team'
      ? Boolean(matchTeamP1Id && matchTeamP2Id && String(matchTeamP1Id) !== String(matchTeamP2Id))
      : Boolean(isManualInput ? String(manualPlayerName).trim() : playerToSet))

  const resolveManualParticipant = (value) => {
    const trimmed = String(value || '').trim()
    if (!trimmed) return ''
    const matchedUser = allUsers.find(u =>
      String(u.id) === trimmed || String(u.username || '').toLowerCase() === trimmed.toLowerCase()
    )
    return matchedUser ? matchedUser.id : trimmed
  }

  const buildCupTeam = (p1Id, p2Id) => {
    const p1 = allUsers.find(u => String(u.id) === String(p1Id))
    const p2 = allUsers.find(u => String(u.id) === String(p2Id))
    return {
      id: `team_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      teamName: `${p1?.username || 'Player 1'} & ${p2?.username || 'Player 2'}`,
      p1Id,
      p2Id
    }
  }

  const getPlayerName = (id) => {
    if (!id) return null
    if (String(id) === 'BYE') return 'BYE'

    const customTeam = (cup?.customTeams || []).find(t => String(t.id) === String(id))
    if (customTeam) {
      if (customTeam.teamName) return customTeam.teamName
      const t1 = allUsers.find(u => String(u.id) === String(customTeam.p1Id))
      const t2 = allUsers.find(u => String(u.id) === String(customTeam.p2Id))
      return `${t1?.username || 'Player 1'} & ${t2?.username || 'Player 2'}`
    }

    const duo = openDuos.find(d => String(d.id) === String(id))
    if (duo) {
      if (duo.teamName) return duo.teamName
      const u1 = allUsers.find(u => String(u.id) === String(duo.p1Id))
      const u2 = allUsers.find(u => String(u.id) === String(duo.p2Id))
      if (u1 && u2) return `${u1.username} & ${u2.username}`
    }

    const user = allUsers.find(u => String(u.id) === String(id))
    if (user) return user.username
    // If not found in allUsers, it might be that id is already a username string
    // from a fixture/match that was manually updated but not synced with allUsers
    return String(id).length > 20 ? 'Unknown' : id // Basic heuristic to distinguish IDs from names
  }

  const regenerateGroupMatches = (groupsList, existingMatches) => {
    const knockoutMatches = (existingMatches || []).filter(m => m && m.stage !== 'groups')
    const existingGroupMatches = (existingMatches || []).filter(m => m && m.stage === 'groups')
    const newGroupMatches = []
    const iterations = 1

    groupsList.forEach(g => {
      const gPlayers = g.players || []
      for (let iter = 1; iter <= iterations; iter++) {
        for (let j = 0; j < gPlayers.length; j++) {
          for (let k = j + 1; k < gPlayers.length; k++) {
            const p1 = gPlayers[j]
            const p2 = gPlayers[k]
            const found = existingGroupMatches.find(em =>
              em.group === g.id &&
              ((em.player1 === p1 && em.player2 === p2) || (em.player1 === p2 && em.player2 === p1))
            )
            if (found) {
              newGroupMatches.push(found)
            } else {
              newGroupMatches.push({
                id: `g_${g.id}_${iter}_${j}_${k}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
                stage: 'groups',
                iteration: iter,
                group: g.id,
                player1: p1,
                player2: p2,
                winner: null,
                score1: null,
                score2: null
              })
            }
          }
        }
      }
    })

    return [...knockoutMatches, ...newGroupMatches]
  }

  const handleUpdateCupGroups = async (newGroups, newPlayers, customTeams = cup.customTeams || []) => {
    try {
      const updatedMatches = regenerateGroupMatches(newGroups, cup.matches || [])
      const cupRef = doc(db, 'cups', String(cup.id))
      const updatedCup = {
        ...cup,
        groups: newGroups,
        players: newPlayers,
        matches: updatedMatches,
        customTeams
      }
      await setDoc(cupRef, updatedCup, { merge: true })
      setCup(updatedCup)

      const existingCupsData = (typeof getCups === 'function') ? getCups() : []
      const existingCups = Array.isArray(existingCupsData) ? existingCupsData : []
      if (existingCups.length > 0) {
        localStorage.setItem('eliteArrowsCups', JSON.stringify(existingCups.map(c => c && String(c.id) === String(cup.id) ? updatedCup : c)))
      }

      if (typeof triggerDataRefresh === 'function') triggerDataRefresh('cups')
      if (typeof showToast === 'function') showToast('Group updated successfully!', 'success')
      setRefreshKey(prev => prev + 1)
    } catch (e) {
      console.error('handleUpdateCupGroups error:', e)
      if (typeof showToast === 'function') showToast('Error updating group: ' + e.message, 'error')
    }
  }

  const handleRemovePlayerFromGroup = (gId, playerId) => {
    if (!window.confirm(`Remove ${getPlayerName(playerId)} from Group ${gId}?`)) return
    const newGroups = (cup.groups || []).map(g => {
      if (g.id === gId) {
        return { ...g, players: (g.players || []).filter(pid => String(pid) !== String(playerId)) }
      }
      return g
    })
    const newPlayers = (cup.players || []).filter(pid => String(pid) !== String(playerId))
    handleUpdateCupGroups(newGroups, newPlayers)
  }

  const handleMovePlayerGroup = (playerId, fromGroup, toGroup) => {
    if (fromGroup === toGroup) return
    const newGroups = (cup.groups || []).map(g => {
      if (g.id === fromGroup) {
        return { ...g, players: (g.players || []).filter(pid => String(pid) !== String(playerId)) }
      }
      if (g.id === toGroup) {
        const existing = g.players || []
        if (!existing.includes(playerId)) {
          return { ...g, players: [...existing, playerId] }
        }
      }
      return g
    })
    handleUpdateCupGroups(newGroups, cup.players || [])
  }

  const handleOpenAddPlayerModal = (gId) => {
    setAddPlayerGroupId(gId)
    setAddMode('player')
    setAddPlayerName('')
    setAddTeamP1Id('')
    setAddTeamP2Id('')
    setShowAddPlayerModal(true)
  }

  const handleAddParticipantToGroup = async () => {
    let finalId = ''
    let customTeams = cup.customTeams || []

    if (addMode === 'bye') {
      finalId = 'BYE'
    } else if (addMode === 'team') {
      if (!addTeamP1Id || !addTeamP2Id) {
        showToast?.('Select both players for the doubles team.', 'error')
        return
      }
      if (String(addTeamP1Id) === String(addTeamP2Id)) {
        showToast?.('Player 1 and Player 2 cannot be the same person.', 'error')
        return
      }
      const newTeam = buildCupTeam(addTeamP1Id, addTeamP2Id)
      customTeams = [...customTeams, newTeam]
      finalId = newTeam.id
    } else {
      finalId = resolveManualParticipant(addPlayerName)
      if (!finalId) {
        showToast?.('Enter a player ID or username.', 'error')
        return
      }
    }

    const newGroups = (cup.groups || []).map(g => {
      if (String(g.id) !== String(addPlayerGroupId)) return g
      const existing = g.players || []
      if (existing.some(pid => String(pid) === String(finalId))) return g
      return { ...g, players: [...existing, finalId] }
    })
    const newPlayers = Array.from(new Set([...(cup.players || []), finalId]))

    setShowAddPlayerModal(false)
    await handleUpdateCupGroups(newGroups, newPlayers, customTeams)
  }

  const handleAddGroup = () => {
    const existingGroups = cup?.groups || []
    const lastGroupId = existingGroups.length > 0 ? existingGroups[existingGroups.length - 1].id : 'A'
    let nextGroupId = 'A'
    if (/^[A-Z]$/.test(lastGroupId)) {
      nextGroupId = String.fromCharCode(lastGroupId.charCodeAt(0) + 1)
    } else if (!isNaN(parseInt(lastGroupId))) {
      nextGroupId = String(parseInt(lastGroupId) + 1)
    } else {
      nextGroupId = `Group ${existingGroups.length + 1}`
    }
    const newGroups = [...existingGroups, { id: nextGroupId, players: [] }]
    handleUpdateCupGroups(newGroups, cup?.players || [])
  }

  const handleRemoveGroup = (gId) => {
    const groupObj = (cup?.groups || []).find(g => g.id === gId)
    if (groupObj && groupObj.players && groupObj.players.length > 0) {
      if (!window.confirm(`Group ${gId} contains players. Removing it will remove those players from the group stage. Continue?`)) return
    }
    const newGroups = (cup?.groups || []).filter(g => g.id !== gId)
    const newPlayers = (cup?.players || []).filter(pid => {
      const remainingPlayers = newGroups.flatMap(g => g.players || [])
      return remainingPlayers.includes(pid)
    })
    handleUpdateCupGroups(newGroups, newPlayers)
  }

  const handleAutoSeedGroups = () => {
    const currentGroups = cup?.groups || []
    if (currentGroups.length === 0) return showToast?.('No groups available to seed into. Add a group first.', 'error')
    if (!window.confirm('Auto-seed players across all groups based on 3-dart average ranking? This will recalculate group fixtures.')) return

    const allPids = [...(cup?.players || [])]
    const sortedPids = [...allPids].sort((a, b) => {
      const uA = allUsers.find(u => String(u.id) === String(a))
      const uB = allUsers.find(u => String(u.id) === String(b))
      const avgA = uA?.threeDartAverage || 0
      const avgB = uB?.threeDartAverage || 0
      return avgB - avgA
    })

    const numG = currentGroups.length
    const newGroups = currentGroups.map(g => ({ ...g, players: [] }))

    sortedPids.forEach((pid, idx) => {
      const round = Math.floor(idx / numG)
      const pos = round % 2 === 0 ? (idx % numG) : (numG - 1 - (idx % numG))
      newGroups[pos].players.push(pid)
    })

    handleUpdateCupGroups(newGroups, allPids)
  }

  const roundsData = rounds.map(round => {
    const matches = safeCupMatches.filter(m => m && m.round === round).sort((a, b) => (a.id || 0) - (b.id || 0))
    return { round, matches }
  })

  const { sortedStandings, bestThirdIds, sortedThirdPlaced, numThirdNeeded, advanceCount = 2 } = groupStandings


  const handleSwapPlayer = async () => {
    const finalPlayerToAdd = isManualSwap ? manualSwapName : playerToAdd
    if (!cup || !playerToRemove || !finalPlayerToAdd) return showToast?.('Please select both players', 'error')

    setIsSubmitting(true)
    try {
      const cupRef = doc(db, 'cups', String(cup.id))
      const cupSnap = await getDoc(cupRef)
      if (!cupSnap.exists()) throw new Error('Cup not found')

      const cupData = cupSnap.data()

      let replacementName = finalPlayerToAdd
      if (!isManualSwap) {
        const swapUsers = swapUserList.length > 0 ? swapUserList : allUsers
        const newPlayer = swapUsers.find(u => u.id === finalPlayerToAdd)
        if (!newPlayer) throw new Error('New player not found')
        replacementName = newPlayer.username
      }

      // 1. Update participants list
      const updatedPlayers = cupData.players.map(pid => String(pid) === String(playerToRemove) ? finalPlayerToAdd : pid)

      // 2. Update groups
      const updatedGroups = (cupData.groups || []).map(g => ({
        ...g,
        players: (g.players || []).map(pid => String(pid) === String(playerToRemove) ? finalPlayerToAdd : pid)
      }))

      // 3. Update all matches
      const updatedMatches = cupData.matches.map(m => ({
        ...m,
        player1: String(m.player1) === String(playerToRemove) ? finalPlayerToAdd : m.player1,
        player2: String(m.player2) === String(playerToRemove) ? finalPlayerToAdd : m.player2,
        winner: String(m.winner) === String(playerToRemove) ? finalPlayerToAdd : m.winner
      }))

      const nextCupData = { ...cupData, players: updatedPlayers, groups: updatedGroups, matches: updatedMatches }
      await setDoc(cupRef, nextCupData, { merge: true })

      // 4. Update Fixtures
      const fixturesSnap = await getDocs(query(collection(db, 'fixtures'), where('cupId', 'in', [String(cup.id), parseInt(cup.id)])))
      const batch = writeBatch(db)
      let fixtureCount = 0

      fixturesSnap.docs.forEach(fDoc => {
        const fData = fDoc.data()
        let changed = false
        const updates = {}

        if (String(fData.player1Id) === String(playerToRemove)) {
          updates.player1Id = finalPlayerToAdd
          updates.player1 = replacementName
          changed = true
        }
        if (String(fData.player2Id) === String(playerToRemove)) {
          updates.player2Id = finalPlayerToAdd
          updates.player2 = replacementName
          changed = true
        }

        if (changed) {
          batch.update(fDoc.ref, updates)
          fixtureCount++
        }
      })

      if (fixtureCount > 0) await batch.commit()

      showToast?.(`Swapped player and updated ${fixtureCount} fixtures.`, 'success')
      setCup(nextCupData)
      setShowSwapModal(false)
      setPlayerToRemove('')
      setPlayerToAdd('')
      setManualSwapName('')
      setIsManualSwap(false)
      triggerDataRefresh('all')
      setRefreshKey(prev => prev + 1)
    } catch (e) {
      showToast?.('Error: ' + e.message, 'error')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleSetMatchPlayer = async () => {
    let finalPlayerId = ''
    let newTeam = null

    if (participantType === 'bye') {
      finalPlayerId = 'BYE'
    } else if (participantType === 'team') {
      if (!matchTeamP1Id || !matchTeamP2Id) {
        showToast?.('Select both players for the doubles team.', 'error')
        return
      }
      if (String(matchTeamP1Id) === String(matchTeamP2Id)) {
        showToast?.('Player 1 and Player 2 cannot be the same person.', 'error')
        return
      }
      newTeam = buildCupTeam(matchTeamP1Id, matchTeamP2Id)
      finalPlayerId = newTeam.id
    } else {
      finalPlayerId = isManualInput ? String(manualPlayerName).trim() : playerToSet
    }

    if (!cup || !targetMatch || !finalPlayerId) return showToast?.('Please select a participant', 'error')

    setIsSubmitting(true)
    try {
      const cupRef = doc(db, 'cups', String(cup.id))
      const cupSnap = await getDoc(cupRef)
      if (!cupSnap.exists()) throw new Error('Cup not found')

      const cupData = cupSnap.data()

      // If using UserSearchSelect, verify player exists. Manual names, teams and BYE are used as-is.
      if (participantType === 'player' && !isManualInput) {
        const newPlayer = allUsers.find(u => String(u.id) === String(finalPlayerId))
        if (!newPlayer) throw new Error('Player not found in database')
      }

      // 1. Update the match in cupData.matches
      const updatedMatches = (cupData.matches || []).map(m => {
        if (String(m.id) === String(targetMatch.id)) {
          return {
            ...m,
            [targetPosition === 1 ? 'player1' : 'player2']: finalPlayerId
          }
        }
        return m
      })

      // 2. Ensure the participant is in cup.players list (not for free-typed names)
      const updatedPlayers = [...(cupData.players || [])]
      if ((participantType !== 'player' || !isManualInput) && !updatedPlayers.includes(finalPlayerId)) {
        updatedPlayers.push(finalPlayerId)
      }

      const customTeams = newTeam ? [...(cupData.customTeams || []), newTeam] : (cupData.customTeams || [])
      const nextCupData = { ...cupData, players: updatedPlayers, matches: updatedMatches, customTeams }
      await setDoc(cupRef, nextCupData, { merge: true })

      // 3. Create fixture if both participants now exist
      const updatedMatch = updatedMatches.find(m => String(m.id) === String(targetMatch.id))
      if (updatedMatch.player1 && updatedMatch.player2) {
        const existingFixture = (fixtures || []).find(f => String(f.matchId) === String(updatedMatch.id))
        if (!existingFixture) {
          const roundFormat = cupData.roundFormats?.[updatedMatch.round || 0] || { startScore: 501, bestOf: 3, firstTo: 2 }
          const fixtureId = `cup_${cup.id}_match_${updatedMatch.id}`

          const labelFor = (id) => {
            if (String(id) === 'BYE') return 'BYE'
            const team = customTeams.find(t => String(t.id) === String(id))
            if (team) return team.teamName
            return allUsers.find(u => String(u.id) === String(id))?.username || id
          }

          const newFixture = {
            id: fixtureId,
            cupId: isNaN(parseInt(cup.id)) ? cup.id : parseInt(cup.id),
            cupName: cup.name,
            startScore: roundFormat.startScore,
            bestOf: roundFormat.bestOf,
            firstTo: roundFormat.firstTo || Math.ceil(roundFormat.bestOf / 2),
            player1: labelFor(updatedMatch.player1),
            player1Id: updatedMatch.player1,
            player2: labelFor(updatedMatch.player2),
            player2Id: updatedMatch.player2,
            matchId: updatedMatch.id,
            round: updatedMatch.round || 0,
            stage: updatedMatch.stage,
            group: updatedMatch.group || null,
            status: 'accepted',
            proposalStatus: 'accepted',
            createdAt: new Date().toISOString()
          }
          await setDoc(doc(db, 'fixtures', fixtureId), newFixture)
        }
      }

      showToast?.('Set participant for match.', 'success')
      setCup(nextCupData)
      setShowSetPlayerModal(false)
      setTargetMatch(null)
      setParticipantType('player')
      setPlayerToSet('')
      setManualPlayerName('')
      setMatchTeamP1Id('')
      setMatchTeamP2Id('')
      setIsManualInput(false)
      triggerDataRefresh('all')
      setRefreshKey(prev => prev + 1)
    } catch (e) {
      showToast?.('Error: ' + e.message, 'error')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="page" style={{ padding: '20px' }}>
      <div className="page-header" style={{ marginBottom: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
          <Link to="/cups" className="btn btn-secondary">← Back to Cups</Link>
          {isAdmin && (isWorldCupOrGroupKO) && !cup.groupsAdvanced && (
            <Link to="/admin?tab=cups" className="btn btn-primary" style={{ background: 'linear-gradient(to right, #f59e0b, #d97706)', color: 'black', fontWeight: 900 }}>
               ⚡ START KNOCKOUT PHASE
            </Link>
          )}
        </div>
        {isAdmin && (
          <button className="btn btn-secondary" onClick={() => setShowSwapModal(true)}>
            🔄 Swap Participant
          </button>
        )}
      </div>
      
      <div style={{ 
        textAlign: 'center', 
        marginBottom: '30px',
        padding: '30px',
        background: isWorldCup
          ? 'linear-gradient(135deg, #1e1b4b, #312e81)'
          : 'linear-gradient(135deg, #0f172a, #1e293b)',
        borderRadius: '24px',
        border: isWorldCup
          ? '2px solid rgba(251, 191, 36, 0.3)'
          : '1px solid rgba(56, 189, 248, 0.2)',
        boxShadow: isWorldCup
          ? '0 20px 50px rgba(0,0,0,0.5), inset 0 0 20px rgba(251, 191, 36, 0.1)'
          : '0 20px 50px rgba(0,0,0,0.3)',
        position: 'relative',
        overflow: 'hidden'
      }}>
        {isWorldCup && (
          <div style={{
            position: 'absolute',
            top: '-20px',
            right: '-20px',
            fontSize: '8rem',
            opacity: 0.05,
            transform: 'rotate(-15deg)',
            pointerEvents: 'none'
          }}>🏆</div>
        )}
        <h1 className={isWorldCup ? "text-gradient-gold" : "text-gradient"} style={{
          margin: '0 0 12px 0',
          fontSize: '3rem',
          fontWeight: 900,
          letterSpacing: '-1px'
        }}>{cup.name}</h1>

        {isJediOrPadawan && (
          <div style={{
            background: 'linear-gradient(135deg, rgba(30, 27, 75, 0.95), rgba(15, 23, 42, 0.98))',
            border: '2px solid var(--accent-cyan)',
            borderRadius: '16px',
            padding: '16px 20px',
            maxWidth: '750px',
            margin: '0 auto 20px',
            boxShadow: '0 10px 30px rgba(56, 189, 248, 0.25)',
            textAlign: 'center'
          }}>
            <div style={{ color: 'var(--accent-cyan)', fontSize: '0.95rem', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '1px', marginBottom: '8px' }}>
              🎯 501 • Double In, Double Out
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', justifyContent: 'center' }}>
              <span className="badge" style={{ background: 'rgba(56, 189, 248, 0.15)', color: '#7dd3fc', border: '1px solid rgba(56, 189, 248, 0.4)', padding: '6px 12px', borderRadius: '8px', fontSize: '0.8rem', fontWeight: 800 }}>
                📊 Group Stage: Best of 3 Legs (Play Each Player 1x • Top 2 Progress)
              </span>
              <span className="badge" style={{ background: 'rgba(251, 191, 36, 0.15)', color: '#fbbf24', border: '1px solid rgba(251, 191, 36, 0.4)', padding: '6px 12px', borderRadius: '8px', fontSize: '0.8rem', fontWeight: 800 }}>
                ⚔️ Last 8 (QF): Best of 5 Legs
              </span>
              <span className="badge" style={{ background: 'rgba(192, 132, 252, 0.15)', color: '#c084fc', border: '1px solid rgba(192, 132, 252, 0.4)', padding: '6px 12px', borderRadius: '8px', fontSize: '0.8rem', fontWeight: 800 }}>
                🥊 Semi Final: Best of 7 Legs
              </span>
              <span className="badge" style={{ background: 'rgba(239, 68, 68, 0.15)', color: '#f87171', border: '1px solid rgba(239, 68, 68, 0.4)', padding: '6px 12px', borderRadius: '8px', fontSize: '0.8rem', fontWeight: 800 }}>
                👑 Final: Best of 9 Legs
              </span>
            </div>
          </div>
        )}

        {/* Player Personal Cup Status Banner */}
        {myGroupInfo && (
          <div style={{
            background: 'linear-gradient(135deg, rgba(56, 189, 248, 0.18), rgba(30, 27, 75, 0.95))',
            border: '2px solid var(--accent-cyan)',
            borderRadius: '16px',
            padding: '16px 20px',
            maxWidth: '750px',
            margin: '0 auto 20px',
            boxShadow: '0 10px 30px rgba(56, 189, 248, 0.25)',
            display: 'flex',
            justify: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '14px'
          }}>
            <div>
              <div style={{ color: 'var(--accent-cyan)', fontSize: '0.8rem', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '1px' }}>
                ⭐ MY CUP STATUS ({cup.name})
              </div>
              <div style={{ fontSize: '1.2rem', fontWeight: 900, color: '#fff', marginTop: '2px' }}>
                Group {myGroupInfo.groupId} • Standing: <span style={{ color: '#fbbf24' }}>#{myGroupInfo.rank}</span> ({myGroupInfo.points} PTS)
              </div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                Record: {myGroupInfo.won} Wins in {myGroupInfo.played} Matches
              </div>
            </div>

            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setActiveStage('groups')
                  setSelectedGroupTab(myGroupInfo.groupId)
                }}
                style={{ borderRadius: '10px', fontWeight: 800, background: 'rgba(56, 189, 248, 0.2)', borderColor: 'var(--accent-cyan)', color: 'var(--accent-cyan)' }}
              >
                🎯 Jump to My Group ({myGroupInfo.groupId})
              </button>
              <Link
                to={`/submit-result?gameType=Cup&cupId=${cup.id}`}
                className="btn btn-primary btn-sm"
                style={{ borderRadius: '10px', fontWeight: 800, textDecoration: 'none' }}
              >
                📝 Submit Result
              </Link>
            </div>
          </div>
        )}

        {cup.deadlines && (
          <div style={{ marginBottom: '20px', display: 'flex', justifyContent: 'center', gap: '10px', flexWrap: 'wrap' }}>
            {activeStage === 'groups' && cup.deadlines.groups && (
              <div style={{ background: 'rgba(239, 68, 68, 0.15)', color: '#f87171', padding: '6px 16px', borderRadius: '12px', fontSize: '0.8rem', fontWeight: 800, border: '1px solid rgba(239, 68, 68, 0.3)' }}>
                🚨 GROUP STAGE DEADLINE: {cup.deadlines.groups}
              </div>
            )}
            {activeStage === 'knockout' && cup.deadlines[cup.currentRound || 1] && (
              <div style={{ background: 'rgba(239, 68, 68, 0.15)', color: '#f87171', padding: '6px 16px', borderRadius: '12px', fontSize: '0.8rem', fontWeight: 800, border: '1px solid rgba(239, 68, 68, 0.3)' }}>
                🚨 ROUND {cup.currentRound || 1} DEADLINE: {cup.deadlines[cup.currentRound || 1]}
              </div>
            )}
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'center', gap: '15px', flexWrap: 'wrap' }}>
          <div className="glass" style={{ padding: '8px 20px', borderRadius: '30px', fontSize: '0.85rem', color: 'var(--accent-cyan)', fontWeight: 800, border: '1px solid rgba(255,255,255,0.1)' }}>
             💰 PRIZE: £{prizePot}
          </div>
          <div className="glass" style={{ padding: '8px 20px', borderRadius: '30px', fontSize: '0.85rem', color: 'white', fontWeight: 800, border: '1px solid rgba(255,255,255,0.1)' }}>
             👥 {cup.players?.length || 0} PLAYERS
          </div>
          <div className="glass" style={{
            padding: '8px 20px',
            borderRadius: '30px',
            fontSize: '0.85rem',
            color: isWorldCup ? '#fbbf24' : 'var(--success)',
            fontWeight: 800,
            textTransform: 'uppercase',
            background: isWorldCup ? 'rgba(251, 191, 36, 0.1)' : 'rgba(34, 197, 94, 0.1)',
            border: isWorldCup ? '1px solid rgba(251, 191, 36, 0.3)' : '1px solid rgba(34, 197, 94, 0.3)'
          }}>
             {isWorldCup ? '🏆 WORLD CUP FORMAT' : isGroupKnockout ? '📋 GROUPS → KNOCKOUT' : (cup.type || 'tournament').replace('_', ' ')}
          </div>
          {cup.roundFormats?._stageDays && (
            <div className="glass" style={{ padding: '8px 20px', borderRadius: '30px', fontSize: '0.85rem', color: 'var(--accent-cyan)', fontWeight: 800, border: '1px solid var(--accent-cyan)' }}>
              ⏱ {cup.roundFormats._stageDays} DAYS PER STAGE
            </div>
          )}
          {cup.roundFormats && (
            <div className="glass" style={{ padding: '8px 20px', borderRadius: '30px', fontSize: '0.85rem', color: 'white', fontWeight: 800, border: '1px solid rgba(255,255,255,0.1)' }}>
              🎯 {activeStage === 'groups' ? (cup.roundFormats[0]?.firstTo ? `FT${cup.roundFormats[0].firstTo}` : `Bo${cup.roundFormats[0]?.bestOf || 3}`) : 'VARIES BY ROUND'}
            </div>
          )}
          {isAdmin && (
            <button
              className="btn btn-secondary btn-sm"
              style={{ padding: '8px 20px', borderRadius: '30px', fontSize: '0.85rem', background: cup.allowBestThird !== false ? 'rgba(56, 189, 248, 0.2)' : 'rgba(255,255,255,0.05)', borderColor: cup.allowBestThird !== false ? 'var(--accent-cyan)' : 'var(--border)', color: cup.allowBestThird !== false ? 'var(--accent-cyan)' : 'var(--text-muted)', cursor: 'pointer' }}
              onClick={async () => {
                const nextVal = cup.allowBestThird === false ? true : false
                try {
                  await setDoc(doc(db, 'cups', String(cup.id)), { allowBestThird: nextVal }, { merge: true })
                  showToast?.(`Best 3rd place ranking ${nextVal ? 'enabled' : 'disabled'}!`, 'success')
                  triggerDataRefresh('cups')
                } catch (err) {
                  showToast?.('Error updating cup: ' + err.message, 'error')
                }
              }}
            >
              Best 3rd: {cup.allowBestThird !== false ? 'On' : 'Off'}
            </button>
          )}
        </div>
      </div>

      {cupWinner && (
        <div style={{ 
          textAlign: 'center', 
          padding: '48px',
          background: isWorldCup ? 'linear-gradient(135deg, #f59e0b, #ef4444)' : 'linear-gradient(135deg, #0f172a, #1e293b)',
          borderRadius: '24px',
          marginBottom: '40px',
          boxShadow: isWorldCup ? '0 0 60px rgba(245, 158, 11, 0.3)' : '0 20px 50px rgba(0,0,0,0.3)',
          position: 'relative',
          overflow: 'hidden',
          border: !isWorldCup ? '2px solid rgba(56, 189, 248, 0.3)' : 'none'
        }}>
          <h2 style={{ color: isWorldCup ? 'white' : 'var(--accent-cyan)', margin: 0, fontSize: '1.2rem', fontWeight: 900, letterSpacing: '4px', textTransform: 'uppercase' }}>
            {isWorldCup ? 'World Champion' : '🏆 Champion'}
          </h2>
          <h1 style={{ color: isWorldCup ? 'white' : 'white', margin: '20px 0 0 0', fontSize: '4.5rem', fontWeight: 900, textShadow: '0 4px 20px rgba(0,0,0,0.4)', lineHeight: 1 }}>
            {getPlayerName(cupWinner)}
          </h1>
          <div style={{ marginTop: '20px', fontSize: '3rem' }}>🏆🎯🏆</div>
        </div>
      )}

      {(isWorldCupOrGroupKO || cup.type === 'groups') && (
        <div className="division-tabs" style={{ marginBottom: '32px', display: 'flex', justifyContent: 'center', background: 'rgba(0,0,0,0.2)', padding: '6px', borderRadius: '16px', maxWidth: '400px', margin: '0 auto 32px' }}>
          <button
            className={`division-tab ${activeStage === 'groups' ? 'active' : ''}`}
            onClick={() => setActiveStage('groups')}
            style={{ flex: 1, margin: 0, borderRadius: '12px' }}
          >
            Group Stages
          </button>
          {(isWorldCupOrGroupKO || cup.type === 'knockout') && (
            <button
              className={`division-tab ${activeStage === 'knockout' ? 'active' : ''}`}
              onClick={() => setActiveStage('knockout')}
              style={{ flex: 1, margin: 0, borderRadius: '12px' }}
            >
              Knockout Phase
            </button>
          )}
        </div>
      )}

      {activeStage === 'groups' && cup.allowBestThird !== false && numThirdNeeded > 0 && sortedThirdPlaced.length > 0 && (
        <div className="animate-fade-in" style={{ marginBottom: '48px', maxWidth: '1000px', margin: '0 auto 48px' }}>
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '20px',
            padding: '0 10px'
          }}>
            <div>
              <h2 style={{ fontSize: '1.2rem', fontWeight: 900, letterSpacing: '2px', color: '#fbbf24' }}>BEST 3RD PLACED RANKING</h2>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '4px' }}>Ranking of players in 3rd position across all groups.</p>
            </div>
            <div style={{
              background: 'rgba(251, 191, 36, 0.1)',
              color: '#fbbf24',
              padding: '6px 16px',
              borderRadius: '30px',
              fontSize: '0.75rem',
              fontWeight: 800,
              border: '1px solid rgba(251, 191, 36, 0.3)'
            }}>
              TOP {numThirdNeeded} ADVANCE
            </div>
          </div>

          <div className="card glass" style={{ padding: '24px', borderRadius: '24px', border: '1px solid rgba(251, 191, 36, 0.2)', boxShadow: '0 20px 50px rgba(0,0,0,0.2)' }}>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.1)', color: 'var(--text-muted)' }}>
                    <th style={{ textAlign: 'center', width: '50px', padding: '12px 8px' }}>#</th>
                    <th style={{ textAlign: 'left', padding: '12px 8px' }}>PLAYER</th>
                    <th style={{ textAlign: 'center', padding: '12px 8px' }}>GROUP</th>
                    <th style={{ textAlign: 'center', padding: '12px 8px' }}>P</th>
                    <th style={{ textAlign: 'center', padding: '12px 8px' }}>W</th>
                    <th style={{ textAlign: 'center', padding: '12px 8px', color: 'var(--accent-primary)' }}>AVG</th>
                    <th style={{ textAlign: 'center', padding: '12px 8px' }}>+/-</th>
                    <th style={{ textAlign: 'center', padding: '12px 8px', color: 'var(--accent-cyan)' }}>PTS</th>
                    <th style={{ textAlign: 'right', padding: '12px 8px' }}>STATUS</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedThirdPlaced.map((p, idx) => {
                    const isQualifying = idx < numThirdNeeded
                    return (
                      <tr key={p.id} style={{
                        borderBottom: '1px solid rgba(255,255,255,0.03)',
                        background: isQualifying ? 'rgba(34, 197, 94, 0.03)' : 'transparent',
                        transition: 'background 0.2s'
                      }}>
                        <td style={{ textAlign: 'center', padding: '14px 8px', fontWeight: 900, color: isQualifying ? '#fbbf24' : 'var(--text-muted)' }}>{idx + 1}</td>
                        <td style={{ padding: '14px 8px', fontWeight: 700 }}>{getPlayerName(p.id)}</td>
                        <td style={{ textAlign: 'center', padding: '14px 8px' }}>
                           <span style={{ background: 'rgba(255,255,255,0.05)', padding: '2px 8px', borderRadius: '4px', fontSize: '0.75rem', fontWeight: 800 }}>{p.group}</span>
                        </td>
                        <td style={{ textAlign: 'center', padding: '14px 8px' }}>{p.played}</td>
                        <td style={{ textAlign: 'center', padding: '14px 8px' }}>{p.won}</td>
                        <td style={{ textAlign: 'center', padding: '14px 8px', color: 'var(--accent-primary)', fontWeight: 600 }}>{p.played > 0 ? (p.avgSum / p.played).toFixed(2) : '-'}</td>
                        <td style={{ textAlign: 'center', padding: '14px 8px', fontWeight: 700, color: (p.legsFor - p.legsAgainst) >= 0 ? 'var(--success)' : 'var(--error)' }}>
                          {(p.legsFor - p.legsAgainst) > 0 ? `+${p.legsFor - p.legsAgainst}` : p.legsFor - p.legsAgainst}
                        </td>
                        <td style={{ textAlign: 'center', padding: '14px 8px', fontWeight: 900, color: 'var(--accent-cyan)' }}>{p.points}</td>
                        <td style={{ textAlign: 'right', padding: '14px 8px' }}>
                           {isQualifying ? (
                             <span style={{ color: 'var(--success)', fontWeight: 800, fontSize: '0.7rem', background: 'var(--success-bg)', padding: '4px 10px', borderRadius: '20px' }}>✓ QUALIFIED</span>
                           ) : (
                             <span style={{ color: 'var(--error)', fontWeight: 800, fontSize: '0.7rem', background: 'var(--error-bg)', padding: '4px 10px', borderRadius: '20px' }}>✕ ELIMINATED</span>
                           )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeStage === 'groups' && (
        <div className="animate-fade-in">
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '20px',
            padding: '0 10px'
          }}>
            <h2 style={{ fontSize: '1.2rem', fontWeight: 900, letterSpacing: '2px', color: 'white' }}>GROUP STANDINGS</h2>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
              {(isWorldCupOrGroupKO) ? (cup.allowBestThird !== false && numThirdNeeded > 0 ? `Top ${advanceCount} + Best ${numThirdNeeded} Next-Placed Advance` : `Top ${advanceCount} Advance to Knockout`) : `Top ${cup.advancePerGroup || 2} Advance to Knockout`}
            </div>
          </div>

          {isAdmin && !cup.groupsAdvanced && (
            <div style={{ display: 'flex', gap: '10px', marginBottom: '20px', flexWrap: 'wrap' }}>
              <button className="btn btn-primary btn-sm" onClick={handleAddGroup}>
                ➕ Add New Group
              </button>
              <button className="btn btn-secondary btn-sm" onClick={handleAutoSeedGroups}>
                ⚡ Auto-Seed / Shuffle Players across Groups
              </button>
            </div>
          )}

          {Object.keys(sortedStandings).length > 1 && (
            <div className="division-tabs" style={{ marginBottom: '20px', flexWrap: 'wrap', gap: '6px' }}>
              {myGroupInfo && (
                <button
                  className={`division-tab ${selectedGroupTab === myGroupInfo.groupId ? 'active' : ''}`}
                  onClick={() => setSelectedGroupTab(myGroupInfo.groupId)}
                  style={{
                    background: selectedGroupTab === myGroupInfo.groupId ? 'var(--accent-primary)' : 'rgba(251, 191, 36, 0.2)',
                    borderColor: '#fbbf24',
                    color: selectedGroupTab === myGroupInfo.groupId ? '#fff' : '#fbbf24',
                    fontWeight: 900
                  }}
                >
                  ⭐ My Group ({myGroupInfo.groupId})
                </button>
              )}
              <button
                className={`division-tab ${selectedGroupTab === 'ALL' ? 'active' : ''}`}
                onClick={() => setSelectedGroupTab('ALL')}
              >
                All Groups ({Object.keys(sortedStandings).length})
              </button>
              {Object.keys(sortedStandings).sort().map(gId => (
                <button
                  key={gId}
                  className={`division-tab ${selectedGroupTab === gId ? 'active' : ''}`}
                  onClick={() => setSelectedGroupTab(gId)}
                >
                  Group {gId}
                </button>
              ))}
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: '24px', marginBottom: '40px' }}>
            {Object.keys(sortedStandings).sort().filter(gId => selectedGroupTab === 'ALL' || gId === selectedGroupTab).map(gId => (
              <div key={gId} className="card glass" style={{
                padding: '24px',
                borderRadius: '20px',
                border: isWorldCup ? '1px solid rgba(251, 191, 36, 0.2)' : '1px solid rgba(255,255,255,0.05)',
                boxShadow: isWorldCup ? '0 10px 30px rgba(0,0,0,0.2)' : ''
              }}>
                <h3 style={{ color: isWorldCup ? '#fbbf24' : 'var(--accent-cyan)', marginBottom: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontWeight: 900, fontSize: '1.5rem' }}>GROUP {gId}</span>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <span style={{ fontSize: '0.7rem', opacity: 0.5, letterSpacing: '1px' }}>ROUND ROBIN</span>
                    {isAdmin && !cup.groupsAdvanced && (
                      <button
                        className="btn btn-danger btn-sm"
                        style={{ padding: '2px 8px', fontSize: '0.7rem' }}
                        onClick={() => handleRemoveGroup(gId)}
                        title="Delete Group"
                      >
                        🗑️ Delete
                      </button>
                    )}
                  </div>
                </h3>

              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.1)', color: 'var(--text-muted)' }}>
                    <th style={{ textAlign: 'left', padding: '10px 5px' }}>PLAYER</th>
                    <th style={{ padding: '10px 5px' }}>P</th>
                    <th style={{ padding: '10px 5px' }}>W</th>
                    <th style={{ padding: '10px 5px', color: 'var(--accent-primary)' }}>AVG</th>
                    <th style={{ padding: '10px 5px' }}>+/-</th>
                    <th style={{ padding: '10px 5px', color: 'var(--accent-cyan)' }}>PTS</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedStandings[gId].map((p, idx) => {
                    const isDirectQualifier = idx < advanceCount
                    const isBestExtra = idx === advanceCount && bestThirdIds.includes(p.id)
                    const isQualifying = isDirectQualifier || isBestExtra
                    const isMe = String(p.id) === String(user?.id)

                    return (
                      <tr key={p.id} style={{
                        borderBottom: '1px solid rgba(255,255,255,0.03)',
                        background: isMe
                          ? 'rgba(56, 189, 248, 0.16)'
                          : (isQualifying ? 'rgba(34, 197, 94, 0.03)' : 'transparent'),
                        borderLeft: isMe ? '4px solid var(--accent-cyan)' : 'none'
                      }}>
                        <td style={{ padding: '12px 5px', fontWeight: 700, color: isMe ? '#38bdf8' : 'inherit' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                             {isMe && (
                               <span style={{ color: '#38bdf8', fontSize: '0.75rem', fontWeight: 900 }}>⭐ YOU</span>
                             )}
                             {isQualifying && !isMe && (
                               <span
                                 title={isDirectQualifier ? "Automatic Qualifier" : "Best Next-Placed Qualifier"}
                                 style={{ color: isDirectQualifier ? 'var(--success)' : 'var(--accent-cyan)', fontSize: '0.7rem' }}
                               >●</span>
                             )}
                             {getPlayerName(p.id)}
                          </div>
                        </td>
                        <td style={{ textAlign: 'center', padding: '12px 5px' }}>{p.played}</td>
                        <td style={{ textAlign: 'center', padding: '12px 5px' }}>{p.won}</td>
                        <td style={{ textAlign: 'center', padding: '12px 5px', color: 'var(--accent-primary)', fontWeight: 600 }}>{p.played > 0 ? (p.avgSum / p.played).toFixed(2) : '-'}</td>
                        <td style={{ textAlign: 'center', padding: '12px 5px', color: (p.legsFor - p.legsAgainst) >= 0 ? 'var(--success)' : 'var(--error)' }}>
                          {(p.legsFor - p.legsAgainst) > 0 ? `+${p.legsFor - p.legsAgainst}` : p.legsFor - p.legsAgainst}
                        </td>
                        <td style={{ textAlign: 'center', padding: '12px 5px', fontWeight: 900, color: 'var(--accent-cyan)' }}>{p.points}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>

              <div style={{ marginTop: '20px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                 {safeCupMatches.filter(m => m && m.stage === 'groups' && m.group === gId).map(m => {
                   const res = getMatchResult(m)
                   return (
                     <div key={m.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 12px', background: 'rgba(255,255,255,0.02)', borderRadius: '8px', fontSize: '0.75rem' }}>
                        <span style={{ flex: 1, textAlign: 'right', fontWeight: res?.score1 > res?.score2 ? 800 : 400 }}>{getPlayerName(m.player1)}</span>
                        <span style={{ margin: '0 12px', fontWeight: 900, color: 'var(--accent-cyan)' }}>{res ? `${res.score1} - ${res.score2}` : 'vs'}</span>
                        <span style={{ flex: 1, textAlign: 'left', fontWeight: res?.score2 > res?.score1 ? 800 : 400 }}>{getPlayerName(m.player2)}</span>
                     </div>
                   )
                 })}
              </div>

              {isAdmin && !cup.groupsAdvanced && (
                <div style={{ marginTop: '16px', paddingTop: '14px', borderTop: '1px solid rgba(255,255,255,0.08)' }}>
                  <div style={{ fontSize: '0.75rem', color: 'var(--accent-cyan)', fontWeight: 800, marginBottom: '8px' }}>⚙️ Admin Group Management</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '10px' }}>
                    {sortedStandings[gId].map(p => (
                      <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(0,0,0,0.2)', padding: '6px 10px', borderRadius: '8px', fontSize: '0.75rem' }}>
                        <span>{getPlayerName(p.id)}</span>
                        <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                          <select
                            className="glass"
                            value={gId}
                            onChange={e => handleMovePlayerGroup(p.id, gId, e.target.value)}
                            style={{ fontSize: '0.7rem', padding: '2px 6px' }}
                          >
                            {(cup.groups || []).map(g => (
                              <option key={g.id} value={g.id}>Group {g.id}</option>
                            ))}
                          </select>
                          <button
                            className="btn btn-danger btn-sm"
                            onClick={() => handleRemovePlayerFromGroup(gId, p.id)}
                            style={{ padding: '2px 6px', fontSize: '0.65rem' }}
                            title="Remove player"
                          >
                            🗑️
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                  <button
                    className="btn btn-secondary btn-sm btn-block"
                    onClick={() => handleOpenAddPlayerModal(gId)}
                    style={{ fontSize: '0.75rem' }}
                  >
                    + Add Player / Team / BYE to Group {gId}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    )}

      {activeStage === 'knockout' && (
        <div className="cup-bracket-scroll animate-fade-in" style={{
          background: 'rgba(15, 23, 42, 0.5)',
          borderRadius: '24px',
          padding: '40px',
          overflowX: 'auto',
          width: '100%',
          border: isWorldCup ? '1px solid rgba(251, 191, 36, 0.1)' : '1px solid rgba(255,255,255,0.05)',
          backdropFilter: 'blur(10px)',
          boxShadow: 'inset 0 0 40px rgba(0,0,0,0.3)'
        }}>
        <h3 style={{ 
          color: isWorldCup ? '#fbbf24' : 'white',
          textAlign: 'center', 
          marginBottom: '40px',
          fontSize: '1.5rem',
          fontWeight: 900,
          letterSpacing: '4px',
          textTransform: 'uppercase'
        }}>
          {isWorldCup ? 'Knockout Phase' : 'Tournament Bracket'}
        </h3>
        
        <div className="cup-bracket-stage" style={{ 
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'flex-start',
          gap: '0',
          width: 'max-content',
          minWidth: '100%',
          paddingLeft: '10px',
          paddingRight: '10px'
        }}>
          {roundsData.map((roundData, roundIndex) => {
            const isComplete = roundData.matches.every(m => m.winner)
            const isActive = !isComplete && roundData.matches.some(m => m.player1 && m.player2)
            const isFinal = roundData.round === totalRounds
            const prevRoundData = roundsData.find(r => r.round === roundData.round - 1)
            const isPrevComplete = prevRoundData ? prevRoundData.matches.every(m => m.winner) : true
            const needsDraw = roundData.matches.some(m => !m.player1 || !m.player2)

            return (
              <div key={roundData.round} className="cup-bracket-round" style={{ display: 'flex', alignItems: 'center' }}>
                <div style={{ 
                  minWidth: '220px',
                  padding: '0 12px'
                }}>
                  {isAdmin && roundData.round > 1 && isPrevComplete && needsDraw && (
                    <button
                      className="btn btn-primary btn-sm btn-block"
                      style={{ marginBottom: '12px', background: 'linear-gradient(135deg, #fbbf24 0%, #d97706 100%)', color: '#000', fontWeight: 900, fontSize: '0.75rem' }}
                      onClick={() => handleRandomDrawForRound(roundData.round)}
                    >
                      🎲 Draw {getRoundName(roundData.round)}
                    </button>
                  )}
                  <div style={{
                    textAlign: 'center',
                    marginBottom: '24px',
                    padding: '12px',
                    background: isFinal ? 'linear-gradient(to right, #f59e0b, #d97706)' : isComplete ? 'rgba(34, 197, 94, 0.8)' : isActive ? 'var(--accent-cyan)' : 'rgba(255,255,255,0.05)',
                    color: isFinal || isComplete || isActive ? 'black' : 'var(--text-muted)',
                    borderRadius: '12px',
                    fontWeight: 900,
                    fontSize: '0.8rem',
                    letterSpacing: '2px',
                    textTransform: 'uppercase',
                    boxShadow: isFinal ? '0 0 20px rgba(245, 158, 11, 0.4)' : 'none',
                    border: '1px solid rgba(255,255,255,0.1)'
                  }}>
                    {getRoundName(roundData.round)}
                  </div>
                  
                  <div style={{ 
                    display: 'flex', 
                    flexDirection: 'column',
                    gap: roundData.round === 1 ? '16px' : `${Math.pow(2, roundData.round - 1) * 20}px`
                  }}>
                    {roundData.matches.map((match, matchIndex) => {
                      const result = getMatchResult(match)
                      const hasPlayers = match.player1 && match.player2
                      const p1Name = getPlayerName(match.player1)
                      const p2Name = getPlayerName(match.player2)

                      const p1Won = String(match.winner) === String(match.player1) || (result && result.score1 > result.score2)
                      const p2Won = String(match.winner) === String(match.player2) || (result && result.score2 > result.score1)

                      return (
                        <div key={match.id} style={{ 
                          height: '90px',
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'center',
                          gap: '4px',
                          position: 'relative'
                        }}>
                          {/* Player 1 Slot */}
                          <div
                            className="glass glass-hover"
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              padding: '10px 14px',
                              background: p1Won ? 'rgba(34, 197, 94, 0.15)' : hasPlayers ? 'rgba(30, 41, 59, 0.8)' : 'rgba(15, 23, 42, 0.4)',
                              borderRadius: '8px 8px 0 0',
                              border: p1Won ? '1px solid #22c55e' : '1px solid rgba(255,255,255,0.1)',
                              borderBottom: 'none',
                              minHeight: '40px',
                              transition: 'all 0.3s ease',
                              boxShadow: p1Won ? '0 0 15px rgba(34, 197, 94, 0.1)' : 'none',
                              cursor: 'pointer'
                            }}
                            onClick={() => {
                              if (isAdmin) {
                                setActionPlayer({
                                  id: match.player1,
                                  name: p1Name || 'TBD',
                                  match,
                                  position: 1
                                })
                                setShowPlayerActionModal(true)
                              } else if (match.player1) {
                                navigate(`/match-log?playerId=${match.player1}&competition=Cup`);
                              }
                            }}
                          >
                            <span style={{ 
                              flex: 1, 
                              color: p1Won ? '#4ade80' : p1Name ? 'white' : 'rgba(255,255,255,0.2)',
                              fontWeight: p1Won ? 900 : 600,
                              fontSize: '0.85rem',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis'
                            }}>
                              {p1Name || (match.sourceP1 ? (match.sourceP1.bestThird ? `Best 3rd #${match.sourceP1.position}` : match.sourceP1.bestExtra ? `Best Extra #${match.sourceP1.position}` : match.sourceP1.position === 1 ? `Winner Grp ${match.sourceP1.group}` : match.sourceP1.position === 2 ? `Runner-up Grp ${match.sourceP1.group}` : `P${match.sourceP1.position} Grp ${match.sourceP1.group}`) : 'TBD')}
                            </span>
                            {result && (
                              <span style={{ 
                                background: p1Won ? '#22c55e' : 'rgba(255,255,255,0.1)',
                                color: p1Won ? 'black' : 'white',
                                fontWeight: 900,
                                fontSize: '0.8rem',
                                padding: '2px 6px',
                                borderRadius: '4px',
                                marginLeft: '8px',
                                minWidth: '24px',
                                textAlign: 'center'
                              }}>
                                {result.score1}
                              </span>
                            )}
                          </div>
                          
                          {/* Player 2 Slot */}
                          <div
                            className="glass glass-hover"
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              padding: '10px 14px',
                              background: p2Won ? 'rgba(34, 197, 94, 0.15)' : hasPlayers ? 'rgba(30, 41, 59, 0.8)' : 'rgba(15, 23, 42, 0.4)',
                              borderRadius: '0 0 8px 8px',
                              border: p2Won ? '1px solid #22c55e' : '1px solid rgba(255,255,255,0.1)',
                              minHeight: '40px',
                              transition: 'all 0.3s ease',
                              boxShadow: p2Won ? '0 0 15px rgba(34, 197, 94, 0.1)' : 'none',
                              cursor: 'pointer'
                            }}
                            onClick={() => {
                              if (isAdmin) {
                                setActionPlayer({
                                  id: match.player2,
                                  name: p2Name || 'TBD',
                                  match,
                                  position: 2
                                })
                                setShowPlayerActionModal(true)
                              } else if (match.player2) {
                                navigate(`/match-log?playerId=${match.player2}&competition=Cup`);
                              }
                            }}
                          >
                            <span style={{ 
                              flex: 1, 
                              color: p2Won ? '#4ade80' : p2Name ? 'white' : 'rgba(255,255,255,0.2)',
                              fontWeight: p2Won ? 900 : 600,
                              fontSize: '0.85rem',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis'
                            }}>
                              {p2Name || (match.sourceP2 ? (match.sourceP2.bestThird ? `Best 3rd #${match.sourceP2.position}` : match.sourceP2.bestExtra ? `Best Extra #${match.sourceP2.position}` : match.sourceP2.position === 1 ? `Winner Grp ${match.sourceP2.group}` : match.sourceP2.position === 2 ? `Runner-up Grp ${match.sourceP2.group}` : `P${match.sourceP2.position} Grp ${match.sourceP2.group}`) : 'TBD')}
                            </span>
                            {result && (
                              <span style={{ 
                                background: p2Won ? '#22c55e' : 'rgba(255,255,255,0.1)',
                                color: p2Won ? 'black' : 'white',
                                fontWeight: 900,
                                fontSize: '0.8rem',
                                padding: '2px 6px',
                                borderRadius: '4px',
                                marginLeft: '8px',
                                minWidth: '24px',
                                textAlign: 'center'
                              }}>
                                {result.score2}
                              </span>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
                
                {roundIndex < roundsData.length - 1 && (
                  <div className="cup-bracket-connector" style={{ 
                    width: '40px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}>
                    <div style={{ 
                      width: '100%',
                      height: '2px', 
                      background: 'linear-gradient(90deg, rgba(255,255,255,0.1), var(--accent-cyan), rgba(255,255,255,0.1))',
                      opacity: isActive || isComplete ? 1 : 0.2
                    }} />
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>
    )}

      <div className="card glass" style={{ marginTop: '30px', padding: '24px', borderRadius: '24px', border: '1px solid var(--border)' }}>
        <h3 className="card-title" style={{ color: 'var(--accent-cyan)', marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '10px' }}>
          <span>📅</span> Upcoming Matches
        </h3>
        {upcomingFixtures.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '40px', background: 'rgba(255,255,255,0.02)', borderRadius: '16px', border: '1px dashed var(--border)' }}>
            <p style={{ color: 'var(--success)', fontWeight: 800, margin: 0 }}>✓ All scheduled matches for this stage are completed!</p>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: '16px' }}>
            {upcomingFixtures.map(fixture => {
              const p1 = allUsers.find(u => String(u.id) === String(fixture.player1Id || fixture.player1))
              const p2 = allUsers.find(u => String(u.id) === String(fixture.player2Id || fixture.player2))
              const isUserInMatch = user?.id === p1?.id || user?.id === p2?.id

              return (
                <div key={fixture.id} style={{
                  padding: '20px',
                  background: isUserInMatch ? 'rgba(0, 212, 255, 0.05)' : 'rgba(255, 255, 255, 0.03)',
                  borderRadius: '16px',
                  border: isUserInMatch ? '1px solid var(--accent-cyan)' : '1px solid rgba(255,255,255,0.08)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px',
                  transition: 'transform 0.2s',
                  position: 'relative'
                }}>
                  {isUserInMatch && <div style={{ position: 'absolute', top: '10px', right: '10px', background: 'var(--accent-cyan)', color: 'black', fontSize: '0.6rem', fontWeight: 900, padding: '2px 8px', borderRadius: '4px' }}>YOUR MATCH</div>}

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '0.7rem', fontWeight: 900, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '1px' }}>
                      {fixture.stage === 'groups' ? (fixture.group ? `Group ${fixture.group} Stage` : 'Group Stage') : getRoundName(fixture.round)}
                    </span>
                    <span style={{ fontSize: '0.7rem', color: 'var(--accent-cyan)', fontWeight: 800 }}>
                      {fixture.startScore || 501} / {fixture.firstTo ? `FT${fixture.firstTo}` : `Bo${fixture.bestOf || 3}`}
                    </span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
                    <div style={{ flex: 1, textAlign: 'right', fontWeight: 800, fontSize: '0.95rem' }}>{getPlayerName(fixture.player1Id || fixture.player1)}</div>
                    <div style={{ fontSize: '0.75rem', fontWeight: 900, color: 'var(--text-muted)', opacity: 0.5 }}>VS</div>
                    <div style={{ flex: 1, textAlign: 'left', fontWeight: 800, fontSize: '0.95rem' }}>{getPlayerName(fixture.player2Id || fixture.player2)}</div>
                  </div>

                  {fixture.date ? (
                    <div style={{
                      marginTop: '8px',
                      padding: '8px',
                      background: 'rgba(0,0,0,0.2)',
                      borderRadius: '8px',
                      textAlign: 'center',
                      fontSize: '0.8rem',
                      color: 'var(--success)',
                      fontWeight: 700
                    }}>
                      🕒 {new Date(fixture.date).toLocaleDateString()} at {fixture.time}
                    </div>
                  ) : (
                    <div style={{
                      marginTop: '8px',
                      textAlign: 'center',
                      fontSize: '0.75rem',
                      color: 'var(--warning)',
                      fontStyle: 'italic'
                    }}>
                      TBD - Not yet scheduled
                    </div>
                  )}

                  {isUserInMatch && !fixture.isSynthetic && (
                    <button
                      className="btn btn-primary btn-sm"
                      onClick={() => navigate(`/submit-result?fixtureId=${fixture.id}`)}
                      style={{ marginTop: '10px' }}
                    >
                      Submit Result
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>

      {showPlayerActionModal && (
        <div className="modal-overlay">
          <div className="modal-content glass" style={{ maxWidth: '400px' }}>
            <h3 style={{ marginBottom: '10px' }} className="text-gradient">Player Actions</h3>
            <p style={{ fontSize: '0.9rem', marginBottom: '20px', color: 'var(--text-muted)' }}>
              Managing <strong>{actionPlayer?.name}</strong> in {getRoundName(actionPlayer?.match?.round)}
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {actionPlayer?.id && (
                <button
                  className="btn btn-secondary btn-block"
                  onClick={() => {
                    navigate(`/match-log?playerId=${actionPlayer.id}&competition=Cup`);
                  }}
                  style={{ textAlign: 'left', padding: '15px' }}
                >
                  📈 View Match Log
                </button>
              )}

              <button
                className="btn btn-secondary btn-block"
                onClick={() => {
                  setTargetMatch(actionPlayer.match);
                  setTargetPosition(actionPlayer.position);
                  setPlayerToSet(actionPlayer.id || '');
                  setShowSetPlayerModal(true);
                  setShowPlayerActionModal(false);
                }}
                style={{ textAlign: 'left', padding: '15px' }}
              >
                🎯 Change Participant for this Match
              </button>

              {actionPlayer?.id && (
                <button
                  className="btn btn-secondary btn-block"
                  onClick={() => {
                    setPlayerToRemove(actionPlayer.id);
                    setShowSwapModal(true);
                    setShowPlayerActionModal(false);
                  }}
                  style={{ textAlign: 'left', padding: '15px', color: 'var(--accent-cyan)' }}
                >
                  🔄 Global Swap (Replace throughout Cup)
                </button>
              )}
            </div>

            <button
              className="btn btn-block"
              onClick={() => setShowPlayerActionModal(false)}
              style={{ marginTop: '20px', background: 'rgba(255,255,255,0.05)' }}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {showSetPlayerModal && (
        <div className="modal-overlay">
          <div className="modal-content glass" style={{ maxWidth: '400px' }}>
            <h3 style={{ marginBottom: '20px' }}>Set Match Participant</h3>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '20px' }}>
              Assign a participant to <strong>Position {targetPosition}</strong> in this match.
            </p>

            <div style={{ display: 'flex', gap: '8px', marginBottom: '20px', background: 'rgba(0,0,0,0.2)', padding: '4px', borderRadius: '12px', flexWrap: 'wrap' }}>
              {[
                { id: 'player', label: 'Player' },
                { id: 'team', label: 'Doubles Team' },
                { id: 'bye', label: 'BYE' }
              ].map(option => (
                <button
                  key={option.id}
                  className={`btn btn-sm ${participantType === option.id ? 'btn-primary' : ''}`}
                  style={{ flex: 1, borderRadius: '8px', background: participantType === option.id ? '' : 'transparent', border: 'none', whiteSpace: 'nowrap' }}
                  onClick={() => setParticipantType(option.id)}
                >
                  {option.label}
                </button>
              ))}
            </div>

            {participantType === 'player' && (
              <>
                <div style={{ display: 'flex', gap: '8px', marginBottom: '12px', background: 'rgba(0,0,0,0.2)', padding: '4px', borderRadius: '12px' }}>
                  <button
                    className={`btn btn-sm ${!isManualInput ? 'btn-primary' : ''}`}
                    style={{ flex: 1, borderRadius: '8px', background: !isManualInput ? '' : 'transparent', border: 'none' }}
                    onClick={() => setIsManualInput(false)}
                  >
                    Search Users
                  </button>
                  <button
                    className={`btn btn-sm ${isManualInput ? 'btn-primary' : ''}`}
                    style={{ flex: 1, borderRadius: '8px', background: isManualInput ? '' : 'transparent', border: 'none' }}
                    onClick={() => setIsManualInput(true)}
                  >
                    Manual Entry
                  </button>
                </div>

                {isManualInput ? (
                  <div className="form-group">
                    <label>Enter Name</label>
                    <input
                      type="text"
                      className="glass"
                      value={manualPlayerName}
                      onChange={e => setManualPlayerName(e.target.value)}
                      placeholder="Type player name..."
                      autoFocus
                    />
                  </div>
                ) : (
                  <div className="form-group">
                    <label>Select Player</label>
                    <UserSearchSelect
                      users={allUsers}
                      selectedId={playerToSet}
                      onSelect={setPlayerToSet}
                      label=""
                      placeholder="Search for player..."
                      onQueryChange={searchUsers}
                    />
                  </div>
                )}
              </>
            )}

            {participantType === 'team' && (
              <>
                <div className="form-group">
                  <label>Player 1</label>
                  <UserSearchSelect
                    users={allUsers}
                    selectedId={matchTeamP1Id}
                    onSelect={setMatchTeamP1Id}
                    label=""
                    placeholder="Search for player 1..."
                    onQueryChange={searchUsers}
                  />
                </div>
                <div className="form-group" style={{ marginTop: '12px' }}>
                  <label>Player 2</label>
                  <UserSearchSelect
                    users={allUsers}
                    selectedId={matchTeamP2Id}
                    onSelect={setMatchTeamP2Id}
                    label=""
                    placeholder="Search for player 2..."
                    onQueryChange={searchUsers}
                  />
                </div>
                <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '12px' }}>
                  Both players will be added as one team participant.
                </p>
              </>
            )}

            {participantType === 'bye' && (
              <div style={{ padding: '16px', background: 'rgba(255,255,255,0.05)', borderRadius: '12px', textAlign: 'center', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                This match slot will be set to <strong style={{ color: 'white' }}>BYE</strong>.
              </div>
            )}

            <div style={{ display: 'flex', gap: '10px', marginTop: '30px' }}>
              <button className="btn btn-secondary btn-block" onClick={() => { setShowSetPlayerModal(false); setTargetMatch(null); setParticipantType('player'); setPlayerToSet(''); setManualPlayerName(''); setMatchTeamP1Id(''); setMatchTeamP2Id(''); setIsManualInput(false); }}>Cancel</button>
              <button
                className="btn btn-primary btn-block"
                onClick={handleSetMatchPlayer}
                disabled={isSubmitting || !canSaveMatchParticipant}
              >
                {isSubmitting ? 'Saving...' : 'Confirm Participant'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showAddPlayerModal && (
        <div className="modal-overlay">
          <div className="modal-content glass" style={{ maxWidth: '440px' }}>
            <h3 style={{ marginBottom: '10px' }} className="text-gradient">Add to Group {addPlayerGroupId}</h3>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '20px' }}>
              Add a single player, a doubles team, or a BYE to this group.
            </p>

            <div style={{ display: 'flex', gap: '8px', marginBottom: '20px', background: 'rgba(0,0,0,0.2)', padding: '4px', borderRadius: '12px', flexWrap: 'wrap' }}>
              {[
                { id: 'player', label: 'Player' },
                { id: 'team', label: 'Doubles Team' },
                { id: 'bye', label: 'BYE' }
              ].map(option => (
                <button
                  key={option.id}
                  className={`btn btn-sm ${addMode === option.id ? 'btn-primary' : ''}`}
                  style={{ flex: 1, borderRadius: '8px', background: addMode === option.id ? '' : 'transparent', border: 'none', whiteSpace: 'nowrap' }}
                  onClick={() => setAddMode(option.id)}
                >
                  {option.label}
                </button>
              ))}
            </div>

            {addMode === 'player' && (
              <div className="form-group">
                <label>Player ID or Username</label>
                <input
                  type="text"
                  className="glass"
                  value={addPlayerName}
                  onChange={e => setAddPlayerName(e.target.value)}
                  placeholder="e.g. RhysHowe2023 or user ID"
                  autoFocus
                />
              </div>
            )}

            {addMode === 'team' && (
              <>
                <div className="form-group">
                  <label>Player 1</label>
                  <UserSearchSelect
                    users={allUsers}
                    selectedId={addTeamP1Id}
                    onSelect={setAddTeamP1Id}
                    label=""
                    placeholder="Search for player 1..."
                    onQueryChange={searchUsers}
                  />
                </div>
                <div className="form-group" style={{ marginTop: '12px' }}>
                  <label>Player 2</label>
                  <UserSearchSelect
                    users={allUsers}
                    selectedId={addTeamP2Id}
                    onSelect={setAddTeamP2Id}
                    label=""
                    placeholder="Search for player 2..."
                    onQueryChange={searchUsers}
                  />
                </div>
                <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '12px' }}>
                  Both players will be added as one team participant.
                </p>
              </>
            )}

            {addMode === 'bye' && (
              <div style={{ padding: '16px', background: 'rgba(255,255,255,0.05)', borderRadius: '12px', textAlign: 'center', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                A <strong style={{ color: 'white' }}>BYE</strong> will be added as a participant in this group.
              </div>
            )}

            <div style={{ display: 'flex', gap: '10px', marginTop: '30px' }}>
              <button className="btn btn-secondary btn-block" onClick={() => setShowAddPlayerModal(false)}>Cancel</button>
              <button
                className="btn btn-primary btn-block"
                onClick={handleAddParticipantToGroup}
                disabled={
                  addMode === 'player' ? !String(addPlayerName).trim() :
                  addMode === 'team' ? (!addTeamP1Id || !addTeamP2Id || String(addTeamP1Id) === String(addTeamP2Id)) :
                  false
                }
              >
                Add to Group
              </button>
            </div>
          </div>
        </div>
      )}

      {showSwapModal && (
        <div className="modal-overlay">
          <div className="modal-content glass" style={{ maxWidth: '400px' }}>
            <h3 style={{ marginBottom: '20px' }}>Swap Player in Cup</h3>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '20px' }}>
              Replace a participant throughout the entire bracket and all fixtures for <strong>{cup?.name}</strong>.
            </p>

            <div className="form-group">
              <label>Player to Remove</label>
              <select
                className="glass"
                value={playerToRemove}
                onChange={e => setPlayerToRemove(e.target.value)}
              >
                <option value="">Select participant...</option>
                {cup?.players?.map(pid => {
                  const swapUsers = swapUserList.length > 0 ? swapUserList : allUsers
                  const p = swapUsers.find(u => u.id === pid)
                  return <option key={pid} value={pid}>{p?.username || pid}</option>
                })}
              </select>
            </div>

            <div className="form-group">
              <label>Replacement Player</label>
              <div style={{ display: 'flex', gap: '10px', marginBottom: '15px', background: 'rgba(0,0,0,0.2)', padding: '4px', borderRadius: '12px' }}>
                <button
                  className={`btn btn-sm ${!isManualSwap ? 'btn-primary' : ''}`}
                  style={{ flex: 1, borderRadius: '8px', background: !isManualSwap ? '' : 'transparent', border: 'none' }}
                  onClick={() => setIsManualSwap(false)}
                >
                  Search Users
                </button>
                <button
                  className={`btn btn-sm ${isManualSwap ? 'btn-primary' : ''}`}
                  style={{ flex: 1, borderRadius: '8px', background: isManualSwap ? '' : 'transparent', border: 'none' }}
                  onClick={() => setIsManualSwap(true)}
                >
                  Manual Entry
                </button>
              </div>

              {isManualSwap ? (
                <input
                  type="text"
                  className="glass"
                  value={manualSwapName}
                  onChange={e => setManualSwapName(e.target.value)}
                  placeholder="Type player name..."
                  autoFocus
                />
              ) : (
                <UserSearchSelect
                  users={(swapUserList.length > 0 ? swapUserList : allUsers).filter(u => !(cup?.players || []).includes(u.id))}
                  selectedId={playerToAdd}
                  onSelect={setPlayerToAdd}
                  label=""
                  placeholder="Search for new player..."
                />
              )}
            </div>

            <div style={{ display: 'flex', gap: '10px', marginTop: '30px' }}>
              <button className="btn btn-secondary btn-block" onClick={() => { setShowSwapModal(false); setManualSwapName(''); setIsManualSwap(false); }}>Cancel</button>
              <button
                className="btn btn-primary btn-block"
                onClick={handleSwapPlayer}
                disabled={isSubmitting || !playerToRemove || (isManualSwap ? !manualSwapName : !playerToAdd)}
              >
                {isSubmitting ? 'Swapping...' : 'Perform Swap'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
