import { useState, useEffect, useMemo } from 'react'
import { useAuth } from '../context/AuthContextInternal'
import { Link, useSearchParams } from 'react-router-dom'
import { db, doc, setDoc, updateDoc, deleteDoc, getDoc, collection, query, where, getDocs, writeBatch } from '../firebase'
import { ADMIN_EMAILS } from '../config'
import UserSearchSelect from '../components/UserSearchSelect'
import { useToast } from '../context/ToastContext'

const PAYMENT_METHODS = [
  { name: 'PayPal', icon: '💳', detail: '@RhysHowe834', href: 'https://paypal.me/RhysHowe834' },
  { name: 'Bank Transfer', icon: '🏦', lines: ['Name: Rhys Howe', 'Account Number: 80249442', 'Sort Code: 60-09-09'] },
  { name: 'Revolut', icon: '⚡', detail: 'revolut.me/rhys_howe', href: 'https://revolut.me/rhys_howe' },
  { name: 'Monzo', icon: '🏦', lines: ['Name: Rhys Howe', 'Bank: Monzo Bank', 'Account Number: 43482637', 'Sort Code: 04-00-06'] },
];

export default function CupTournaments({ defaultTab = 'active' }) {
  const { user, getAllUsers, getCups, getFixtures, triggerDataRefresh, searchUsers } = useAuth()
  const { showToast } = useToast()
  const [showCreate, setShowCreate] = useState(false)
  const [formData, setFormData] = useState({
    name: '',
    entryFee: 5,
    maxPlayers: 16,
    isDoubles: false,
    type: 'knockout', // knockout, groups, world_cup, group_knockout
    numGroups: 4,
    playersPerGroup: 4,
    advancePerGroup: 2,
    allowBestThird: true,
    targetDurationDays: 14,
    seasonIterations: 3,
    finalsDate: '21st December',
    pointSystem: {
      pointsPerWin: 2,
      pointsPerLeg: 1,
      pointsPerDraw: 0
    }
  })
  const [selectedPlayers, setSelectedPlayers] = useState([])
  const [matches, setMatches] = useState([])
  const [groups, setGroups] = useState([])
  const [roundFormats, setRoundFormats] = useState({})
  const [refreshKey, setRefreshKey] = useState(0)
  const [expandedCups, setExpandedCups] = useState({})
  const [showSwapModal, setShowSwapModal] = useState(false)
  const [swapCup, setSwapCup] = useState(null)
  const [playerToRemove, setPlayerToRemove] = useState('')
  const [playerToAdd, setPlayerToAdd] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [cupPaymentModal, setCupPaymentModal] = useState(null)
  const [showRandomDrawModal, setShowRandomDrawModal] = useState(false)
  const [drawPool, setDrawPool] = useState([])
  const [drawnGroups, setDrawnGroups] = useState([])
  const [currentDrawnPlayer, setCurrentDrawnPlayer] = useState(null)
  const [searchParams, setSearchParams] = useSearchParams()
  const tabParam = searchParams.get('tab')
  const [activeTab, setActiveTab] = useState(tabParam || defaultTab)

  useEffect(() => {
    const t = searchParams.get('tab')
    if (t && ['active', 'played', 'championship'].includes(t)) {
      setActiveTab(t)
    }
  }, [searchParams])

  const handleTabChange = (tab) => {
    setActiveTab(tab)
    setSearchParams({ tab })
  }
  const [openDuos, setOpenDuos] = useState([])
  const [customCupTeams, setCustomCupTeams] = useState([])
  const [teamForm, setTeamForm] = useState({ p1Id: '', p2Id: '' })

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

  const handleAddCustomTeam = () => {
    if (!teamForm.p1Id || !teamForm.p2Id) {
      showToast?.('Please select both Player 1 and Player 2 for the doubles team.', 'error')
      return
    }
    if (teamForm.p1Id === teamForm.p2Id) {
      showToast?.('Player 1 and Player 2 cannot be the same person.', 'error')
      return
    }
    const p1 = allUsers.find(u => String(u.id) === String(teamForm.p1Id))
    const p2 = allUsers.find(u => String(u.id) === String(teamForm.p2Id))
    const autoTeamName = `${p1?.username || 'Player 1'} & ${p2?.username || 'Player 2'}`

    const newTeam = {
      id: `team_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      teamName: autoTeamName,
      p1Id: teamForm.p1Id,
      p2Id: teamForm.p2Id
    }

    if (selectedPlayers.length >= formData.maxPlayers) {
      showToast?.(`Maximum ${formData.maxPlayers} teams allowed.`, 'warning')
      return
    }

    setCustomCupTeams([...customCupTeams, newTeam])
    setSelectedPlayers([...selectedPlayers, newTeam.id])
    setTeamForm({ p1Id: '', p2Id: '' })
    setMatches([])
    showToast?.(`Added team "${autoTeamName}" to cup!`, 'success')
  }

  const handleRemoveCustomTeam = (teamId) => {
    setCustomCupTeams(customCupTeams.filter(t => t.id !== teamId))
    setSelectedPlayers(selectedPlayers.filter(id => id !== teamId))
    setMatches([])
  }

  const getCompetitorName = (id, cup) => {
    if (!id) return 'TBD'
    if (cup?.isDoubles) {
      const customTeam = (cup.customTeams || []).find(t => String(t.id) === String(id))
      if (customTeam) {
        const u1 = allUsers.find(u => String(u.id) === String(customTeam.p1Id))
        const u2 = allUsers.find(u => String(u.id) === String(customTeam.p2Id))
        return customTeam.teamName || `${u1?.username || 'P1'} & ${u2?.username || 'P2'}`
      }
      const duo = openDuos.find(d => String(d.id) === String(id))
      if (duo) {
        if (duo.teamName) return duo.teamName
        const u1 = allUsers.find(u => String(u.id) === String(duo.p1Id))
        const u2 = allUsers.find(u => String(u.id) === String(duo.p2Id))
        if (u1 && u2) return `${u1.username} & ${u2.username}`
      }
      return id.length > 20 ? 'Team' : id
    }
    const u = allUsers.find(user => String(user.id) === String(id))
    return u?.username || u?.name || (id.length > 20 ? 'Unknown' : id)
  }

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

  const toggleCup = (cupId) => {
    setExpandedCups(prev => ({
      ...prev,
      [cupId]: !prev[cupId]
    }))
  }

  const handleSwapPlayer = async () => {
    if (!swapCup || !playerToRemove || !playerToAdd) return showToast?.('Please select both players', 'error')

    setIsSubmitting(true)
    try {
      const cupRef = doc(db, 'cups', String(swapCup.id))
      const cupSnap = await getDoc(cupRef)
      if (!cupSnap.exists()) throw new Error('Cup not found')

      const cupData = cupSnap.data()
      const swapUsers = swapUserList.length > 0 ? swapUserList : allUsers
      const newPlayer = swapUsers.find(u => u.id === playerToAdd)
      if (!newPlayer) throw new Error('New player not found')

      // 1. Update participants list
      const updatedPlayers = cupData.players.map(pid => String(pid) === String(playerToRemove) ? playerToAdd : pid)

      // 2. Update groups
      const updatedGroups = (cupData.groups || []).map(g => ({
        ...g,
        players: g.players.map(pid => String(pid) === String(playerToRemove) ? playerToAdd : pid)
      }))

      // 3. Update all matches
      const updatedMatches = cupData.matches.map(m => ({
        ...m,
        player1: String(m.player1) === String(playerToRemove) ? playerToAdd : m.player1,
        player2: String(m.player2) === String(playerToRemove) ? playerToAdd : m.player2,
        winner: String(m.winner) === String(playerToRemove) ? playerToAdd : m.winner
      }))

      await setDoc(cupRef, { ...cupData, players: updatedPlayers, groups: updatedGroups, matches: updatedMatches }, { merge: true })

      // 4. Update Fixtures
      const fixturesSnap = await getDocs(query(collection(db, 'fixtures'), where('cupId', 'in', [String(swapCup.id), parseInt(swapCup.id)])))
      const batch = writeBatch(db)
      let fixtureCount = 0

      fixturesSnap.docs.forEach(fDoc => {
        const fData = fDoc.data()
        let changed = false
        const updates = {}

        if (String(fData.player1Id) === String(playerToRemove)) {
          updates.player1Id = playerToAdd
          updates.player1 = newPlayer.username
          changed = true
        }
        if (String(fData.player2Id) === String(playerToRemove)) {
          updates.player2Id = playerToAdd
          updates.player2 = newPlayer.username
          changed = true
        }

        if (changed) {
          batch.update(fDoc.ref, updates)
          fixtureCount++
        }
      })

      if (fixtureCount > 0) await batch.commit()

      showToast?.(`Swapped player in bracket and ${fixtureCount} fixtures.`, 'success')
      setShowSwapModal(false)
      setPlayerToRemove('')
      setPlayerToAdd('')
      triggerDataRefresh('all')
      setRefreshKey(prev => prev + 1)
    } catch (e) {
      showToast?.('Error: ' + e.message, 'error')
    } finally {
      setIsSubmitting(false)
    }
  }

  const isEmailAdmin = user?.email && ADMIN_EMAILS.includes(user.email.toLowerCase())
  const isAdmin = isEmailAdmin || user?.isAdmin || user?.isTournamentAdmin || user?.isCupAdmin
  const isSubscribed = user?.isSubscribed === true || isAdmin

  const allUsers = useMemo(() => getAllUsers(), [getAllUsers])
  const cups = useMemo(() => {
    if (typeof getCups !== 'function') return []
    const data = getCups()
    return Array.isArray(data) ? data : []
  }, [getCups])
  const selectablePlayers = useMemo(() =>
    allUsers.filter(u => !selectedPlayers.includes(u.id)),
  [allUsers, selectedPlayers])

  const handlePlayerSelect = (playerId) => {
    if (selectedPlayers.includes(playerId)) {
      setSelectedPlayers(selectedPlayers.filter(id => id !== playerId))
      setMatches([])
    } else if (selectedPlayers.length < formData.maxPlayers) {
      setSelectedPlayers([...selectedPlayers, playerId])
      setMatches([])
    }
  }

  const buildTournamentForPlayers = (players, cupData) => {
    const shuffled = [...players].sort(() => Math.random() - 0.5)
    let newMatches = []
    let newGroups = []
    let numKnockoutRounds = 0
    let totalPlayersInKnockout = 0
    const defaultFormats = {}

    if (cupData.type === 'knockout') {
      numKnockoutRounds = Math.ceil(Math.log2(Math.max(2, shuffled.length)))
      totalPlayersInKnockout = shuffled.length
      for (let r = 1; r <= numKnockoutRounds; r++) {
        defaultFormats[r] = { startScore: 501, bestOf: 3, firstTo: 2 }
      }
      newMatches = buildKnockoutMatches(shuffled, numKnockoutRounds, 1, cupData.name)
    } else {
      const pPerG = cupData.playersPerGroup || 4
      const numGroups = Math.max(1, Math.ceil(shuffled.length / pPerG))
      const cupNameLower = String(cupData.name || '').toLowerCase()
      const isJediOrPadawan = cupNameLower.includes('jedi') || cupNameLower.includes('padawan')
      // Jedi/Padawan cups: group-stage players play each other once (1x)
      const iterations = isJediOrPadawan ? 1 : (cupData.type === 'season' ? (cupData.seasonIterations || 1) : 1)

      for (let i = 0; i < numGroups; i++) {
        const groupPlayers = shuffled.slice(i * pPerG, (i + 1) * pPerG)
        newGroups.push({
          id: String.fromCharCode(65 + i),
          players: groupPlayers
        })
        for (let iter = 1; iter <= iterations; iter++) {
          for (let j = 0; j < groupPlayers.length; j++) {
            for (let k = j + 1; k < groupPlayers.length; k++) {
              newMatches.push({
                id: `g_${newGroups[i].id}_${iter}_${j}_${k}`,
                stage: 'groups',
                iteration: iter,
                group: newGroups[i].id,
                player1: groupPlayers[j],
                player2: groupPlayers[k],
                winner: null,
                score1: null,
                score2: null
              })
            }
          }
        }
      }

      defaultFormats[0] = { startScore: 501, bestOf: 5, firstTo: 3 }

      if (cupData.type === 'world_cup' || cupData.type === 'group_knockout' || cupData.type === 'season' || cupData.type === 'championship') {
        let advanceCount = cupData.type === 'season' ? Math.max(1, Math.floor(4 / numGroups)) : (cupData.advancePerGroup || 2)
        let totalAdvancers = cupData.type === 'season' ? 4 : numGroups * advanceCount
        if (cupData.type === 'championship' && totalAdvancers < 4 && shuffled.length >= 4) {
          advanceCount = numGroups === 1 ? Math.min(4, (newGroups[0]?.players?.length || shuffled.length)) : 2
          totalAdvancers = numGroups * advanceCount
        }
        totalPlayersInKnockout = Math.pow(2, Math.ceil(Math.log2(totalAdvancers)))
        numKnockoutRounds = Math.ceil(Math.log2(totalPlayersInKnockout))

        for (let r = 1; r <= numKnockoutRounds; r++) {
          if (cupData.type === 'championship') {
            if (r === numKnockoutRounds) defaultFormats[r] = { startScore: 501, bestOf: 21, firstTo: 11 }
            else if (r === numKnockoutRounds - 1) defaultFormats[r] = { startScore: 501, bestOf: 11, firstTo: 6 }
            else if (r === numKnockoutRounds - 2) defaultFormats[r] = { startScore: 501, bestOf: 9, firstTo: 5 }
            else defaultFormats[r] = { startScore: 501, bestOf: 7, firstTo: 4 }
          } else {
            defaultFormats[r] = { startScore: 501, bestOf: 3, firstTo: 2 }
          }
        }

        const knockoutMatches = buildKnockoutMatches(new Array(totalPlayersInKnockout).fill(null), numKnockoutRounds, 1)
        const round1Matches = knockoutMatches.filter(m => m.round === 1)
        let mIdx = 0

        if (cupData.type === 'season' && numGroups === 1) {
          if (round1Matches[0]) {
            round1Matches[0].sourceP1 = { group: 'A', position: 1 }
            round1Matches[0].sourceP2 = { group: 'A', position: 4 }
          }
          if (round1Matches[1]) {
            round1Matches[1].sourceP1 = { group: 'A', position: 2 }
            round1Matches[1].sourceP2 = { group: 'A', position: 3 }
          }
        } else {
          for (let g = 0; g < numGroups; g += 2) {
            const g1 = String.fromCharCode(65 + g)
            const g2 = (g + 1 < numGroups) ? String.fromCharCode(65 + g + 1) : null
            if (g2) {
              if (round1Matches[mIdx]) { round1Matches[mIdx].sourceP1 = { group: g1, position: 1 }; round1Matches[mIdx].sourceP2 = { group: g2, position: 2 }; mIdx++ }
              if (round1Matches[mIdx]) { round1Matches[mIdx].sourceP1 = { group: g2, position: 1 }; round1Matches[mIdx].sourceP2 = { group: g1, position: 2 }; mIdx++ }
            } else {
              if (round1Matches[mIdx]) { round1Matches[mIdx].sourceP1 = { group: g1, position: 1 }; round1Matches[mIdx].sourceP2 = { group: g1, position: 2 }; mIdx++ }
            }
          }
        }

        if (cupData.type === 'group_knockout' || ((cupData.type === 'world_cup' || cupData.type === 'championship') && cupData.allowBestThird !== false) || cupData.type === 'season') {
          const emptySlots = []
          round1Matches.forEach((m) => {
            if (!m.sourceP1) emptySlots.push({ match: m, target: 'sourceP1' })
            if (!m.sourceP2) emptySlots.push({ match: m, target: 'sourceP2' })
          })
          const extraNeeded = cupData.type === 'season'
            ? Math.max(0, 4 - (numGroups * Math.min(advanceCount, 2)))
            : Math.max(0, totalPlayersInKnockout - (numGroups * advanceCount))
          for (let i = 0; i < extraNeeded && i < emptySlots.length; i++) {
            const { match, target } = emptySlots[i]
            match[target] = { bestExtra: true, position: i + 1 }
          }
        }

        newMatches = [...newMatches, ...knockoutMatches]
      }
    }

    return { matches: newMatches, groups: newGroups, roundFormats: defaultFormats }
  }

  const handleSignUpToCup = async (cup) => {
    try {
      const cupRef = doc(db, 'cups', String(cup.id))
      const cupSnap = await getDoc(cupRef)
      if (!cupSnap.exists()) throw new Error('Cup not found')
      const cupData = cupSnap.data()

      if ((cupData.players || []).length >= (cupData.maxPlayers || 32)) {
        return alert('This cup is full!')
      }

      let signupId = user.id
      if (cup.isDoubles) {
        const myDuos = openDuos.filter(d => String(d.p1Id) === String(user.id) || String(d.p2Id) === String(user.id))
        if (myDuos.length === 0) {
          return alert('You need to create or join a Doubles Team in the Doubles League before signing up for a Doubles Cup!')
        }
        signupId = myDuos[0].id
      }

      const updatedPlayers = Array.from(new Set([...(cupData.players || []), signupId]))
      await updateDoc(cupRef, { players: updatedPlayers })

      const existingCups = getCups()
      localStorage.setItem('eliteArrowsCups', JSON.stringify(existingCups.map(c => String(c.id) === String(cup.id) ? { ...c, players: updatedPlayers } : c)))

      triggerDataRefresh('cups')
      alert('Successfully signed up for ' + cup.name + '!')
      setCupPaymentModal(null)
    } catch (e) {
      alert('Error signing up: ' + e.message)
    }
  }

  const handleActivateCup = async (cup) => {
    if ((cup.players || []).length < 2) {
      return alert('Need at least 2 players signed up before starting the tournament!')
    }
    if (!window.confirm(`Activate "${cup.name}" and generate the tournament bracket/groups for ${cup.players.length} players?`)) return

    try {
      const generated = buildTournamentForPlayers(cup.players, cup)
      const cupRef = doc(db, 'cups', String(cup.id))

      const updatedCup = {
        ...cup,
        status: 'active',
        currentRound: cup.type === 'knockout' ? 1 : 0,
        matches: generated.matches,
        groups: generated.groups,
        roundFormats: generated.roundFormats
      }

      await setDoc(cupRef, updatedCup, { merge: true })

      const initialMatches = generated.matches.filter(m => m.stage === 'groups' || (m.stage === 'knockout' && m.round === 1))
      const existingFixtures = getFixtures()
      const newFixtures = initialMatches.filter(m => m.player1 && m.player2).map(m => {
        const format = generated.roundFormats[m.round || 0] || { startScore: 501, bestOf: 3, firstTo: 2 }
        return {
          id: Date.now() + Math.random(),
          cupId: cup.id,
          cupName: cup.name,
          startScore: format.startScore || 501,
          bestOf: format.bestOf || 3,
          firstTo: format.firstTo || Math.ceil((format.bestOf || 3) / 2),
          player1: m.player1,
          player1Id: m.player1,
          player2: m.player2,
          player2Id: m.player2,
          matchId: m.id,
          round: m.round || 0,
          stage: m.stage,
          group: m.group || null,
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

      triggerDataRefresh('all')
      alert(`Tournament "${cup.name}" is now active and fixtures generated!`)
    } catch (e) {
      alert('Error activating cup: ' + e.message)
    }
  }

  const generateTournament = () => {
    if (selectedPlayers.length < 2) return alert('Need at least 2 players')
    
    const shuffled = [...selectedPlayers].sort(() => Math.random() - 0.5)
    let newMatches = []
    let newGroups = []
    let numKnockoutRounds = 0
    let totalPlayersInKnockout = 0

    const defaultFormats = {}

    if (formData.type === 'knockout') {
      numKnockoutRounds = Math.ceil(Math.log2(shuffled.length))
      totalPlayersInKnockout = shuffled.length

      for (let r = 1; r <= numKnockoutRounds; r++) {
        defaultFormats[r] = getFormatForRound(r, numKnockoutRounds)
      }

      newMatches = buildKnockoutMatches(shuffled, numKnockoutRounds, 1, formData.name)
    }
    else if (formData.type === 'groups' || formData.type === 'world_cup' || formData.type === 'group_knockout' || formData.type === 'season' || formData.type === 'championship') {
      const pPerG = formData.playersPerGroup || 4
      const numGroups = formData.numGroups || Math.ceil(shuffled.length / pPerG)
      const cupNameLower = String(formData.name || '').toLowerCase()
      const isJediOrPadawan = cupNameLower.includes('jedi') || cupNameLower.includes('padawan')
      // Jedi/Padawan cups: group-stage players play each other once (1x)
      const iterations = isJediOrPadawan ? 1 : (formData.type === 'season' ? (formData.seasonIterations || 1) : 1)

      const groupsToUse = drawnGroups.length > 0 ? drawnGroups : []
      if (groupsToUse.length === 0) {
        for (let i = 0; i < numGroups; i++) {
          const groupPlayers = []
          for (let j = i * pPerG; j < (i + 1) * pPerG && j < shuffled.length; j++) {
            groupPlayers.push(shuffled[j])
          }
          groupsToUse.push({ id: String.fromCharCode(65 + i), players: groupPlayers })
        }
      }
      newGroups = groupsToUse

      newGroups.forEach(g => {
        const groupPlayers = g.players || []
        for (let iter = 1; iter <= iterations; iter++) {
          for (let j = 0; j < groupPlayers.length; j++) {
            for (let k = j + 1; k < groupPlayers.length; k++) {
              newMatches.push({
                id: `g_${g.id}_${iter}_${j}_${k}`,
                stage: 'groups',
                iteration: iter,
                group: g.id,
                player1: groupPlayers[j],
                player2: groupPlayers[k],
                winner: null,
                score1: null,
                score2: null
              })
            }
          }
        }
      })

      defaultFormats[0] = { startScore: 501, bestOf: 5, firstTo: 3 } // Group stage format (FT3)

      if (formData.type === 'world_cup' || formData.type === 'group_knockout' || formData.type === 'season' || formData.type === 'championship') {
        let advanceCount = formData.advancePerGroup || 2
        let totalAdvancers = numGroups * advanceCount
        if (formData.type === 'championship' && totalAdvancers < 4 && shuffled.length >= 4) {
          advanceCount = numGroups === 1 ? Math.min(4, (newGroups[0]?.players?.length || shuffled.length)) : 2
          totalAdvancers = numGroups * advanceCount
        }

        totalPlayersInKnockout = Math.pow(2, Math.ceil(Math.log2(totalAdvancers)))
        numKnockoutRounds = Math.ceil(Math.log2(totalPlayersInKnockout))

        for (let r = 1; r <= numKnockoutRounds; r++) {
          if (formData.type === 'championship') {
            if (r === numKnockoutRounds) defaultFormats[r] = { startScore: 501, bestOf: 21, firstTo: 11 }
            else if (r === numKnockoutRounds - 1) defaultFormats[r] = { startScore: 501, bestOf: 11, firstTo: 6 }
            else if (r === numKnockoutRounds - 2) defaultFormats[r] = { startScore: 501, bestOf: 9, firstTo: 5 }
            else defaultFormats[r] = { startScore: 501, bestOf: 7, firstTo: 4 }
          } else {
            defaultFormats[r] = getFormatForRound(r, numKnockoutRounds)
          }
        }

        // Build empty knockout bracket starting from round 1
        const knockoutMatches = buildKnockoutMatches(new Array(totalPlayersInKnockout).fill(null), numKnockoutRounds, 1)
        const round1Matches = knockoutMatches.filter(m => m.round === 1)

        // Label the initial knockout matches with their source
        // Implementation of standard crossover: A1 vs B2, B1 vs A2, C1 vs D2, D1 vs C2...

        let mIdx = 0
        if (formData.type === 'season' && numGroups === 1) {
          // Special case for single group: 1st vs 4th, 2nd vs 3rd
          if (round1Matches[0]) {
            round1Matches[0].sourceP1 = { group: 'A', position: 1 }
            round1Matches[0].sourceP2 = { group: 'A', position: 4 }
          }
          if (round1Matches[1]) {
            round1Matches[1].sourceP1 = { group: 'A', position: 2 }
            round1Matches[1].sourceP2 = { group: 'A', position: 3 }
          }
        } else {
          for (let g = 0; g < numGroups; g += 2) {
            const g1 = String.fromCharCode(65 + g)
            const g2 = (g + 1 < numGroups) ? String.fromCharCode(65 + g + 1) : null

            if (g2) {
              // Match for G1 Winner vs G2 Runner-up
              if (round1Matches[mIdx]) {
                round1Matches[mIdx].sourceP1 = { group: g1, position: 1 }
                round1Matches[mIdx].sourceP2 = { group: g2, position: 2 }
                mIdx++
              }
              // Match for G2 Winner vs G1 Runner-up
              if (round1Matches[mIdx]) {
                round1Matches[mIdx].sourceP1 = { group: g2, position: 1 }
                round1Matches[mIdx].sourceP2 = { group: g1, position: 2 }
                mIdx++
              }
            } else {
              // Odd group left over - Winner vs Runner-up from same group (unideal but only happens with odd group counts)
              if (round1Matches[mIdx]) {
                round1Matches[mIdx].sourceP1 = { group: g1, position: 1 }
                round1Matches[mIdx].sourceP2 = { group: g1, position: 2 }
                mIdx++
              }
            }
          }
        }

        // 3. Assign best next-placed players to fill remaining bracket spots (if enabled or season)
        if (formData.type === 'group_knockout' || ((formData.type === 'world_cup' || formData.type === 'championship') && formData.allowBestThird !== false) || formData.type === 'season') {
          // Find all empty slots (P1 or P2) in knockout round 1
          const emptySlots = []
          round1Matches.forEach((m) => {
            if (!m.sourceP1) emptySlots.push({ match: m, target: 'sourceP1' })
            if (!m.sourceP2) emptySlots.push({ match: m, target: 'sourceP2' })
          })

          const extraNeeded = formData.type === 'season'
            ? Math.max(0, 4 - (numGroups * Math.min(advanceCount, 2)))
            : Math.max(0, totalPlayersInKnockout - (numGroups * advanceCount))

          for (let i = 0; i < extraNeeded && i < emptySlots.length; i++) {
            const { match, target } = emptySlots[i]
            match[target] = { bestExtra: true, position: i + 1 }
          }
        }

        newMatches = [...newMatches, ...knockoutMatches]
      }
    }

    // Calculate stage duration estimates
    const totalStages = (formData.type === 'knockout') ? numKnockoutRounds : (1 + numKnockoutRounds)
    const stageDays = Math.max(1, Math.round((formData.targetDurationDays / totalStages) * 10) / 10)

    setRoundFormats({ ...defaultFormats, _stageDays: stageDays })
    setMatches(newMatches)
    setGroups(newGroups)
  }

  const getFormatForRound = (round, totalRounds) => {
    if (round === totalRounds) return { startScore: 501, bestOf: 11, firstTo: 6 }
    if (round === totalRounds - 1 && totalRounds > 1) return { startScore: 501, bestOf: 9, firstTo: 5 }
    if (round === totalRounds - 2 && totalRounds > 2) return { startScore: 501, bestOf: 7, firstTo: 4 }
    return { startScore: 501, bestOf: 3, firstTo: 2 }
  }

  const buildKnockoutMatches = (players, numRounds, startRoundId, cupName = '') => {
    const nameLower = String(cupName || '').toLowerCase()
    const isSecretSanta = nameLower.includes('secret santa')

    if (isSecretSanta) {
      numRounds = 5
      const knockoutMatches = []
      let globalMatchId = 1000
      const matchesByRound = {}

      // Round 1: 10 matches (20 players)
      matchesByRound[1] = []
      for (let i = 0; i < 10; i++) {
        const m = {
          id: globalMatchId++,
          stage: 'knockout',
          round: 1,
          matchNum: i + 1,
          player1: players[i * 2] || null,
          player2: players[i * 2 + 1] || null,
          winner: null,
          nextMatchId: null
        }
        matchesByRound[1].push(m)
        knockoutMatches.push(m)
      }

      // Round 2: 6 matches (12 players). Match 6 has players[20] vs 'BYE'
      matchesByRound[2] = []
      for (let i = 0; i < 6; i++) {
        const p1 = i === 5 ? (players[20] || null) : null
        const p2 = i === 5 ? 'BYE' : null
        const w = (i === 5 && p1 && p2 === 'BYE') ? p1 : null
        const m = {
          id: globalMatchId++,
          stage: 'knockout',
          round: 2,
          matchNum: i + 1,
          player1: p1,
          player2: p2,
          winner: w,
          nextMatchId: null
        }
        matchesByRound[2].push(m)
        knockoutMatches.push(m)
      }

      // Quarter-Finals (QF, Round 3): 3 matches
      matchesByRound[3] = []
      for (let i = 0; i < 3; i++) {
        const m = {
          id: globalMatchId++,
          stage: 'knockout',
          round: 3,
          matchNum: i + 1,
          player1: null,
          player2: null,
          winner: null,
          nextMatchId: null
        }
        matchesByRound[3].push(m)
        knockoutMatches.push(m)
      }

      // Semi-Finals (SF, Round 4): 1 game (match 1) + 1 bye slot (match 2 with player2 = 'BYE')
      matchesByRound[4] = []
      for (let i = 0; i < 2; i++) {
        const p2 = i === 1 ? 'BYE' : null
        const m = {
          id: globalMatchId++,
          stage: 'knockout',
          round: 4,
          matchNum: i + 1,
          player1: null,
          player2: p2,
          winner: null,
          nextMatchId: null
        }
        matchesByRound[4].push(m)
        knockoutMatches.push(m)
      }

      // Final (Round 5): 1 match
      matchesByRound[5] = []
      const finalMatch = {
        id: globalMatchId++,
        stage: 'knockout',
        round: 5,
        matchNum: 1,
        player1: null,
        player2: null,
        winner: null,
        nextMatchId: null
      }
      matchesByRound[5].push(finalMatch)
      knockoutMatches.push(finalMatch)

      // Linking:
      // R1 (10 matches) -> R2 (6 matches)
      // M1, M2 -> R2 M1; M3, M4 -> R2 M2; M5, M6 -> R2 M3; M7, M8 -> R2 M4; M9, M10 -> R2 M5 (R2 M6 has bye)
      matchesByRound[1][0].nextMatchId = matchesByRound[2][0].id
      matchesByRound[1][1].nextMatchId = matchesByRound[2][0].id
      matchesByRound[1][2].nextMatchId = matchesByRound[2][1].id
      matchesByRound[1][3].nextMatchId = matchesByRound[2][1].id
      matchesByRound[1][4].nextMatchId = matchesByRound[2][2].id
      matchesByRound[1][5].nextMatchId = matchesByRound[2][2].id
      matchesByRound[1][6].nextMatchId = matchesByRound[2][3].id
      matchesByRound[1][7].nextMatchId = matchesByRound[2][3].id
      matchesByRound[1][8].nextMatchId = matchesByRound[2][4].id
      matchesByRound[1][9].nextMatchId = matchesByRound[2][4].id

      // R2 (6 matches) -> QF (3 matches)
      // M1, M2 -> QF M1; M3, M4 -> QF M2; M5, M6 -> QF M3
      matchesByRound[2][0].nextMatchId = matchesByRound[3][0].id
      matchesByRound[2][1].nextMatchId = matchesByRound[3][0].id
      matchesByRound[2][2].nextMatchId = matchesByRound[3][1].id
      matchesByRound[2][3].nextMatchId = matchesByRound[3][1].id
      matchesByRound[2][4].nextMatchId = matchesByRound[3][2].id
      matchesByRound[2][5].nextMatchId = matchesByRound[3][2].id

      // QF (3 matches) -> SF (2 matches: M1 is game, M2 is bye)
      // QF M1, M2 -> SF M1 (game); QF M3 -> SF M2 (bye holder)
      matchesByRound[3][0].nextMatchId = matchesByRound[4][0].id
      matchesByRound[3][1].nextMatchId = matchesByRound[4][0].id
      matchesByRound[3][2].nextMatchId = matchesByRound[4][1].id

      // SF (2 matches) -> Final (1 match)
      matchesByRound[4][0].nextMatchId = matchesByRound[5][0].id
      matchesByRound[4][1].nextMatchId = matchesByRound[5][0].id

      return knockoutMatches
    }

    const knockoutMatches = []
    let matchId = 1000 // Offset for knockout IDs if needed, or just unique
    let roundStartId = 1001
    
    // We need to know how many matches per round to link them
    const roundMatchesCount = []
    for (let r = 1; r <= numRounds; r++) {
      roundMatchesCount[r] = Math.ceil(players.length / Math.pow(2, r))
    }

    let globalMatchId = 1000
    const matchesByRound = {}

    for (let round = 1; round <= numRounds; round++) {
      const count = roundMatchesCount[round]
      matchesByRound[round] = []
      
      for (let i = 0; i < count; i++) {
        const m = {
          id: globalMatchId++,
          stage: 'knockout',
          round,
          matchNum: i + 1,
          player1: round === 1 ? (players[i * 2] || null) : null,
          player2: round === 1 ? (players[i * 2 + 1] || null) : null,
          winner: null,
          nextMatchId: null
        }
        matchesByRound[round].push(m)
        knockoutMatches.push(m)
      }
    }

    // Link matches
    for (let round = 1; round < numRounds; round++) {
      const currentRoundMatches = matchesByRound[round]
      const nextRoundMatches = matchesByRound[round + 1]

      currentRoundMatches.forEach((m, idx) => {
        const nextM = nextRoundMatches[Math.floor(idx / 2)]
        if (nextM) m.nextMatchId = nextM.id
      })
    }

    return knockoutMatches
  }

  const updateRoundFormat = (round, field, value) => {
    setRoundFormats(prev => {
      const current = prev[round] || { startScore: 501, bestOf: 3, firstTo: 2, entryMode: 'bestOf', formatUnit: 'legs' }
      const newFormat = { ...current }

      if (field === 'entryMode' || field === 'formatUnit') {
        newFormat[field] = value
      } else {
        const val = parseInt(value) || 0
        newFormat[field] = val
        if (field === 'bestOf') {
          newFormat.firstTo = Math.ceil(val / 2)
        } else if (field === 'firstTo') {
          newFormat.bestOf = (val * 2) - 1
        }
      }

      return { ...prev, [round]: newFormat }
    })
  }

  const renderFormatEntry = (round, label) => {
    const format = roundFormats[round] || { startScore: 501, bestOf: 3, firstTo: 2, entryMode: 'bestOf', formatUnit: 'legs' }
    const mode = format.entryMode || 'bestOf'
    const unit = format.formatUnit || 'legs'

    return (
      <div style={{ background: 'var(--bg-secondary)', padding: '12px', borderRadius: '12px', marginBottom: '10px', border: '1px solid rgba(255,255,255,0.05)' }}>
        <h5 style={{ color: 'var(--accent-cyan)', marginBottom: '12px', fontSize: '0.8rem', textTransform: 'uppercase' }}>{label}</h5>

        <div className="form-group" style={{ marginBottom: '12px' }}>
          <label style={{ fontSize: '0.7rem', opacity: 0.6 }}>Start Score</label>
          <select
            value={format.startScore}
            onChange={(e) => updateRoundFormat(round, 'startScore', e.target.value)}
            style={{ fontSize: '0.8rem', padding: '8px' }}
          >
            <option value={301}>301</option>
            <option value={501}>501</option>
            <option value={601}>601</option>
            <option value={701}>701</option>
          </select>
        </div>

        <div style={{ display: 'flex', background: 'rgba(0,0,0,0.2)', borderRadius: '8px', padding: '4px', marginBottom: '12px' }}>
          <button
            className={`btn btn-xs ${(!format.formatUnit || format.formatUnit === 'legs') ? 'btn-primary' : ''}`}
            style={{ flex: 1, fontSize: '0.65rem', padding: '4px', background: (!format.formatUnit || format.formatUnit === 'legs') ? '' : 'transparent', border: 'none' }}
            onClick={() => updateRoundFormat(round, 'formatUnit', 'legs')}
          >
            Legs
          </button>
          <button
            className={`btn btn-xs ${format.formatUnit === 'sets' ? 'btn-primary' : ''}`}
            style={{ flex: 1, fontSize: '0.65rem', padding: '4px', background: format.formatUnit === 'sets' ? '' : 'transparent', border: 'none' }}
            onClick={() => updateRoundFormat(round, 'formatUnit', 'sets')}
          >
            Sets
          </button>
        </div>

        <div style={{ display: 'flex', background: 'rgba(0,0,0,0.2)', borderRadius: '8px', padding: '4px', marginBottom: '12px' }}>
          <button
            className={`btn btn-xs ${mode === 'bestOf' ? 'btn-primary' : ''}`}
            style={{ flex: 1, fontSize: '0.65rem', padding: '4px', background: mode === 'bestOf' ? '' : 'transparent', border: 'none' }}
            onClick={() => updateRoundFormat(round, 'entryMode', 'bestOf')}
          >
            Best Of
          </button>
          <button
            className={`btn btn-xs ${mode === 'firstTo' ? 'btn-primary' : ''}`}
            style={{ flex: 1, fontSize: '0.65rem', padding: '4px', background: mode === 'firstTo' ? '' : 'transparent', border: 'none' }}
            onClick={() => updateRoundFormat(round, 'entryMode', 'firstTo')}
          >
            First To
          </button>
        </div>

        {mode === 'bestOf' ? (
          <div className="form-group" style={{ marginBottom: 0 }}>
            <select
              value={format.bestOf}
              onChange={(e) => updateRoundFormat(round, 'bestOf', e.target.value)}
              style={{ fontSize: '0.8rem', padding: '8px' }}
            >
              {[1, 3, 5, 7, 9, 11, 13, 15, 17, 19, 21].map(v => (
                <option key={v} value={v}>Best of {v} {unit}</option>
              ))}
            </select>
          </div>
        ) : (
          <div className="form-group" style={{ marginBottom: 0 }}>
            <div style={{ position: 'relative' }}>
              <input
                type="number"
                min="1"
                value={format.firstTo}
                onChange={(e) => updateRoundFormat(round, 'firstTo', e.target.value)}
                style={{ fontSize: '0.8rem', padding: '8px 12px', width: '100%' }}
                placeholder={`Target ${unit}`}
              />
              <span style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', fontSize: '0.7rem', opacity: 0.5 }}>{unit}</span>
            </div>
          </div>
        )}
      </div>
    )
  }



  const saveCup = async () => {
    if (!formData.name) return alert('Enter cup name')
    if (matches.length === 0) return alert('Generate a bracket first')
    
    const newCup = {
      id: Date.now(),
      ...formData,
      isDoubles: Boolean(formData.isDoubles),
      customTeams: customCupTeams,
      players: selectedPlayers,
      matches,
      groups,
      roundFormats,
      createdAt: new Date().toISOString(),
      status: 'active',
      currentRound: (formData.type === 'groups' || formData.type === 'world_cup' || formData.type === 'group_knockout' || formData.type === 'season') ? 0 : 1,
      deadlines: formData.type === 'season' ? {
        [numKnockoutRounds]: formData.finalsDate,
        [numKnockoutRounds - 1]: formData.finalsDate
      } : {}
    }
    
    const initialMatches = matches.filter(m => m.stage === 'groups' || (m.stage === 'knockout' && m.round === 1))
    const existingFixtures = getFixtures()
    
      const newFixtures = initialMatches.filter(m => m.player1 && m.player2).map(m => {
      const format = roundFormats[m.round || 0] || { startScore: 501, bestOf: 3, firstTo: 2 }
      return {
        id: Date.now() + m.id,
        cupId: newCup.id,
        cupName: formData.name,
        startScore: format.startScore || 501,
        bestOf: format.bestOf || 3,
        firstTo: format.firstTo || Math.ceil((format.bestOf || 3) / 2),
        player1: m.player1,
        player1Id: m.player1,
        player2: m.player2,
        player2Id: m.player2,
        matchId: m.id,
        round: m.round || 0,
        stage: m.stage,
        group: m.group || null,
        date: '',
        time: '',
        scheduledBy: m.player1,
        status: 'accepted',
        proposalStatus: 'accepted',
        proposedDate: '',
        proposedTime: '',
        counterDate: '',
        counterTime: '',
        createdAt: new Date().toISOString()
      }
    })
    
    localStorage.setItem('eliteArrowsFixtures', JSON.stringify([...existingFixtures, ...newFixtures]))
    localStorage.setItem('eliteArrowsCups', JSON.stringify([...cups, newCup]))
    
    try {
      await setDoc(doc(db, 'cups', newCup.id.toString()), newCup)
      for (const fixture of newFixtures) {
        await setDoc(doc(db, 'fixtures', fixture.id.toString()), fixture)
      }
      triggerDataRefresh('cups')
      triggerDataRefresh('fixtures')
    } catch (e) {
      console.log('Error saving to Firebase:', e)
    }
    
    alert('Cup tournament created! Fixtures have been created for Round 1 matches. ' + newFixtures.length + ' fixtures made.')
    setShowCreate(false)
    setSelectedPlayers([])
    setMatches([])
    setRefreshKey(prev => prev + 1)
  }

  if (!isSubscribed && !isAdmin) {
    return (
      <div className="page">
        <div className="page-header">
          <h1 className="page-title">Cup Tournaments</h1>
        </div>
        <div className="card">
          <p style={{ color: 'var(--text-muted)', textAlign: 'center' }}>
            Subscribe to access Cup Tournaments.
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="page">
      <div className="page-header">
        <h1 className="page-title">Cup Tournaments</h1>
        {isAdmin && (
          <button className="btn btn-primary" onClick={() => setShowCreate(true)}>
            + Create Cup
          </button>
        )}
      </div>

      {showCreate && (
        <div className="card" style={{ marginBottom: '20px' }}>
          <h3 className="card-title">Create Cup Tournament</h3>

          {/* Cup Category Selector at the Top */}
          <div style={{ background: 'rgba(0, 212, 255, 0.08)', border: '2px solid var(--accent-cyan)', padding: '16px', borderRadius: '14px', marginBottom: '20px' }}>
            <label style={{ fontWeight: 900, color: 'var(--accent-cyan)', display: 'block', marginBottom: '8px', fontSize: '0.95rem' }}>
              🎯 Select Cup Category
            </label>
            <select
              value={formData.isDoubles ? 'doubles' : 'singles'}
              onChange={(e) => setFormData({...formData, isDoubles: e.target.value === 'doubles'})}
              className="glass"
              style={{ width: '100%', padding: '12px', borderRadius: '10px', background: 'var(--bg-primary)', color: '#fff', fontWeight: 900, fontSize: '1rem' }}
            >
              <option value="singles">👤 Singles Cup (1 vs 1)</option>
              <option value="doubles">👥 Doubles Cup (2 vs 2 Team)</option>
            </select>
          </div>

          <div className="form-group">
            <label>Cup Name</label>
            <input 
              type="text" 
              value={formData.name}
              onChange={(e) => setFormData({...formData, name: e.target.value})}
              placeholder="e.g., Winter Cup 2024"
            />
          </div>
          <div className="form-group">
            <label>Tournament Style</label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: '10px', marginTop: '5px' }}>
              <button
                type="button"
                className={`btn ${formData.type === 'knockout' ? 'btn-primary' : 'btn-secondary'}`}
                style={{ fontSize: '0.8rem', padding: '10px 5px' }}
                onClick={() => { setFormData({...formData, type: 'knockout'}); setMatches([]); }}
              >
                🎯 Knockout
              </button>
              <button
                type="button"
                className={`btn ${formData.type === 'groups' ? 'btn-primary' : 'btn-secondary'}`}
                style={{ fontSize: '0.8rem', padding: '10px 5px' }}
                onClick={() => { setFormData({...formData, type: 'groups'}); setMatches([]); }}
              >
                📊 Groups Only
              </button>
              <button
                type="button"
                className={`btn ${formData.type === 'group_knockout' ? 'btn-primary' : 'btn-secondary'}`}
                style={{ fontSize: '0.8rem', padding: '10px 5px', border: formData.type === 'group_knockout' ? '2px solid var(--accent-cyan)' : 'none' }}
                onClick={() => { setFormData({...formData, type: 'group_knockout'}); setMatches([]); }}
              >
                📋 Groups → KO
              </button>
              <button
                type="button"
                className={`btn ${formData.type === 'world_cup' ? 'btn-primary' : 'btn-secondary'}`}
                style={{ fontSize: '0.8rem', padding: '10px 5px', border: formData.type === 'world_cup' ? '2px solid gold' : 'none' }}
                onClick={() => { setFormData({...formData, type: 'world_cup'}); setMatches([]); }}
              >
                🏆 World Cup
              </button>
              <button
                type="button"
                className={`btn ${formData.type === 'season' ? 'btn-primary' : 'btn-secondary'}`}
                style={{ fontSize: '0.8rem', padding: '10px 5px', border: formData.type === 'season' ? '2px solid var(--accent-cyan)' : 'none' }}
                onClick={() => { setFormData({...formData, type: 'season'}); setMatches([]); }}
              >
                📅 Season Cup
              </button>
              <button
                type="button"
                className={`btn ${formData.type === 'championship' ? 'btn-primary' : 'btn-secondary'}`}
                style={{ fontSize: '0.8rem', padding: '10px 5px', border: formData.type === 'championship' ? '2px solid #fbbf24' : 'none' }}
                onClick={() => {
                  setFormData({
                    ...formData,
                    name: 'Elite Arrows Championship 2027',
                    entryFee: 4,
                    prizePool: 170,
                    type: 'championship',
                    numGroups: Math.max(1, Math.ceil(selectedPlayers.length / 4)),
                    playersPerGroup: 4,
                    advancePerGroup: 2,
                    allowBestThird: true,
                  })
                  setMatches([])
                }}
              >
                🏆 Championship
              </button>
            </div>
            <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '8px' }}>
              {formData.type === 'knockout' && 'Standard single-elimination bracket. Losers are out instantly.'}
              {formData.type === 'groups' && 'Players split into groups and play everyone in their group. No knockout phase.'}
              {formData.type === 'group_knockout' && 'Group stage followed by a knockout bracket for qualifiers.'}
              {formData.type === 'world_cup' && 'The professional format: Group stage followed by a knockout bracket for qualifiers.'}
              {formData.type === 'season' && '3-month season: Multiple round-robins followed by semi-finals and finals on a fixed date.'}
              {formData.type === 'championship' && 'Official Elite Arrows Championship 2027 format: Group stage (BO5, 2 pts win + 1 pt/leg) + Knockout (R2 BO7, QF BO9, SF BO11, Final FT11) with live 1-by-1 random draw.'}
            </p>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '15px' }}>
            <div className="form-group">
              <label>Entry Fee (£)</label>
              <input
                type="number"
                value={formData.entryFee}
                onChange={(e) => setFormData({...formData, entryFee: parseInt(e.target.value)})}
              />
            </div>
            <div className="form-group">
              <label>Max Players</label>
              <select
                value={formData.maxPlayers}
                onChange={(e) => {
                  const maxPlayers = parseInt(e.target.value)
                  setFormData({...formData, maxPlayers})
                  setSelectedPlayers(prev => prev.slice(0, maxPlayers))
                  setMatches([])
                }}
              >
                {[4, 8, 12, 16, 24, 32, 48, 64].map(v => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="form-group">
            <label>Target Total Duration (Days)</label>
            <input
              type="number"
              min="1"
              value={formData.targetDurationDays}
              onChange={(e) => setFormData({...formData, targetDurationDays: parseInt(e.target.value)})}
              placeholder="e.g. 14"
            />
            <p style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '4px' }}>
              Used to calculate recommended deadlines for each stage.
            </p>
          </div>

          <div className="card glass" style={{ padding: '16px', marginBottom: '20px', border: '1px solid var(--accent-cyan)' }}>
            <h4 style={{ color: 'var(--accent-cyan)', marginBottom: '10px', fontSize: '0.9rem' }}>🎯 Cup Point System</h4>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '12px' }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label>Points per Match Win</label>
                <input
                  type="number"
                  value={formData.pointSystem.pointsPerWin}
                  onChange={e => setFormData({...formData, pointSystem: { ...formData.pointSystem, pointsPerWin: parseInt(e.target.value) || 0 }})}
                />
              </div>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label>Points per Leg Won</label>
                <input
                  type="number"
                  value={formData.pointSystem.pointsPerLeg}
                  onChange={e => setFormData({...formData, pointSystem: { ...formData.pointSystem, pointsPerLeg: parseInt(e.target.value) || 0 }})}
                />
              </div>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label>Points per Draw</label>
                <input
                  type="number"
                  value={formData.pointSystem.pointsPerDraw}
                  onChange={e => setFormData({...formData, pointSystem: { ...formData.pointSystem, pointsPerDraw: parseInt(e.target.value) || 0 }})}
                />
              </div>
            </div>
          </div>

          {(formData.type === 'groups' || formData.type === 'world_cup' || formData.type === 'group_knockout' || formData.type === 'season') && (
            <div style={{ marginBottom: '15px' }}>
              <div className="form-group">
                <label>Number of Groups</label>
                <select
                  value={formData.numGroups}
                  onChange={(e) => setFormData({...formData, numGroups: parseInt(e.target.value)})}
                >
                  {[1, 2, 3, 4, 6, 8, 12, 16].map(g => (
                    <option key={g} value={g}>{g} {g === 1 ? 'Group' : 'Groups'}</option>
                  ))}
                </select>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '15px' }}>
                <div className="form-group">
                  <label>Players per Group</label>
                  <select
                    value={formData.playersPerGroup}
                    onChange={(e) => setFormData({...formData, playersPerGroup: parseInt(e.target.value)})}
                  >
                    <option value={2}>2</option>
                    <option value={3}>3</option>
                    <option value={4}>4</option>
                    <option value={5}>5</option>
                    <option value={6}>6</option>
                    <option value={8}>8</option>
                  </select>
                </div>
              </div>
              {(formData.type === 'world_cup' || formData.type === 'season') && (
                <div className="form-group">
                  <label>{formData.type === 'season' ? 'Finals Date' : 'Advancement Rule'}</label>
                  {formData.type === 'season' ? (
                    <input
                      type="text"
                      value={formData.finalsDate}
                      onChange={(e) => setFormData({...formData, finalsDate: e.target.value})}
                      placeholder="e.g. 21st December"
                    />
                  ) : (
                    <div style={{ padding: '12px', background: 'rgba(255,255,255,0.05)', borderRadius: '8px', fontSize: '0.85rem', border: '1px solid rgba(255,255,255,0.1)' }}>
                      <span style={{ color: 'var(--success)', fontWeight: 800 }}>✓ Top 2</span> from every group advance.<br/>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', marginTop: '8px', color: formData.allowBestThird ? 'white' : 'var(--text-muted)' }}>
                        <input
                          type="checkbox"
                          checked={formData.allowBestThird}
                          onChange={(e) => setFormData({...formData, allowBestThird: e.target.checked})}
                        />
                        <span>Include best 3rd placed players to fill bracket</span>
                      </label>
                    </div>
                  )}
                </div>
              )}
              {formData.type === 'season' && (
                <div className="form-group">
                  <label>Months of Group Play</label>
                  <select
                    value={formData.seasonIterations}
                    onChange={(e) => setFormData({...formData, seasonIterations: parseInt(e.target.value)})}
                  >
                    <option value={1}>1 Month (1x each)</option>
                    <option value={2}>2 Months (2x each)</option>
                    <option value={3}>3 Months (3x each)</option>
                    <option value={4}>4 Months (4x each)</option>
                  </select>
                </div>
              )}
              {formData.type === 'group_knockout' && (
                <div className="form-group">
                  <label>Advance per Group</label>
                  <select
                    value={formData.advancePerGroup}
                    onChange={(e) => setFormData({...formData, advancePerGroup: parseInt(e.target.value)})}
                  >
                    <option value={1}>1 (Winner only)</option>
                    <option value={2}>2 (Top 2)</option>
                    <option value={3}>3 (Top 3)</option>
                    <option value={4}>4 (Top 4)</option>
                  </select>
                </div>
              )}
            </div>
          )}

          <h4 style={{ marginTop: '20px', marginBottom: '10px' }}>
            {formData.isDoubles ? 'Create Custom Doubles Teams' : 'Select Players'} ({selectedPlayers.length}/{formData.maxPlayers})
          </h4>

          {formData.isDoubles ? (
            <div style={{ background: 'rgba(56, 189, 248, 0.05)', border: '1px solid var(--accent-cyan)', padding: '16px', borderRadius: '14px', marginBottom: '20px' }}>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '12px' }}>
                Create custom 2-player teams for this cup by selecting Player 1 and Player 2 (team name is automatically generated).
              </p>
              <div style={{ display: 'grid', gap: '10px', marginBottom: '12px' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                  <UserSearchSelect users={allUsers} selectedId={teamForm.p1Id} onSelect={id => setTeamForm({...teamForm, p1Id: id})} label="Player 1" onQueryChange={searchUsers} />
                  <UserSearchSelect users={allUsers} selectedId={teamForm.p2Id} onSelect={id => setTeamForm({...teamForm, p2Id: id})} label="Player 2" onQueryChange={searchUsers} />
                </div>
                <button type="button" className="btn btn-primary" onClick={handleAddCustomTeam} style={{ fontWeight: 800 }}>
                  + Add Doubles Team to Cup
                </button>
              </div>

              {customCupTeams.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '12px' }}>
                  {customCupTeams.map((team, idx) => {
                    const u1 = allUsers.find(u => String(u.id) === String(team.p1Id))
                    const u2 = allUsers.find(u => String(u.id) === String(team.p2Id))
                    return (
                      <div key={team.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', background: 'var(--bg-secondary)', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.08)' }}>
                        <div>
                          <div style={{ fontWeight: 800, color: 'var(--accent-cyan)' }}>{idx + 1}. {team.teamName}</div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{u1?.username || 'P1'} & {u2?.username || 'P2'}</div>
                        </div>
                        <button className="btn btn-danger btn-sm" onClick={() => handleRemoveCustomTeam(team.id)}>Remove</button>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          ) : (
            <>
              <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: '12px' }}>
                Tap any player below to instantly add or remove them from the cup (no typing required).
              </p>
              <div style={{
                maxHeight: '260px',
                overflowY: 'auto',
                background: 'var(--bg-secondary)',
                border: '1px solid var(--border)',
                borderRadius: '12px',
                padding: '10px',
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
                gap: '8px',
                marginBottom: '16px'
              }}>
                {allUsers.map(item => {
                  const id = item.id
                  const isSelected = selectedPlayers.includes(id)
                  const name = item.username || item.name || 'Player'

                  return (
                    <div
                      key={id}
                      onClick={() => handlePlayerSelect(id)}
                      style={{
                        padding: '10px 14px',
                        background: isSelected ? 'rgba(0, 212, 255, 0.15)' : 'rgba(255,255,255,0.03)',
                        border: `1px solid ${isSelected ? 'var(--accent-cyan)' : 'rgba(255,255,255,0.08)'}`,
                        borderRadius: '10px',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        transition: 'all 0.2s ease',
                        fontWeight: isSelected ? 800 : 600,
                        color: isSelected ? 'var(--accent-cyan)' : '#fff'
                      }}
                      className="glass-hover"
                    >
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: '0.85rem' }}>
                        {name}
                      </span>
                      <span style={{ fontSize: '0.8rem', fontWeight: 900 }}>
                        {isSelected ? '✓ Added' : '+ Add'}
                      </span>
                    </div>
                  )
                })}
              </div>
            </>
          )}

          {selectedPlayers.length < 2 && (
            <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '10px' }}>
              Select at least 2 {formData.isDoubles ? 'teams' : 'players'} to create a cup
            </p>
          )}

          {selectedPlayers.length >= 2 && (
            <button
              className="btn btn-primary btn-block"
              style={{ marginTop: '20px', background: formData.type === 'championship' ? 'linear-gradient(135deg, #fbbf24 0%, #d97706 100%)' : '', color: formData.type === 'championship' ? '#000' : '' }}
              onClick={() => {
                if (formData.type === 'championship') {
                  const shuffled = [...selectedPlayers].sort(() => Math.random() - 0.5)
                  const numGroups = Math.max(1, Math.ceil(shuffled.length / 4))
                  const initialGroups = []
                  for (let i = 0; i < numGroups; i++) {
                    initialGroups.push({ id: String.fromCharCode(65 + i), players: [] })
                  }
                  setDrawPool(shuffled)
                  setDrawnGroups(initialGroups)
                  setCurrentDrawnPlayer(null)
                  setShowRandomDrawModal(true)
                } else {
                  generateTournament()
                }
              }}
            >
              {formData.type === 'championship' ? '🎲 Start 1-by-1 Live Random Draw' : 'Generate Bracket'}
            </button>
          )}

          {matches.length > 0 && (
            <>
              <h4 style={{ marginTop: '20px', marginBottom: '15px', display: 'flex', alignItems: 'center', gap: '10px' }}>
                {formData.type === 'world_cup' ? '🏆 World Cup Structure' : formData.type === 'season' ? '📅 Season Cup Structure' : formData.type === 'group_knockout' ? '📋 Groups → Knockout Structure' : 'Bracket Preview & Round Formats'}
                {(formData.type === 'world_cup' || formData.type === 'season') && <span style={{ fontSize: '0.7rem', background: formData.type === 'world_cup' ? 'gold' : 'var(--accent-cyan)', color: 'black', padding: '2px 8px', borderRadius: '4px', fontWeight: 900 }}>ELITE FORMAT</span>}
              </h4>

                {formData.type === 'world_cup' && (
                <div style={{ background: 'rgba(255,215,0,0.05)', padding: '15px', borderRadius: '12px', border: '1px solid rgba(255,215,0,0.2)', marginBottom: '20px' }}>
                  <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                    <strong>Phase 1:</strong> {groups.length} Groups of {formData.playersPerGroup} players. Top 2 from each group {formData.allowBestThird ? '+ best 3rd placed ' : ''}qualify.<br/>
                    <strong>Phase 2:</strong> {Math.ceil(Math.log2(matches.filter(m => m.stage === 'knockout' && m.round === 1).length * 2))}-round knockout bracket ({matches.filter(m => m.stage === 'knockout' && m.round === 1).length * 2} players).<br/>
                    <strong style={{ color: 'var(--accent-cyan)' }}>⏱ Estimated Pace:</strong> {roundFormats._stageDays} days per stage.
                  </p>
                </div>
              )}

              {formData.type === 'season' && (
                <div style={{ background: 'rgba(56,189,248,0.05)', padding: '15px', borderRadius: '12px', border: '1px solid rgba(56,189,248,0.2)', marginBottom: '20px' }}>
                  <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                    <strong>Phase 1:</strong> {groups.length} Groups, each player playing others {formData.seasonIterations} times ({formData.seasonIterations} months).<br/>
                    <strong>Phase 2:</strong> Semi-Finals & Finals on <strong style={{ color: 'var(--accent-cyan)' }}>{formData.finalsDate}</strong>.<br/>
                    <strong style={{ color: 'var(--accent-cyan)' }}>🏆 Knockout:</strong> Top 4 players total will qualify.
                  </p>
                </div>
              )}

              {formData.type === 'group_knockout' && (
                <div style={{ background: 'rgba(56,189,248,0.05)', padding: '15px', borderRadius: '12px', border: '1px solid rgba(56,189,248,0.2)', marginBottom: '20px' }}>
                  <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                    <strong>Phase 1:</strong> {groups.length} Groups of {formData.playersPerGroup} players. Top {formData.advancePerGroup || 2} from each group qualify.<br/>
                    <strong>Phase 2:</strong> {Math.ceil(Math.log2(matches.filter(m => m.stage === 'knockout' && m.round === 1).length * 2))}-round knockout bracket ({matches.filter(m => m.stage === 'knockout' && m.round === 1).length * 2} players).<br/>
                    <strong style={{ color: 'var(--accent-cyan)' }}>⏱ Estimated Pace:</strong> {roundFormats._stageDays} days per stage.
                  </p>
                </div>
              )}

              <div style={{ display: 'flex', gap: '20px', overflowX: 'auto', padding: '10px' }}>
                {formData.type !== 'knockout' && (
                  <div style={{ minWidth: '220px' }}>
                    {renderFormatEntry(0, 'Group Stage')}
                    {groups.map(g => (
                      <div key={g.id} style={{ background: 'rgba(255,255,255,0.03)', padding: '10px', borderRadius: '8px', marginBottom: '8px', border: '1px solid rgba(255,255,255,0.05)' }}>
                        <div style={{ fontWeight: 900, fontSize: '0.75rem', color: 'var(--accent-cyan)', marginBottom: '5px' }}>GROUP {g.id}</div>
                        {g.players.map(pid => (
                          <div key={pid} style={{ fontSize: '0.75rem', opacity: 0.8 }}>• {allUsers.find(u => u.id === pid)?.username}</div>
                        ))}
                      </div>
                    ))}
                  </div>
                )}

                {Array.from(new Set(matches.filter(m => m.stage === 'knockout').map(m => m.round))).sort((a, b) => a - b).map(round => (
                  <div key={round} style={{ minWidth: '200px' }}>
                    {renderFormatEntry(round,
                      round === Math.max(...matches.filter(m => m.stage === 'knockout').map(m => m.round)) ? 'Final' :
                      round === Math.max(...matches.filter(m => m.stage === 'knockout').map(m => m.round)) - 1 ? 'Semi-Final' :
                      round === Math.max(...matches.filter(m => m.stage === 'knockout').map(m => m.round)) - 2 ? 'Quarter-Final' : `KO Round ${round}`
                    )}
                    
                    {matches.filter(m => m.round === round && m.stage === 'knockout').map(match => (
                      <div key={match.id} style={{ 
                        background: 'var(--bg-secondary)', 
                        padding: '10px', 
                        borderRadius: '8px',
                        marginBottom: '10px',
                        border: '1px solid rgba(255,255,255,0.05)'
                      }}>
                        <div style={{ fontSize: '0.85rem', textAlign: 'center' }}>
                          {match.sourceP1 ? `Group ${match.sourceP1.group} P${match.sourceP1.position}` : (allUsers.find(u => u.id === match.player1)?.username || 'TBD')}
                          <br/>vs<br/>
                          {match.sourceP2 ? `Group ${match.sourceP2.group} P${match.sourceP2.position}` : (allUsers.find(u => u.id === match.player2)?.username || 'TBD')}
                        </div>
                      </div>
                    ))}
                  </div>
                ))}
              </div>

              <div style={{ marginTop: '20px' }}>
                <button className="btn btn-primary btn-block" style={{ background: 'linear-gradient(135deg, var(--accent-primary) 0%, #6344ef 100%)', padding: '14px', fontWeight: 800 }} onClick={saveCup}>
                  Create Active Cup Now
                </button>
              </div>
            </>
          )}

          <button className="btn btn-secondary btn-block" style={{ marginTop: '10px' }} onClick={() => { setShowCreate(false); setSelectedPlayers([]); setMatches([]); }}>
            Cancel
          </button>
        </div>
      )}

      <div className="division-tabs" style={{ marginBottom: '24px' }}>
        <button
          className={`division-tab ${activeTab === 'active' ? 'active' : ''}`}
          onClick={() => handleTabChange('active')}
        >
          Active Cups
        </button>
        <button
          className={`division-tab ${activeTab === 'played' ? 'active' : ''}`}
          onClick={() => handleTabChange('played')}
        >
          Played Cups
        </button>
        <button
          className={`division-tab ${activeTab === 'championship' ? 'active' : ''}`}
          onClick={() => handleTabChange('championship')}
        >
          🏆 Championship 2027
        </button>
      </div>

      {activeTab === 'championship' && (
        <div className="card glass animate-fade-in" style={{ padding: '30px', marginTop: '20px' }}>
          <div style={{ textAlign: 'center', marginBottom: '24px' }}>
            <h2 className="text-gradient" style={{ fontSize: '2rem', fontWeight: 900, marginBottom: '8px' }}>🏆 ELITE ARROWS CHAMPIONSHIP 2027</h2>
            <p style={{ color: 'var(--accent-cyan)', fontWeight: 700, fontSize: '1.05rem' }}>Official Tournament Rules & Regulations</p>
          </div>

          <p style={{ color: 'var(--text-muted)', lineHeight: '1.6', marginBottom: '24px' }}>
            Welcome to the first Elite Arrows Championship of 2027! The competition is open to the entire league, with a guaranteed £170 prize pool.
          </p>

          <div style={{ display: 'grid', gap: '24px' }}>
            <div style={{ background: 'rgba(255,255,255,0.02)', padding: '20px', borderRadius: '12px', border: '1px solid var(--border)' }}>
              <h3 style={{ fontSize: '1.1rem', color: 'white', marginBottom: '12px' }}>1. Entry Requirements & Payment</h3>
              <ul style={{ color: 'var(--text-muted)', lineHeight: '1.8', paddingLeft: '20px', marginBottom: '16px' }}>
                <li>Entry is open to all members of the league.</li>
                <li>Entry fee is £4 per player.</li>
                <li>There is no maximum number of entrants.</li>
                <li>Your place is only confirmed once payment has been received.</li>
                <li>Registration closes on 30th December 2026.</li>
                <li>Players may request a refund if they withdraw before the championship begins on 1st January.</li>
                <li>From 1st January 2027 onwards, all entry fees are non-refundable.</li>
              </ul>
              <div style={{ background: 'rgba(56, 189, 248, 0.08)', padding: '16px', borderRadius: '8px', border: '1px solid rgba(56, 189, 248, 0.25)' }}>
                <div style={{ color: 'white', fontWeight: 800, marginBottom: '6px' }}>💳 Bank Payment Details</div>
                <div style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: '1.6' }}>
                  <div><strong>Name:</strong> Jay Chadwick</div>
                  <div><strong>Bank:</strong> Monzo Bank</div>
                  <div><strong>Account Number:</strong> 28368139</div>
                  <div><strong>Sort Code:</strong> 04-00-03</div>
                  <div><strong>Payment Reference:</strong> Elite Arrows</div>
                </div>
              </div>
            </div>

            <div style={{ background: 'rgba(255,255,255,0.02)', padding: '20px', borderRadius: '12px', border: '1px solid var(--border)' }}>
              <h3 style={{ fontSize: '1.1rem', color: 'white', marginBottom: '12px' }}>2. Tournament Schedule</h3>
              <div style={{ overflowX: 'auto', marginBottom: '12px' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', color: 'var(--text-muted)' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--border)', textAlign: 'left' }}>
                      <th style={{ padding: '8px 12px', color: 'white' }}>Stage</th>
                      <th style={{ padding: '8px 12px', color: 'white' }}>Dates</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}><td style={{ padding: '8px 12px' }}>Group stages</td><td style={{ padding: '8px 12px' }}>1st–8th January</td></tr>
                    <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}><td style={{ padding: '8px 12px' }}>Knockout Round 2</td><td style={{ padding: '8px 12px' }}>9th–14th January</td></tr>
                    <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}><td style={{ padding: '8px 12px' }}>Quarter-finals</td><td style={{ padding: '8px 12px' }}>15th–20th January</td></tr>
                    <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}><td style={{ padding: '8px 12px' }}>Semi-finals</td><td style={{ padding: '8px 12px' }}>21st–26th January</td></tr>
                    <tr><td style={{ padding: '8px 12px' }}>Grand Final</td><td style={{ padding: '8px 12px' }}>27th–31st January</td></tr>
                  </tbody>
                </table>
              </div>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', margin: 0, fontStyle: 'italic' }}>
                All matches must be completed by 11:59pm UK time on the final day of their allocated stage.
              </p>
            </div>

            <div style={{ background: 'rgba(255,255,255,0.02)', padding: '20px', borderRadius: '12px', border: '1px solid var(--border)' }}>
              <h3 style={{ fontSize: '1.1rem', color: 'white', marginBottom: '12px' }}>3. Group Stage Format</h3>
              <ul style={{ color: 'var(--text-muted)', lineHeight: '1.8', paddingLeft: '20px', marginBottom: '12px' }}>
                <li>Groups will consist of four players wherever possible.</li>
                <li>Every player must play everyone in their group.</li>
                <li>Matches will be Best of 5 legs (first to 3).</li>
                <li>All matches will be 501, straight in, double out.</li>
              </ul>
              <h4 style={{ fontSize: '0.95rem', color: 'white', marginBottom: '6px' }}>Group scoring:</h4>
              <ul style={{ color: 'var(--text-muted)', lineHeight: '1.8', paddingLeft: '20px', marginBottom: '12px' }}>
                <li>2 points for a match win.</li>
                <li>1 additional point for every leg won.</li>
              </ul>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', marginBottom: '8px' }}>For example:</p>
              <ul style={{ color: 'var(--text-muted)', lineHeight: '1.8', paddingLeft: '20px', marginBottom: '12px' }}>
                <li>3–0 win = 5 points.</li>
                <li>3–1 win = 5 points for the winner, 1 for the loser.</li>
                <li>3–2 win = 5 points for the winner, 2 for the loser.</li>
              </ul>
              <p style={{ color: 'var(--text-muted)', lineHeight: '1.6', marginBottom: '12px' }}>
                The top two players from each group will automatically qualify for the knockout stages. Additional places will be awarded to the best-performing third-place players, depending on the tournament draw.
              </p>
              <h4 style={{ fontSize: '0.95rem', color: 'white', marginBottom: '6px' }}>Tiebreakers:</h4>
              <ol style={{ color: 'var(--text-muted)', lineHeight: '1.8', paddingLeft: '20px', margin: 0 }}>
                <li>Total points.</li>
                <li>Leg difference.</li>
                <li>Total legs won.</li>
                <li>Head-to-head result.</li>
              </ol>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginTop: '10px', marginBottom: 0 }}>
                If players remain level after these criteria, the organiser will determine the fairest way to resolve the tie.
              </p>
            </div>

            <div style={{ background: 'rgba(255,255,255,0.02)', padding: '20px', borderRadius: '12px', border: '1px solid var(--border)' }}>
              <h3 style={{ fontSize: '1.1rem', color: 'white', marginBottom: '12px' }}>4. Knockout Format</h3>
              <p style={{ color: 'var(--text-muted)', marginBottom: '12px' }}>All knockout matches are 501, straight in, double out.</p>
              <div style={{ overflowX: 'auto', marginBottom: '12px' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', color: 'var(--text-muted)' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--border)', textAlign: 'left' }}>
                      <th style={{ padding: '8px 12px', color: 'white' }}>Round</th>
                      <th style={{ padding: '8px 12px', color: 'white' }}>Format</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}><td style={{ padding: '8px 12px' }}>Knockout Round 2</td><td style={{ padding: '8px 12px' }}>Best of 7 (first to 4)</td></tr>
                    <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}><td style={{ padding: '8px 12px' }}>Quarter-finals</td><td style={{ padding: '8px 12px' }}>Best of 9 (first to 5)</td></tr>
                    <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}><td style={{ padding: '8px 12px' }}>Semi-finals</td><td style={{ padding: '8px 12px' }}>Best of 11 (first to 6)</td></tr>
                    <tr><td style={{ padding: '8px 12px' }}>Grand Final</td><td style={{ padding: '8px 12px' }}>First to 11</td></tr>
                  </tbody>
                </table>
              </div>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', margin: 0, fontStyle: 'italic' }}>
                All knockout matches must produce a winner.
              </p>
            </div>

            <div style={{ background: 'rgba(255,255,255,0.02)', padding: '20px', borderRadius: '12px', border: '1px solid var(--border)' }}>
              <h3 style={{ fontSize: '1.1rem', color: 'white', marginBottom: '12px' }}>5. Arranging Matches & Deadlines</h3>
              <ul style={{ color: 'var(--text-muted)', lineHeight: '1.8', paddingLeft: '20px', margin: 0 }}>
                <li>Players are responsible for contacting their opponents and arranging their matches.</li>
                <li>Please make contact as early as possible.</li>
                <li>All matches must be played before the relevant deadline.</li>
                <li>Players should keep evidence of attempts to arrange their matches.</li>
                <li>If one player has made reasonable attempts to arrange a match but receives no response, the organiser may award a walkover.</li>
                <li>If neither player makes an effort to arrange their match, the fixture may be declared null and void, with neither player receiving points.</li>
                <li>Any difficulties or scheduling problems must be brought to the organiser's attention before the deadline.</li>
              </ul>
            </div>

            <div style={{ background: 'rgba(255,255,255,0.02)', padding: '20px', borderRadius: '12px', border: '1px solid var(--border)' }}>
              <h3 style={{ fontSize: '1.1rem', color: 'white', marginBottom: '12px' }}>6. Match Results</h3>
              <ul style={{ color: 'var(--text-muted)', lineHeight: '1.8', paddingLeft: '20px', margin: 0 }}>
                <li>Results must be entered accurately on the tournament platform.</li>
                <li>Both players should ensure the recorded result is correct.</li>
                <li>Any scoring disputes should be raised with the organiser as soon as possible.</li>
                <li>The organiser's decision on disputes and walkovers will be final.</li>
              </ul>
            </div>

            <div style={{ background: 'rgba(251, 191, 36, 0.08)', padding: '20px', borderRadius: '12px', border: '1px solid rgba(251, 191, 36, 0.25)' }}>
              <h3 style={{ fontSize: '1.1rem', color: 'white', marginBottom: '12px' }}>7. Prize Pool</h3>
              <p style={{ color: 'var(--text-muted)', marginBottom: '12px' }}>The championship has a guaranteed total prize pool of £170.</p>
              <ul style={{ color: 'var(--text-muted)', lineHeight: '1.8', paddingLeft: '20px', marginBottom: '12px' }}>
                <li>🥇 <strong>Champion:</strong> £100</li>
                <li>🥈 <strong>Runner-up:</strong> £50</li>
                <li>🥉 <strong>Losing semi-finalist:</strong> £10</li>
                <li>🥉 <strong>Losing semi-finalist:</strong> £10</li>
              </ul>
              <p style={{ color: 'var(--text-muted)', lineHeight: '1.6', marginBottom: '8px' }}>
                The champion and runner-up can choose to receive their prize as either a Target Darts voucher or a bank transfer.
              </p>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', margin: 0 }}>
                The two losing semi-finalists will each receive £10 cash.
              </p>
            </div>

            <div style={{ background: 'rgba(255,255,255,0.02)', padding: '20px', borderRadius: '12px', border: '1px solid var(--border)' }}>
              <h3 style={{ fontSize: '1.1rem', color: 'white', marginBottom: '12px' }}>8. General Rules</h3>
              <ul style={{ color: 'var(--text-muted)', lineHeight: '1.8', paddingLeft: '20px', margin: 0 }}>
                <li>All players are expected to show respect and good sportsmanship.</li>
                <li>Players must make a genuine effort to complete their scheduled matches.</li>
                <li>Unsporting behaviour, deliberate delays or failure to follow tournament rules may result in organiser intervention.</li>
                <li>The organiser reserves the right to make reasonable decisions where circumstances are not specifically covered by these rules.</li>
              </ul>
            </div>
          </div>

          <div style={{ marginTop: '24px', textAlign: 'center', color: 'var(--accent-cyan)', fontWeight: 700 }}>
            By entering the championship, players agree to follow these rules and regulations. Good luck, everyone! 🎯
          </div>
        </div>
      )}

      {activeTab !== 'championship' && cups.filter(c => activeTab === 'active' ? (c.status !== 'completed') : (c.status === 'completed')).length === 0 && !showCreate && (
        <div className="card">
          <p style={{ color: 'var(--text-muted)', textAlign: 'center' }}>
            {activeTab === 'active' ? 'No active cup tournaments.' : 'No completed cup tournaments.'}
          </p>
        </div>
      )}

      {activeTab !== 'championship' && cups.filter(c => activeTab === 'active' ? (c.status !== 'completed') : (c.status === 'completed')).map(cup => {
        const cupNameLower = String(cup.name || '').toLowerCase()
        const isJediOrPadawan = cupNameLower.includes('jedi') || cupNameLower.includes('padawan')
        const prizePot = isJediOrPadawan ? 30 : (cup.prizePool !== undefined ? cup.prizePool : cup.entryFee * (cup.players?.length || 0))
        const isExpanded = expandedCups[cup.id]

        return (
          <div key={cup.id} className="card" style={{ marginTop: '20px', padding: '0' }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '20px',
                cursor: 'pointer'
              }}
              onClick={() => toggleCup(cup.id)}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <span style={{
                  fontSize: '1.2rem',
                  transition: 'transform 0.2s',
                  transform: isExpanded ? 'rotate(90deg)' : 'rotate(0deg)'
                }}>▶</span>
                <h3 className="card-title" style={{ margin: 0 }}>{cup.name}</h3>
              </div>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end', maxWidth: '100%' }} onClick={e => e.stopPropagation()}>
                {cup.status === 'registration' && user && !cup.players?.includes(user.id) && (
                  <button
                    className="btn btn-primary btn-sm"
                    onClick={(e) => {
                      e.stopPropagation()
                      if (cup.entryFee > 0) {
                        setCupPaymentModal(cup)
                      } else {
                        handleSignUpToCup(cup)
                      }
                    }}
                  >
                    Sign Up
                  </button>
                )}
                {cup.status === 'registration' && user && cup.players?.includes(user.id) && (
                  <span style={{ fontSize: '0.75rem', color: 'var(--success)', fontWeight: 800, background: 'var(--success-bg)', padding: '4px 10px', borderRadius: '8px' }}>
                    ✓ Registered
                  </span>
                )}
                {isAdmin && cup.status === 'registration' && (
                  <button
                    className="btn btn-primary btn-sm"
                    style={{ background: 'linear-gradient(135deg, #f59e0b, #d97706)', color: 'black', fontWeight: 800 }}
                    onClick={(e) => {
                      e.stopPropagation()
                      handleActivateCup(cup)
                    }}
                  >
                    ⚡ Start Tournament ({cup.players?.length || 0})
                  </button>
                )}
                <Link to={`/cups/${cup.id}`} className="btn btn-primary btn-sm">
                  View Bracket
                </Link>
                {isAdmin && (
                  <>
                    {cup.status !== 'completed' ? (
                      <button
                        className="btn btn-primary btn-sm"
                        style={{ background: 'linear-gradient(135deg, #10b981, #047857)', fontWeight: 800 }}
                        onClick={async (e) => {
                          e.stopPropagation()
                          if (confirm(`Are you sure you want to mark "${cup.name}" as completed and archive it?`)) {
                            const updatedCups = cups.map(c => c.id === cup.id ? { ...c, status: 'completed' } : c)
                            localStorage.setItem('eliteArrowsCups', JSON.stringify(updatedCups))
                            try {
                              await setDoc(doc(db, 'cups', String(cup.id)), { status: 'completed' }, { merge: true })
                              triggerDataRefresh('cups')
                            } catch (e) {
                              console.log('Error updating cup status:', e)
                            }
                            setRefreshKey(prev => prev + 1)
                            showToast?.(`Cup "${cup.name}" finished and archived!`, 'success')
                          }
                        }}
                      >
                        🏆 Finish Cup
                      </button>
                    ) : (
                      <button
                        className="btn btn-secondary btn-sm"
                        onClick={async (e) => {
                          e.stopPropagation()
                          const updatedCups = cups.map(c => c.id === cup.id ? { ...c, status: 'active' } : c)
                          localStorage.setItem('eliteArrowsCups', JSON.stringify(updatedCups))
                          try {
                            await setDoc(doc(db, 'cups', String(cup.id)), { status: 'active' }, { merge: true })
                            triggerDataRefresh('cups')
                          } catch (e) {}
                          setRefreshKey(prev => prev + 1)
                          showToast?.(`Cup "${cup.name}" set back to active.`, 'success')
                        }}
                      >
                        Reopen Cup
                      </button>
                    )}
                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={(e) => {
                        e.stopPropagation()
                        setSwapCup(cup)
                        setShowSwapModal(true)
                      }}
                    >
                      🔄 Swap
                    </button>
                    <button
                      className="btn btn-danger btn-sm"
                    onClick={async () => {
                      if (confirm(`Are you sure you want to delete "${cup.name}"?`)) {
                        const updatedCups = cups.filter(c => c.id !== cup.id)
                        localStorage.setItem('eliteArrowsCups', JSON.stringify(updatedCups))
                        
                        const fixtures = getFixtures()
                        const updatedFixtures = fixtures.filter(f => f.cupId !== cup.id)
                        localStorage.setItem('eliteArrowsFixtures', JSON.stringify(updatedFixtures))
                        
                        try {
                          await deleteDoc(doc(db, 'cups', cup.id.toString()))
                          for (const fixture of fixtures.filter(f => f.cupId === cup.id)) {
                            await deleteDoc(doc(db, 'fixtures', fixture.id.toString()))
                          }
                          triggerDataRefresh('cups')
                          triggerDataRefresh('fixtures')
                        } catch (e) {
                          console.log('Error deleting from Firebase:', e)
                        }
                        
                        setRefreshKey(prev => prev + 1)
                      }
                    }}
                  >
                    Delete
                  </button>
                  </>
                )}
              </div>
            </div>

            {isExpanded && (
              <div style={{
                padding: '0 20px 20px 20px',
                borderTop: '1px solid rgba(255,255,255,0.05)',
                marginTop: '0'
              }} className="animate-fade-in">
                {isAdmin && (
                  <div style={{ display: 'flex', gap: '8px', marginTop: '15px', marginBottom: '15px' }}>
                    <button
                      className="btn btn-secondary btn-sm"
                      style={{ flex: 1, background: 'rgba(255,255,255,0.05)' }}
                      onClick={(e) => {
                        e.stopPropagation()
                        setSwapCup(cup)
                        setShowSwapModal(true)
                      }}
                    >
                      🔄 Swap Participant
                    </button>
                    {(cup.type === 'world_cup' || cup.type === 'group_knockout' || cup.type === 'season') && !cup.groupsAdvanced && (
                      <Link
                        to="/admin?tab=cups"
                        className="btn btn-primary btn-sm"
                        style={{ flex: 1, background: 'linear-gradient(to right, #f59e0b, #d97706)', color: 'black' }}
                      >
                        ⚡ Finalize Groups
                      </Link>
                    )}
                  </div>
                )}
                <div style={{
                  background: (cup.type === 'world_cup' || cup.type === 'season') ? 'rgba(251, 191, 36, 0.05)' : 'rgba(255,255,255,0.02)',
                  padding: '15px',
                  borderRadius: '12px',
                  marginTop: '15px',
                  border: (cup.type === 'world_cup' || cup.type === 'season') ? '1px solid rgba(251, 191, 36, 0.1)' : '1px solid rgba(255,255,255,0.05)'
                }}>
                  <p style={{ color: 'var(--text-muted)', margin: 0 }}>
                    Entry: £{cup.entryFee} | Players: {cup.players?.length || 0} | Prize Pot: £{prizePot}
                  </p>
                  {isJediOrPadawan && (
                    <div style={{
                      background: 'rgba(56, 189, 248, 0.08)',
                      border: '1px solid var(--accent-cyan)',
                      borderRadius: '10px',
                      padding: '12px',
                      marginTop: '10px',
                      marginBottom: '10px'
                    }}>
                      <div style={{ color: 'var(--accent-cyan)', fontSize: '0.85rem', fontWeight: 900, textTransform: 'uppercase', marginBottom: '6px' }}>
                        🎯 Format: 501 • Double In, Double Out
                      </div>
                      <div style={{ fontSize: '0.78rem', color: '#cbd5e1', lineHeight: '1.5' }}>
                        • <strong>Group Stage:</strong> Best of 3 legs (Play each player 1x • Top 2 progress)<br />
                        • <strong>Last 8 (QF):</strong> Best of 5 legs<br />
                        • <strong>Semi Final:</strong> Best of 7 legs<br />
                        • <strong>Final:</strong> Best of 9 legs
                      </div>
                    </div>
                  )}
                  {(cup.type === 'world_cup' || cup.type === 'season') && (
                    <div style={{ marginTop: '12px' }}>
                      <p style={{ color: '#fbbf24', fontSize: '0.8rem', fontWeight: 800, margin: 0, textTransform: 'uppercase' }}>
                        {cup.groupsAdvanced ? '✓ Knockout Phase In Progress' : '⏳ Group Stage In Progress'}
                      </p>
                      {cup.type === 'season' && cup.finalsDate && (
                        <p style={{ color: 'var(--accent-cyan)', fontSize: '0.75rem', marginTop: '4px' }}>
                          📅 Finals Date: {cup.finalsDate}
                        </p>
                      )}
                      {cup.roundFormats?._stageDays && (
                        <p style={{ color: 'var(--accent-cyan)', fontSize: '0.75rem', marginTop: '4px' }}>
                          ⏱ Estimated Pace: {cup.roundFormats._stageDays} days per stage
                        </p>
                      )}
                    </div>
                  )}
                </div>
                {cup.roundFormats && (
                  <div style={{
                    fontSize: '0.85rem',
                    color: 'var(--accent-cyan)',
                    marginTop: '8px',
                    background: 'rgba(0,0,0,0.2)',
                    padding: '10px',
                    borderRadius: '8px'
                  }}>
                    <strong style={{ display: 'block', marginBottom: '5px', color: 'white' }}>Format:</strong>
                    {Object.entries(cup.roundFormats).filter(([key]) => key !== '_stageDays').map(([round, format]) => {
                      const rNum = parseInt(round)
                      const isCurrent = rNum === (cup.currentRound !== undefined ? cup.currentRound : 1)
                      const roundName = isCurrent ? 'Current' : ''
                      const roundLabel = `R${round}`

                      return (
                        <div key={round} style={{ display: 'inline-block', marginRight: '15px' }}>
                          <span style={{ opacity: 0.7 }}>{roundName}{roundName ? ' ' : ''}{roundLabel}:</span> {format.startScore} / {format.firstTo ? `FT${format.firstTo}` : `Bo${format.bestOf}`} {format.formatUnit || 'legs'}
                        </div>
                      )
                    })}
                  </div>
                )}
                {/* Registered Participants Roster */}
                <div style={{ marginTop: '16px', background: 'rgba(0,0,0,0.25)', padding: '16px', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.08)' }}>
                  <h4 style={{ color: 'var(--accent-cyan)', fontSize: '0.9rem', marginBottom: '10px' }}>
                    👥 Registered Participants ({cup.players?.length || 0} / {cup.maxPlayers || 32})
                  </h4>
                  {(!cup.players || cup.players.length === 0) ? (
                    <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: 0 }}>No players registered yet.</p>
                  ) : (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                      {cup.players.map((pid, idx) => {
                        const p = allUsers.find(u => String(u.id) === String(pid))
                        return (
                          <span key={pid} className="glass" style={{ padding: '4px 10px', borderRadius: '8px', fontSize: '0.8rem', fontWeight: 600 }}>
                            {idx + 1}. {p?.username || pid}
                          </span>
                        )
                      })}
                    </div>
                  )}
                </div>
                <p style={{ fontSize: '0.85rem', color: 'var(--accent-cyan)', marginTop: '12px', fontWeight: 'bold' }}>
                  Status: {cup.status === 'completed' ? 'Completed' : cup.status === 'registration' ? 'Open for Pre-Registration' : `Active - ${cup.currentRound === 0 ? 'Group Stage (R0)' : `Round ${cup.currentRound}`}`}
                </p>
              </div>
            )}
          </div>
        )
      })}

      {showSwapModal && (
        <div className="modal-overlay">
          <div className="modal-content glass" style={{ maxWidth: '400px' }}>
            <h3 style={{ marginBottom: '20px' }}>Swap Player in Cup</h3>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '20px' }}>
              Replace a participant throughout the entire bracket and all fixtures for <strong>{swapCup?.name}</strong>.
            </p>

            <div className="form-group">
              <label>Player to Remove</label>
              <select
                className="glass"
                value={playerToRemove}
                onChange={e => setPlayerToRemove(e.target.value)}
              >
                <option value="">Select participant...</option>
                {swapCup?.players?.map(pid => {
                  const swapUsers = swapUserList.length > 0 ? swapUserList : allUsers
                  const p = swapUsers.find(u => u.id === pid)
                  return <option key={pid} value={pid}>{p?.username || pid}</option>
                })}
              </select>
            </div>

            <div className="form-group">
              <label>Replacement Player</label>
              <UserSearchSelect
                users={(swapUserList.length > 0 ? swapUserList : allUsers).filter(u => !(swapCup?.players || []).includes(u.id))}
                selectedId={playerToAdd}
                onSelect={setPlayerToAdd}
                label=""
                placeholder="Search for new player..."
              />
            </div>

            <div style={{ display: 'flex', gap: '10px', marginTop: '30px' }}>
              <button className="btn btn-secondary btn-block" onClick={() => setShowSwapModal(false)}>Cancel</button>
              <button
                className="btn btn-primary btn-block"
                onClick={handleSwapPlayer}
                disabled={isSubmitting || !playerToRemove || !playerToAdd}
              >
                {isSubmitting ? 'Swapping...' : 'Perform Swap'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showRandomDrawModal && (
        <div className="modal-overlay">
          <div className="modal-content glass" style={{ maxWidth: '960px', width: '92vw', maxHeight: '90vh', overflowY: 'auto' }}>
            <h3 className="text-gradient" style={{ marginBottom: '10px', fontSize: '1.8rem', textAlign: 'center' }}>🎲 Championship 2027: Live 1-by-1 Random Draw</h3>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', textAlign: 'center', marginBottom: '20px' }}>
              Drawing players one by one into Championship groups. <strong style={{ color: 'var(--accent-cyan)' }}>{drawPool.length} players</strong> remaining in the draw drum.
            </p>

            {currentDrawnPlayer && (
              <div style={{ background: 'rgba(251, 191, 36, 0.12)', border: '1px solid rgba(251, 191, 36, 0.4)', padding: '18px', borderRadius: '12px', textAlign: 'center', marginBottom: '24px' }}>
                <div style={{ fontSize: '0.8rem', color: '#fbbf24', fontWeight: 800, textTransform: 'uppercase' }}>🎯 Just Drawn:</div>
                <div style={{ fontSize: '1.6rem', fontWeight: 900, color: 'white', marginTop: '4px' }}>
                  {allUsers.find(u => u.id === currentDrawnPlayer)?.username || 'Player'}
                </div>
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px', marginBottom: '28px' }}>
              {drawnGroups.map(g => (
                <div key={g.id} style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid var(--border)', borderRadius: '12px', padding: '16px' }}>
                  <div style={{ fontWeight: 900, color: 'var(--accent-cyan)', fontSize: '0.95rem', marginBottom: '10px', borderBottom: '1px solid var(--border)', paddingBottom: '6px' }}>
                    GROUP {g.id} ({g.players.length}/4)
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', minHeight: '120px' }}>
                    {g.players.map((pid, idx) => (
                      <div key={pid} style={{ fontSize: '0.85rem', background: 'rgba(255,255,255,0.05)', padding: '8px 10px', borderRadius: '6px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span>{idx + 1}. {allUsers.find(u => u.id === pid)?.username || 'Player'}</span>
                        <span style={{ color: 'var(--success)', fontWeight: 800, fontSize: '0.85rem' }}>✓</span>
                      </div>
                    ))}
                    {g.players.length === 0 && <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem', fontStyle: 'italic' }}>Group is empty</span>}
                  </div>
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              {drawPool.length > 0 ? (
                <>
                  <button
                    className="btn btn-primary"
                    style={{ flex: 1, padding: '14px', fontWeight: 800, background: 'linear-gradient(135deg, #fbbf24 0%, #d97706 100%)', color: '#000' }}
                    onClick={() => {
                      const next = drawPool[0]
                      const remaining = drawPool.slice(1)
                      const targetGroup = [...drawnGroups].sort((a, b) => a.players.length - b.players.length)[0]
                      if (targetGroup && targetGroup.players.length < 4) {
                        targetGroup.players.push(next)
                      }
                      setDrawPool(remaining)
                      setCurrentDrawnPlayer(next)
                    }}
                  >
                    🎲 Draw Next Player ({drawPool.length} left)
                  </button>
                  <button
                    className="btn btn-secondary"
                    style={{ padding: '14px', fontWeight: 800 }}
                    onClick={() => {
                      let pool = [...drawPool]
                      let groups = JSON.parse(JSON.stringify(drawnGroups))
                      while (pool.length > 0) {
                        const next = pool.shift()
                        const target = groups.sort((a, b) => a.players.length - b.players.length)[0]
                        if (target) target.players.push(next)
                      }
                      setDrawPool([])
                      setDrawnGroups(groups)
                    }}
                  >
                    ⚡ Auto-Draw All
                  </button>
                </>
              ) : (
                <button
                  className="btn btn-primary btn-block"
                  style={{ padding: '16px', fontWeight: 900, background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)' }}
                  onClick={() => {
                    setShowRandomDrawModal(false)
                    generateTournament()
                  }}
                >
                  🚀 Confirm Draw & Generate Championship Bracket
                </button>
              )}
            </div>

            <button className="btn btn-secondary btn-block" style={{ marginTop: '12px' }} onClick={() => setShowRandomDrawModal(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {cupPaymentModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(2, 6, 23, 0.98)', backdropFilter: 'blur(20px)', zIndex: 99999, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: '50px 60px', overflowY: 'auto' }} onClick={() => setCupPaymentModal(null)}>
          <div onClick={e => e.stopPropagation()} style={{ width: '100%', maxWidth: '1400px', margin: '0 auto', flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
            <div>
              <h3 className="card-title" style={{ fontSize: '2.5rem', marginBottom: '20px' }}>🎯 Cup Entry Payment (£{cupPaymentModal.entryFee})</h3>
              <p style={{ fontSize: '1.25rem', color: 'var(--text-muted)', marginBottom: '40px', lineHeight: 1.6 }}>
                Please send <strong style={{ color: 'var(--accent-cyan)' }}>£{cupPaymentModal.entryFee}</strong> using any payment method below. Use reference <strong style={{ color: 'var(--accent-cyan)' }}>{user?.username} - {cupPaymentModal.name}</strong> so your payment can be verified.
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '24px', marginBottom: '40px' }}>
                {PAYMENT_METHODS.map(method => (
                  <div key={method.name} style={{ padding: '28px', background: 'rgba(0,0,0,0.5)', borderRadius: '20px', border: '1px solid rgba(255,255,255,0.15)' }}>
                    <div style={{ fontWeight: 900, color: 'var(--accent-cyan)', fontSize: '1.4rem', marginBottom: '14px' }}>{method.icon} {method.name}</div>
                    {method.detail && (
                      method.href ? (
                        <a href={method.href} target="_blank" rel="noreferrer" style={{ display: 'block', padding: '14px', background: 'rgba(255,255,255,0.08)', borderRadius: '12px', color: 'white', textAlign: 'center', textDecoration: 'none', fontWeight: 700, fontSize: '1.1rem' }}>
                          {method.detail}
                        </a>
                      ) : (
                        <div style={{ padding: '14px', background: 'rgba(255,255,255,0.08)', borderRadius: '12px', textAlign: 'center', fontWeight: 700, fontSize: '1.1rem' }}>{method.detail}</div>
                      )
                    )}
                    {method.lines && method.lines.map(line => (
                      <div key={line} style={{ fontSize: '1rem', marginBottom: '6px', color: 'var(--text-secondary)' }}>{line}</div>
                    ))}
                  </div>
                ))}
              </div>
            </div>
            <div style={{ display: 'flex', gap: '20px', marginTop: 'auto', paddingTop: '20px' }}>
              <button className="btn btn-primary" style={{ flex: 1, padding: '20px', fontSize: '1.25rem', fontWeight: 900 }} onClick={() => handleSignUpToCup(cupPaymentModal)}>
                I Have Paid — Join Cup
              </button>
              <button className="btn btn-secondary" style={{ padding: '20px 40px', fontSize: '1.1rem' }} onClick={() => setCupPaymentModal(null)}>Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
