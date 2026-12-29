import { useState, useEffect, useMemo, lazy, Suspense, useRef, useCallback } from 'react'
import { useAuth } from '../context/AuthContextInternal'
import { ONBOARDING_CONTENT_VERSION } from '../context/AuthContext'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { db, doc, setDoc, getDoc, getDocs, collection, deleteDoc, updateDoc, writeBatch, addDoc, query, orderBy, limit, increment } from '../firebase'
import { storage, ref, uploadBytesResumable, getDownloadURL } from '../firebaseStorage'
import { ADMIN_EMAILS } from '../config'
import { ADMIN_ROLE_FLAGS, getPermanentRoles, getLostPermanentRoles, getMatchApprover } from '../context/AuthHelpers'
import { formatFromBestOf, getDivisionFormatLabel, DIVISION_FORMATS } from '../context/constants'
import { getForfeitWinPoints } from '../utils/leagueScoring'
import { SUPPORTED_PAGES, PAGE_BACKGROUND_GROUPS } from '../config/pageBackgrounds'
import { usePageBackgrounds } from '../context/BackgroundContext'
import { useSponsorship } from '../context/SponsorshipContext'
import SponsorshipLeagueEditor from '../components/SponsorshipLeagueEditor'
import { LEAGUE_DIVISION_KEYS, DIVISION_COLORS } from '../utils/leagueStandings'
import { scheduleLeagueDigestWrite, writeLeagueDigestNow } from '../utils/leaguePageDigest'
import UserSearchSelect from '../components/UserSearchSelect'
import { useToast } from '../context/ToastContext'
import { logMatchApproved } from '../utils/analytics'

import { checkMatchAchievements } from '../utils/achievements'
import { derivePlayerStatsFromResults } from '../utils/playerStats'
import { compressImageToDataUrl } from '../utils/imageUtils'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'

import CupManagement from './CupManagement'
import FixtureTracker from '../components/FixtureTracker'

export default function Admin() {
  const {
    user,
    loading: authLoading,
    getAllUsers,
    getResults,
    getFixtures,
    getCups,
    advanceCupBracket,
    getSeasons,
    adminData,
    updateAdminData,
    addToMoneyHistory,
    triggerDataRefresh,
    dataRefreshTrigger,
    updateResults,
    removeResult,
    updateFixtures,
    forceFetchResults,
    searchUsers,
    getNews,
    postNews,
    deleteNews,
    togglePinNews,
    notifyUser,
    getAuditLogs,
    notifyAllSubscribers,
    sendNotification
  } = useAuth()

  const navigate = useNavigate()
  const { showToast } = useToast()
  const { backgrounds, saveBackground, removeBackground } = usePageBackgrounds()
  const { configs: sponsorConfigs, assets: sponsorAssets, loading: sponsorshipLoading, saveConfig: saveSponsorConfig, saveAssets: saveSponsorAssets, removeAssetFields: removeSponsorAssets } = useSponsorship()
  const [bgSearch, setBgSearch] = useState('')
  const [bgUploading, setBgUploading] = useState(null)
  const [bgPhase, setBgPhase] = useState({})
  const [bgDrafts, setBgDrafts] = useState({})
  const [searchParams] = useSearchParams()
  const [activeTab, setActiveTab] = useState('dashboard')
  const [refreshKey, setRefreshKey] = useState(0)
  const [isApproving, setIsApproving] = useState(false)
  const [resultFilter, setResultFilter] = useState('pending')
  const [showArchive, setShowArchive] = useState(false)
  const [paymentSubTab, setPaymentSubTab] = useState('pending')
  const [selectedResults, setSelectedResults] = useState([])
  const [resultSearch, setResultSearch] = useState('')
  const [resultTypeFilter, setResultTypeFilter] = useState('all')
  const [editingResult, setEditingResult] = useState(null)
  const [approvingPaymentId, setApprovingPaymentId] = useState(null)
  const [approvalOverride, setApprovalOverride] = useState({ tier: 'elite', season: '' })
  const [isProcessing, setIsProcessing] = useState(false)
  const [showFixtureTracker, setShowFixtureTracker] = useState(false)
  const [previewImage, setPreviewImage] = useState(null)
  const [fixtureSearch, setFixtureSearch] = useState('')
  const [fixtureGameFilter, setFixtureGameFilter] = useState('all')
  const [deletingFixtureId, setDeletingFixtureId] = useState(null)

  // Form states
  const [showSubmitGame, setShowSubmitGame] = useState(false)
  const [adminGameForm, setAdminGameForm] = useState({
    player1: '', player2: '', player3: '', player4: '',
    score1: '', score2: '',
    gameType: 'League',
    season: '',
    cupId: '',
    forfeit: false,
    winner: 'p1',
    p1_180s: '', p2_180s: '',
    p1_checkout: '', p2_checkout: '',
    p1_doubles: '', p2_doubles: '',
    p1_avg: '', p2_avg: '',
    p1_9dart: '', p2_9dart: '',
    proofImage: '',
    proofVideo: ''
  })
  const [seasonForm, setSeasonForm] = useState({ name: '', startDate: new Date().toISOString().split('T')[0], endDate: '' })
  const [grantSubForm, setGrantSubForm] = useState({ player: '', tier: 'elite', season: '' })
  const [divisionForm, setDivisionForm] = useState({ player: '', division: '' })
  const [approvalCountForm, setApprovalCountForm] = useState({ player: '', total: '' })
  const [isSettingApprovals, setIsSettingApprovals] = useState(false)
  const [isPinningAdmins, setIsPinningAdmins] = useState(false)
  const [potAdjust, setPotAdjust] = useState({ amount: 0 })
  const [selectedMemberIds, setSelectedMemberIds] = useState([])
  const [memberSearch, setMemberSearch] = useState('')
  const [bulkDivision, setBulkDivision] = useState('')
  const [bulkSeason, setBulkSeason] = useState('')
  const [trophyForm, setTrophyForm] = useState({ player: '', name: '', icon: '🏆', season: '' })
  const [hallOfFameForm, setHallOfFameForm] = useState({ player: '', name: '', icon: '🏆', season: '', visible: true, image: '' })
  const [hallOfFame, setHallOfFame] = useState([])
  const [homeTournaments, setHomeTournaments] = useState([])
  const [suggestions, setSuggestions] = useState([])
  const [homeTournamentForm, setHomeTournamentForm] = useState({ title: '', date: '', linkUrl: '', password: '', visible: true })
  const [editingTournamentId, setEditingTournamentId] = useState(null)
  const [captainDraft, setCaptainDraft] = useState(null)
  const [formatDraft, setFormatDraft] = useState(null)
  const [savingDivisions, setSavingDivisions] = useState(false)
  const [newsForm, setNewsForm] = useState({ title: '', message: '', pinned: false })
  const [directNotif, setDirectNotif] = useState({ playerId: '', title: '', message: '' })
  const [highlightForm, setHighlightForm] = useState({ player: '', title: '', type: 'High Checkout', videoUrl: '', videoFile: null })
  const [highlights, setHighlights] = useState([])
  const [hlUploadProgress, setHlUploadProgress] = useState(0)
  const [isUploadingHl, setIsUploadingHl] = useState(false)
  const [isUploadingGameVideo, setIsUploadingGameVideo] = useState(false)
  const [gameVideoProgress, setGameVideoProgress] = useState(0)
  const [playoffForm, setPlayoffForm] = useState({ player1: '', player2: '', division: '', date: '', time: '', bestOf: '3' })
  const [surveyForm, setSurveyForm] = useState({ title: '', description: '', targetType: 'all', targetUserIds: [] })
  const [surveyQuestions, setSurveyQuestions] = useState([{ id: 'q1', text: '', type: 'text', options: '' }])
  const [approvalDivisions, setApprovalDivisions] = useState({})
  const [paymentAllocations, setPaymentAllocations] = useState({ prizePool: 8, potm: 0.5, highout: 0.5, sitePot: 1.0 })
  const [financeView, setFinanceView] = useState('pending')
  const [financeSeasonFilter, setFinanceSeasonFilter] = useState('Elite Arrows Season 9')

  const categories = [
    { id: 'overview', label: '📊 Overview', tabIds: ['dashboard', 'audit'] },
    { id: 'matches', label: '🎯 Matches & Cups', tabIds: ['results', 'fixtures', 'cups', 'moneypot', 'openleague'] },
    { id: 'members', label: '👥 Members & Staff', tabIds: ['players', 'admins', 'new'] },
    { id: 'league', label: '🏆 League & Structure', tabIds: ['divisions', 'welcome'] },
    { id: 'content', label: '🎨 Content & Settings', tabIds: ['news', 'surveys', 'halloffame', 'trophies', 'highlights', 'hometournaments', 'backgrounds', 'sponsored', 'suggestions', 'maintenance'] }
  ]
  const [activeCategory, setActiveCategory] = useState('overview')

  const currentCategoryObj = useMemo(() =>
    categories.find(c => c.tabIds.includes(activeTab)) || categories[0]
  , [activeTab])

  useEffect(() => {
    const found = categories.find(c => c.tabIds.includes(activeTab))
    if (found) setActiveCategory(found.id)
  }, [activeTab])
  const [viewSurveyResponses, setViewSurveyResponses] = useState(null)
  const [expandedProofs, setExpandedProofs] = useState({})
  const [welcomeDraft, setWelcomeDraft] = useState(() => ({
    onboardingEnabled: adminData?.onboardingEnabled !== false,
    welcomeHeader: adminData?.welcomeHeader || '',
    welcomeMessage: adminData?.welcomeMessage || '',
    companyName: adminData?.companyName || '',
    brandingText: adminData?.brandingText || '',
    finalMessage: adminData?.finalMessage || '',
    whatsappText: adminData?.whatsappText || '',
    whatsappGroupLink: adminData?.whatsappGroupLink || '',
    seasonStartDate: adminData?.seasonStartDate || '',
    seasonEndDate: adminData?.seasonEndDate || '',
    welcomeBorderEnabled: adminData?.welcomeBorderEnabled === true,
    welcomeBorderColor: adminData?.welcomeBorderColor || '#00d4ff',
    onboardingContent: JSON.parse(JSON.stringify(adminData?.onboardingContent || {}))
  }))
  const UPDATE_SECTION_KEYS = ['howLeagueWorks', 'responsibilities', 'leagueRules', 'generalRules', 'whatHappensNext']
  const handleWelcomeField = (field, value) => setWelcomeDraft(prev => ({ ...prev, [field]: value }))
  const handleWelcomeSection = (key, field, value) => setWelcomeDraft(prev => ({
    ...prev,
    onboardingContent: {
      ...(prev.onboardingContent || {}),
      [key]: { title: prev.onboardingContent?.[key]?.title || '', body: prev.onboardingContent?.[key]?.body || '', [field]: value }
    }
  }))
  const handleSaveWelcome = async () => {
    setIsProcessing(true)
    try {
      await updateAdminData({
        onboardingEnabled: welcomeDraft.onboardingEnabled,
        welcomeHeader: welcomeDraft.welcomeHeader,
        welcomeMessage: welcomeDraft.welcomeMessage,
        companyName: welcomeDraft.companyName,
        brandingText: welcomeDraft.brandingText,
        finalMessage: welcomeDraft.finalMessage,
        whatsappText: welcomeDraft.whatsappText,
        whatsappGroupLink: welcomeDraft.whatsappGroupLink,
        seasonStartDate: welcomeDraft.seasonStartDate,
        seasonEndDate: welcomeDraft.seasonEndDate,
        welcomeBorderEnabled: welcomeDraft.welcomeBorderEnabled,
        welcomeBorderColor: welcomeDraft.welcomeBorderColor,
        onboardingContentVersion: ONBOARDING_CONTENT_VERSION,
        onboardingContent: welcomeDraft.onboardingContent
      })
      await logAudit('UPDATE_WELCOME_PAGE', 'Updated welcome page content & settings')
      showToast('Welcome page saved!', 'success')
      triggerDataRefresh('all')
    } catch (e) {
      showToast('Save failed: ' + e.message, 'error')
    } finally {
      setIsProcessing(false)
    }
  }

  const toggleProof = (id, field) => {
    setExpandedProofs(prev => ({
      ...prev,
      [`${id}_${field}`]: !prev[`${id}_${field}`]
    }))
  }
  const [openLeagueDuos, setOpenLeagueDuos] = useState([])
  const [openLeagueSingles, setOpenLeagueSingles] = useState([])
  const [duoForm, setDuoForm] = useState({ p1: '', p2: '', teamName: '', captainId: '' })
  const [singlesPlayerForm, setSinglesPlayerForm] = useState('')
  const [auditLogs, setAuditLogs] = useState([])
  const [loadingLogs, setLoadingLogs] = useState(false)
  const adminSubmitRef = useRef(null)

  const openRecordGame = (entry, isForfeit = false) => {
    setShowFixtureTracker(false)
    setActiveTab('results')
    setShowSubmitGame(true)
    setAdminGameForm(prev => ({
      ...prev,
      gameType: 'League',
      player1: entry.p1.id,
      player2: entry.p2.id,
      forfeit: isForfeit,
      winner: 'p1',
      score1: '',
      score2: '',
      // Clear the previous match's stats, otherwise abandoning one entry and
      // opening another carries the old 180s/checkout/avg values across.
      p1_180s: '', p2_180s: '',
      p1_checkout: '', p2_checkout: '',
      p1_doubles: '', p2_doubles: '',
      p1_avg: '', p2_avg: '',
      p1_9dart: '', p2_9dart: ''
    }))
    setTimeout(() => {
      if (adminSubmitRef.current) {
        adminSubmitRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }
    }, 120)
  }

  useEffect(() => {
    if (activeTab === 'openleague' || activeTab === 'results' || showSubmitGame || editingResult) {
      const fetchData = async () => {
        try {
          const [duoSnap, singlesSnap] = await Promise.all([
            getDocs(collection(db, 'openLeagueDuos')),
            getDocs(collection(db, 'openLeagueSingles'))
          ])
          const duosData = duoSnap.docs.map(d => ({ id: d.id, ...d.data() }));
          const singlesData = singlesSnap.docs.map(d => ({ id: d.id, ...d.data() }));
          setOpenLeagueDuos(duosData)
          setOpenLeagueSingles(singlesData)
        } catch (e) {
          console.error("Failed to fetch Friendly League admin data", e)
        }
      }
      fetchData()
    }
  }, [activeTab, refreshKey, dataRefreshTrigger, showSubmitGame, editingResult])

  useEffect(() => {
    if (activeTab === 'halloffame') {
      const fetchHallOfFame = async () => {
        try {
          const snap = await getDocs(collection(db, 'hallOfFame'))
          setHallOfFame(snap.docs.map(d => ({ id: d.id, ...d.data() })))
        } catch (e) { console.error('Failed to fetch Hall of Fame', e) }
      }
      fetchHallOfFame()
    }
    if (activeTab === 'highlights') {
      const fetchHighlights = async () => {
        try {
          const q = query(collection(db, 'highlights'), orderBy('createdAt', 'desc'), limit(50))
          const snap = await getDocs(q)
          setHighlights(snap.docs.map(d => ({ id: d.id, ...d.data() })))
        } catch (e) { console.error('Failed to fetch highlights', e) }
      }
      fetchHighlights()
    }
    if (activeTab === 'hometournaments') {
      const fetchHomeTournaments = async () => {
        try {
          const snap = await getDocs(collection(db, 'homeTournaments'))
          setHomeTournaments(snap.docs.map(d => ({ id: d.id, ...d.data() })))
        } catch (e) { console.error('Failed to fetch home tournaments', e) }
      }
      fetchHomeTournaments()
    }
    if (activeTab === 'suggestions') {
      const fetchSuggestions = async () => {
        try {
          const snap = await getDocs(collection(db, 'suggestions'))
          setSuggestions(snap.docs.map(d => ({ id: d.id, ...d.data() })))
        } catch (e) { console.error('Failed to fetch suggestions', e) }
      }
      fetchSuggestions()
    }
  }, [activeTab, refreshKey])

  useEffect(() => {
    if (activeTab === 'audit') {
      const fetchLogs = async () => {
        setLoadingLogs(true)
        try {
          const q = query(collection(db, 'auditLogs'), orderBy('timestamp', 'desc'), limit(100))
          const snap = await getDocs(q)
          setAuditLogs(snap.docs.map(d => ({ id: d.id, ...d.data() })))
        } catch (e) {
          console.error("Failed to fetch audit logs", e)
        }
        setLoadingLogs(false)
      }
      fetchLogs()
    }
  }, [activeTab, refreshKey])

  // Guard: wait for auth
  const isEmailAdmin = user?.email && ADMIN_EMAILS.includes(user.email.toLowerCase())
  const isAdminFromDoc = user?.isAdmin || user?.isTournamentAdmin || user?.isCupAdmin
  const canAccess = isEmailAdmin || isAdminFromDoc

  const isFullAdmin = user?.isAdmin || isEmailAdmin

  // Data Selectors
  const allPlayers = getAllUsers() || []
  const allResults = getResults() || []
  const allFixtures = getFixtures() || []
  const currentSeason = adminData?.currentSeason || 'Season 1'
  const pendingResults = allResults.filter(r => String(r.status).toLowerCase() === 'pending')
  const approvedResults = allResults.filter(r => String(r.status).toLowerCase() === 'approved')
  const rejectedResults = allResults.filter(r => String(r.status).toLowerCase() === 'rejected')

  const getApproverName = (r) => {
    return getMatchApprover(r, allPlayers, getAuditLogs());
  }

  const syncLeagueDigest = useCallback(() => {
    scheduleLeagueDigestWrite({
      allUsers: allPlayers,
      results: allResults,
      fixtures: allFixtures,
      adminData,
      seasons: getSeasons(),
    })
  }, [allPlayers, allResults, allFixtures, adminData, getSeasons])

  const pendingPayments = allPlayers.filter(u => u?.paymentPending)
  const pendingPaymentsByDivision = useMemo(() => {
    const order = ['Elite', 'Emerald', 'Diamond', 'Platinum']
    const groups = {}
    pendingPayments.forEach(u => {
      const div = u.requestedDivision || u.requestedPlan || 'Unassigned'
      if (!groups[div]) groups[div] = []
      groups[div].push(u)
    })
    return Object.keys(groups)
      .sort((a, b) => {
        const ia = order.indexOf(a); const ib = order.indexOf(b)
        return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib)
      })
      .map(div => ({ division: div, players: groups[div] }))
  }, [pendingPayments])
  const entryRequests = allPlayers.filter(u => u?.adminRequestPending)
  const subscribers = allPlayers.filter(u => u?.isSubscribed || (u?.subscribedSeasons && u.subscribedSeasons.length > 0))

  const paidMembersList = useMemo(() => {
    return allPlayers.filter(u => {
      const subs = Array.isArray(u.subscribedSeasons) ? u.subscribedSeasons : []
      return subs.includes(financeSeasonFilter) || (financeSeasonFilter === (adminData?.currentSeason || 'Elite Arrows Season 6') && u.isSubscribed === true) || (u.requestedSeason === financeSeasonFilter && u.paymentPending === false)
    })
  }, [allPlayers, financeSeasonFilter, adminData?.currentSeason])

  const unpaidMembersList = useMemo(() => {
    const paidIds = new Set(paidMembersList.map(p => String(p.id)))
    const pendingIds = new Set(pendingPayments.map(p => String(p.id)))
    return allPlayers.filter(u => !paidIds.has(String(u.id)) && !pendingIds.has(String(u.id)) && !u.isAdmin)
  }, [allPlayers, paidMembersList, pendingPayments])

  const adminApprovalData = useMemo(() => {
    const admins = allPlayers.filter(u =>
      u?.isAdmin || u?.isTournamentAdmin || u?.isCupAdmin || ADMIN_EMAILS.includes(String(u?.email || '').toLowerCase())
    )
    return admins
      .map(u => ({ name: u.username || 'Unknown', Approvals: u.approvalStats?.totalApprovals || 0 }))
      .sort((a, b) => b.Approvals - a.Approvals)
  }, [allPlayers])

  const subscriptionPot = adminData?.subscriptionPot || 0
  const subscriptionPot10 = adminData?.subscriptionPot10 || 0
  const potLeaguePrizePool = adminData?.potLeaguePrizePool || 0
  const potPlayerOfMonth = adminData?.potPlayerOfMonth || 0
  const potHighout = adminData?.potHighout || 0
  const potSitePot = adminData?.potSitePot || 0

  useEffect(() => {
    const tab = searchParams.get('tab')
    const allowed = ['dashboard', 'results', 'payments', 'moneypot', 'cups', 'playoffs', 'players', 'admins', 'seasons', 'trophies', 'halloffame', 'tokens', 'surveys', 'welcome', 'maintenance', 'audit', 'openleague', 'new', 'bets', 'hometournaments', 'suggestions', 'backgrounds']
    if (tab && allowed.includes(tab)) setActiveTab(tab)
  }, [searchParams])

  useEffect(() => {
    setRefreshKey(prev => prev + 1)
  }, [dataRefreshTrigger])

  // Unban sweep: clear expired timed bans so users don't manually need to be unbanned.
  useEffect(() => {
    const expired = allPlayers.filter(p => p.bannedUntil && new Date(p.bannedUntil).getTime() <= Date.now())
    if (expired.length === 0) return
    const runSweep = async () => {
      try {
        const batch = writeBatch(db)
        expired.forEach(p => {
          batch.update(doc(db, 'users', p.id), { bannedUntil: null })
        })
        await batch.commit()
        const names = expired.map(p => p.username).join(', ')
        await logAudit('UNBAN_SWEEP', `Auto-unbanned expired bans: ${names}`)
        triggerDataRefresh('users')
      } catch (e) {
        console.error('Unban sweep failed', e)
      }
    }
    runSweep()
  }, [allPlayers])

  // Only the live season's games show in the main results list; anything from a
  // previous/archived season is kept behind the Archive toggle.
  const activeSeasonName = adminData?.currentSeason || 'Elite Arrows Season 6'
  const archivedResultCount = useMemo(
    () => allResults.filter(r => {
      const seasonKey = String(r.season || '').trim()
      const isStandalone = seasonKey === 'Doubles League' || seasonKey === 'Friendly League' || seasonKey.toLowerCase().includes('cup')
      if (isStandalone) return false
      return seasonKey !== '' && seasonKey !== activeSeasonName
    }).length,
    [allResults, activeSeasonName]
  )

  const filteredResultsList = useMemo(() => {
    let list = allResults
    if (resultFilter !== 'pending') {
      list = list.filter(r => {
        const seasonKey = String(r.season || '').trim()
        const isStandalone = seasonKey === 'Doubles League' || seasonKey === 'Friendly League' || seasonKey.toLowerCase().includes('cup')
        if (isStandalone) return !showArchive
        const isArchivedSeason = seasonKey !== '' && seasonKey !== activeSeasonName
        return showArchive ? isArchivedSeason : !isArchivedSeason
      })
    }
    list = list.filter(r => String(r.status).toLowerCase() === resultFilter)
    if (resultSearch) { const s = resultSearch.toLowerCase(); list = list.filter(r => String(r.player1).toLowerCase().includes(s) || String(r.player2).toLowerCase().includes(s)) }
    if (resultTypeFilter !== 'all') {
      if (resultTypeFilter === 'cup') {
        list = list.filter(r => String(r.gameType).toLowerCase() === 'cup' || !!r.cupId)
      } else if (resultTypeFilter === 'open league') {
        list = list.filter(r => String(r.gameType).toLowerCase().includes('friendly league'))
      } else if (resultTypeFilter === 'doubles league') {
        list = list.filter(r => String(r.gameType).toLowerCase().includes('doubles') || r.team1Id || r.team2Id)
      } else {
        list = list.filter(r => String(r.gameType).toLowerCase() === resultTypeFilter.toLowerCase())
      }
    }
    return list.sort((a, b) => new Date(b.date || b.submittedAt) - new Date(a.date || a.submittedAt))
  }, [allResults, resultFilter, resultSearch, resultTypeFilter, showArchive, activeSeasonName])

  const stats = useMemo(() => {
    const lastWeek = new Date(); lastWeek.setDate(lastWeek.getDate() - 7)
    const newMembersList = allPlayers.filter(u => new Date(u.createdAt || 0) > lastWeek).sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
    return { newUsers: newMembersList.length, newMembers: newMembersList, pendingResults: pendingResults.length, pendingPayments: pendingPayments.length + entryRequests.length, totalPot: subscriptionPot + subscriptionPot10 }
  }, [allPlayers, pendingResults, pendingPayments, entryRequests, subscriptionPot, subscriptionPot10])

  // --- Handlers ---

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

  const handleAddDuo = async () => {
    if (!duoForm.p1 || !duoForm.p2) return showToast("Select two players", "error")
    if (duoForm.p1 === duoForm.p2) return showToast("Cannot pair a player with themselves", "error")
    const duoId = [duoForm.p1, duoForm.p2].sort().join('_')
    if (openLeagueDuos.find(d => d.id === duoId)) return showToast("Duo already exists", "warning")

    try {
      const newDuo = {
        id: duoId,
        p1Id: duoForm.p1,
        p2Id: duoForm.p2,
        teamName: (duoForm.teamName || '').trim(),
        captainId: duoForm.captainId || duoForm.p1,
        createdAt: new Date().toISOString()
      }
      await setDoc(doc(db, 'openLeagueDuos', duoId), newDuo)
      setOpenLeagueDuos(prev => [...prev, newDuo])
      setDuoForm({ p1: '', p2: '', teamName: '', captainId: '' })
      await logAudit('ADD_OPEN_LEAGUE_DUO', `Created duo pairing: ${duoId} (${newDuo.teamName || 'No Name'})`)
      showToast("Duo created!", "success")
      triggerDataRefresh('all')
    } catch (e) { showToast(e.message, "error") }
  }

  const handleRemoveDuo = async (id) => {
    if (!window.confirm("Delete this pairing?")) return
    try {
      await deleteDoc(doc(db, 'openLeagueDuos', id))
      setOpenLeagueDuos(prev => prev.filter(d => d.id !== id))
      await logAudit('REMOVE_OPEN_LEAGUE_DUO', `Deleted duo pairing: ${id}`)
      showToast("Duo removed", "info")
      triggerDataRefresh('all')
    } catch (e) { showToast(e.message, "error") }
  }

  const handleAddSinglesPlayer = async () => {
    if (!singlesPlayerForm) return showToast("Select a player", "error")
    if (openLeagueSingles.find(p => p.userId === singlesPlayerForm)) return showToast("Player already in table", "warning")

    try {
      const id = Date.now().toString()
      const newPlayer = { id, userId: singlesPlayerForm, createdAt: new Date().toISOString() }
      await setDoc(doc(db, 'openLeagueSingles', id), newPlayer)
      setOpenLeagueSingles(prev => [...prev, newPlayer])
      setSinglesPlayerForm('')
      await logAudit('ADD_OPEN_LEAGUE_SINGLES', `Added player to Friendly League table: ${singlesPlayerForm}`)
      showToast("Player added to table!", "success")
      triggerDataRefresh('all')
    } catch (e) { showToast(e.message, "error") }
  }

  const handleAddAllSinglesPlayers = async () => {
    const enrolledIds = new Set(openLeagueSingles.map(p => String(p.userId)))
    const toAdd = allPlayers.filter(u => !enrolledIds.has(String(u.id)))
    if (toAdd.length === 0) return showToast("All players are already in the table", "info")

    if (!window.confirm(`Add all ${toAdd.length} players to the Friendly League table?`)) return

    try {
      const added = []
      for (const u of toAdd) {
        const id = Date.now().toString() + Math.random().toString(36).slice(2, 8)
        const newPlayer = { id, userId: u.id, createdAt: new Date().toISOString() }
        await setDoc(doc(db, 'openLeagueSingles', id), newPlayer)
        added.push(newPlayer)
      }
      setOpenLeagueSingles(prev => [...prev, ...added])
      await logAudit('ADD_ALL_OPEN_LEAGUE_SINGLES', `Added ${toAdd.length} players to Friendly League table`)
      showToast(`${toAdd.length} players added to table!`, "success")
      triggerDataRefresh('all')
    } catch (e) { showToast("Error adding players: " + e.message, "error") }
  }

  const handleRemoveSinglesPlayer = async (id) => {
    if (!window.confirm("Remove this player from the table?")) return
    try {
      await deleteDoc(doc(db, 'openLeagueSingles', id))
      setOpenLeagueSingles(prev => prev.filter(p => p.id !== id))
      await logAudit('REMOVE_OPEN_LEAGUE_SINGLES', `Removed player from Friendly League table: ${id}`)
      showToast("Player removed", "info")
      triggerDataRefresh('all')
    } catch (e) { showToast(e.message, "error") }
  }

  // --- Handlers ---

  const incrementAdminApproval = async (count = 1) => {
    const seasonName = String(adminData?.currentSeason || '').trim()
    const num = seasonName.match(/(\d+)/)
    const seasonNumber = num ? parseInt(num[1], 10) : 0
    // Approval counts only start from Season 5 onwards
    if (!user?.id) return
    if (!seasonName || seasonNumber < 5) {
      // Previously this returned silently, so approvals vanished from the
      // chart with no clue why. Surface it instead of losing the count.
      console.warn(`Approval not counted: currentSeason "${seasonName}" did not resolve to Season 5+`)
      showToast?.(`Approval not counted - current season "${seasonName || 'unknown'}" is not Season 5 or later`, 'error')
      return
    }
    try {
      const seasonKey = seasonName.replace(/\./g, '_')
      await updateDoc(doc(db, 'users', user.id), {
        'approvalStats.totalApprovals': increment(count),
        [`approvalStats.bySeason.${seasonKey}`]: increment(count)
      })
      triggerDataRefresh('users')
    } catch (e) {
      console.error('Failed to increment admin approval count', e)
      showToast?.('Approval counted? Failed to update the approval chart', 'error')
    }
  }

  const handleApproveResult = async (resultId) => {
    if (isApproving) return
    setIsApproving(true)
    try {
      let res = allResults.find(r => String(r.id) === String(resultId))
      const targetId = res?.firestoreId || String(resultId)

      try {
        const docSnap = await getDoc(doc(db, 'results', targetId))
        if (docSnap.exists()) {
          res = { id: docSnap.id, ...docSnap.data() }
        }
      } catch (err) {
        console.warn('Could not fetch fresh result doc from Firestore, using local state:', err)
      }

      if (!res) throw new Error('Result not found')

      const adminName = user?.username || user?.name || user?.displayName || user?.email?.split('@')[0] || 'Admin';
      const updates = {
        status: 'approved',
        approvedAt: new Date().toISOString(),
        approvedBy: adminName,
        approvedById: user?.id || null
      };

      const findUser = (name) => {
        if (!name) return null;
        const n = String(name).toLowerCase().trim();
        return allPlayers.find(u =>
          u.username?.toLowerCase() === n ||
          u.nickname?.toLowerCase() === n ||
          String(u.id) === n ||
          (u.username && n.includes(u.username.toLowerCase())) ||
          (u.nickname && n.includes(u.nickname.toLowerCase()))
        );
      }

      let p1Id = res.player1Id;
      let p2Id = res.player2Id;
      if (!p1Id && res.player1) {
        const found = findUser(res.player1);
        if (found) { p1Id = found.id; updates.player1Id = found.id; }
      }
      if (!p2Id && res.player2) {
        const found = findUser(res.player2);
        if (found) { p2Id = found.id; updates.player2Id = found.id; }
      }

      const s1 = Number(res.score1) || 0;
      const s2 = Number(res.score2) || 0;
      const totalLegs = s1 + s2;
      const isStandardFormat = totalLegs <= 8;

      // Champions League is retired: any legacy 'Champions League' label gets
      // healed to League rather than preserved, so approval can never recreate it.
      const legacyChampionsLabel = /champions|super\s*league/i.test(String(res.gameType || ''));
      if (!res.gameType || ['league', 'friendly', 'unknown', ''].includes(String(res.gameType).toLowerCase())) {
        if (isStandardFormat && totalLegs > 0) updates.gameType = 'League';
      } else if (legacyChampionsLabel) {
        updates.gameType = 'League';
      }

      if (!res.season || ['2026', 'legacy', ''].includes(String(res.season).toLowerCase())) {
        // Stamp the live season rather than a hardcoded "Season 4"/"Season 1".
        // Matches approved during Season 6 were being labelled Season 4, which
        // kept them out of current standings.
        updates.season = adminData?.currentSeason || 'Elite Arrows Season 6';
      }

      if (!res.division || res.division === 'Unassigned') {
        const p1 = allPlayers.find(u => String(u.id) === String(p1Id));
        const p2 = allPlayers.find(u => String(u.id) === String(p2Id));
        const division = p1?.division || p2?.division;
        if (division && division !== 'Unassigned') updates.division = division;
      }

      const approvedResult = { ...res, ...updates }
      await setDoc(doc(db, 'results', targetId), approvedResult, { merge: true })
      logMatchApproved(approvedResult)

      const checkAndAward = async (uid, matchData) => {
        if (!uid) return
        const targetUser = allPlayers.find(u => String(u.id) === String(uid))
        if (!targetUser) return
        const fixtures = getFixtures()
        const results = getResults()
        const allStats = derivePlayerStatsFromResults(allPlayers, results, { fixtures, adminData })
        const playerStats = allStats[uid]
        const earned = await checkMatchAchievements(matchData, uid, playerStats, targetUser.achievements || [])
        if (earned.length > 0) {
            earned.forEach(a => showToast(`Achievement Unlocked for ${targetUser.username}: ${a.label}!`, 'success'))
        }
      }

      await checkAndAward(p1Id, approvedResult)
      await checkAndAward(p2Id, approvedResult)

      const updatedResults = allResults.map(r =>
        String(r.id) === String(resultId) ? { ...r, ...updates } : r
      )
      updateResults(updatedResults)

      if (approvedResult.gameType === 'Cup' || approvedResult.cupId) {
        await advanceCupBracket(approvedResult)
      }

      await logAudit('APPROVE_RESULT', `Approved/Healed match: ${res.player1} vs ${res.player2}`)
      await incrementAdminApproval(1)
      showToast('Result Approved & Standings Updated!', 'success')
      triggerDataRefresh('all')
      syncLeagueDigest()
    } catch (e) {
      console.error(e)
      showToast(e.message, 'error')
    }
    setIsApproving(false)
  }

  const handleBulkApprove = async () => {
    if (selectedResults.length === 0 || isApproving) return
    setIsApproving(true)
    try {
      const batch = writeBatch(db)
      const cupResults = []
      const resultsToUpdate = []

      selectedResults.forEach(id => {
        const res = allResults.find(r => String(r.id) === String(id))
        if (res) {
          const adminName = user?.username || user?.name || user?.displayName || user?.email?.split('@')[0] || 'Admin';
          const updates = {
            status: 'approved',
            approvedAt: new Date().toISOString(),
            approvedBy: adminName,
            approvedById: user?.id || null
          };
          const s1 = Number(res.score1) || 0;
          const s2 = Number(res.score2) || 0;
          const totalLegs = s1 + s2;
          const legacyChampionsLabel = /champions|super\s*league/i.test(String(res.gameType || ''));
          if (!res.gameType || ['league', 'friendly', ''].includes(String(res.gameType).toLowerCase())) {
            if (totalLegs <= 8) updates.gameType = 'League';
          } else if (legacyChampionsLabel) {
            updates.gameType = 'League';
          }
          if (!res.season) {
            const matchTime = new Date(res.date || res.submittedAt || Date.now()).getTime();
            const s2Start = new Date('2026-08-01T00:00:00').getTime();
            updates.season = matchTime >= s2Start ? 'Season 4' : 'Season 1';
          }
          const targetId = res.firestoreId || String(id)
          batch.update(doc(db, 'results', targetId), updates)
          const approvedResult = { ...res, ...updates }
          logMatchApproved(approvedResult)
          resultsToUpdate.push(approvedResult)
          if (res.gameType === 'Cup' || updates.gameType === 'Cup') {
            cupResults.push(approvedResult)
          }
        }
      })
      await batch.commit()
      await incrementAdminApproval(selectedResults.length)
      for (const res of cupResults) { await advanceCupBracket(res) }
      await logAudit('BULK_APPROVE', `Approved ${selectedResults.length} matches`)
      setSelectedResults([])
      const updatedResults = allResults.map(r => {
        const match = resultsToUpdate.find(u => String(u.id) === String(r.id))
        return match ? match : r
      })
      updateResults(updatedResults)
      showToast(`Approved & Fixed ${selectedResults.length} matches!`, 'success')
      triggerDataRefresh('all')
      syncLeagueDigest()
    } catch (e) { showToast(e.message, 'error') }
    setIsApproving(false)
  }

  const handleSyncResultsToStandings = async (idsToSync) => {
    if (!idsToSync || idsToSync.length === 0) return showToast('No results selected', 'warning')
    if (!confirm(`Sync ${idsToSync.length} result(s) to Elite Arrows Season 6 Standings?`)) return

    setIsProcessing(true)
    try {
      const batch = writeBatch(db)
      idsToSync.forEach(id => {
        const res = allResults.find(r => String(r.id) === String(id))
        const resDocId = String(res?.firestoreId || id)
        batch.set(doc(db, 'results', resDocId), {
          syncToStandings: true,
          season: 'Elite Arrows Season 6'
        }, { merge: true })
      })
      await batch.commit()

      const updatedResults = allResults.map(res =>
        idsToSync.map(String).includes(String(res.id)) ? { ...res, syncToStandings: true, season: 'Elite Arrows Season 6' } : res
      )
      updateResults(updatedResults)

      showToast(`Successfully synced ${idsToSync.length} result(s) to standings!`, 'success')
      triggerDataRefresh('all')
      setSelectedResults([])
    } catch (e) {
      showToast('Sync error: ' + e.message, 'error')
    }
    setIsProcessing(false)
  }

  const handleToggleSyncCard = async (r) => {
    if (resultFilter !== 'approved') return
    const nextVal = !r.syncToStandings
    const resDocId = String(r.firestoreId || r.id)
    try {
      await setDoc(doc(db, 'results', resDocId), {
        syncToStandings: nextVal,
        season: nextVal ? 'Elite Arrows Season 6' : (r.season || '')
      }, { merge: true })

      const updatedResults = allResults.map(res =>
        String(res.id) === String(r.id) ? { ...res, syncToStandings: nextVal, season: nextVal ? 'Elite Arrows Season 6' : (res.season || '') } : res
      )
      updateResults(updatedResults)

      showToast(nextVal ? `✓ Synced "${r.player1} vs ${r.player2}" to Standings!` : `Removed sync for "${r.player1} vs ${r.player2}"`, 'success')
      triggerDataRefresh('all')
    } catch (e) {
      showToast('Error: ' + e.message, 'error')
    }
  }

  const handleToggleExcludeFromLeague = async (result) => {
    const newVal = !result.excludeFromLeague
    const targetId = result.firestoreId || String(result.id)
    try {
      await setDoc(doc(db, 'results', targetId), { excludeFromLeague: newVal }, { merge: true })
      const updatedResults = allResults.map(r =>
        String(r.id) === String(result.id) ? { ...r, excludeFromLeague: newVal } : r
      )
      updateResults(updatedResults)
      syncLeagueDigest()
      showToast(newVal ? 'Excluded from league table' : 'Included in league table', 'success')
    } catch (e) { showToast('Failed to update: ' + e.message, 'error') }
  }

  const handleRejectResult = async (resultId) => {
    try {
      const res = allResults.find(r => String(r.id) === String(resultId))
      if (!res) throw new Error('Result not found')
      const targetId = res.firestoreId || String(resultId)
      await setDoc(doc(db, 'results', targetId), { ...res, status: 'rejected', updatedAt: new Date().toISOString() }, { merge: true })
      await logAudit('REJECT_RESULT', `Rejected match: ${res.player1} vs ${res.player2}`)
      triggerDataRefresh('results')
      showToast('Result Rejected', 'info')
      syncLeagueDigest()
    } catch (e) { showToast(e.message, 'error') }
  }

  const handleDeleteResult = async (resultId) => {
    if (!window.confirm('Permanently delete this result?')) return
    try {
      const res = allResults.find(r => String(r.id) === String(resultId))
      const targetId = res?.firestoreId || String(resultId)
      await setDoc(doc(db, 'results', targetId), { status: 'deleted', _deleted: true, deletedAt: new Date().toISOString() }, { merge: true })
      try {
        await deleteDoc(doc(db, 'results', targetId))
      } catch (delErr) {
        // Soft delete succeeded
      }
      removeResult(resultId)
      await logAudit('DELETE_RESULT', `Deleted result: ${res?.player1} vs ${res?.player2}`)
      showToast('Result Deleted', 'info')
      triggerDataRefresh('results')
      syncLeagueDigest()
    } catch (e) { showToast('Failed to delete: ' + e.message, 'error') }
  }

  const handleUpdateResult = async (e) => {
    e.preventDefault()
    if (!editingResult) return
    try {
      const { id, ...updates } = editingResult
      const res = allResults.find(r => String(r.id) === String(id))
      const targetId = res?.firestoreId || String(id)
      await setDoc(doc(db, 'results', targetId), updates, { merge: true })
      await logAudit('EDIT_RESULT', `Edited match: ${updates.player1} vs ${updates.player2}`)
      setEditingResult(null)
      triggerDataRefresh('results')
      showToast('Result updated!', 'success')
      syncLeagueDigest()
    } catch (e) { showToast(e.message, 'error') }
  }

  const handleAdminProofUpload = (e, maxSizeMB = 10) => {
    const file = e.target.files && e.target.files[0]
    if (!file) return
    if (file.size > maxSizeMB * 1024 * 1024) {
      showToast('Image is too large. Please pick a smaller one.', 'error')
      return
    }
    const reader = new FileReader()
    reader.onloadend = () => {
      const image = new Image()
      image.onload = async () => {
        try {
          const canvas = document.createElement('canvas')
          const maxDimension = 800
          const scale = Math.min(1, maxDimension / Math.max(image.width, image.height))
          canvas.width = Math.max(1, Math.round(image.width * scale))
          canvas.height = Math.max(1, Math.round(image.height * scale))
          const ctx = canvas.getContext('2d')
          ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
          let quality = 0.5
          let compressed = canvas.toDataURL('image/jpeg', quality)
          while (compressed.length > 400000 && quality > 0.15) {
            quality -= 0.1
            compressed = canvas.toDataURL('image/jpeg', quality)
          }
          setAdminGameForm(prev => ({ ...prev, proofImage: compressed }))
        } catch (err) {
          showToast('Could not process image.', 'error')
        }
      }
      image.onerror = () => showToast('Could not read that image file.', 'error')
      image.src = reader.result
    }
    reader.readAsDataURL(file)
  }

  const handleAdminProofVideoUpload = (e) => {
    const file = e.target.files[0]
    if (!file) return
    if (file.size > 20 * 1024 * 1024) {
      showToast('Video must be less than 20MB.', 'error')
      e.target.value = ''
      return
    }
    setIsUploadingGameVideo(true)
    setGameVideoProgress(1)
    const taskId = `admin_${Date.now()}`
    const task = uploadBytesResumable(ref(storage, `results/${taskId}_video.mp4`), file)
    task.on(
      'state_changed',
      (snapshot) => {
        const pct = (snapshot.bytesTransferred / snapshot.totalBytes) * 100
        setGameVideoProgress(Math.max(1, Math.round(pct)))
      },
      async (err) => {
        console.error('Admin video upload failed', err)
        setIsUploadingGameVideo(false)
        showToast('Video upload failed.', 'error')
      },
      async () => {
        try {
          const url = await getDownloadURL(task.snapshot.ref)
          setAdminGameForm(prev => ({ ...prev, proofVideo: url }))
          showToast('Video attached!', 'success')
        } catch (err) {
          showToast('Could not get video URL.', 'error')
        } finally {
          setIsUploadingGameVideo(false)
        }
      }
    )
    e.target.value = ''
  }

  const handleAdminSubmitGame = async () => {
    const f = adminGameForm
    if (!f.player1 || !f.player2) return showToast('Select both players/teams.', 'error')
    if (f.forfeit) {
      if (!f.winner) return showToast('Select the forfeit winner.', 'error')
      if (String(f.player1) === String(f.player2)) return showToast('Cant award a forfeit to the same player.', 'error')
    } else if (!f.score1 || !f.score2) {
      return showToast('Enter both scores.', 'error')
    }
    const p1 = allPlayers.find(u => String(u.id) === String(f.player1))
    const p2 = allPlayers.find(u => String(u.id) === String(f.player2))

    if (!p1 || !p2) return showToast('Players not found.', 'error')

    let s1 = parseInt(f.score1); let s2 = parseInt(f.score2)
    if (!f.forfeit && (isNaN(s1) || isNaN(s2))) return showToast('Invalid scores.', 'error')
    if (f.forfeit) {
      if (f.gameType === 'Cup') {
        let winningLegs = 2
        const allFixtures = getFixtures()
        const match = allFixtures.find(fixture => {
          if (!fixture.cupId || fixture._deleted) return false
          const { player1Id, player2Id } = fixture
          return (String(player1Id) === String(p1.id) && String(player2Id) === String(p2.id)) ||
                 (String(player2Id) === String(p1.id) && String(player1Id) === String(p2.id))
        })
        if (match && match.firstTo) {
          winningLegs = match.firstTo
        }
        s1 = f.winner === 'p1' ? winningLegs : 0
        s2 = f.winner === 'p1' ? 0 : winningLegs
      } else {
        s1 = f.winner === 'p1' ? 1 : 0
        s2 = f.winner === 'p1' ? 0 : 1
      }
    }

    const resultId = `admin_${Date.now()}`
    try {
      const isLeague = f.gameType === 'League'
      const isCup = f.gameType === 'Cup'
      const isForfeit = Boolean(f.forfeit)
      let targetSeason = f.season || adminData?.currentSeason || 'Season 1'

      let cupId = null
      let matchId = null
      let cupName = null
      let fixtureId = null

      if (isCup) {
        // Try to find a matching cup fixture
        const allFixtures = getFixtures()
        const match = allFixtures.find(fixture => {
          if (!fixture.cupId || fixture._deleted) return false
          const { player1Id, player2Id } = fixture
          const p1Match = String(player1Id) === String(p1.id) || String(player1Id) === String(p2.id)
          const p2Match = String(player2Id) === String(p1.id) || String(player2Id) === String(p2.id)
          const status = String(fixture.status).toLowerCase()
          return p1Match && p2Match && !['approved', 'result_submitted', 'completed'].includes(status)
        })

        if (match) {
          cupId = match.cupId
          matchId = match.matchId
          cupName = match.cupName
          fixtureId = match.id
        } else {
          // Determine which cup to resolve the bracket match from. Prefer the cup the
          // admin explicitly selected in the form; otherwise scan all cups by players.
          const selectedCup = f.cupId
            ? (getCups() || []).find(c => String(c.id) === String(f.cupId))
            : null
          const candidateCup = selectedCup || (getCups() || []).find(c =>
            (c.matches || []).some(m =>
              m &&
              ((String(m.player1) === String(p1.id) && String(m.player2) === String(p2.id)) ||
                (String(m.player1) === String(p2.id) && String(m.player2) === String(p1.id)))
            )
          )
          if (candidateCup) {
            let freshMatches = candidateCup.matches
            try {
              const cupSnap = await getDoc(doc(db, 'cups', String(candidateCup.id)))
              if (cupSnap.exists() && Array.isArray(cupSnap.data().matches)) {
                freshMatches = cupSnap.data().matches
              }
            } catch (e) {
              console.warn('Could not fetch fresh cup data for resolution', e)
            }
            const match = (freshMatches || []).find(m =>
              m &&
              !m.winner &&
              ((String(m.player1) === String(p1.id) && String(m.player2) === String(p2.id)) ||
                (String(m.player1) === String(p2.id) && String(m.player2) === String(p1.id)))
            )
            if (match) {
              cupId = candidateCup.id
              matchId = match.id
              cupName = candidateCup.name
            }
          }
        }
      }

      const newMatch = {
        id: resultId,
        player1: p1.username,
        player1Id: p1.id,
        player2: p2.username,
        player2Id: p2.id,
        score1: s1, score2: s2,
        gameType: f.gameType,
        status: 'approved',
        season: targetSeason,
        division: isLeague ? (p1.division || '') : '',
        date: new Date().toISOString().split('T')[0],
        submittedAt: new Date().toISOString(),
        submittedBy: 'admin',
        ...(isForfeit && {
          forfeit: true,
          forfeitWinner: f.winner === 'p1' ? p1.id : p2.id,
          forfeitNote: `${f.winner === 'p1' ? p1.username : p2.username} wins by forfeit`
        }),
        ...(cupId && { cupId, matchId, cupName }),
        ...(fixtureId && { fixtureId }),
        ...(f.proofImage ? { proofImage: f.proofImage } : {}),
        ...(f.proofVideo ? { proofVideo: f.proofVideo } : {}),
        ...(isForfeit
          ? { player1Stats: {}, player2Stats: {} }
          : {
            player1Stats: {
              '180s': parseInt(f.p1_180s) || 0,
              highestCheckout: parseInt(f.p1_checkout) || 0,
              doubleSuccess: parseFloat(f.p1_doubles) || 0,
              avg: parseFloat(f.p1_avg) || 0,
              nineDartAvg: parseFloat(f.p1_9dart) || 0
            },
            player2Stats: {
              '180s': parseInt(f.p2_180s) || 0,
              highestCheckout: parseInt(f.p2_checkout) || 0,
              doubleSuccess: parseFloat(f.p2_doubles) || 0,
              avg: parseFloat(f.p2_avg) || 0,
              nineDartAvg: parseFloat(f.p2_9dart) || 0
            }
          })
      }

      await setDoc(doc(db, 'results', resultId), newMatch)

      if (fixtureId) {
        const allFixtures = [...getFixtures()]
        const fIdx = allFixtures.findIndex(fix => String(fix.id) === String(fixtureId))
        if (fIdx !== -1) {
          allFixtures[fIdx] = {
            ...allFixtures[fIdx],
            status: 'approved',
            resultId,
            score1: s1,
            score2: s2,
            updatedAt: new Date().toISOString()
          }
          updateFixtures(allFixtures)
          await setDoc(doc(db, 'fixtures', String(fixtureId)), allFixtures[fIdx], { merge: true })
        }
      }

      // Update the cup bracket (winner, score and advancing to the next round) for cup games
      if (isCup && cupId) {
        await advanceCupBracket(newMatch)
      }

      logMatchApproved(newMatch)
      await logAudit('ADMIN_SUBMIT_GAME', `Admin submitted ${f.gameType}: ${newMatch.player1} ${s1}-${s2} ${newMatch.player2}`)
      setAdminGameForm({
        player1: '', player2: '', player3: '', player4: '',
        score1: '', score2: '',
        gameType: 'League',
        cupId: '',
        forfeit: false,
        winner: 'p1',
        p1_180s: '', p2_180s: '',
        p1_checkout: '', p2_checkout: '',
        p1_doubles: '', p2_doubles: '',
        p1_avg: '', p2_avg: '',
        p1_9dart: '', p2_9dart: '',
        proofImage: '',
        proofVideo: ''
      })
      triggerDataRefresh('results')
      showToast('Game submitted!', 'success')
      syncLeagueDigest()
    } catch (e) { showToast('Error: ' + e.message, 'error') }
  }

  const handleApprovePayment = async (u, chosenDivision = '') => {
    try {
      const finalSeason = u.requestedSeason || adminData?.currentSeason || 'Elite Arrows Season 6'
      const division = chosenDivision || u.requestedDivision || u.requestedPlan || u.division || 'Elite'
      const validDivision = ['Premier Division', 'Pro League', 'Elite', 'Emerald 1', 'Emerald 2', 'Emerald', 'Diamond', 'Platinum'].includes(division)
      const currentSeasons = Array.isArray(u.subscribedSeasons) ? u.subscribedSeasons : []
      const nextSeasons = Array.from(new Set([...currentSeasons, finalSeason]))
      const updates = {
        paymentPending: false,
        paymentApprovedAt: new Date().toISOString(),
        subscriptionDate: new Date().toISOString(),
        subscriptionTier: 'elite',
        subscribedSeasons: nextSeasons,
        isSubscribed: true,
        division: validDivision ? division : (u.division || 'Elite')
      }
      await setDoc(doc(db, 'users', u.id), updates, { merge: true })

      const pot = adminData || {}
      const currentHighout = pot.potHighout || 0
      const currentPOTM = pot.potPlayerOfMonth || 0

      let toHighout = currentHighout < 15 ? Math.min(0.3, 15 - currentHighout) : 0
      let toPOTM = currentPOTM < 40 ? Math.min(0.4, 40 - currentPOTM) : 0
      let toSite = 1 - toHighout - toPOTM
      if (currentHighout >= 15 && currentPOTM >= 40) {
        toHighout = 0
        toPOTM = 0
        toSite = 1
      }

      await updateAdminData({
        subscriptionPot: (pot.subscriptionPot || 0) + 10,
        potLeaguePrizePool: (pot.potLeaguePrizePool || 0) + toPrize,
        potHighout: currentHighout + toHighout,
        potPlayerOfMonth: currentPOTM + toPOTM,
        potSitePot: (pot.potSitePot || 0) + toSite
      })
      addToMoneyHistory('subscription', 10, `Approved payment: ${u.username}${division ? ` (${division})` : ''} for ${finalSeason}`)
      await logAudit('APPROVE_PAYMENT', `Approved £10 payment for ${u.username}${division ? ` — ${division} division` : ''} (${finalSeason})`)
      try {
        await notifyUser(
          u.id,
          'Payment approved',
          `Your £10 payment has been approved.${validDivision ? ` You'll be playing in the ${division} division this season.` : ''}`,
          'payment',
          { division: validDivision ? division : null, season: finalSeason }
        )
      } catch (ne) { console.error('Payment approval notification failed', ne) }

      setApprovingPaymentId(null)
      triggerDataRefresh('users')
      showToast(validDivision ? `Payment approved — ${u.username} placed in ${division}` : `Payment approved for ${u.username}`, 'success')
    } catch (e) { showToast(e.message, 'error') }
  }

  const handleUpdateApprovedSubscription = async (u) => {
    try {
      const finalSeason = approvalOverride.season
      const currentSeasons = Array.isArray(u.subscribedSeasons) ? u.subscribedSeasons : []
      const nextSeasons = Array.from(new Set([...currentSeasons, finalSeason]))
      await setDoc(doc(db, 'users', u.id), {
        subscriptionTier: 'elite',
        subscribedSeasons: nextSeasons
      }, { merge: true })
      await logAudit('UPDATE_SUBSCRIPTION', `Admin updated ${u.username} sub to Elite Pass, seasons: ${nextSeasons.join(', ')}`)
      setApprovingPaymentId(null)
      triggerDataRefresh('users')
      showToast(`Subscription updated for ${u.username}`, 'success')
    } catch (e) { showToast(e.message, 'error') }
  }

  const handleRevokeElitePass = async (u) => {
    if (!u) return
    if (!confirm(`Remove the Elite Pass from ${u.username}? They will lose member access immediately.`)) return
    try {
      await setDoc(doc(db, 'users', u.id), {
        isSubscribed: false,
        subscribedSeasons: [],
        subscriptionTier: null,
        elitePassRevokedAt: new Date().toISOString(),
        elitePassRevokedBy: user?.id || null
      }, { merge: true })
      await logAudit('REVOKE_ELITE_PASS', `Removed Elite Pass from ${u.username}`)
      triggerDataRefresh('users')
      showToast(`Elite Pass removed from ${u.username}`, 'success')
    } catch (e) { showToast(e.message, 'error') }
  }

  const handleGrantSubscription = async () => {
    if (!grantSubForm.player) return showToast('Select a player', 'error')
    try {
      const target = allPlayers.find(p => p.id === grantSubForm.player)
      const selectedSeason = grantSubForm.season || adminData?.currentSeason || 'Season 1'
      const currentSeasonName = adminData?.currentSeason || 'Season 1'
      const currentSeasons = Array.isArray(target.subscribedSeasons) ? target.subscribedSeasons : []
      const nextSeasons = Array.from(new Set([...currentSeasons, selectedSeason]))
      await setDoc(doc(db, 'users', target.id), {
        isSubscribed: true,
        subscriptionDate: new Date().toISOString(),
        subscriptionTier: 'elite',
        subscribedSeasons: nextSeasons
      }, { merge: true })
      await logAudit('GRANT_SUBSCRIPTION', `Manually granted ${grantSubForm.tier} sub to ${target.username} for ${selectedSeason}`)
      triggerDataRefresh('users')
      showToast(`Granted ${grantSubForm.tier} subscription to ${target.username} for ${selectedSeason}`, 'success')
      setGrantSubForm({ ...grantSubForm, player: '' })
    } catch (e) { showToast(e.message, 'error') }
  }

  const handleCreatePlayoff = async () => {
    if (!playoffForm.player1 || !playoffForm.player2 || !playoffForm.date || !playoffForm.time) {
      return showToast('Please fill in all playoff fields', 'error')
    }
    try {
      const p1 = allPlayers.find(p => p.id === playoffForm.player1)
      const p2 = allPlayers.find(p => p.id === playoffForm.player2)
      const fixtureId = `playoff_${Date.now()}`
      const newFixture = {
        id: fixtureId,
        player1Id: p1.id,
        player1Name: p1.username,
        player2Id: p2.id,
        player2Name: p2.username,
        division: playoffForm.division || p1.division || 'Open',
        gameType: 'Playoff',
        fixtureDate: playoffForm.date,
        fixtureTime: playoffForm.time,
        bestOf: parseInt(playoffForm.bestOf),
        firstTo: Math.ceil(parseInt(playoffForm.bestOf) / 2),
        createdBy: user.id,
        createdAt: new Date().toISOString(),
        status: 'accepted',
        proposalStatus: 'accepted'
      }
      await setDoc(doc(db, 'fixtures', fixtureId), newFixture)
      await logAudit('CREATE_PLAYOFF', `Created playoff match: ${p1.username} vs ${p2.username}`)
      setPlayoffForm({ player1: '', player2: '', division: '', date: '', time: '', bestOf: '3' })
      triggerDataRefresh('fixtures')
      showToast('Playoff match created!', 'success')
    } catch (e) { showToast(e.message, 'error') }
  }

  const handleUpdateDivision = async () => {
    if (!divisionForm.player || !divisionForm.division) return showToast('Select both player and division', 'error')
    try {
      const target = allPlayers.find(p => String(p.id) === String(divisionForm.player))
      if (!target) return showToast('Player not found', 'error')
      await setDoc(doc(db, 'users', target.id), { division: divisionForm.division }, { merge: true })
      try {
        const seasons = getSeasons()
        const currentSeasonName = adminData?.currentSeason || 'Elite Arrows Season 6'
        const currentSeasonDoc = seasons.find(s => s.name === currentSeasonName)
        if (currentSeasonDoc) {
          const updated = { ...(currentSeasonDoc.stagedDivisions || {}), [target.id]: divisionForm.division }
          await setDoc(doc(db, 'seasons', currentSeasonDoc.id), { stagedDivisions: updated }, { merge: true })
        }
      } catch (stagingError) { console.log('Could not clear staged division:', stagingError) }
      await logAudit('MOVE_DIVISION', `Moved ${target.username} to ${divisionForm.division}`)
      triggerDataRefresh('all')
      showToast(`${target.username} moved to ${divisionForm.division}`, 'success')
      setDivisionForm({ player: '', division: '' })
      syncLeagueDigest()
    } catch (e) { showToast(e.message, 'error') }
  }

  const handleBulkAssignDivision = async () => {
    if (selectedMemberIds.length === 0) return showToast('Select at least one member', 'error')
    if (!bulkDivision) return showToast('Select a division', 'error')
    if (!confirm(`Assign ${selectedMemberIds.length} members to ${bulkDivision}?`)) return
    setIsProcessing(true)
    try {
      const batch = writeBatch(db)
      selectedMemberIds.forEach(uid => {
        batch.update(doc(db, 'users', uid), { division: bulkDivision })
      })
      await batch.commit()

      try {
        const seasons = getSeasons()
        const currentSeasonName = adminData?.currentSeason || 'Elite Arrows Season 6'
        const currentSeasonDoc = seasons.find(s => s.name === currentSeasonName)
        if (currentSeasonDoc) {
          const updated = { ...(currentSeasonDoc.stagedDivisions || {}) }
          selectedMemberIds.forEach(uid => { updated[uid] = bulkDivision })
          await setDoc(doc(db, 'seasons', currentSeasonDoc.id), { stagedDivisions: updated }, { merge: true })
        }
      } catch (e) { console.log('Staged division sync:', e) }

      await logAudit('BULK_ASSIGN_DIVISION', `Assigned ${selectedMemberIds.length} members to ${bulkDivision}`)
      triggerDataRefresh('all')
      showToast(`Assigned ${selectedMemberIds.length} members to ${bulkDivision}`, 'success')
      setSelectedMemberIds([])
      setBulkDivision('')
      syncLeagueDigest()
    } catch (e) { showToast(e.message, 'error') }
    setIsProcessing(false)
  }

  const handleBulkGrantElitePass = async () => {
    if (selectedMemberIds.length === 0) return showToast('Select at least one member', 'error')
    const season = bulkSeason || adminData?.currentSeason || 'Season 1'
    if (!confirm(`Grant Elite Pass (${season}) to ${selectedMemberIds.length} members?`)) return
    setIsProcessing(true)
    try {
      const batch = writeBatch(db)
      selectedMemberIds.forEach(uid => {
        const target = allPlayers.find(p => p.id === uid)
        const currentSeasons = Array.isArray(target?.subscribedSeasons) ? target.subscribedSeasons : []
        const nextSeasons = Array.from(new Set([...currentSeasons, season]))
        batch.update(doc(db, 'users', uid), {
          isSubscribed: true,
          subscriptionDate: new Date().toISOString(),
          subscriptionTier: 'elite',
          subscribedSeasons: nextSeasons
        })
      })
      await batch.commit()
      await logAudit('BULK_GRANT_ELITE_PASS', `Granted Elite Pass (${season}) to ${selectedMemberIds.length} members`)
      triggerDataRefresh('users')
      showToast(`Granted Elite Pass to ${selectedMemberIds.length} members`, 'success')
      setSelectedMemberIds([])
      setBulkSeason('')
    } catch (e) { showToast(e.message, 'error') }
    setIsProcessing(false)
  }

  const handleUpdateAdminRole = async (targetId, role, value) => {
    try {
      const target = allPlayers.find(p => String(p.id) === String(targetId))
      // Pinned staff can only be demoted by removing the pin first - this is
      // what stops an accidental untick (or a lower-privileged staff member)
      // silently stripping someone's role.
      if (value === false && target && getPermanentRoles(target).includes(role)) {
        return showToast(`${target.username || 'This user'} is a permanent admin. Remove the permanent pin first.`, 'error')
      }
      await setDoc(doc(db, 'users', targetId), { [role]: value }, { merge: true })
      await logAudit('UPDATE_ROLE', `Updated ${role} to ${value} for ${target?.username || targetId}`)
      triggerDataRefresh('users')
      showToast(`Permissions updated for ${target?.username || 'user'}`, 'success')
    } catch (e) { showToast(e.message, 'error') }
  }

  // Snapshot a member's current role flags as permanent, so they are restored
  // automatically if they are ever cleared.
  const handleTogglePermanentAdmin = async (targetId) => {
    const target = allPlayers.find(p => String(p.id) === String(targetId))
    if (!target) return
    try {
      const alreadyPinned = getPermanentRoles(target).length > 0
      if (alreadyPinned) {
        if (!confirm(`Remove the permanent admin pin from ${target.username}? Their roles can then be changed normally.`)) return
        await setDoc(doc(db, 'users', targetId), { isPermanentAdmin: false, permanentRoles: [] }, { merge: true })
        await logAudit('UNPIN_PERMANENT_ADMIN', `Removed permanent admin pin from ${target.username}`)
        showToast(`${target.username} is no longer pinned`, 'success')
      } else {
        const held = ADMIN_ROLE_FLAGS.filter(flag => target[flag] === true)
        if (held.length === 0) {
          await setDoc(doc(db, 'users', targetId), { isPermanentAdmin: true, permanentRoles: ['isAdmin'] }, { merge: true })
        } else {
          await setDoc(doc(db, 'users', targetId), { isPermanentAdmin: true, permanentRoles: held }, { merge: true })
        }
        await logAudit('PIN_PERMANENT_ADMIN', `Pinned ${target.username} as permanent admin (${(held.length ? held : ['isAdmin']).join(', ')})`)
        showToast(`${target.username} pinned as a permanent admin`, 'success')
      }
      triggerDataRefresh('users')
    } catch (e) { showToast(e.message, 'error') }
  }

  // One-shot: pin every member who currently holds any staff role. Run this
  // once to lock in the existing staff list.
  const handlePinAllCurrentAdmins = async () => {
    const staff = allPlayers.filter(p => !p.isGuest && (p.isAdmin || p.isTournamentAdmin || p.isCupAdmin || ADMIN_EMAILS.includes(String(p?.email || '').toLowerCase())))
    if (staff.length === 0) return showToast('No staff members found to pin', 'info')
    if (!confirm(`Pin ${staff.length} staff member(s) as permanent admins? Their current roles will be restored automatically if ever lost.`)) return
    setIsPinningAdmins(true)
    try {
      const batch = writeBatch(db)
      let count = 0
      staff.forEach(p => {
        const held = ADMIN_ROLE_FLAGS.filter(flag => p[flag] === true)
        const roles = held.length > 0 ? held : ['isAdmin']
        batch.update(doc(db, 'users', p.id), { isPermanentAdmin: true, permanentRoles: roles })
        count += 1
      })
      await batch.commit()
      await logAudit('PIN_ALL_PERMANENT_ADMINS', `Pinned ${count} staff member(s) as permanent admins`)
      triggerDataRefresh('users')
      showToast(`${count} staff member(s) pinned as permanent admins`, 'success')
    } catch (e) { showToast(e.message, 'error') }
    setIsPinningAdmins(false)
  }

  const handleToggleBan = async (targetId, currentStatus) => {
    try {
      const target = allPlayers.find(p => p.id === targetId)
      if (targetId === user.id) return showToast('You cannot ban yourself.', 'error')
      const newStatus = !currentStatus
      await setDoc(doc(db, 'users', targetId), { isBanned: newStatus, bannedUntil: null }, { merge: true })
      await logAudit(newStatus ? 'BAN_USER' : 'UNBAN_USER', `${newStatus ? 'Banned' : 'Unbanned'} user: ${target?.username}`)
      triggerDataRefresh('users')
      showToast(`User ${target?.username} ${newStatus ? 'banned' : 'unbanned'}.`, 'success')
    } catch (e) { showToast(e.message, 'error') }
  }

  const handleTimedBan = async (targetId, days = 30) => {
    try {
      const target = allPlayers.find(p => String(p.id) === String(targetId))
      if (String(targetId) === String(user.id)) return showToast('You cannot ban yourself.', 'error')
      const bannedUntil = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString()
      await setDoc(doc(db, 'users', targetId), { isBanned: false, bannedUntil }, { merge: true })
      await logAudit('TIMED_BAN_USER', `Banned user ${target?.username} for ${days} days (until ${new Date(bannedUntil).toLocaleDateString()})`)
      triggerDataRefresh('users')
      showToast(`User ${target?.username} banned until ${new Date(bannedUntil).toLocaleDateString()}.`, 'success')
    } catch (e) { showToast(e.message, 'error') }
  }

  const isUserBanned = (p) => p.isBanned === true || (p.bannedUntil && new Date(p.bannedUntil).getTime() > Date.now())

  const handlePickBan = async (target) => {
    const choice = prompt(`Ban ${target?.username}. Enter "1" for 1-month timed ban, "perm" for permanent ban:`, '1')
    if (!choice) return
    const trimmed = choice.trim().toLowerCase()
    if (trimmed === 'perm') {
      await handleToggleBan(target.id, false)
    } else {
      const days = parseInt(trimmed, 10)
      if (Number.isFinite(days) && days > 0) {
        await handleTimedBan(target.id, days)
      } else {
        showToast('Invalid ban duration', 'error')
      }
    }
  }

  const handleForfeitSeason = async (targetId) => {
    try {
      const target = allPlayers.find(p => String(p.id) === String(targetId))
      if (!target) return showToast('Player not found', 'error')
      const divisionOrder = ['Premier', 'Premier Division', 'Pro League', 'Elite', 'Emerald 1', 'Emerald 2', 'Emerald', 'Diamond', 'Platinum']
      const currentIdx = divisionOrder.indexOf(target.division)
      const nextDivision = currentIdx >= 0 && currentIdx < divisionOrder.length - 1 ? divisionOrder[currentIdx + 1] : target.division || 'Unassigned'
      const bannedUntil = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()
      const updates = {
        division: nextDivision,
        isBanned: false,
        bannedUntil,
        forfeitedSeason: currentSeason || 'Unknown',
        forfeitedAt: new Date().toISOString()
      }
      await setDoc(doc(db, 'users', targetId), updates, { merge: true })
      await logAudit('FORFEIT_SEASON', `Season forfeit penalty for ${target?.username}: relegated ${target?.division || 'Unassigned'} → ${nextDivision}, banned until ${new Date(bannedUntil).toLocaleDateString()}`)
      triggerDataRefresh('users')
      showToast(`🏳️ ${target?.username} relegated to ${nextDivision} + banned 1 month for season forfeit.`, 'success')
    } catch (e) { showToast(e.message, 'error') }
  }

  const handleGiveWarning = async (targetId, applyStrikeDirect = false) => {
    try {
      const target = allPlayers.find(p => String(p.id) === String(targetId))
      if (!target) return showToast('Player not found', 'error')
      const currentWarnings = Number(target.warningCount) || 0
      const newWarnings = currentWarnings + 1
      const updates = { warningCount: applyStrikeDirect ? 0 : newWarnings }

      if (applyStrikeDirect) {
        if (!confirm(`🚨 Apply a strike to ${target?.username}? They will be removed from the league and receive a 1-month ban.`)) return
        updates.warningCount = 0
        updates.strikeCount = (Number(target.strikeCount) || 0) + 1
        updates.division = 'Unassigned'
        updates.isBanned = false
        updates.bannedUntil = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()
        updates.strikeReason = 'Strike issued directly by admin'
        await setDoc(doc(db, 'users', targetId), updates, { merge: true })
        await logAudit('GIVE_STRIKE', `Strike issued to ${target?.username}. Removed from league + 1-month ban applied.`)
        triggerDataRefresh('users')
        showToast(`🚨 ${target?.username} removed from league + 1-month banned (strike applied)`, 'success')
        return
      }

      if (newWarnings >= 3) {
        if (!confirm(`⚠️ ${target?.username} has reached 3 warnings. This converts to a STRIKE → removed from the league + 1-month ban. Continue?`)) return
        updates.warningCount = 0
        updates.strikeCount = (Number(target.strikeCount) || 0) + 1
        updates.division = 'Unassigned'
        updates.isBanned = false
        updates.bannedUntil = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()
        updates.strikeReason = `3 warnings accumulated (weekly fixture / conduct)`
        await setDoc(doc(db, 'users', targetId), updates, { merge: true })
        await logAudit('GIVE_STRIKE', `Strike issued to ${target?.username} (3 warnings reached). Removed from league + 1-month ban applied.`)
        triggerDataRefresh('users')
        showToast(`🚨 ${target?.username} removed from league + 1-month banned (strike applied)`, 'success')
      } else {
        await setDoc(doc(db, 'users', targetId), updates, { merge: true })
        await logAudit('GIVE_WARNING', `Warning ${newWarnings}/3 issued to ${target?.username}`)
        triggerDataRefresh('users')
        showToast(`⚠️ Warning ${newWarnings}/3 issued to ${target?.username}`, 'success')
      }
    } catch (e) { showToast(e.message, 'error') }
  }

  const handleRemoveWarning = async (targetId) => {
    try {
      const target = allPlayers.find(p => String(p.id) === String(targetId))
      if (!target) return showToast('Player not found', 'error')
      const currentWarnings = Number(target.warningCount) || 0
      if (currentWarnings <= 0) return showToast('Player has no active warnings', 'info')
      const newWarnings = currentWarnings - 1
      await setDoc(doc(db, 'users', targetId), { warningCount: newWarnings }, { merge: true })
      await logAudit('REMOVE_WARNING', `Removed 1 warning from ${target?.username} (now ${newWarnings})`)
      triggerDataRefresh('users')
      showToast(`⚠️ Removed 1 warning from ${target?.username} (${newWarnings} remaining)`, 'success')
    } catch (e) { showToast(e.message, 'error') }
  }

  const handleResetDiscipline = async (targetId) => {
    try {
      const target = allPlayers.find(p => String(p.id) === String(targetId))
      if (!target) return showToast('Player not found', 'error')
      if (!confirm(`Reset warnings/strikes for ${target?.username} back to 0?`)) return
      await setDoc(doc(db, 'users', targetId), { warningCount: 0, strikeCount: 0, strikeReason: '' }, { merge: true })
      await logAudit('RESET_DISCIPLINE', `Discipline record reset for ${target?.username}`)
      triggerDataRefresh('users')
      showToast(`Discipline record reset for ${target?.username}`, 'success')
    } catch (e) { showToast(e.message, 'error') }
  }

  const handleCreateSeason = async () => {
    if (!seasonForm.name) return showToast('Name required', 'error')
    try {
      const id = Date.now().toString()
      await setDoc(doc(db, 'seasons', id), { ...seasonForm, id, createdAt: new Date().toISOString(), status: 'active' })
      await logAudit('CREATE_SEASON', `Created season: ${seasonForm.name}`)
      triggerDataRefresh('seasons')
      showToast('Season Created!', 'success')
    } catch (e) { showToast(e.message, 'error') }
  }

  const handleAdjustPot = async () => {
    const amount = potAdjust.amount
    const current = adminData?.subscriptionPot || 0
    try {
      await updateAdminData({ subscriptionPot: current + amount })
      addToMoneyHistory('adjustment', amount, `Manual pot adjustment`)
      await logAudit('ADJUST_POT', `Adjusted league pot by £${amount}`)
      showToast('Pot adjusted', 'success')
      setPotAdjust({ amount: 0 })
    } catch (e) { showToast(e.message, 'error') }
  }

  const handleAdjustIndividualPot = async (potField, potLabel) => {
    const rawVal = prompt(`Enter amount to add/subtract for ${potLabel} (e.g. 10 or -5):`, '10')
    if (rawVal === null) return
    const amount = parseFloat(rawVal)
    if (isNaN(amount)) return alert('Please enter a valid number')

    try {
      const pot = adminData || {}
      const currentVal = Number(pot[potField]) || 0
      const nextVal = currentVal + amount

      const updates = {
        [potField]: nextVal
      }

      if (potField !== 'subscriptionPot') {
        updates.subscriptionPot = (Number(pot.subscriptionPot) || 0) + amount
      }

      await updateAdminData(updates)
      addToMoneyHistory('manual_adjustment', amount, `Manually adjusted ${potLabel} by £${amount}`)
      await logAudit('MANUAL_POT_ADJUST', `Adjusted ${potLabel} by £${amount} (new total: £${nextVal})`)
      showToast(`Successfully adjusted ${potLabel} by £${amount}!`, 'success')
      triggerDataRefresh('adminData')
    } catch (e) {
      showToast('Error adjusting pot: ' + e.message, 'error')
    }
  }

  const handleAwardTrophy = async () => {
    if (!trophyForm.player || !trophyForm.name) return showToast('Player and Trophy Name required', 'error')
    try {
      const target = allPlayers.find(p => p.id === trophyForm.player)
      const currentTrophies = target.trophies || []
      const newTrophy = {
        name: trophyForm.name,
        icon: trophyForm.icon,
        season: trophyForm.season || localStorage.getItem('eliteArrowsCurrentSeason') || 'Season 1',
        awardedAt: new Date().toISOString()
      }
      await setDoc(doc(db, 'users', target.id), { trophies: [...currentTrophies, newTrophy] }, { merge: true })
      await logAudit('AWARD_TROPHY', `Awarded "${trophyForm.name}" to ${target.username}`)
      triggerDataRefresh('users')
      showToast(`Awarded "${trophyForm.name}" to ${target.username}`, 'success')
      setTrophyForm({ ...trophyForm, name: '', icon: '🏆' })
    } catch (e) { showToast(e.message, 'error') }
  }

  const handleAddHallOfFame = async () => {
    if (!hallOfFameForm.player || !hallOfFameForm.name) return showToast('Player and Title required', 'error')
    try {
      const target = allPlayers.find(p => p.id === hallOfFameForm.player)
      const entry = {
        userId: target.id,
        username: target.username,
        name: hallOfFameForm.name,
        icon: hallOfFameForm.icon,
        season: hallOfFameForm.season || adminData?.currentSeason || 'Season 1',
        visible: hallOfFameForm.visible,
        awardedAt: new Date().toISOString()
      }
      if (hallOfFameForm.image) entry.imageUrl = hallOfFameForm.image
      const docRef = await addDoc(collection(db, 'hallOfFame'), entry)
      setHallOfFame(prev => [...prev, { id: docRef.id, ...entry }])
      await logAudit('ADD_HALL_OF_FAME', `Added ${target.username} to Hall of Fame: ${hallOfFameForm.name}`)
      showToast('Added to Hall of Fame!', 'success')
      setHallOfFameForm({ player: '', name: '', icon: '🏆', season: '', visible: true, image: '' })
    } catch (e) { showToast(e.message, 'error') }
  }

  const handleHallOfFameImage = async (e) => {
    const file = e.target.files[0]
    if (!file) return
    try {
      const dataUrl = await compressImageToDataUrl(file)
      setHallOfFameForm(prev => ({ ...prev, image: dataUrl }))
      showToast('Image ready!', 'success')
    } catch (err) {
      showToast(err.message, 'error')
    } finally {
      e.target.value = ''
    }
  }

  const handleSaveHomeTournament = async () => {
    if (!homeTournamentForm.title.trim()) return showToast('Tournament title required', 'error')
    if (!homeTournamentForm.linkUrl.trim()) return showToast('Website link required', 'error')
    try {
      const data = {
        title: homeTournamentForm.title.trim(),
        date: homeTournamentForm.date || '',
        linkUrl: homeTournamentForm.linkUrl.trim(),
        password: homeTournamentForm.password.trim(),
        visible: homeTournamentForm.visible,
        updatedAt: new Date().toISOString()
      }
      if (editingTournamentId) {
        await updateDoc(doc(db, 'homeTournaments', editingTournamentId), data)
        setHomeTournaments(prev => prev.map(t => t.id === editingTournamentId ? { ...t, ...data } : t))
        await logAudit('UPDATE_HOME_TOURNAMENT', `Updated home tournament: ${data.title}`)
        showToast('Tournament updated!', 'success')
      } else {
        const entry = { ...data, createdAt: new Date().toISOString() }
        const docRef = await addDoc(collection(db, 'homeTournaments'), entry)
        setHomeTournaments(prev => [...prev, { id: docRef.id, ...entry }])
        await logAudit('ADD_HOME_TOURNAMENT', `Added home tournament: ${data.title}`)
        showToast('Tournament added to Home Screen!', 'success')
      }
      setHomeTournamentForm({ title: '', date: '', linkUrl: '', password: '', visible: true })
      setEditingTournamentId(null)
      triggerDataRefresh('all')
    } catch (e) { showToast(e.message, 'error') }
  }

  const handleEditHomeTournament = (entry) => {
    setEditingTournamentId(entry.id)
    setHomeTournamentForm({
      title: entry.title || '',
      date: entry.date || '',
      linkUrl: entry.linkUrl || '',
      password: entry.password || '',
      visible: entry.visible !== false
    })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const handleRemoveHomeTournament = async (entry) => {
    if (!window.confirm(`Remove "${entry.title}" from the Home Screen?`)) return
    try {
      await deleteDoc(doc(db, 'homeTournaments', entry.id))
      setHomeTournaments(prev => prev.filter(t => t.id !== entry.id))
      await logAudit('REMOVE_HOME_TOURNAMENT', `Removed home tournament: ${entry.title}`)
      showToast('Tournament removed', 'info')
      triggerDataRefresh('all')
    } catch (e) { showToast(e.message, 'error') }
  }

  const DIVISION_EDITOR_DIVISIONS = ['Premier', 'Elite', 'Emerald 1', 'Emerald 2', 'Diamond', 'Platinum']

  const captainValues = useMemo(() => captainDraft || adminData?.divisionCaptains || {}, [captainDraft, adminData?.divisionCaptains])
  const formatValues = useMemo(() => formatDraft || adminData?.divisionFormats || {}, [formatDraft, adminData?.divisionFormats])

  const saveDivisionCaptains = async () => {
    setSavingDivisions(true)
    try {
      const next = {}
      DIVISION_EDITOR_DIVISIONS.forEach(d => { next[d] = (captainValues[d] || '').trim() })
      await updateAdminData({ divisionCaptains: next })
      setCaptainDraft(null)
      await logAudit('UPDATE_DIVISION_CAPTAINS', `Captains: ${next['Pro League'] || '—'} / ${next.Elite || '—'} / ${next.Emerald || '—'} / ${next.Diamond || '—'} / ${next.Platinum || '—'}`)
      showToast('Division captains updated!', 'success')
      triggerDataRefresh('all')
    } catch (e) { showToast(e.message, 'error') } finally { setSavingDivisions(false) }
  }

  const saveDivisionFormats = async () => {
    setSavingDivisions(true)
    try {
      const next = {}
      DIVISION_EDITOR_DIVISIONS.forEach(d => {
        next[d] = formatFromBestOf(Number(formatValues[d]?.bestOf || 8))
      })
      await updateAdminData({ divisionFormats: next })
      setFormatDraft(null)
      await logAudit('UPDATE_DIVISION_FORMATS', `Formats: ${next['Pro League'].bestOf} / ${next.Elite.bestOf} / ${next.Emerald.bestOf} / ${next.Diamond.bestOf} / ${next.Platinum.bestOf}`)
      showToast('Division formats updated!', 'success')
      triggerDataRefresh('all')
    } catch (e) { showToast(e.message, 'error') } finally { setSavingDivisions(false) }
  }

  const handleCreateNews = async () => {
    if (!newsForm.title || !newsForm.message) return showToast('Title and Message required', 'error')
    setIsProcessing(true)
    try {
      await postNews(newsForm.title, newsForm.message, newsForm.pinned)
      if (typeof notifyAllSubscribers === 'function') {
        await notifyAllSubscribers(newsForm.title, newsForm.message, 'news', { title: newsForm.title })
      }
      await logAudit('CREATE_NEWS', `Created news announcement & broadcasted push notification: ${newsForm.title}`)
      showToast('News announcement posted & broadcasted!', 'success')
      setNewsForm({ title: '', message: '', pinned: false })
      triggerDataRefresh('all')
    } catch (e) { showToast(e.message, 'error') }
    setIsProcessing(false)
  }

  const handleSendGameReminder = async () => {
    if (!confirm('Send a push notification reminder to all players to play their league matches this week?')) return
    setIsProcessing(true)
    try {
      if (typeof notifyAllSubscribers === 'function') {
        await notifyAllSubscribers(
          '⚠️ Weekly Match Reminder',
          'Please remember to play and submit your league fixtures this week!',
          'reminder',
          { type: 'game_reminder' }
        )
      }
      await logAudit('SEND_GAME_REMINDER', 'Broadcasted weekly match reminder to all players')
      showToast('Weekly game reminder broadcasted to all players!', 'success')
    } catch (e) {
      showToast('Failed to send reminder: ' + e.message, 'error')
    }
    setIsProcessing(false)
  }

  const handleSendDirectNotification = async () => {
    if (!directNotif.playerId || !directNotif.title || !directNotif.message) {
      return showToast('Select a player, enter a title, and message', 'error')
    }
    setIsProcessing(true)
    try {
      const targetUser = allPlayers.find(p => String(p.id) === String(directNotif.playerId))
      if (!targetUser) throw new Error('Player not found')

      if (typeof sendNotification === 'function') {
        await sendNotification(targetUser.id, {
          title: directNotif.title,
          message: directNotif.message,
          data: { type: 'admin_direct_message' }
        })
      }
      await logAudit('SEND_DIRECT_NOTIFICATION', `Sent direct notification to ${targetUser.username}: ${directNotif.title}`)
      showToast(`Notification sent to ${targetUser.username}!`, 'success')
      setDirectNotif({ playerId: '', title: '', message: '' })
    } catch (e) {
      showToast('Failed to send notification: ' + e.message, 'error')
    }
    setIsProcessing(false)
  }

  const handleRemoveHallOfFame = async (id) => {
    if (!window.confirm('Remove this entry from Hall of Fame?')) return
    try {
      await deleteDoc(doc(db, 'hallOfFame', id))
      setHallOfFame(prev => prev.filter(h => h.id !== id))
      await logAudit('REMOVE_HALL_OF_FAME', `Removed Hall of Fame entry: ${id}`)
      showToast('Entry removed', 'info')
    } catch (e) { showToast(e.message, 'error') }
  }

  const handleToggleHallOfFameVisibility = async (id, currentVisible) => {
    try {
      await updateDoc(doc(db, 'hallOfFame', id), { visible: !currentVisible })
      setHallOfFame(prev => prev.map(h => h.id === id ? { ...h, visible: !currentVisible } : h))
      showToast(`Visibility updated`, 'success')
    } catch (e) { showToast(e.message, 'error') }
  }

  const handleSetSuggestionStatus = async (id, status) => {
    try {
      await updateDoc(doc(db, 'suggestions', id), { status })
      setSuggestions(prev => prev.map(s => s.id === id ? { ...s, status } : s))
      await logAudit('UPDATE_SUGGESTION_STATUS', `Marked suggestion ${id} as ${status}`)
      showToast(`Suggestion marked as ${status}`, 'success')
    } catch (e) { showToast(e.message, 'error') }
  }

  const handleDeleteSuggestion = async (s) => {
    if (!window.confirm('Delete this suggestion permanently?')) return
    try {
      await deleteDoc(doc(db, 'suggestions', s.id))
      setSuggestions(prev => prev.filter(x => x.id !== s.id))
      await logAudit('DELETE_SUGGESTION', `Deleted suggestion: ${s.title}`)
      showToast('Suggestion deleted', 'info')
    } catch (e) { showToast(e.message, 'error') }
  }

  const handleHighlightVideoUpload = (e) => {
    const file = e.target.files[0]
    if (!file) return
    if (file.size > 50 * 1024 * 1024) return showToast('Video too large (max 50MB)', 'error')

    setIsUploadingHl(true)
    setHlUploadProgress(1)

    const hlId = `admin_hl_${Date.now()}`
    const storageRef = ref(storage, `highlights/${hlId}.mp4`)
    const uploadTask = uploadBytesResumable(storageRef, file)

    uploadTask.on('state_changed',
      (snapshot) => {
        const progress = Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100)
        setHlUploadProgress(progress)
      },
      (error) => {
        showToast('Upload failed: ' + error.message, 'error')
        setIsUploadingHl(false)
      },
      async () => {
        const url = await getDownloadURL(uploadTask.snapshot.ref)
        setHighlightForm(prev => ({ ...prev, videoUrl: url }))
        setIsUploadingHl(false)
        showToast('Video uploaded and ready!', 'success')
      }
    )
  }

  const handleAddHighlight = async () => {
    if (!highlightForm.videoUrl || !highlightForm.player) return showToast('Player and Video required', 'error')
    setIsProcessing(true)
    try {
      const target = allPlayers.find(p => p.id === highlightForm.player)
      const highlightId = `hl_${Date.now()}`
      const newHighlight = {
        id: highlightId,
        userId: target.id,
        username: target.username,
        title: highlightForm.title || `High Finish by ${target.username}`,
        videoUrl: highlightForm.videoUrl,
        type: highlightForm.type,
        likes: 0,
        createdAt: new Date().toISOString()
      }
      await setDoc(doc(db, 'highlights', highlightId), newHighlight)
      setHighlights(prev => [newHighlight, ...prev])
      await logAudit('ADD_HIGHLIGHT', `Added highlight for ${target.username}: ${newHighlight.title}`)
      showToast('Highlight added to home screen!', 'success')
      setHighlightForm({ player: '', title: '', type: 'High Checkout', videoUrl: '', videoFile: null })
      setHlUploadProgress(0)
    } catch (e) { showToast(e.message, 'error') }
    setIsProcessing(false)
  }

  const handleDeleteHighlight = async (id) => {
    if (!window.confirm('Remove this highlight?')) return
    try {
      await deleteDoc(doc(db, 'highlights', id))
      setHighlights(prev => prev.filter(h => h.id !== id))
      await logAudit('DELETE_HIGHLIGHT', `Deleted highlight: ${id}`)
      showToast('Highlight removed', 'info')
    } catch (e) { showToast(e.message, 'error') }
  }

  const handleCreateSurvey = async () => {
    if (!surveyForm.title) return showToast('Survey title required', 'error')
    if (!surveyQuestions[0]?.text) return showToast('At least one question required', 'error')
    const surveys = adminData?.surveys || []
    const newSurvey = {
      id: Date.now().toString(),
      title: surveyForm.title,
      description: surveyForm.description,
      questions: surveyQuestions.map(q => ({
        ...q,
        options: q.options ? q.options.split(',').map(s => s.trim()).filter(Boolean) : []
      })),
      targetType: surveyForm.targetType,
      targetUserIds: surveyForm.targetUserIds,
      createdAt: new Date().toISOString(),
      active: true,
      responses: []
    }
    try {
      await updateAdminData({ surveys: [...surveys, newSurvey] })
      await logAudit('CREATE_SURVEY', `Created survey: ${surveyForm.title}`)
      setSurveyForm({ title: '', description: '', targetType: 'all', targetUserIds: [] })
      setSurveyQuestions([{ id: 'q1', text: '', type: 'text', options: '' }])
      showToast('Survey created!', 'success')
    } catch (e) { showToast(e.message, 'error') }
  }

  const handleDeleteSurvey = async (surveyId) => {
    if (!window.confirm('Delete this survey? All responses will be lost.')) return
    const surveys = (adminData?.surveys || []).filter(s => s.id !== surveyId)
    try {
      await updateAdminData({ surveys })
      showToast('Survey deleted', 'success')
    } catch (e) { showToast(e.message, 'error') }
  }

  const handleDeleteUser = async (targetId) => {
    const target = allPlayers.find(p => p.id === targetId)
    if (!target) return
    if (targetId === user.id) return showToast('You cannot delete your own account.', 'error')
    if (!isFullAdmin && (target.isAdmin || target.isTournamentAdmin)) {
      return showToast('You do not have permission to delete another staff member.', 'error')
    }
    if (!window.confirm(`PERMANENTLY DELETE user "${target.username}"? This will remove their profile and league presence. This cannot be undone.`)) return
    try {
      await deleteDoc(doc(db, 'users', targetId))
      await logAudit('DELETE_USER', `Permanently deleted user: ${target.username} (${target.email})`)
      triggerDataRefresh('users')
      showToast(`User ${target.username} deleted.`, 'success')
    } catch (e) { showToast(e.message, 'error') }
  }

  const handleBulkSyncAnalytics = async () => {
    const approvedMatches = allResults.filter(r => String(r.status).toLowerCase() === 'approved');
    const users = getAllUsers();
    const currentSeason = adminData?.currentSeason || 'Season 1';
    if (approvedMatches.length === 0) return showToast('No approved matches to sync', 'info');
    if (!window.confirm(`DEEP SYNC ${approvedMatches.length} approved games?`)) return;
    setIsApproving(true);
    try {
      let updatedCount = 0; let currentBatch = writeBatch(db); let opCount = 0;
      const updatesByTargetId = {};
      for (const match of approvedMatches) {
        const updates = {}; const targetId = match.firestoreId || String(match.id);
        const currentResSeason = String(match.season || '').trim();
const isLegacyLabel = ['2026', 'Legacy', 'legacy', '', 'undefined', 'null', 'Season 1', 'Season 4'].includes(currentResSeason);
        if (isLegacyLabel && currentResSeason !== currentSeason) updates.season = currentSeason;
        let p1Id = match.player1Id; let p2Id = match.player2Id;
        if (!p1Id && match.player1) {
          const found = users.find(u => u.username?.toLowerCase() === String(match.player1).toLowerCase() || u.email?.toLowerCase() === String(match.player1).toLowerCase());
          if (found) { p1Id = found.id; updates.player1Id = found.id; }
        }
        if (!p2Id && match.player2) {
          const found = users.find(u => u.username?.toLowerCase() === String(match.player2).toLowerCase() || u.email?.toLowerCase() === String(match.player2).toLowerCase());
          if (found) { p2Id = found.id; updates.player2Id = found.id; }
        }
        const s1 = Number(match.score1) || 0; const s2 = Number(match.score2) || 0;
        const totalLegs = s1 + s2;
        const isStandardFormat = totalLegs <= 8 && totalLegs > 0;
        let isCupGame = Boolean(match.cupId || match.matchId || match.tournamentId);
        if (!isCupGame && match.fixtureId) {
          const fx = allFixtures.find(f => String(f.id) === String(match.fixtureId));
          if (fx && (fx.cupId || fx.tournamentId || String(fx.gameType).toLowerCase().includes('cup'))) isCupGame = true;
        }
        if (isCupGame) { if (match.gameType !== 'Cup') updates.gameType = 'Cup'; }
        else {
          let targetType = match.gameType;
          if (/champions|super\s*league/i.test(String(match.gameType || ''))) targetType = 'League';
          else if (isStandardFormat) targetType = 'League';
          else if (!match.gameType || match.gameType === 'Unknown') targetType = 'League';
          if (match.gameType !== targetType) updates.gameType = targetType;
        }
        if (!match.division || match.division === 'Unassigned') {
          const p1 = users.find(u => String(u.id) === String(p1Id));
          const p2 = users.find(u => String(u.id) === String(p2Id));
          const division = p1?.division || p2?.division;
          if (division && division !== 'Unassigned') updates.division = division;
        }
        if (!match.approvedAt) updates.approvedAt = match.date ? new Date(match.date).toISOString() : new Date().toISOString();
        if (Object.keys(updates).length > 0) {
          updatesByTargetId[targetId] = updates; currentBatch.update(doc(db, 'results', targetId), updates); updatedCount++; opCount++;
          if (opCount >= 450) { await currentBatch.commit(); currentBatch = writeBatch(db); opCount = 0; }
        }
      }
      if (opCount > 0) await currentBatch.commit();
      await logAudit('BULK_SYNC_ANALYTICS', `Deep Sync ${approvedMatches.length} games. Fixed ${updatedCount} records.`);
      if (updatedCount > 0) {
        const updatedResults = allResults.map(r => { const key = r.firestoreId || String(r.id); const merge = updatesByTargetId[key]; return merge ? { ...r, ...merge } : r })
        updateResults(updatedResults); showToast(`Fixed ${updatedCount} records. Table updated!`, 'success');
      } else showToast('All records already correct.', 'info');
    } catch (e) { console.error('Sync error:', e); showToast('Sync failed: ' + e.message, 'error'); }
    setIsApproving(false);
  };

  const handleFixSeasons = async () => {
    const approvedMatches = allResults.filter(r => String(r.status).toLowerCase() === 'approved')
    const target = approvedMatches.filter(r => {
      const d = new Date(r.date || r.submittedAt || 0).getTime(); const cutoff = new Date('2026-08-01T00:00:00').getTime()
      const isLeague = ['league', 'super league'].includes(String(r.gameType).toLowerCase())
      return d >= cutoff && isLeague && String(r.season || '') !== 'Season 4'
    })
    if (target.length === 0) return showToast('No results to update', 'info')
    if (!window.confirm(`Update ${target.length} results to Season 4?`)) return
    setIsApproving(true)
    try {
      let count = 0; let batch = writeBatch(db); let ops = 0
      for (const r of target) {
        const targetId = r.firestoreId || String(r.id); batch.update(doc(db, 'results', targetId), { season: 'Season 4' }); count++; ops++;
        if (ops >= 450) { await batch.commit(); batch = writeBatch(db); ops = 0; }
      }
      if (ops > 0) await batch.commit()
      await logAudit('FIX_SEASONS', `Updated ${count} results to Season 4`)
      const updatedResults = allResults.map(r => { const match = target.find(t => (t.firestoreId || String(t.id)) === (r.firestoreId || String(r.id))); return match ? { ...r, season: 'Season 4' } : r })
      updateResults(updatedResults); triggerDataRefresh('all'); showToast(`Updated ${count} results to Season 4`, 'success')
    } catch (e) { showToast('Failed: ' + e.message, 'error') }
    setIsApproving(false)
  }

  const handleSetApprovalCount = async () => {
    const targetId = approvalCountForm.player
    const total = parseInt(approvalCountForm.total, 10)
    if (!targetId || Number.isNaN(total) || total < 0) {
      return showToast('Pick an admin and enter a valid count', 'error')
    }
    const target = allPlayers.find(u => String(u.id) === String(targetId))
    const previous = target?.approvalStats?.totalApprovals || 0
    if (total === previous) return showToast(`${target?.username || 'Admin'} is already on ${total}`, 'info')
    if (!window.confirm(`Set ${target?.username || 'this admin'}'s total approvals from ${previous} to ${total}?`)) return
    setIsSettingApprovals(true)
    try {
      const seasonName = String(adminData?.currentSeason || '').trim()
      const seasonKey = seasonName.replace(/\./g, '_')
      await setDoc(doc(db, 'users', targetId), {
        approvalStats: {
          ...(target?.approvalStats || {}),
          totalApprovals: total,
          ...(seasonName && seasonKey ? { [`bySeason.${seasonKey}`]: total } : {})
        }
      }, { merge: true })
      showToast(`${target?.username || 'Admin'} set to ${total} approvals`, 'success')
      setApprovalCountForm({ player: '', total: '' })
      triggerDataRefresh('users')
    } catch (e) {
      showToast('Error setting count: ' + e.message, 'error')
    }
    setIsSettingApprovals(false)
  }

  const handleHealUserDivisions = async () => {
    if (!window.confirm("Restore divisions and permissions from match history?")) return
    setIsApproving(true)
    try {
      const results = allResults.filter(r => String(r.status).toLowerCase() === 'approved').sort((a, b) => new Date(b.date || b.submittedAt || 0) - new Date(a.date || a.submittedAt || 0))
      const users = getAllUsers(); const seasons = getSeasons(); const currentSeasonName = adminData?.currentSeason || 'Season 1'; const currentSeasonDoc = seasons.find(s => s.name === currentSeasonName); const stagedDivisions = currentSeasonDoc?.stagedDivisions || {}
      const userDivisionMap = {}
      results.forEach(r => { const div = r.division; if (!div || div === 'Unassigned' || div === 'Friendly') return; [r.player1Id, r.player2Id].forEach(id => { if (id && !userDivisionMap[String(id)]) userDivisionMap[String(id)] = div }) })
      Object.entries(stagedDivisions).forEach(([uid, div]) => { if (div && div !== 'Unassigned') userDivisionMap[uid] = div })
      const batch = writeBatch(db); let count = 0; let ops = 0
      for (const u of users) {
        let updates = {}; const detectedDiv = userDivisionMap[u.id] || userDivisionMap[String(u.id)]
        if (detectedDiv && u.division !== detectedDiv) updates.division = detectedDiv
        // Restore admin/tournament-admin flags from the source of truth instead
        // of relying on a hardcoded list of accounts. Roles were previously
        // only repaired for two specific usernames, so anyone else who lost
        // their flag stayed unstaffed with no way back.
        const emailLower = String(u.email || '').toLowerCase()
        if (ADMIN_EMAILS.includes(emailLower) && !u.isAdmin) updates.isAdmin = true
        // Pinned roles are restored for every staff member, not just the
        // hardcoded email list - that list was the reason staff outside it
        // had no way back after losing a flag.
        getLostPermanentRoles(u).forEach(flag => { updates[flag] = true })
        if (u.username?.toLowerCase() === 'diplexicto87' || emailLower === 'brentedwards87@gmail.com') { if (!u.isAdmin) updates.isAdmin = true; if (u.division !== 'Elite') updates.division = 'Elite' }
        // Staff keep a playable division so they stay out of "Unassigned".
        const isStaffUser = u.isAdmin || u.isTournamentAdmin || u.isCupAdmin || getPermanentRoles(u).length > 0 || ADMIN_EMAILS.includes(emailLower)
        if (isStaffUser && (!u.division || u.division === 'Unassigned') && detectedDiv && detectedDiv !== 'Unassigned') {
          updates.division = detectedDiv
        }
        if (Object.keys(updates).length > 0) { batch.update(doc(db, 'users', u.id), updates); count++; ops++; }
        if (ops >= 450) { await batch.commit(); ops = 0; }
      }
      if (ops > 0) await batch.commit()
      await logAudit('HEAL_DIVISIONS', `Restored ${count} users.`)
      showToast(`Restored ${count} users!`, 'success'); triggerDataRefresh('all')
    } catch (e) { showToast('Heal failed: ' + e.message, 'error') }
    setIsApproving(false)
  }

  // --- Render Guard ---
  if (authLoading) return <div className="page glass"><div style={{ padding: '60px', textAlign: 'center', color: 'var(--accent-cyan)', fontWeight: 800 }}>Validating Admin Access...</div></div>
  if (!user) return <div className="page glass"><div style={{ padding: '60px', textAlign: 'center' }}>Please sign in to access the Admin Panel.</div></div>
  if (!canAccess) {
    return (
      <div className="page glass">
        <h1 className="page-title">Access Denied</h1>
        <p style={{ textAlign: 'center', color: 'var(--text-muted)' }}>You do not have administrative permissions.</p>
      </div>
    )
  }

  const handleSoftResetStandings = async () => {
    if (!window.confirm("Soft Reset will clear current match stats on the standings table (resetting everyone to 0 Played, 0 Wins, 0 Points) for a fresh start. Proceed?")) return;
    try {
      const now = new Date().toISOString();
      localStorage.removeItem('eliteArrowsResults');
      localStorage.removeItem('eliteArrowsFixtures');
      await updateAdminData({ leagueTableResetAt: now });
      await logAudit('SOFT_RESET_TABLE', `Reset at ${now}`);
      triggerDataRefresh('all');
      showToast('Standings table reset successfully!', 'success');
    } catch (e) {
      showToast('Error resetting standings: ' + e.message, 'error');
    }
  };

  const handleClearTableReset = async () => {
    if (!window.confirm("Restore all historical matches?")) return;
    try {
      await updateAdminData({ leagueTableResetAt: null }); await logAudit('CLEAR_TABLE_RESET', 'Cleared reset'); triggerDataRefresh('all'); showToast('Full history restored!', 'success')
    } catch (e) { showToast(e.message, 'error') }
  };

  const handleBgUpload = async (pageKey, file) => {
    if (!file || (bgUploading && bgUploading !== pageKey)) return
    setBgUploading(pageKey)
    setBgPhase(prev => ({ ...prev, [pageKey]: 'preparing' }))
    try {
      const dataUrl = await Promise.race([
        compressImageToDataUrl(file, { maxDimension: 1600, maxBase64: 650000 }),
        new Promise((_, reject) => setTimeout(() => reject(new Error('Could not process this image — try a smaller/standard JPEG image')), 25000))
      ])
      const meta = backgrounds[pageKey] || {}
      setBgPhase(prev => ({ ...prev, [pageKey]: 'saving' }))
      await Promise.race([
        saveBackground(pageKey, {
          imageUrl: dataUrl,
          opacity: bgDrafts[pageKey]?.opacity ?? meta.opacity ?? 0.5,
          blur: bgDrafts[pageKey]?.blur ?? meta.blur ?? 0,
          fit: bgDrafts[pageKey]?.fit ?? meta.fit ?? 'cover'
        }),
        new Promise((_, reject) => setTimeout(() => reject(new Error('Save timed out — check your connection and try again')), 15000))
      ])
      setBgDrafts(prev => ({ ...prev, [pageKey]: undefined }))
      showToast('Background saved', 'success')
    } catch (e) {
      showToast('Upload failed: ' + e.message, 'error')
    } finally {
      setBgUploading(null)
      setBgPhase(prev => ({ ...prev, [pageKey]: undefined }))
    }
  }

  const handleBgRemove = async (pageKey) => {
    try {
      await removeBackground(pageKey)
    } catch (e) {
      showToast('Remove failed: ' + e.message, 'error')
    }
  }

  const handleBgMeta = async (pageKey, field, value) => {
    setBgDrafts(prev => ({ ...prev, [pageKey]: { ...(prev[pageKey] || {}), [field]: value } }))
    if (backgrounds[pageKey]?.imageUrl) {
      await saveBackground(pageKey, {
        imageUrl: backgrounds[pageKey].imageUrl,
        opacity: field === 'opacity' ? value : (bgDrafts[pageKey]?.opacity ?? backgrounds[pageKey].opacity),
        blur: field === 'blur' ? value : (bgDrafts[pageKey]?.blur ?? backgrounds[pageKey].blur),
        fit: field === 'fit' ? value : (bgDrafts[pageKey]?.fit ?? backgrounds[pageKey].fit)
      })
    }
  }

  const handleDeleteFixture = async (fixtureId, label) => {
    if (!window.confirm(`Delete this fixture?\n\n${label}`)) return
    if (deletingFixtureId) return
    setDeletingFixtureId(String(fixtureId))
    try {
      const allFixtures = getFixtures()
      await deleteDoc(doc(db, 'fixtures', String(fixtureId)))
      updateFixtures(allFixtures.filter(x => String(x.id) !== String(fixtureId)))
      await logAudit('ADMIN_DELETE_FIXTURE', `Deleted fixture: ${label} (${fixtureId})`)
      showToast('Fixture deleted', 'success')
      triggerDataRefresh('fixtures')
    } catch (e) {
      showToast('Delete failed: ' + e.message, 'error')
    }
    setDeletingFixtureId(null)
  }

  const fixtureUserMap = useMemo(() => Object.fromEntries(getAllUsers().map(u => [String(u.id), u])), [getAllUsers])

  const fixtureList = useMemo(() => {
    const fq = (fixtureSearch || '').toString().toLowerCase().trim()
    return getFixtures()
      .filter(f => !f._deleted)
      .filter(f => {
        if (!fq) return true
        const hay = `${f.player1 || ''} ${f.player2 || ''} ${fixtureUserMap[String(f.player1Id)]?.username || ''} ${fixtureUserMap[String(f.player2Id)]?.username || ''}`.toLowerCase()
        return hay.includes(fq)
      })
      .filter(f => fixtureGameFilter === 'all' || String(f.gameType || 'League').toLowerCase() === fixtureGameFilter)
      .sort((a, b) => {
        const da = Number(a.fixtureDate || a.date || 0)
        const db = Number(b.fixtureDate || b.date || 0)
        return (Number(db) - Number(da)) || (Number(b.createdAt || 0) - Number(a.createdAt || 0))
      })
  }, [getFixtures, fixtureUserMap, fixtureSearch, fixtureGameFilter, deletingFixtureId])

  const tabs = [
    { id: 'dashboard', label: 'Dashboard' },
    { id: 'results', label: 'Scores', count: pendingResults.length },
    { id: 'fixtures', label: 'Fixtures' },
    { id: 'divisions', label: '🏆 Divisions & Captains' },
    { id: 'openleague', label: 'Friendly League' },
    { id: 'new', label: 'New Users', count: stats.newUsers },
    { id: 'moneypot', label: 'Finances', count: pendingPayments.length },
    { id: 'players', label: 'Member Management' },
    { id: 'admins', label: 'Staff' },
    { id: 'cups', label: 'Cups' },
    { id: 'news', label: 'League News' },
    { id: 'surveys', label: 'Surveys' },
    { id: 'welcome', label: 'Welcome ✍️' },
    { id: 'backgrounds', label: '🎨 Page Backgrounds' },
    { id: 'sponsored', label: '🤝 Sponsored Leagues' },
    { id: 'highlights', label: 'Home Highlights' },
    { id: 'trophies', label: 'Trophies' },
    { id: 'halloffame', label: 'Hall of Fame' },
    { id: 'hometournaments', label: 'Home Tournaments' },
    { id: 'suggestions', label: 'Suggestion Box', count: suggestions.filter(s => String(s.status || 'open') === 'open').length },
    { id: 'audit', label: 'Audit Logs' },
    { id: 'maintenance', label: 'System' }
  ]

  const toggleSelectResult = (id) => { setSelectedResults(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]) }

  return (
    <div className="page animate-fade-in" style={{ maxWidth: '1200px', margin: '0 auto' }}>
      <div className="page-header" style={{ marginBottom: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1 className="page-title text-gradient" style={{ fontSize: '2rem', margin: 0 }}>Admin Control Room</h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', margin: 0 }}>Comprehensive League Management</p>
        </div>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button className="btn btn-secondary btn-sm" onClick={() => navigate('/season-management')}>
            ⚙️ Season Management
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', overflowX: 'auto', gap: '8px', marginBottom: '16px', paddingBottom: '8px' }}>
        {categories.map(cat => (
          <button
            key={cat.id}
            className={`btn btn-sm ${activeCategory === cat.id ? 'btn-primary' : 'btn-secondary glass'}`}
            onClick={() => {
              setActiveCategory(cat.id)
              const firstTabId = cat.tabIds[0]
              if (firstTabId) setActiveTab(firstTabId)
            }}
            style={{ borderRadius: '20px', padding: '8px 16px', whiteSpace: 'nowrap', fontWeight: 700 }}
          >
            {cat.label}
          </button>
        ))}
      </div>

      <div style={{ display: 'flex', overflowX: 'auto', gap: '8px', marginBottom: '24px', paddingBottom: '12px', WebkitOverflowScrolling: 'touch', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
        {tabs.filter(t => currentCategoryObj.tabIds.includes(t.id)).map(tab => (
          <button key={tab.id} className={`division-tab ${activeTab === tab.id ? 'active' : ''}`} onClick={() => setActiveTab(tab.id)} style={{ whiteSpace: 'nowrap', padding: '8px 16px', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
            {tab.label}
            {tab.count > 0 && <span style={{ background: 'white', color: 'black', padding: '2px 6px', borderRadius: '10px', fontSize: '0.65rem', fontWeight: 900 }}>{tab.count}</span>}
          </button>
        ))}
      </div>

      <div className="admin-body">

        {/* TAB: DASHBOARD */}
        {activeTab === 'dashboard' && (
          <div className="animate-fade-in">
            <div className="glass" style={{ borderRadius: '12px', marginBottom: '28px', overflow: 'hidden' }}>
              <button
                onClick={() => setShowFixtureTracker(v => !v)}
                style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', padding: '14px 18px', background: 'transparent', border: 'none', cursor: 'pointer', color: 'inherit' }}
              >
                <span style={{ fontWeight: 800, fontSize: 15 }}>📋 Fixture Tracker</span>
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  {adminData?.currentSeason || 'Live season'} · {showFixtureTracker ? 'Close ▲' : 'Manage games & forfeits ▼'}
                </span>
              </button>
              {showFixtureTracker && (
                <div style={{ padding: '18px', borderTop: '1px solid rgba(255,255,255,0.08)' }}>
                  <FixtureTracker
                    user={user}
                    allPlayers={allPlayers}
                    allFixtures={allFixtures}
                    allResults={allResults}
                    seasons={getSeasons()}
                    adminData={adminData}
                    updateFixtures={updateFixtures}
                    notifyUser={notifyUser}
                    triggerDataRefresh={triggerDataRefresh}
                    showToast={showToast}
                    onReviewResults={() => setActiveTab('results')}
                    onRecordGame={openRecordGame}
                  />
                </div>
              )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '24px', marginBottom: '32px' }}>
              <div className="stat-card glass" onClick={() => setActiveTab('results')} style={{ cursor: 'pointer', padding: '24px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}><div className="stat-label">Pending Results</div><div>🎯</div></div>
                <div className="stat-value" style={{ color: stats.pendingResults > 0 ? 'var(--warning)' : 'var(--success)', fontSize: '2.5rem' }}>{stats.pendingResults}</div>
              </div>
              <div className="stat-card glass" onClick={() => setActiveTab('payments')} style={{ cursor: 'pointer', padding: '24px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}><div className="stat-label">Pending Payments</div><div>💳</div></div>
                <div className="stat-value" style={{ color: stats.pendingPayments > 0 ? 'var(--error)' : 'var(--success)', fontSize: '2.5rem' }}>{stats.pendingPayments}</div>
              </div>
              <div className="stat-card glass" onClick={() => setActiveTab('new')} style={{ cursor: 'pointer', padding: '24px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}><div className="stat-label">New Users (7d)</div><div>👤</div></div>
                <div className="stat-value" style={{ color: 'var(--accent-cyan)', fontSize: '2.5rem' }}>{stats.newUsers}</div>
              </div>
              <div className="stat-card glass" style={{ padding: '24px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}><div className="stat-label">League Prize Pot</div><div>💰</div></div>
                <div className="stat-value" style={{ fontSize: '2.5rem' }}>£{adminData?.subscriptionPot?.toFixed(2) || '0.00'}</div>
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(400px, 1fr))', gap: '24px' }}>
              <div className="card glass" style={{ padding: '24px' }}>
                <h3 className="card-title">📊 Analytics Sync</h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: '24px' }}>Sync match results with Analytics engine.</p>
                <button className="btn btn-primary btn-block" onClick={handleBulkSyncAnalytics} disabled={isApproving}>{isApproving ? 'Syncing...' : 'Bulk Sync All Approved Games'}</button>
              </div>
              <div className="card glass" style={{ padding: '24px' }}>
                <h3 className="card-title">🚨 Urgent Actions</h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                  {(stats.pendingResults > 0 || stats.pendingPayments > 0) ? (
                    <>
                      {stats.pendingResults > 0 && <div className="glass" style={{ padding: '16px', borderRadius: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderLeft: '4px solid var(--warning)' }}><span>{stats.pendingResults} matches awaiting review.</span><button className="btn btn-secondary btn-sm" onClick={() => setActiveTab('results')}>Review</button></div>}
                      {stats.pendingPayments > 0 && <div className="glass" style={{ padding: '16px', borderRadius: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderLeft: '4px solid var(--error)' }}><span>{stats.pendingPayments} payments to verify.</span><button className="btn btn-secondary btn-sm" onClick={() => setActiveTab('payments')}>Verify</button></div>}
                    </>
                  ) : <div style={{ textAlign: 'center', padding: '20px' }}><p style={{ color: 'var(--text-muted)' }}>System is healthy.</p></div>}
                </div>
              </div>
            </div>

            <div style={{ marginTop: '24px', marginBottom: '24px', display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
              <button
                className="btn btn-primary"
                onClick={handleSendGameReminder}
                disabled={isProcessing}
              >
                🔔 Broadcast Game Reminder to All Players
              </button>
            </div>

            <div className="card glass" style={{ padding: '24px', borderRadius: '16px', marginBottom: '24px' }}>
              <h4 style={{ color: 'var(--accent-cyan)', marginBottom: '16px' }}>✉️ Send Direct Push Notification to Player</h4>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '16px', marginBottom: '16px' }}>
                <UserSearchSelect
                  users={allPlayers}
                  selectedId={directNotif.playerId}
                  onSelect={id => setDirectNotif({ ...directNotif, playerId: id })}
                  label="Select Player"
                  onQueryChange={searchUsers}
                />
                <div className="form-group" style={{ margin: 0 }}>
                  <label>Notification Title</label>
                  <input
                    className="glass"
                    placeholder="e.g. Match Reminder"
                    value={directNotif.title}
                    onChange={e => setDirectNotif({ ...directNotif, title: e.target.value })}
                  />
                </div>
              </div>
              <div className="form-group" style={{ marginBottom: '16px' }}>
                <label>Message</label>
                <textarea
                  className="glass"
                  rows={2}
                  placeholder="Type message to player..."
                  value={directNotif.message}
                  onChange={e => setDirectNotif({ ...directNotif, message: e.target.value })}
                  style={{ width: '100%', padding: '10px' }}
                />
              </div>
              <button
                className="btn btn-primary"
                onClick={handleSendDirectNotification}
                disabled={isProcessing || !directNotif.playerId || !directNotif.title || !directNotif.message}
              >
                Send Direct Notification
              </button>
            </div>

            <div className="card glass" style={{ padding: '24px', marginTop: '24px' }}>
              <h3 className="card-title">🏆 Admin Approval Chart</h3>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: '24px' }}>Results approved per admin — tracked from Season 5 onwards.</p>
              {adminApprovalData.length === 0 || adminApprovalData.every(d => d.Approvals === 0) ? (
                <p style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '40px' }}>No approvals counted yet. Tracking begins in Season 5.</p>
              ) : (
                <ResponsiveContainer width="100%" height={320}>
                  <BarChart data={adminApprovalData} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                    <XAxis dataKey="name" tick={{ fill: 'var(--text-muted)', fontSize: 12 }} />
                    <YAxis allowDecimals={false} tick={{ fill: 'var(--text-muted)', fontSize: 12 }} />
                    <Tooltip contentStyle={{ background: '#0a0628', border: '1px solid rgba(168,85,247,0.4)', borderRadius: 12, color: 'white' }} labelStyle={{ color: 'white' }} cursor={{ fill: 'rgba(168,85,247,0.08)' }} />
                    <Bar dataKey="Approvals" radius={[6, 6, 0, 0]} fill="#a855f7" />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>

            {/* Standings Soft Reset Quick Action Card at Bottom */}
            <div className="glass" style={{ padding: '16px 20px', borderRadius: '12px', marginTop: '24px', border: '1px solid var(--warning)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
              <div>
                <h4 style={{ color: 'var(--warning)', margin: 0, fontSize: '0.95rem' }}>🔄 Standings Table Soft Reset</h4>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.78rem', margin: '2px 0 0' }}>
                  Resets everyone on the Singles League table to 0 Played, 0 Wins, 0 Points for a fresh start.
                </p>
              </div>
              <div style={{ display: 'flex', gap: '10px' }}>
                <button className="btn btn-warning btn-sm" onClick={handleSoftResetStandings}>
                  🔄 Soft Reset Table
                </button>
                {adminData?.leagueTableResetAt && (
                  <button className="btn btn-secondary btn-sm" onClick={handleClearTableReset}>
                    ↩️ Restore History
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB: HIGHLIGHTS */}
        {activeTab === 'highlights' && (
          <div className="card glass">
            <h3>Home Screen Highlights</h3>
            <div className="glass" style={{ padding: '24px', borderRadius: '16px', marginTop: '20px', marginBottom: '24px' }}>
              <h4 style={{ marginBottom: '16px', color: 'var(--accent-cyan)' }}>Add New Highlight</h4>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '16px' }}>
                <UserSearchSelect
                  users={allPlayers}
                  selectedId={highlightForm.player}
                  onSelect={id => setHighlightForm({...highlightForm, player: id})}
                  label="Select Player"
                  onQueryChange={searchUsers}
                />
                <div className="form-group">
                  <label>Highlight Title</label>
                  <input
                    className="glass"
                    placeholder="e.g. Insane 170 Checkout!"
                    value={highlightForm.title}
                    onChange={e => setHighlightForm({...highlightForm, title: e.target.value})}
                  />
                </div>
                <div className="form-group">
                  <label>Type</label>
                  <select
                    className="glass"
                    value={highlightForm.type}
                    onChange={e => setHighlightForm({...highlightForm, type: e.target.value})}
                  >
                    <option value="180">180</option>
                    <option value="High Checkout">High Checkout</option>
                    <option value="Match Winning Double">Match Winning Double</option>
                    <option value="Epic Comeback">Epic Round</option>
                  </select>
                </div>
                <div className="form-group">
                  <label>Video File (MP4)</label>
                  <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                    <input
                      type="file"
                      accept="video/mp4,video/*"
                      onChange={handleHighlightVideoUpload}
                      style={{ fontSize: '0.8rem' }}
                    />
                    {isUploadingHl && <span style={{ color: 'var(--accent-cyan)', fontWeight: 800 }}>{hlUploadProgress}%</span>}
                  </div>
                </div>
              </div>

              <button
                className="btn btn-primary btn-block"
                style={{ marginTop: '20px' }}
                onClick={handleAddHighlight}
                disabled={isProcessing || isUploadingHl || !highlightForm.videoUrl || !highlightForm.player}
              >
                {isProcessing ? 'Saving...' : 'Add Highlight to Home'}
              </button>
            </div>

            <h4 style={{ marginBottom: '16px' }}>Existing Highlights</h4>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '16px' }}>
              {highlights.map(h => (
                <div key={h.id} className="glass" style={{ padding: '0', borderRadius: '12px', overflow: 'hidden', border: '1px solid rgba(255,255,255,0.05)' }}>
                  <div style={{ position: 'relative', paddingTop: '56.25%', background: '#000' }}>
                    <video src={h.videoUrl} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} muted onMouseOver={e => e.target.play()} onMouseOut={e => e.target.pause()} />
                  </div>
                  <div style={{ padding: '12px' }}>
                    <div style={{ fontWeight: 800, fontSize: '0.9rem', color: 'white' }}>{h.title}</div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--accent-cyan)', marginBottom: '8px' }}>by {h.username} • {h.type}</div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>{new Date(h.createdAt).toLocaleDateString()}</span>
                      <button className="btn btn-danger btn-sm" onClick={() => handleDeleteHighlight(h.id)}>Delete</button>
                    </div>
                  </div>
                </div>
              ))}
              {highlights.length === 0 && <p style={{ color: 'var(--text-muted)', textAlign: 'center', gridColumn: '1 / -1', padding: '40px' }}>No highlights found.</p>}
            </div>
          </div>
        )}

        {/* TAB: RESULTS */}
        {activeTab === 'results' && (
          <div className="card glass">
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '20px', alignItems: 'center', flexWrap: 'wrap', gap: '16px' }}>
              <div>
                <h3>{showArchive ? 'Archived Season Results' : 'Match History & Review'}</h3>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {showArchive
                    ? 'Showing results from previous seasons — read only for review.'
                    : `Showing ${activeSeasonName} only · ${filteredResultsList.length} ${resultFilter} result${filteredResultsList.length === 1 ? '' : 's'}`}
                </div>
              </div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button className="btn btn-sm btn-secondary glass" onClick={async () => { const ok = await forceFetchResults(); showToast(ok ? 'Sync Complete' : 'Sync Failed', ok ? 'success' : 'warning'); }}>🔄 Sync Standings</button>
                {!showArchive && resultFilter === 'pending' && selectedResults.length > 0 && <button className="btn btn-sm btn-primary" onClick={handleBulkApprove} disabled={isApproving}>Approve Selected ({selectedResults.length})</button>}
                <button className={`btn btn-sm ${showSubmitGame ? 'btn-success' : 'btn-secondary'}`} onClick={() => setShowSubmitGame(!showSubmitGame)}>{showSubmitGame ? 'Close' : '+ Submit Game'}</button>
                {['pending', 'approved', 'rejected'].map(f => <button key={f} className={`btn btn-sm ${resultFilter === f && !showArchive ? 'btn-primary' : 'btn-secondary'}`} onClick={() => { setResultFilter(f); setSelectedResults([]); setShowArchive(false); }}>{f.toUpperCase()}</button>)}
                <button
                  className={`btn btn-sm ${showArchive ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => { setShowArchive(v => !v); setSelectedResults([]) }}
                  title={showArchive ? 'Back to current season' : 'View results from archived seasons'}
                >
                  🗄️ ARCHIVE ({archivedResultCount}){showArchive ? ' •' : ''}
                </button>
              </div>
            </div>
            <div style={{ display: 'flex', gap: '10px', marginBottom: '20px', flexWrap: 'wrap' }}>
              <input type="text" className="glass" placeholder="🔍 Search players..." style={{ flex: 2, padding: '10px' }} value={resultSearch} onChange={e => setResultSearch(e.target.value)} />
              <select className="glass" style={{ flex: 1, padding: '10px' }} value={resultTypeFilter} onChange={e => setResultTypeFilter(e.target.value)}>
                <option value="all">All Types</option>
                <option value="league">League</option>
                <option value="cup">Cup</option>
                <option value="open league">Friendly League</option>
                <option value="doubles league">Doubles League</option>
              </select>
            </div>

            {showSubmitGame && (
              <div ref={adminSubmitRef} className="card glass animate-fade-in" style={{ marginBottom: '24px', padding: '24px', border: '1px solid var(--accent-cyan)', background: 'rgba(0,0,0,0.3)' }}>
                <h3 style={{ marginBottom: '16px', color: 'var(--accent-cyan)' }}>Admin Quick Submit</h3>

                <div style={{ marginBottom: '16px' }}>
                  <label style={{ fontSize: '0.8rem', opacity: 0.7 }}>Game Type</label>
                  <select className="glass" style={{ width: '100%', padding: '10px' }} value={adminGameForm.gameType} onChange={e => setAdminGameForm(prev => ({ ...prev, gameType: e.target.value, ...(e.target.value !== 'Cup' ? { cupId: '' } : {}) }))}>
                    <option value="League">League</option>
                    <option value="Cup">Cup</option>
                    <option value="Playoff">Playoff</option>
                    <option value="Friendly League Singles">Friendly League Singles</option>
                  </select>
                </div>

                {adminGameForm.gameType === 'Cup' && (
                  <div style={{ marginBottom: '16px' }}>
                    <label style={{ fontSize: '0.8rem', opacity: 0.7 }}>Cup</label>
                    <select className="glass" style={{ width: '100%', padding: '10px' }} value={adminGameForm.cupId} onChange={e => setAdminGameForm({...adminGameForm, cupId: e.target.value})}>
                      <option value="">Select active cup...</option>
                      {(getCups() || [])
                        .filter(c => c && String(c.status || '').toLowerCase() === 'active' || (c && !c.status))
                        .map(c => (
                          <option key={c.id} value={c.id}>{c.name || `Cup ${c.id}`}</option>
                        ))}
                    </select>
                  </div>
                )}

                <div style={{ marginBottom: '16px', padding: '14px', borderRadius: '12px', border: adminGameForm.forfeit ? '1px solid #fbbf24' : '1px solid var(--border)', background: adminGameForm.forfeit ? 'rgba(251,191,36,0.08)' : 'transparent' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer', fontWeight: 700 }}>
                    <input type="checkbox" checked={adminGameForm.forfeit} onChange={e => setAdminGameForm({...adminGameForm, forfeit: e.target.checked, score1: '', score2: ''})} />
                    🏳️ Forfeit Match <span style={{ fontSize: '0.75rem', opacity: 0.7, fontWeight: 400 }}>(winner gets the maximum draw points for their division, no legs)</span>
                  </label>
                  {adminGameForm.forfeit && (
                    <div style={{ marginTop: '12px' }}>
                      <label style={{ fontSize: '0.8rem', opacity: 0.7 }}>Winner (no legs played)</label>
                      <select className="glass" style={{ width: '100%', padding: '10px' }} value={adminGameForm.winner} onChange={e => setAdminGameForm({...adminGameForm, winner: e.target.value})}>
                        <option value="p1">Player 1 ({allPlayers.find(u => String(u.id) === String(adminGameForm.player1))?.username || 'Home'})</option>
                        <option value="p2">Player 2 ({allPlayers.find(u => String(u.id) === String(adminGameForm.player2))?.username || 'Away'})</option>
                      </select>
                    </div>
                  )}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px', marginBottom: '16px' }}>
                  <div className="form-group">
                    <label style={{ fontSize: '0.8rem', opacity: 0.7 }}>Player 1 (Home)</label>
                      <UserSearchSelect
                        users={allPlayers}
                        selectedId={adminGameForm.player1}
                        onSelect={id => setAdminGameForm({...adminGameForm, player1: id})}
                        onQueryChange={searchUsers}
                      />
                  </div>
                  <div className="form-group">
                    <label style={{ fontSize: '0.8rem', opacity: 0.7 }}>Player 2 (Away)</label>
                      <UserSearchSelect
                        users={allPlayers}
                        selectedId={adminGameForm.player2}
                        onSelect={id => setAdminGameForm({...adminGameForm, player2: id})}
                        onQueryChange={searchUsers}
                      />
                  </div>
                </div>

                {!adminGameForm.forfeit && (<>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: '16px', marginBottom: '20px' }}>
                  <div className="form-group"><label style={{ fontSize: '0.8rem', opacity: 0.7 }}>Score 1</label><input type="number" className="glass" style={{ width: '100%' }} value={adminGameForm.score1} onChange={e => setAdminGameForm({...adminGameForm, score1: e.target.value})} placeholder="0" /></div>
                  <div className="form-group"><label style={{ fontSize: '0.8rem', opacity: 0.7 }}>Score 2</label><input type="number" className="glass" style={{ width: '100%' }} value={adminGameForm.score2} onChange={e => setAdminGameForm({...adminGameForm, score2: e.target.value})} placeholder="0" /></div>
                  <div className="form-group"><label style={{ fontSize: '0.8rem', opacity: 0.7 }}>P1 180s</label><input type="number" className="glass" style={{ width: '100%' }} value={adminGameForm.p1_180s} onChange={e => setAdminGameForm({...adminGameForm, p1_180s: e.target.value})} placeholder="0" /></div>
                  <div className="form-group"><label style={{ fontSize: '0.8rem', opacity: 0.7 }}>P2 180s</label><input type="number" className="glass" style={{ width: '100%' }} value={adminGameForm.p2_180s} onChange={e => setAdminGameForm({...adminGameForm, p2_180s: e.target.value})} placeholder="0" /></div>
                  <div className="form-group"><label style={{ fontSize: '0.8rem', opacity: 0.7 }}>P1 Highest Checkout</label><input type="number" min="0" max="170" className="glass" style={{ width: '100%' }} value={adminGameForm.p1_checkout} onChange={e => setAdminGameForm({...adminGameForm, p1_checkout: e.target.value})} placeholder="0" /></div>
                  <div className="form-group"><label style={{ fontSize: '0.8rem', opacity: 0.7 }}>P2 Highest Checkout</label><input type="number" min="0" max="170" className="glass" style={{ width: '100%' }} value={adminGameForm.p2_checkout} onChange={e => setAdminGameForm({...adminGameForm, p2_checkout: e.target.value})} placeholder="0" /></div>
                  <div className="form-group"><label style={{ fontSize: '0.8rem', opacity: 0.7 }}>P1 Checkout Success %</label><input type="number" min="0" max="100" step="0.01" className="glass" style={{ width: '100%' }} value={adminGameForm.p1_doubles} onChange={e => setAdminGameForm({...adminGameForm, p1_doubles: e.target.value})} placeholder="0.00" /></div>
                  <div className="form-group"><label style={{ fontSize: '0.8rem', opacity: 0.7 }}>P2 Checkout Success %</label><input type="number" min="0" max="100" step="0.01" className="glass" style={{ width: '100%' }} value={adminGameForm.p2_doubles} onChange={e => setAdminGameForm({...adminGameForm, p2_doubles: e.target.value})} placeholder="0.00" /></div>
                  <div className="form-group"><label style={{ fontSize: '0.8rem', opacity: 0.7 }}>P1 Avg</label><input type="number" step="0.01" className="glass" style={{ width: '100%' }} value={adminGameForm.p1_avg} onChange={e => setAdminGameForm({...adminGameForm, p1_avg: e.target.value})} placeholder="0.00" /></div>
                  <div className="form-group"><label style={{ fontSize: '0.8rem', opacity: 0.7 }}>P2 Avg</label><input type="number" step="0.01" className="glass" style={{ width: '100%' }} value={adminGameForm.p2_avg} onChange={e => setAdminGameForm({...adminGameForm, p2_avg: e.target.value})} placeholder="0.00" /></div>
                  <div className="form-group"><label style={{ fontSize: '0.8rem', opacity: 0.7 }}>P1 9-Dart Avg</label><input type="number" step="0.01" className="glass" style={{ width: '100%' }} value={adminGameForm.p1_9dart} onChange={e => setAdminGameForm({...adminGameForm, p1_9dart: e.target.value})} placeholder="0.00" /></div>
                  <div className="form-group"><label style={{ fontSize: '0.8rem', opacity: 0.7 }}>P2 9-Dart Avg</label><input type="number" step="0.01" className="glass" style={{ width: '100%' }} value={adminGameForm.p2_9dart} onChange={e => setAdminGameForm({...adminGameForm, p2_9dart: e.target.value})} placeholder="0.00" /></div>
                  <div className="form-group">
                    <label style={{ fontSize: '0.8rem', opacity: 0.7 }}>Season</label>
                    <select className="glass" style={{ width: '100%' }} value={adminGameForm.season} onChange={e => setAdminGameForm({...adminGameForm, season: e.target.value})}>
                      <option value="">Auto (Current)</option>
                      {getSeasons().map(s => <option key={s.id} value={s.name}>{s.name}</option>)}
                    </select>
</div>
                  </div>
                </>)}
                <div style={{ marginBottom: '16px', padding: '14px', borderRadius: '12px', border: '1px solid var(--border)', background: 'rgba(255,255,255,0.02)' }}>
                  <label style={{ display: 'block', fontSize: '0.8rem', opacity: 0.7, marginBottom: '8px' }}>📎 Proof (optional)</label>
                  <label style={{ display: 'block', fontSize: '0.72rem', opacity: 0.6, marginBottom: '4px' }}>Screenshot / photo</label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleAdminProofUpload}
                    className="glass"
                    style={{ width: '100%', padding: '8px 12px' }}
                  />
                  <label style={{ display: 'block', fontSize: '0.72rem', opacity: 0.6, margin: '10px 0 4px' }}>
                    Video (MP4, max 20MB){isUploadingGameVideo ? ` — uploading ${gameVideoProgress}%` : ''}
                  </label>
                  <input
                    type="file"
                    accept="video/mp4,video/*"
                    onChange={handleAdminProofVideoUpload}
                    className="glass"
                    style={{ width: '100%', padding: '8px 12px' }}
                  />
                  <p style={{ fontSize: '0.72rem', opacity: 0.6, marginTop: '6px' }}>
                    Attach a screenshot or video as evidence. This is optional — not required to submit.
                  </p>
                  {adminGameForm.proofImage && (
                    <img
                      src={adminGameForm.proofImage}
                      alt="Proof preview"
                      style={{ width: '100%', maxHeight: '160px', objectFit: 'cover', borderRadius: '8px', marginTop: '10px', border: '1px solid var(--border)' }}
                    />
                  )}
                  {adminGameForm.proofVideo && (
                    <video
                      src={adminGameForm.proofVideo}
                      controls
                      style={{ width: '100%', maxHeight: '220px', borderRadius: '8px', marginTop: '10px', border: '1px solid var(--border)' }}
                    />
                  )}
                  {(adminGameForm.proofImage || adminGameForm.proofVideo) && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      style={{ marginTop: '8px', padding: '4px 10px' }}
                      onClick={() => setAdminGameForm(prev => ({ ...prev, proofImage: '', proofVideo: '' }))}
                    >
                      Remove proof
                    </button>
                  )}
                </div>
                {adminGameForm.forfeit && (() => {
                  const winnerId = adminGameForm.winner === 'p1' ? adminGameForm.player1 : adminGameForm.player2
                  const winner = allPlayers.find(u => String(u.id) === String(winnerId))
                  const isCupGame = adminGameForm.gameType === 'Cup'
                  const pts = getForfeitWinPoints(winner?.division, adminData)
                  return (
                    <div style={{ fontSize: '0.85rem', color: '#fbbf24', marginBottom: '16px', padding: '12px', borderRadius: '10px', background: 'rgba(251,191,36,0.06)' }}>
                      {isCupGame ? (
                        <>⚡ This will be recorded as a Cup forfeit win for <strong>{winner?.username || 'the winner'}</strong> (awarding the required winning legs).</>
                      ) : (
                        <>⚡ This will be recorded as an instant win worth <strong>{pts} points</strong> for {winner?.username || 'the winner'} ({winner?.division || 'Unassigned'}) and <strong>0 points</strong> for the loser. No legs or averages are added for either player.</>
                      )}
                    </div>
                  )
                })()}
                <div style={{ display: 'flex', gap: '10px' }}>
                  <button className="btn btn-primary" style={{ flex: 2 }} onClick={handleAdminSubmitGame} disabled={isUploadingGameVideo}>{isUploadingGameVideo ? `Uploading video ${gameVideoProgress}%...` : 'Submit Result'}</button>
                  <button className="btn btn-secondary" style={{ flex: 1 }} onClick={() => setShowSubmitGame(false)}>Cancel</button>
                </div>
              </div>
            )}
            {editingResult && (
              <div className="card glass" style={{ marginBottom: '24px', padding: '24px', border: '1px solid var(--accent-cyan)' }}>
                <form onSubmit={handleUpdateResult}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px', marginBottom: '16px' }}>
                    {(String(editingResult.gameType || '').toLowerCase().includes('doubles') || editingResult.team1Id || editingResult.team2Id) ? (
                      <>
                        <div className="form-group">
                          <label>Team 1</label>
                          <select
                            className="glass"
                            style={{ width: '100%', padding: '10px' }}
                            value={editingResult.team1Id || editingResult.player1Id || ''}
                            onChange={e => {
                              const tId = e.target.value;
                              const duo = openLeagueDuos.find(d => String(d.id) === String(tId));
                              const p1 = duo ? allPlayers.find(u => String(u.id) === String(duo.p1)) : null;
                              const p2 = duo ? allPlayers.find(u => String(u.id) === String(duo.p2)) : null;
                              const tName = duo ? (duo.teamName || `${p1?.username || 'P1'} & ${p2?.username || 'P2'}`) : '';
                              setEditingResult({
                                ...editingResult,
                                team1Id: tId,
                                player1Id: tId,
                                player1: tName || editingResult.player1
                              });
                            }}
                          >
                            <option value="">Select Team 1...</option>
                            {openLeagueDuos.map(duo => {
                              const p1 = allPlayers.find(u => String(u.id) === String(duo.p1));
                              const p2 = allPlayers.find(u => String(u.id) === String(duo.p2));
                              const name = duo.teamName || `${p1?.username || 'P1'} & ${p2?.username || 'P2'}`;
                              return <option key={duo.id} value={duo.id}>{name}</option>;
                            })}
                          </select>
                        </div>
                        <div className="form-group">
                          <label>Team 2</label>
                          <select
                            className="glass"
                            style={{ width: '100%', padding: '10px' }}
                            value={editingResult.team2Id || editingResult.player2Id || ''}
                            onChange={e => {
                              const tId = e.target.value;
                              const duo = openLeagueDuos.find(d => String(d.id) === String(tId));
                              const p1 = duo ? allPlayers.find(u => String(u.id) === String(duo.p1)) : null;
                              const p2 = duo ? allPlayers.find(u => String(u.id) === String(duo.p2)) : null;
                              const tName = duo ? (duo.teamName || `${p1?.username || 'P1'} & ${p2?.username || 'P2'}`) : '';
                              setEditingResult({
                                ...editingResult,
                                team2Id: tId,
                                player2Id: tId,
                                player2: tName || editingResult.player2
                              });
                            }}
                          >
                            <option value="">Select Team 2...</option>
                            {openLeagueDuos.map(duo => {
                              const p1 = allPlayers.find(u => String(u.id) === String(duo.p1));
                              const p2 = allPlayers.find(u => String(u.id) === String(duo.p2));
                              const name = duo.teamName || `${p1?.username || 'P1'} & ${p2?.username || 'P2'}`;
                              return <option key={duo.id} value={duo.id}>{name}</option>;
                            })}
                          </select>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="form-group">
                          <label>Player 1</label>
                          <UserSearchSelect
                            users={allPlayers}
                            selectedId={editingResult.player1Id}
                            onSelect={id => {
                              const u = allPlayers.find(up => String(up.id) === String(id));
                              setEditingResult({...editingResult, player1Id: id, player1: u?.username || editingResult.player1})
                            }}
                            onQueryChange={searchUsers}
                            label=""
                          />
                        </div>
                        <div className="form-group">
                          <label>Player 2</label>
                          <UserSearchSelect
                            users={allPlayers}
                            selectedId={editingResult.player2Id}
                            onSelect={id => {
                              const u = allPlayers.find(up => String(up.id) === String(id));
                              setEditingResult({...editingResult, player2Id: id, player2: u?.username || editingResult.player2})
                            }}
                            onQueryChange={searchUsers}
                            label=""
                          />
                        </div>
                      </>
                    )}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '16px' }}>
                    <div className="form-group"><label>Season</label><select value={editingResult.season || ''} onChange={e => setEditingResult({...editingResult, season: e.target.value})}><option value="">Legacy</option>{getSeasons().map(s => <option key={s.id} value={s.name}>{s.name}</option>)}</select></div>
                    <div className="form-group"><label>Division</label><select value={editingResult.division || ''} onChange={e => setEditingResult({...editingResult, division: e.target.value})}><option value="">Auto</option>{['Elite', 'Emerald', 'Diamond', 'Platinum', 'Champions'].map(d => <option key={d} value={d}>{d}</option>)}</select></div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '16px' }}>
                    <div className="form-group"><label>Score 1 ({editingResult.player1})</label><input type="number" value={editingResult.score1} onChange={e => setEditingResult({...editingResult, score1: parseInt(e.target.value)})} /></div>
                    <div className="form-group"><label>Score 2 ({editingResult.player2})</label><input type="number" value={editingResult.score2} onChange={e => setEditingResult({...editingResult, score2: parseInt(e.target.value)})} /></div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '16px' }}>
                    <div className="form-group">
                      <label>P1 3-Dart Avg</label>
                      <input
                        type="number"
                        step="0.01"
                        value={editingResult.player1Stats?.avg || ''}
                        onChange={e => setEditingResult({
                          ...editingResult,
                          player1Stats: { ...(editingResult.player1Stats || {}), avg: parseFloat(e.target.value) || 0 }
                        })}
                      />
                    </div>
                    <div className="form-group">
                      <label>P2 3-Dart Avg</label>
                      <input
                        type="number"
                        step="0.01"
                        value={editingResult.player2Stats?.avg || ''}
                        onChange={e => setEditingResult({
                          ...editingResult,
                          player2Stats: { ...(editingResult.player2Stats || {}), avg: parseFloat(e.target.value) || 0 }
                        })}
                      />
                    </div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: '16px', marginBottom: '16px' }}>
                    <div className="form-group">
                      <label>P1 180s</label>
                      <input
                        type="number"
                        min="0"
                        value={editingResult.player1Stats?.['180s'] || ''}
                        onChange={e => setEditingResult({
                          ...editingResult,
                          player1Stats: { ...(editingResult.player1Stats || {}), '180s': parseInt(e.target.value) || 0 }
                        })}
                      />
                    </div>
                    <div className="form-group">
                      <label>P2 180s</label>
                      <input
                        type="number"
                        min="0"
                        value={editingResult.player2Stats?.['180s'] || ''}
                        onChange={e => setEditingResult({
                          ...editingResult,
                          player2Stats: { ...(editingResult.player2Stats || {}), '180s': parseInt(e.target.value) || 0 }
                        })}
                      />
                    </div>
                    <div className="form-group">
                      <label>P1 High Checkout</label>
                      <input
                        type="number"
                        min="0"
                        max="170"
                        value={editingResult.player1Stats?.highestCheckout || ''}
                        onChange={e => setEditingResult({
                          ...editingResult,
                          player1Stats: { ...(editingResult.player1Stats || {}), highestCheckout: parseInt(e.target.value) || 0 }
                        })}
                      />
                    </div>
                    <div className="form-group">
                      <label>P2 High Checkout</label>
                      <input
                        type="number"
                        min="0"
                        max="170"
                        value={editingResult.player2Stats?.highestCheckout || ''}
                        onChange={e => setEditingResult({
                          ...editingResult,
                          player2Stats: { ...(editingResult.player2Stats || {}), highestCheckout: parseInt(e.target.value) || 0 }
                        })}
                      />
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '10px' }}><button type="submit" className="btn btn-primary" style={{ flex: 1 }}>Save Changes</button><button type="button" className="btn btn-secondary" style={{ flex: 1 }} onClick={() => setEditingResult(null)}>Cancel</button></div>
                </form>
              </div>
            )}
            {resultFilter === 'approved' && selectedResults.length > 0 && (
              <div className="glass" style={{ padding: '14px 20px', borderRadius: '12px', marginBottom: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', border: '1px solid var(--accent-cyan)' }}>
                <span style={{ fontWeight: 700 }}>{selectedResults.length} approved result(s) selected</span>
                <button className="btn btn-primary btn-sm" onClick={() => handleSyncResultsToStandings(selectedResults)} disabled={isProcessing}>
                  📌 Sync Selected to Standings
                </button>
              </div>
            )}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {filteredResultsList.map(r => (
                <div key={r.id} className="result-item glass" style={{ padding: '16px', borderRadius: '12px', display: 'flex', alignItems: 'center', gap: '16px' }}>
                  {(resultFilter === 'pending' || resultFilter === 'approved') && (
                    <input type="checkbox" checked={selectedResults.includes(r.id)} onChange={() => toggleSelectResult(r.id)} style={{ width: '20px', height: '20px' }} />
                  )}
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ fontWeight: 700 }}>{r.player1} <span style={{ color: 'var(--accent-cyan)' }}>vs</span> {r.player2}</span><span style={{ fontWeight: 900, color: 'var(--accent-cyan)' }}>{r.score1}-{r.score2}</span></div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{r.gameType} | {r.date} {r.season && <span style={{ color: showArchive ? 'var(--accent-cyan)' : 'var(--text-muted)' }}> | {r.season}</span>} {r.excludeFromLeague && <span style={{ color: 'var(--error)' }}>🚫 EXCLUDED</span>}</div>

                    {/* Stats Display for Verification */}
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '8px' }}>
                      {(r.player1Stats?.avg || r.player2Stats?.avg) && (
                        <div style={{ fontSize: '0.7rem', background: 'rgba(255,255,255,0.05)', padding: '2px 8px', borderRadius: '4px' }}>
                          Avg: <span style={{ color: 'var(--accent-cyan)' }}>{r.player1Stats?.avg || 0}</span> / <span style={{ color: 'var(--accent-cyan)' }}>{r.player2Stats?.avg || 0}</span>
                        </div>
                      )}
                      {(r.player1Stats?.['180s'] > 0 || r.player2Stats?.['180s'] > 0) && (
                        <div style={{ fontSize: '0.7rem', background: 'rgba(251, 191, 36, 0.1)', padding: '2px 8px', borderRadius: '4px', color: '#fbbf24' }}>
                          180s: {r.player1Stats?.['180s'] || 0} / {r.player2Stats?.['180s'] || 0}
                        </div>
                      )}
                      {(r.player1Stats?.highestCheckout > 0 || r.player2Stats?.highestCheckout > 0) && (
                        <div style={{ fontSize: '0.7rem', background: 'rgba(34, 197, 94, 0.1)', padding: '2px 8px', borderRadius: '4px', color: 'var(--success)' }}>
                          H.Check: {r.player1Stats?.highestCheckout || 0} / {r.player2Stats?.highestCheckout || 0}
                        </div>
                      )}
                    </div>

                    {r.status === 'approved' && (
                      <div style={{ fontSize: '0.75rem', color: 'var(--success)', marginTop: '8px', fontWeight: 700 }}>
                        ✓ Approved by: <span style={{ color: 'var(--accent-cyan)' }}>{getApproverName(r)}</span>
                      </div>
                    )}

                    <div style={{ display: 'flex', gap: '6px', marginTop: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
                      {resultFilter === 'pending' && (
                        <>
                          <button className="btn btn-primary btn-sm" onClick={() => handleApproveResult(r.id)}>Approve</button>
                          <button className="btn btn-danger btn-sm" onClick={() => handleRejectResult(r.id)}>Reject</button>
                        </>
                      )}
                      {resultFilter === 'approved' && (
                        <button
                          className="btn btn-secondary btn-sm"
                          style={{ background: r.syncToStandings ? 'rgba(16, 185, 129, 0.2)' : 'rgba(56, 189, 248, 0.1)', color: r.syncToStandings ? 'var(--success)' : 'var(--accent-cyan)', borderColor: 'rgba(56, 189, 248, 0.3)' }}
                          onClick={() => handleSyncResultsToStandings([r.id])}
                          disabled={isProcessing}
                        >
                          {r.syncToStandings ? '✓ Synced to Standings' : '📌 Sync to Standings'}
                        </button>
                      )}
                      {(r.proofImage || r.proofImage2 || r.proofVideo || r.hasProofImage) && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', width: '100%', marginTop: '10px' }}>
                          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                            {r.proofImage && (
                              <button
                                className="btn btn-secondary btn-sm"
                                style={{ background: expandedProofs[`${r.id}_1`] ? 'var(--accent-cyan)' : 'rgba(0, 212, 255, 0.1)', color: expandedProofs[`${r.id}_1`] ? '#000' : '#fff', borderColor: 'rgba(0, 212, 255, 0.3)', whiteSpace: 'nowrap' }}
                                onClick={() => toggleProof(r.id, '1')}
                              >
                                {expandedProofs[`${r.id}_1`] ? 'Hide Proof 1' : '🖼️ View Proof 1'}
                              </button>
                            )}
                            {r.proofImage2 && (
                              <button
                                className="btn btn-secondary btn-sm"
                                style={{ background: expandedProofs[`${r.id}_2`] ? 'var(--accent-cyan)' : 'rgba(0, 212, 255, 0.1)', color: expandedProofs[`${r.id}_2`] ? '#000' : '#fff', borderColor: 'rgba(0, 212, 255, 0.3)', whiteSpace: 'nowrap' }}
                                onClick={() => toggleProof(r.id, '2')}
                              >
                                {expandedProofs[`${r.id}_2`] ? 'Hide Proof 2' : '🖼️ View Proof 2'}
                              </button>
                            )}
                            {r.proofVideo && (
                              <button
                                className="btn btn-secondary btn-sm"
                                style={{ background: 'rgba(0, 212, 255, 0.1)', borderColor: 'rgba(0, 212, 255, 0.3)', whiteSpace: 'nowrap' }}
                                onClick={() => window.open(r.proofVideo, '_blank')}
                              >
                                🎬 Video
                              </button>
                            )}
                          </div>

                          {expandedProofs[`${r.id}_1`] && r.proofImage && (
                            <div className="animate-fade-in" style={{ width: '100%', background: 'rgba(0,0,0,0.3)', padding: '10px', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.1)' }}>
                              <img src={r.proofImage} style={{ width: '100%', height: 'auto', borderRadius: '4px' }} alt="Proof 1" />
                            </div>
                          )}

                          {expandedProofs[`${r.id}_2`] && r.proofImage2 && (
                            <div className="animate-fade-in" style={{ width: '100%', background: 'rgba(0,0,0,0.3)', padding: '10px', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.1)' }}>
                              <img src={r.proofImage2} style={{ width: '100%', height: 'auto', borderRadius: '4px' }} alt="Proof 2" />
                            </div>
                          )}
                        </div>
                      )}
                      {resultFilter !== 'pending' && (
                        <>
                          <button className="btn btn-secondary btn-sm" onClick={() => setEditingResult({...r})}>✏️ Edit</button>
                          <button
                            className="btn btn-secondary btn-sm"
                            style={{
                              background: r.excludeFromLeague ? 'rgba(239, 68, 68, 0.2)' : 'rgba(255, 255, 255, 0.05)',
                              color: r.excludeFromLeague ? '#fca5a5' : '#fff',
                              borderColor: r.excludeFromLeague ? 'rgba(239, 68, 68, 0.4)' : 'rgba(255, 255, 255, 0.1)'
                            }}
                            onClick={() => handleToggleExcludeFromLeague(r)}
                            title="Toggle whether this match counts for league table standings"
                          >
                            {r.excludeFromLeague ? '🚫 Excluded from Table' : '📊 Count for Table'}
                          </button>
                          <button className="btn btn-secondary btn-sm" onClick={() => handleApproveResult(r.id)}>🔄 Sync</button>
                        </>
                      )}
                      <button className="btn btn-danger btn-sm" onClick={() => handleDeleteResult(r.id)}>🗑️ Delete</button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB: HIGHLIGHTS */}
        {activeTab === 'highlights' && (
          <div className="card glass">
            <h3>Home Screen Highlights</h3>
            <div className="glass" style={{ padding: '24px', borderRadius: '16px', marginTop: '20px', marginBottom: '24px' }}>
              <h4 style={{ marginBottom: '16px', color: 'var(--accent-cyan)' }}>Add New Highlight</h4>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '16px' }}>
                <UserSearchSelect
                  users={allPlayers}
                  selectedId={highlightForm.player}
                  onSelect={id => setHighlightForm({...highlightForm, player: id})}
                  label="Select Player"
                  onQueryChange={searchUsers}
                />
                <div className="form-group">
                  <label>Highlight Title</label>
                  <input
                    className="glass"
                    placeholder="e.g. Insane 170 Checkout!"
                    value={highlightForm.title}
                    onChange={e => setHighlightForm({...highlightForm, title: e.target.value})}
                  />
                </div>
                <div className="form-group">
                  <label>Type</label>
                  <select
                    className="glass"
                    value={highlightForm.type}
                    onChange={e => setHighlightForm({...highlightForm, type: e.target.value})}
                  >
                    <option value="180">180</option>
                    <option value="High Checkout">High Checkout</option>
                    <option value="Match Winning Double">Match Winning Double</option>
                    <option value="Epic Comeback">Epic Round</option>
                  </select>
                </div>
                <div className="form-group">
                  <label>Video File (MP4)</label>
                  <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                    <input
                      type="file"
                      accept="video/mp4,video/*"
                      onChange={handleHighlightVideoUpload}
                      style={{ fontSize: '0.8rem' }}
                    />
                    {isUploadingHl && <span style={{ color: 'var(--accent-cyan)', fontWeight: 800 }}>{hlUploadProgress}%</span>}
                  </div>
                </div>
              </div>

              <button
                className="btn btn-primary btn-block"
                style={{ marginTop: '20px' }}
                onClick={handleAddHighlight}
                disabled={isProcessing || isUploadingHl || !highlightForm.videoUrl || !highlightForm.player}
              >
                {isProcessing ? 'Saving...' : 'Add Highlight to Home'}
              </button>
            </div>

            <h4 style={{ marginBottom: '16px' }}>Existing Highlights</h4>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '16px' }}>
              {highlights.map(h => (
                <div key={h.id} className="glass" style={{ padding: '0', borderRadius: '12px', overflow: 'hidden', border: '1px solid rgba(255,255,255,0.05)' }}>
                  <div style={{ position: 'relative', paddingTop: '56.25%', background: '#000' }}>
                    <video src={h.videoUrl} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} muted onMouseOver={e => e.target.play()} onMouseOut={e => e.target.pause()} />
                  </div>
                  <div style={{ padding: '12px' }}>
                    <div style={{ fontWeight: 800, fontSize: '0.9rem', color: 'white' }}>{h.title}</div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--accent-cyan)', marginBottom: '8px' }}>by {h.username} • {h.type}</div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>{new Date(h.createdAt).toLocaleDateString()}</span>
                      <button className="btn btn-danger btn-sm" onClick={() => handleDeleteHighlight(h.id)}>Delete</button>
                    </div>
                  </div>
                </div>
              ))}
              {highlights.length === 0 && <p style={{ color: 'var(--text-muted)', textAlign: 'center', gridColumn: '1 / -1', padding: '40px' }}>No highlights found.</p>}
            </div>
          </div>
        )}

        {/* TAB: FIXTURES */}
        {activeTab === 'fixtures' && (
          <div className="animate-fade-in">
            <div className="glass" style={{ borderRadius: '12px', marginBottom: '16px', padding: '16px 18px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap', marginBottom: '12px' }}>
                <div style={{ fontSize: 14, fontWeight: 800 }}>Scheduled Fixtures</div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{fixtureList.length} total · deleting a fixture removes the schedule (results are kept)</div>
              </div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <input
                  className="glass"
                  type="text"
                  placeholder="🔍 Search player..."
                  value={fixtureSearch}
                  onChange={e => setFixtureSearch(e.target.value)}
                  style={{ flex: '1', minWidth: '180px', padding: '10px 12px', borderRadius: '10px' }}
                />
                <select className="glass" value={fixtureGameFilter} onChange={e => setFixtureGameFilter(e.target.value)} style={{ padding: '10px 12px', borderRadius: '10px' }}>
                  <option value="all">All types</option>
                  <option value="league">League</option>
                  <option value="cup">Cup</option>
                  <option value="playoff">Playoff</option>
                  <option value="friendly league singles">Friendly League</option>
                </select>
              </div>
            </div>

            {fixtureList.length === 0 ? (
              <div className="glass" style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)', borderRadius: '12px' }}>
                {fixtureSearch ? `No fixtures match "${fixtureSearch}".` : 'No fixtures found.'}
              </div>
            ) : (
              <div className="glass" style={{ borderRadius: '12px', overflow: 'hidden' }}>
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                    <thead>
                      <tr style={{ background: 'rgba(255,255,255,0.04)', color: 'var(--text-muted)', fontSize: '0.7rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                        <th style={{ padding: '10px 12px', textAlign: 'left' }}>Matchup</th>
                        <th style={{ padding: '10px 12px', textAlign: 'left' }}>Type</th>
                        <th style={{ padding: '10px 12px', textAlign: 'left' }}>Date / Time</th>
                        <th style={{ padding: '10px 12px', textAlign: 'left' }}>Status</th>
                        <th style={{ padding: '10px 12px', textAlign: 'right' }}></th>
                      </tr>
                    </thead>
                    <tbody>
                      {fixtureList.map(f => {
                        const p1 = fixtureUserMap[String(f.player1Id)]?.username || f.player1
                        const p2 = fixtureUserMap[String(f.player2Id)]?.username || f.player2
                        const type = f.gameType || 'League'
                        const hasScore = f.score1 !== null && f.score1 !== undefined && f.score2 !== null && f.score2 !== undefined
                        const isCup = type === 'Cup'
                        const isPlayoff = type === 'Playoff'
                        const dateStr = f.fixtureDate || f.date || ''
                        const timeStr = f.fixtureTime || f.time || ''
                        const status = hasScore ? 'Played' : (f.forfeit ? 'Forfeit' : 'Scheduled')
                        return (
                          <tr key={String(f.id)} style={{ borderTop: '1px solid rgba(255,255,255,0.05)' }}>
                            <td style={{ padding: '10px 12px' }}>
                              <strong>{p1}</strong> <span style={{ color: 'var(--text-muted)' }}>vs</span> <strong>{p2}</strong>
                            </td>
                            <td style={{ padding: '10px 12px' }}>
                              <span style={{ fontSize: '0.7rem', padding: '3px 8px', borderRadius: '8px', fontWeight: 700, background: isCup ? 'rgba(255,193,7,0.15)' : isPlayoff ? 'rgba(255,82,82,0.15)' : 'rgba(129,199,132,0.12)', color: isCup ? '#fbbf24' : isPlayoff ? '#ff5252' : '#81c784' }}>{type}</span>
                              {f.division && <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', marginTop: '2px' }}>{f.division}{f.season ? ` · S${f.season}` : ''}</div>}
                            </td>
                            <td style={{ padding: '10px 12px', color: 'var(--text-muted)' }}>
                              {dateStr ? `${dateStr}${timeStr ? ' ' + timeStr : ''}` : '—'}
                            </td>
                            <td style={{ padding: '10px 12px' }}>
                              <span style={{ fontSize: '0.7rem', fontWeight: 700, color: hasScore ? '#81c784' : (f.forfeit ? '#fbbf24' : 'var(--text-muted)') }}>{status}</span>
                            </td>
                            <td style={{ padding: '10px 12px', textAlign: 'right' }}>
                              <button
                                className="btn btn-danger btn-sm"
                                disabled={!!deletingFixtureId}
                                onClick={() => handleDeleteFixture(f.id, `${p1} vs ${p2}`)}
                                style={{ whiteSpace: 'nowrap' }}
                              >
                                {deletingFixtureId === String(f.id) ? '...' : 'Delete'}
                              </button>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB: HIGHLIGHTS */}
        {activeTab === 'highlights' && (
          <div className="card glass">
            <h3>Home Screen Highlights</h3>
            <div className="glass" style={{ padding: '24px', borderRadius: '16px', marginTop: '20px', marginBottom: '24px' }}>
              <h4 style={{ marginBottom: '16px', color: 'var(--accent-cyan)' }}>Add New Highlight</h4>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '16px' }}>
                <UserSearchSelect
                  users={allPlayers}
                  selectedId={highlightForm.player}
                  onSelect={id => setHighlightForm({...highlightForm, player: id})}
                  label="Select Player"
                  onQueryChange={searchUsers}
                />
                <div className="form-group">
                  <label>Highlight Title</label>
                  <input
                    className="glass"
                    placeholder="e.g. Insane 170 Checkout!"
                    value={highlightForm.title}
                    onChange={e => setHighlightForm({...highlightForm, title: e.target.value})}
                  />
                </div>
                <div className="form-group">
                  <label>Type</label>
                  <select
                    className="glass"
                    value={highlightForm.type}
                    onChange={e => setHighlightForm({...highlightForm, type: e.target.value})}
                  >
                    <option value="180">180</option>
                    <option value="High Checkout">High Checkout</option>
                    <option value="Match Winning Double">Match Winning Double</option>
                    <option value="Epic Comeback">Epic Round</option>
                  </select>
                </div>
                <div className="form-group">
                  <label>Video File (MP4)</label>
                  <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                    <input
                      type="file"
                      accept="video/mp4,video/*"
                      onChange={handleHighlightVideoUpload}
                      style={{ fontSize: '0.8rem' }}
                    />
                    {isUploadingHl && <span style={{ color: 'var(--accent-cyan)', fontWeight: 800 }}>{hlUploadProgress}%</span>}
                  </div>
                </div>
              </div>

              <button
                className="btn btn-primary btn-block"
                style={{ marginTop: '20px' }}
                onClick={handleAddHighlight}
                disabled={isProcessing || isUploadingHl || !highlightForm.videoUrl || !highlightForm.player}
              >
                {isProcessing ? 'Saving...' : 'Add Highlight to Home'}
              </button>
            </div>

            <h4 style={{ marginBottom: '16px' }}>Existing Highlights</h4>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '16px' }}>
              {highlights.map(h => (
                <div key={h.id} className="glass" style={{ padding: '0', borderRadius: '12px', overflow: 'hidden', border: '1px solid rgba(255,255,255,0.05)' }}>
                  <div style={{ position: 'relative', paddingTop: '56.25%', background: '#000' }}>
                    <video src={h.videoUrl} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} muted onMouseOver={e => e.target.play()} onMouseOut={e => e.target.pause()} />
                  </div>
                  <div style={{ padding: '12px' }}>
                    <div style={{ fontWeight: 800, fontSize: '0.9rem', color: 'white' }}>{h.title}</div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--accent-cyan)', marginBottom: '8px' }}>by {h.username} • {h.type}</div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>{new Date(h.createdAt).toLocaleDateString()}</span>
                      <button className="btn btn-danger btn-sm" onClick={() => handleDeleteHighlight(h.id)}>Delete</button>
                    </div>
                  </div>
                </div>
              ))}
              {highlights.length === 0 && <p style={{ color: 'var(--text-muted)', textAlign: 'center', gridColumn: '1 / -1', padding: '40px' }}>No highlights found.</p>}
            </div>
          </div>
        )}

        {/* TAB: OPEN LEAGUE */}
        {activeTab === 'openleague' && (
          <div className="card glass" style={{ padding: '20px' }}>
            <h3 style={{ marginBottom: '20px' }}>Friendly League Management</h3>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(350px, 1fr))', gap: '24px' }}>

              {/* SINGLES MANAGEMENT */}
              <div className="glass" style={{ padding: '20px', borderRadius: '16px' }}>
                <h4 style={{ color: 'var(--accent-cyan)', marginBottom: '15px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span>👤</span> Singles Table
                </h4>

                <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-end', marginBottom: '20px' }}>
                  <div style={{ flex: 1 }}>
                    <UserSearchSelect
                      users={allPlayers}
                      selectedId={singlesPlayerForm}
                      onSelect={id => setSinglesPlayerForm(id)}
                      label="Add Player to Singles"
                      onQueryChange={searchUsers}
                    />
                  </div>
                  <button className="btn btn-primary" onClick={handleAddSinglesPlayer} style={{ height: '44px' }}>Add</button>
                </div>

                <button className="btn btn-secondary btn-block" onClick={handleAddAllSinglesPlayers} style={{ marginBottom: '20px', height: '44px' }}>
                  + Add All Players to Table
                </button>

                <div style={{ maxHeight: '400px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px', paddingRight: '5px' }}>
                  <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginBottom: '5px' }}>
                    {openLeagueSingles.length} Players Enrolled
                  </div>
                  {openLeagueSingles.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '30px', color: 'var(--text-muted)', background: 'rgba(0,0,0,0.2)', borderRadius: '12px' }}>
                      No players in singles table.
                    </div>
                  ) : (
                    openLeagueSingles.map(p => {
                      const userData = allPlayers.find(u => String(u.id) === String(p.userId))
                      return (
                        <div key={p.id} className="glass" style={{ padding: '12px 15px', borderRadius: '10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', border: '1px solid rgba(255,255,255,0.05)' }}>
                          <div>
                            <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>{userData?.username || 'Unknown User'}</div>
                            <div style={{ fontSize: '0.7rem', color: 'var(--accent-cyan)' }}>{userData?.division || 'Unassigned'}</div>
                          </div>
                          <button
                            className="btn btn-danger btn-sm"
                            onClick={() => handleRemoveSinglesPlayer(p.id)}
                            style={{ padding: '5px 10px' }}
                          >
                            Remove
                          </button>
                        </div>
                      )
                    })
                  )}
                </div>
              </div>

            </div>
          </div>
        )}

        {/* TAB: HIGHLIGHTS */}
        {activeTab === 'highlights' && (
          <div className="card glass">
            <h3>Home Screen Highlights</h3>
            <div className="glass" style={{ padding: '24px', borderRadius: '16px', marginTop: '20px', marginBottom: '24px' }}>
              <h4 style={{ marginBottom: '16px', color: 'var(--accent-cyan)' }}>Add New Highlight</h4>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '16px' }}>
                <UserSearchSelect
                  users={allPlayers}
                  selectedId={highlightForm.player}
                  onSelect={id => setHighlightForm({...highlightForm, player: id})}
                  label="Select Player"
                  onQueryChange={searchUsers}
                />
                <div className="form-group">
                  <label>Highlight Title</label>
                  <input
                    className="glass"
                    placeholder="e.g. Insane 170 Checkout!"
                    value={highlightForm.title}
                    onChange={e => setHighlightForm({...highlightForm, title: e.target.value})}
                  />
                </div>
                <div className="form-group">
                  <label>Type</label>
                  <select
                    className="glass"
                    value={highlightForm.type}
                    onChange={e => setHighlightForm({...highlightForm, type: e.target.value})}
                  >
                    <option value="180">180</option>
                    <option value="High Checkout">High Checkout</option>
                    <option value="Match Winning Double">Match Winning Double</option>
                    <option value="Epic Comeback">Epic Round</option>
                  </select>
                </div>
                <div className="form-group">
                  <label>Video File (MP4)</label>
                  <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                    <input
                      type="file"
                      accept="video/mp4,video/*"
                      onChange={handleHighlightVideoUpload}
                      style={{ fontSize: '0.8rem' }}
                    />
                    {isUploadingHl && <span style={{ color: 'var(--accent-cyan)', fontWeight: 800 }}>{hlUploadProgress}%</span>}
                  </div>
                </div>
              </div>

              <button
                className="btn btn-primary btn-block"
                style={{ marginTop: '20px' }}
                onClick={handleAddHighlight}
                disabled={isProcessing || isUploadingHl || !highlightForm.videoUrl || !highlightForm.player}
              >
                {isProcessing ? 'Saving...' : 'Add Highlight to Home'}
              </button>
            </div>

            <h4 style={{ marginBottom: '16px' }}>Existing Highlights</h4>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '16px' }}>
              {highlights.map(h => (
                <div key={h.id} className="glass" style={{ padding: '0', borderRadius: '12px', overflow: 'hidden', border: '1px solid rgba(255,255,255,0.05)' }}>
                  <div style={{ position: 'relative', paddingTop: '56.25%', background: '#000' }}>
                    <video src={h.videoUrl} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} muted onMouseOver={e => e.target.play()} onMouseOut={e => e.target.pause()} />
                  </div>
                  <div style={{ padding: '12px' }}>
                    <div style={{ fontWeight: 800, fontSize: '0.9rem', color: 'white' }}>{h.title}</div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--accent-cyan)', marginBottom: '8px' }}>by {h.username} • {h.type}</div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>{new Date(h.createdAt).toLocaleDateString()}</span>
                      <button className="btn btn-danger btn-sm" onClick={() => handleDeleteHighlight(h.id)}>Delete</button>
                    </div>
                  </div>
                </div>
              ))}
              {highlights.length === 0 && <p style={{ color: 'var(--text-muted)', textAlign: 'center', gridColumn: '1 / -1', padding: '40px' }}>No highlights found.</p>}
            </div>
          </div>
        )}

        {/* TAB: NEW USERS */}
        {activeTab === 'new' && (
          <div className="card glass">
            <h3>New User Onboarding</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', marginTop: '20px' }}>
              {stats.newMembers.map(p => (
                <div key={p.id} className="glass" style={{ padding: '20px', borderRadius: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 800 }}>{p.username}</div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{p.email}</div>
                    <div style={{ marginTop: '8px', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      {p.onboardingComplete === false ? (
                        <span className="welcome-chip" style={{
                          display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '4px 10px', borderRadius: '99px', fontSize: '0.72rem', fontWeight: 800,
                          background: 'rgba(251,191,36,0.12)', color: '#fbbf24',
                          border: '1px solid rgba(251,191,36,0.4)'
                        }}>
                          ⏳ Signup not finished
                        </span>
                      ) : (
                        <span className="welcome-chip" style={{
                          display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '4px 10px', borderRadius: '99px', fontSize: '0.72rem', fontWeight: 800,
                          background: 'rgba(34,197,94,0.15)', color: 'var(--success)',
                          border: '1px solid var(--success)'
                        }}>
                          {p.onboardingComplete === true ? '✅ Onboarding complete' : '✅ Existing member'}
                        </span>
                      )}
                      {p.onboardingCompletedAt && (
                        <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                          {new Date(p.onboardingCompletedAt).toLocaleDateString()}
                        </span>
                      )}
                    </div>
                  </div>
                  <button className="btn btn-secondary btn-sm" onClick={() => navigate(`/profile/${p.id}`)}>View</button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB: WELCOME PAGE */}
        {activeTab === 'backgrounds' && (
          <div className="card glass" style={{ padding: '32px' }}>
            <h3>🎨 Page Backgrounds</h3>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', margin: '6px 0 20px' }}>
              Give any page its own background image. Upload an image, then fine-tune opacity and blur. Pages without an image keep the default cosmic design.
            </p>

            <div className="form-group" style={{ maxWidth: '360px' }}>
              <input
                type="text"
                className="glass"
                placeholder="Search pages..."
                value={bgSearch}
                onChange={e => setBgSearch(e.target.value)}
              />
            </div>

            {PAGE_BACKGROUND_GROUPS.map(group => {
              const pages = SUPPORTED_PAGES.filter(p =>
                p.group === group &&
                String(p.label).toLowerCase().includes(bgSearch.toLowerCase())
              )
              if (pages.length === 0) return null
              return (
                <div key={group} style={{ marginBottom: '28px' }}>
                  <h4 style={{ color: 'var(--accent-cyan)', marginBottom: '12px', fontSize: '0.95rem', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{group}</h4>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '16px' }}>
                    {pages.map(page => {
                      const config = backgrounds[page.key]
                      const draft = bgDrafts[page.key] || {}
                      const preview = config?.imageUrl
                      return (
                        <div key={page.key} className="glass" style={{ padding: '16px', borderRadius: '14px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                            <div style={{ width: '56px', height: '56px', borderRadius: '10px', overflow: 'hidden', flexShrink: 0, background: 'rgba(255,255,255,0.06)', border: '1px solid var(--border)', position: 'relative' }}>
                              {preview ? (
                                <img src={preview} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                              ) : (
                                <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.4rem' }}>🪐</div>
                              )}
                            </div>
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>{page.label}</div>
                              <div style={{ color: 'var(--text-muted)', fontSize: '0.72rem', wordBreak: 'break-all' }}>{page.paths[0]}</div>
                            </div>
                            <span style={{ fontSize: '0.65rem', padding: '4px 8px', borderRadius: '20px', background: preview ? 'var(--success-bg)' : 'rgba(255,255,255,0.06)', color: preview ? 'var(--success)' : 'var(--text-muted)' }}>
                              {preview ? 'Custom' : 'Cosmic'}
                            </span>
                          </div>

                          <div style={{ display: 'flex', gap: '8px' }}>
                            <label className="btn btn-primary btn-block" style={{ cursor: 'pointer', margin: 0, padding: '8px 12px', fontSize: '0.78rem', textAlign: 'center' }}>
                              {bgUploading === page.key ? (bgPhase[page.key] === 'preparing' ? 'Preparing image…' : bgPhase[page.key] === 'saving' ? 'Saving…' : 'Working…') : '⬆ Upload'}
                              <input
                                type="file"
                                accept="image/*"
                                style={{ display: 'none' }}
                                disabled={bgUploading === page.key}
                                onChange={(e) => {
                                  const file = e.target.files && e.target.files[0]
                                  if (file) handleBgUpload(page.key, file)
                                  e.target.value = ''
                                }}
                              />
                            </label>
                            {preview && (
                              <button className="btn btn-block" style={{ background: 'var(--error)', color: 'white', padding: '8px 12px', fontSize: '0.78rem', margin: 0 }} onClick={() => handleBgRemove(page.key)}>
                                Remove
                              </button>
                            )}
                          </div>

                          {preview && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                              <div>
                                <label style={{ fontSize: '0.72rem', color: 'var(--text-muted)', display: 'flex', justifyContent: 'space-between' }}>
                                  <span>Opacity</span><span>{Math.round(((draft.opacity ?? config.opacity) || 0.5) * 100)}%</span>
                                </label>
                                <input
                                  type="range" min="0.1" max="1" step="0.05"
                                  value={draft.opacity ?? config.opacity ?? 0.5}
                                  onChange={(e) => handleBgMeta(page.key, 'opacity', parseFloat(e.target.value))}
                                  style={{ width: '100%' }}
                                />
                              </div>
                              <div>
                                <label style={{ fontSize: '0.72rem', color: 'var(--text-muted)', display: 'flex', justifyContent: 'space-between' }}>
                                  <span>Blur</span><span>{draft.blur ?? config.blur ?? 0}px</span>
                                </label>
                                <input
                                  type="range" min="0" max="20" step="1"
                                  value={draft.blur ?? config.blur ?? 0}
                                  onChange={(e) => handleBgMeta(page.key, 'blur', parseFloat(e.target.value))}
                                  style={{ width: '100%' }}
                                />
                              </div>
                              <div>
                                <label style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginBottom: '4px', display: 'block' }}>Fit</label>
                                <div style={{ display: 'flex', gap: '8px' }}>
                                  {['cover', 'contain'].map(fitOpt => (
                                    <button
                                      key={fitOpt}
                                      className={`btn btn-sm ${(draft.fit ?? config?.fit ?? 'cover') === fitOpt ? 'btn-primary' : 'btn-secondary'}`}
                                      onClick={() => handleBgMeta(page.key, 'fit', fitOpt)}
                                    >
                                      {fitOpt === 'cover' ? 'Fill screen' : 'Fit whole image'}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {activeTab === 'sponsored' && (
          <div className="animate-fade-in">
            <div className="card glass" style={{ padding: '24px', marginBottom: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h2 style={{ margin: 0 }}>League Sponsorship</h2>
                <p style={{ margin: '4px 0 0', color: 'var(--text-muted)', fontSize: '0.85rem' }}>Configure branded pages and standings for each division.</p>
              </div>
              <button
                className="btn btn-secondary btn-sm"
                onClick={async () => {
                  showToast('Syncing public standings...', 'info');
                  const res = await writeLeagueDigestNow({ allUsers: getAllUsers(), results: getResults(), fixtures: getFixtures(), adminData, seasons: getSeasons() });
                  if (res.ok) {
                    showToast(`Synced ${res.leagues} league pages (${res.season})`, 'success');
                  } else {
                    showToast(`Sync failed: ${res.error}`, 'error');
                  }
                }}
              >
                🔄 Force Standings Sync
              </button>
            </div>
            {sponsorshipLoading ? (
              <div className="card glass" style={{ padding: '32px' }}>
                <p style={{ color: 'var(--text-muted)' }}>Loading sponsorship config…</p>
              </div>
            ) : (
              LEAGUE_DIVISION_KEYS.map((key) => (
                <SponsorshipLeagueEditor
                  key={key}
                  leagueId={key}
                  config={sponsorConfigs[key] || {}}
                  assets={sponsorAssets[key] || {}}
                  allUsers={getAllUsers()}
                  seasons={getSeasons()}
                  saveConfig={saveSponsorConfig}
                  saveAssets={saveSponsorAssets}
                  removeAssetFields={removeSponsorAssets}
                  showToast={showToast}
                />
              ))
            )}
          </div>
        )}

        {activeTab === 'welcome' && (
          <div className="card glass" style={{ padding: '32px' }}>
            <h3>New Player Welcome Page</h3>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', margin: '6px 0 20px' }}>
              Everything a new player sees after signing up. New signups are sent here until they complete signup, unless disabled below.
            </p>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '20px' }}>
              <div className="glass" style={{ padding: '20px', borderRadius: '14px' }}>
                <h4 style={{ marginTop: 0, color: 'var(--accent-cyan)' }}>🎯 New Player Flow</h4>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', lineHeight: 1.6, margin: 0 }}>
                  New players who sign up are always sent to the Welcome page and must tick every section before entering the app. Existing members skip it and go straight to the main website.
                </p>
              </div>

              <div className="glass" style={{ padding: '20px', borderRadius: '14px' }}>
                <h4 style={{ marginTop: 0, color: 'var(--accent-cyan)' }}>🗓️ Season Dates</h4>
                <div className="form-group">
                  <label>Season Start Date</label>
                  <input type="date" className="glass" value={welcomeDraft.seasonStartDate} onChange={e => handleWelcomeField('seasonStartDate', e.target.value)} />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label>Season End Date</label>
                  <input type="date" className="glass" value={welcomeDraft.seasonEndDate} onChange={e => handleWelcomeField('seasonEndDate', e.target.value)} />
                </div>
              </div>

              <div className="glass" style={{ padding: '20px', borderRadius: '14px' }}>
                <h4 style={{ marginTop: 0, color: 'var(--accent-cyan)' }}>🔲 Page Border</h4>
                <button
                  className="btn btn-block"
                  style={{ background: welcomeDraft.welcomeBorderEnabled ? 'var(--success)' : 'var(--error)', color: 'white' }}
                  onClick={() => handleWelcomeField('welcomeBorderEnabled', !welcomeDraft.welcomeBorderEnabled)}
                >
                  {welcomeDraft.welcomeBorderEnabled ? '✅ Border ON' : '⏸ Border OFF'}
                </button>
                <div className="form-group" style={{ marginTop: '14px', marginBottom: 0 }}>
                  <label>Border Colour</label>
                  <input
                    type="color"
                    className="glass"
                    value={welcomeDraft.welcomeBorderColor}
                    onChange={e => handleWelcomeField('welcomeBorderColor', e.target.value)}
                    style={{ width: '100%', height: '44px', padding: '4px', cursor: 'pointer' }}
                  />
                </div>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.75rem', marginBottom: 0 }}>
                  Adds a coloured border around the whole Welcome page content.
                </p>
              </div>

              <div className="glass" style={{ padding: '20px', borderRadius: '14px' }}>
                <h4 style={{ marginTop: 0, color: 'var(--accent-cyan)' }}>💬 WhatsApp</h4>
                <div className="form-group">
                  <label>WhatsApp Group Link</label>
                  <input className="glass" value={welcomeDraft.whatsappGroupLink} onChange={e => handleWelcomeField('whatsappGroupLink', e.target.value)} placeholder="https://chat.whatsapp.com/..." />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label>WhatsApp Section Text</label>
                  <textarea className="glass" rows={3} value={welcomeDraft.whatsappText} onChange={e => handleWelcomeField('whatsappText', e.target.value)} style={{ width: '100%', resize: 'vertical' }} />
                </div>
              </div>

              <div className="glass" style={{ padding: '20px', borderRadius: '14px' }}>
                <h4 style={{ marginTop: 0, color: 'var(--accent-cyan)' }}>👋 Welcome Header &amp; Message</h4>
                <div className="form-group">
                  <label>Welcome Header</label>
                  <input className="glass" value={welcomeDraft.welcomeHeader} onChange={e => handleWelcomeField('welcomeHeader', e.target.value)} placeholder="Welcome to Elite Arrows" />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label>Welcome Message</label>
                  <textarea className="glass" rows={4} value={welcomeDraft.welcomeMessage} onChange={e => handleWelcomeField('welcomeMessage', e.target.value)} style={{ width: '100%', resize: 'vertical' }} />
                </div>
              </div>

              <div className="glass" style={{ padding: '20px', borderRadius: '14px' }}>
                <h4 style={{ marginTop: 0, color: 'var(--accent-cyan)' }}>🏹 Branding</h4>
                <div className="form-group">
                  <label>Company / League Name</label>
                  <input className="glass" value={welcomeDraft.companyName} onChange={e => handleWelcomeField('companyName', e.target.value)} placeholder="Elite Arrows" />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label>Branding Text</label>
                  <textarea className="glass" rows={4} value={welcomeDraft.brandingText} onChange={e => handleWelcomeField('brandingText', e.target.value)} style={{ width: '100%', resize: 'vertical' }} />
                </div>
              </div>

              <div className="glass" style={{ padding: '20px', borderRadius: '14px' }}>
                <h4 style={{ marginTop: 0, color: 'var(--accent-cyan)' }}>🎯 Final Message</h4>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label>Final Message</label>
                  <textarea className="glass" rows={4} value={welcomeDraft.finalMessage} onChange={e => handleWelcomeField('finalMessage', e.target.value)} style={{ width: '100%', resize: 'vertical' }} />
                </div>
              </div>
            </div>

            <h4 style={{ marginTop: '28px', color: 'var(--accent-cyan)' }}>📚 Onboarding Sections</h4>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '20px', marginTop: '14px' }}>
              {UPDATE_SECTION_KEYS.map(key => {
                const section = welcomeDraft.onboardingContent?.[key] || { title: '', body: '' }
                return (
                  <div key={key} className="glass" style={{ padding: '20px', borderRadius: '14px' }}>
                    <h4 style={{ margin: '0 0 10px', textTransform: 'capitalize' }}>{key.replace(/([A-Z])/g, ' $1')}</h4>
                    <div className="form-group">
                      <label>Title</label>
                      <input className="glass" value={section.title} onChange={e => handleWelcomeSection(key, 'title', e.target.value)} />
                    </div>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label>Body</label>
                      <textarea className="glass" rows={7} value={section.body} onChange={e => handleWelcomeSection(key, 'body', e.target.value)} style={{ width: '100%', resize: 'vertical' }} />
                    </div>
                  </div>
                )
              })}
            </div>

            <button
              className="btn btn-primary"
              style={{ marginTop: '24px', width: '100%', height: '48px', fontSize: '0.95rem' }}
              onClick={handleSaveWelcome}
              disabled={isProcessing}
            >
              {isProcessing ? 'Saving...' : '💾 Save Welcome Page'}
            </button>
          </div>
        )}

        {/* TAB: HIGHLIGHTS */}
        {activeTab === 'highlights' && (
          <div className="card glass">
            <h3>Home Screen Highlights</h3>
            <div className="glass" style={{ padding: '24px', borderRadius: '16px', marginTop: '20px', marginBottom: '24px' }}>
              <h4 style={{ marginBottom: '16px', color: 'var(--accent-cyan)' }}>Add New Highlight</h4>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '16px' }}>
                <UserSearchSelect
                  users={allPlayers}
                  selectedId={highlightForm.player}
                  onSelect={id => setHighlightForm({...highlightForm, player: id})}
                  label="Select Player"
                  onQueryChange={searchUsers}
                />
                <div className="form-group">
                  <label>Highlight Title</label>
                  <input
                    className="glass"
                    placeholder="e.g. Insane 170 Checkout!"
                    value={highlightForm.title}
                    onChange={e => setHighlightForm({...highlightForm, title: e.target.value})}
                  />
                </div>
                <div className="form-group">
                  <label>Type</label>
                  <select
                    className="glass"
                    value={highlightForm.type}
                    onChange={e => setHighlightForm({...highlightForm, type: e.target.value})}
                  >
                    <option value="180">180</option>
                    <option value="High Checkout">High Checkout</option>
                    <option value="Match Winning Double">Match Winning Double</option>
                    <option value="Epic Comeback">Epic Round</option>
                  </select>
                </div>
                <div className="form-group">
                  <label>Video File (MP4)</label>
                  <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                    <input
                      type="file"
                      accept="video/mp4,video/*"
                      onChange={handleHighlightVideoUpload}
                      style={{ fontSize: '0.8rem' }}
                    />
                    {isUploadingHl && <span style={{ color: 'var(--accent-cyan)', fontWeight: 800 }}>{hlUploadProgress}%</span>}
                  </div>
                </div>
              </div>

              <button
                className="btn btn-primary btn-block"
                style={{ marginTop: '20px' }}
                onClick={handleAddHighlight}
                disabled={isProcessing || isUploadingHl || !highlightForm.videoUrl || !highlightForm.player}
              >
                {isProcessing ? 'Saving...' : 'Add Highlight to Home'}
              </button>
            </div>

            <h4 style={{ marginBottom: '16px' }}>Existing Highlights</h4>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '16px' }}>
              {highlights.map(h => (
                <div key={h.id} className="glass" style={{ padding: '0', borderRadius: '12px', overflow: 'hidden', border: '1px solid rgba(255,255,255,0.05)' }}>
                  <div style={{ position: 'relative', paddingTop: '56.25%', background: '#000' }}>
                    <video src={h.videoUrl} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} muted onMouseOver={e => e.target.play()} onMouseOut={e => e.target.pause()} />
                  </div>
                  <div style={{ padding: '12px' }}>
                    <div style={{ fontWeight: 800, fontSize: '0.9rem', color: 'white' }}>{h.title}</div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--accent-cyan)', marginBottom: '8px' }}>by {h.username} • {h.type}</div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>{new Date(h.createdAt).toLocaleDateString()}</span>
                      <button className="btn btn-danger btn-sm" onClick={() => handleDeleteHighlight(h.id)}>Delete</button>
                    </div>
                  </div>
                </div>
              ))}
              {highlights.length === 0 && <p style={{ color: 'var(--text-muted)', textAlign: 'center', gridColumn: '1 / -1', padding: '40px' }}>No highlights found.</p>}
            </div>
          </div>
        )}

        {/* TAB: MONEY POT */}
        {activeTab === 'moneypot' && (
          <div className="card glass">
            <h3>League Financials & Pending Payments</h3>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px', marginTop: '20px' }}>
              {[
                { label: 'League Prize Pool', field: 'potLeaguePrizePool', value: potLeaguePrizePool, color: '#fbbf24' },
                { label: 'Player of the Month', field: 'potPlayerOfMonth', value: potPlayerOfMonth, color: '#a78bfa' },
                { label: 'Highout Prize', field: 'potHighout', value: potHighout, color: '#10b981' },
                { label: 'Site Pot', field: 'potSitePot', value: potSitePot, color: '#38bdf8' }
              ].map(pot => (
                <div key={pot.field} className="glass" style={{ padding: '20px', borderRadius: '16px', border: `1px solid ${pot.color}44`, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '12px' }}>
                  <div>
                    <div style={{ color: 'var(--text-muted)', fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 700 }}>{pot.label}</div>
                    <div style={{ fontSize: '2rem', fontWeight: 900, color: pot.color, marginTop: '4px' }}>£{pot.value.toFixed(2)}</div>
                  </div>
                  <button
                    className="btn btn-secondary btn-sm"
                    style={{ background: `${pot.color}22`, color: pot.color, borderColor: `${pot.color}44`, fontWeight: 800 }}
                    onClick={() => handleAdjustIndividualPot(pot.field, pot.label)}
                  >
                    + Add / Edit Amount
                  </button>
                </div>
              ))}
            </div>

            <div className="glass" style={{ padding: '20px', borderRadius: '12px', marginTop: '20px' }}>
              <div style={{ color: 'var(--text-muted)' }}>Total Pot (£7 League Prize Pool + £3 Rest per player: £15 Highout target + £40 POTM target + Site Pot)</div>
              <div style={{ fontSize: '2.5rem', fontWeight: 900 }}>£{subscriptionPot.toFixed(2)}</div>
              <div style={{ marginTop: '15px', display: 'flex', gap: '8px' }}>
                <input type="number" className="glass" style={{ flex: 1 }} placeholder="+/-" onChange={e => setPotAdjust({...potAdjust, amount: parseFloat(e.target.value) || 0})} />
                <button className="btn btn-secondary btn-sm" onClick={handleAdjustPot}>Adjust</button>
              </div>
            </div>

            <div className="card glass" style={{ padding: '20px', borderRadius: '14px', marginTop: '24px', border: '1px solid var(--accent-cyan)' }}>
              <h4 style={{ color: 'var(--accent-cyan)', marginBottom: '10px' }}>⚙️ Payment Allocation Settings (£10 Split per Approval)</h4>
              <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: '16px' }}>
                Set how each £10 payment is allocated across your pots when approved:
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '12px', marginBottom: '16px' }}>
                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 700, color: '#fbbf24' }}>League Prize Pool (£)</label>
                  <input
                    type="number"
                    step="0.1"
                    className="glass"
                    value={paymentAllocations.prizePool}
                    onChange={e => setPaymentAllocations({ ...paymentAllocations, prizePool: parseFloat(e.target.value) || 0 })}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 700, color: '#a78bfa' }}>Player of Month (£)</label>
                  <input
                    type="number"
                    step="0.1"
                    className="glass"
                    value={paymentAllocations.potm}
                    onChange={e => setPaymentAllocations({ ...paymentAllocations, potm: parseFloat(e.target.value) || 0 })}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 700, color: '#10b981' }}>Highout Prize (£)</label>
                  <input
                    type="number"
                    step="0.1"
                    className="glass"
                    value={paymentAllocations.highout}
                    onChange={e => setPaymentAllocations({ ...paymentAllocations, highout: parseFloat(e.target.value) || 0 })}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 700, color: '#38bdf8' }}>Site Pot (£)</label>
                  <input
                    type="number"
                    step="0.1"
                    className="glass"
                    value={paymentAllocations.sitePot}
                    onChange={e => setPaymentAllocations({ ...paymentAllocations, sitePot: parseFloat(e.target.value) || 0 })}
                  />
                </div>
              </div>
              <div style={{ fontSize: '0.8rem', color: Number((paymentAllocations.prizePool + paymentAllocations.potm + paymentAllocations.highout + paymentAllocations.sitePot).toFixed(2)) === 10 ? 'var(--success)' : 'var(--warning)', fontWeight: 800 }}>
                Total per payment: £{(paymentAllocations.prizePool + paymentAllocations.potm + paymentAllocations.highout + paymentAllocations.sitePot).toFixed(2)} (Target: £10.00)
              </div>
            </div>

            <div className="card glass" style={{ padding: '20px', borderRadius: '14px', marginTop: '24px', border: '1px solid var(--accent-cyan)' }}>
              <label style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--accent-cyan)', marginBottom: '6px', display: 'block' }}>🗓️ Select Season for Paid / Unpaid Roster</label>
              <select
                className="glass"
                value={financeSeasonFilter}
                onChange={e => setFinanceSeasonFilter(e.target.value)}
                style={{ width: '100%', padding: '12px 16px', borderRadius: '10px', fontSize: '1rem', fontWeight: 700 }}
              >
                <option value="Elite Arrows Season 9">Elite Arrows Season 9</option>
                <option value={adminData?.currentSeason || 'Elite Arrows Season 6'}>{adminData?.currentSeason || 'Elite Arrows Season 6'} (Current)</option>
                {getSeasons().map(s => (
                  <option key={s.id} value={s.name}>{s.name}</option>
                ))}
              </select>
            </div>

            <div style={{ display: 'flex', gap: '8px', margin: '28px 0 16px', overflowX: 'auto' }}>
              <button className={`btn btn-sm ${financeView === 'pending' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setFinanceView('pending')}>
                ⏳ Pending Approval ({pendingPayments.length})
              </button>
              <button className={`btn btn-sm ${financeView === 'paid' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setFinanceView('paid')}>
                ✅ Paid Members ({paidMembersList.length})
              </button>
              <button className={`btn btn-sm ${financeView === 'unpaid' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setFinanceView('unpaid')}>
                ❌ Unpaid Members ({unpaidMembersList.length})
              </button>
            </div>

            {financeView === 'pending' && (
              <div style={{ marginTop: '20px' }}>
                <h4 style={{ color: 'var(--accent-cyan)', marginBottom: '16px' }}>Pending Payments Approval ({pendingPayments.length})</h4>
                <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '16px' }}>
                  Approving member payments here automatically adds the configured amount to the league finances pot above.
                </p>
                {pendingPayments.length === 0 ? (
                  <div style={{ padding: '20px', textAlign: 'center', color: 'var(--text-muted)', background: 'rgba(255,255,255,0.02)', borderRadius: '10px' }}>No pending payments.</div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    {pendingPayments.map(u => {
                      const chosenDiv = approvalDivisions[u.id] || u.requestedDivision || u.division || 'Elite';
                      return (
                        <div key={u.id} className="glass" style={{ padding: '16px', borderRadius: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
                          <div>
                            <div style={{ fontWeight: 800, fontSize: '1rem' }}>{u.username}</div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                              {u.email} • Requested Season: <strong style={{ color: 'var(--accent-cyan)' }}>{u.requestedSeason || currentSeasonForPayment}</strong>
                            </div>
                          </div>
                          <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                            <select
                              className="glass"
                              value={chosenDiv}
                              onChange={e => setApprovalDivisions({ ...approvalDivisions, [u.id]: e.target.value })}
                              style={{ fontSize: '0.85rem', padding: '8px 12px', borderRadius: '8px', fontWeight: 700 }}
                            >
                              {['Premier Division', 'Elite', 'Emerald 1', 'Emerald 2', 'Emerald', 'Diamond', 'Platinum'].map(d => <option key={d} value={d}>{d} Division</option>)}
                            </select>
                            <button className="btn btn-primary btn-sm" onClick={() => handleApprovePayment(u, chosenDiv)}>Approve & Add £6</button>
                            <button className="btn btn-danger btn-sm" onClick={async () => {
                              if (confirm(`Reject payment for ${u.username}?`)) {
                                await updateDoc(doc(db, 'users', u.id), { paymentPending: false });
                                triggerDataRefresh('users');
                              }
                            }}>Reject</button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {financeView === 'paid' && (
              <div style={{ marginTop: '20px' }}>
                <h4 style={{ color: 'var(--success)', marginBottom: '16px' }}>Paid Members ({paidMembersList.length})</h4>
                {paidMembersList.length === 0 ? (
                  <div style={{ padding: '20px', textAlign: 'center', color: 'var(--text-muted)', background: 'rgba(255,255,255,0.02)', borderRadius: '10px' }}>No paid members recorded for {currentSeasonForPayment}.</div>
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '12px' }}>
                    {paidMembersList.map(u => (
                      <div key={u.id} className="glass" style={{ padding: '14px 16px', borderRadius: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                          <div style={{ fontWeight: 800 }}>{u.username}</div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--accent-cyan)' }}>{u.division || 'Unassigned'} Division</div>
                        </div>
                        <span style={{ fontSize: '0.7rem', color: 'var(--success)', fontWeight: 800, background: 'var(--success-bg)', padding: '3px 8px', borderRadius: '6px' }}>✓ Paid</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {financeView === 'unpaid' && (
              <div style={{ marginTop: '20px' }}>
                <h4 style={{ color: 'var(--error)', marginBottom: '16px' }}>Unpaid Members ({unpaidMembersList.length})</h4>
                {unpaidMembersList.length === 0 ? (
                  <div style={{ padding: '20px', textAlign: 'center', color: 'var(--text-muted)', background: 'rgba(255,255,255,0.02)', borderRadius: '10px' }}>All members have paid! 🎉</div>
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '12px' }}>
                    {unpaidMembersList.map(u => (
                      <div key={u.id} className="glass" style={{ padding: '14px 16px', borderRadius: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                          <div style={{ fontWeight: 800 }}>{u.username}</div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{u.division || 'Unassigned'} Division</div>
                        </div>
                        <span style={{ fontSize: '0.7rem', color: 'var(--error)', fontWeight: 800, background: 'var(--error-bg)', padding: '3px 8px', borderRadius: '6px' }}>Not Paid</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB: HIGHLIGHTS */}
        {activeTab === 'highlights' && (
          <div className="card glass">
            <h3>Home Screen Highlights</h3>
            <div className="glass" style={{ padding: '24px', borderRadius: '16px', marginTop: '20px', marginBottom: '24px' }}>
              <h4 style={{ marginBottom: '16px', color: 'var(--accent-cyan)' }}>Add New Highlight</h4>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '16px' }}>
                <UserSearchSelect
                  users={allPlayers}
                  selectedId={highlightForm.player}
                  onSelect={id => setHighlightForm({...highlightForm, player: id})}
                  label="Select Player"
                  onQueryChange={searchUsers}
                />
                <div className="form-group">
                  <label>Highlight Title</label>
                  <input
                    className="glass"
                    placeholder="e.g. Insane 170 Checkout!"
                    value={highlightForm.title}
                    onChange={e => setHighlightForm({...highlightForm, title: e.target.value})}
                  />
                </div>
                <div className="form-group">
                  <label>Type</label>
                  <select
                    className="glass"
                    value={highlightForm.type}
                    onChange={e => setHighlightForm({...highlightForm, type: e.target.value})}
                  >
                    <option value="180">180</option>
                    <option value="High Checkout">High Checkout</option>
                    <option value="Match Winning Double">Match Winning Double</option>
                    <option value="Epic Comeback">Epic Round</option>
                  </select>
                </div>
                <div className="form-group">
                  <label>Video File (MP4)</label>
                  <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                    <input
                      type="file"
                      accept="video/mp4,video/*"
                      onChange={handleHighlightVideoUpload}
                      style={{ fontSize: '0.8rem' }}
                    />
                    {isUploadingHl && <span style={{ color: 'var(--accent-cyan)', fontWeight: 800 }}>{hlUploadProgress}%</span>}
                  </div>
                </div>
              </div>

              <button
                className="btn btn-primary btn-block"
                style={{ marginTop: '20px' }}
                onClick={handleAddHighlight}
                disabled={isProcessing || isUploadingHl || !highlightForm.videoUrl || !highlightForm.player}
              >
                {isProcessing ? 'Saving...' : 'Add Highlight to Home'}
              </button>
            </div>

            <h4 style={{ marginBottom: '16px' }}>Existing Highlights</h4>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '16px' }}>
              {highlights.map(h => (
                <div key={h.id} className="glass" style={{ padding: '0', borderRadius: '12px', overflow: 'hidden', border: '1px solid rgba(255,255,255,0.05)' }}>
                  <div style={{ position: 'relative', paddingTop: '56.25%', background: '#000' }}>
                    <video src={h.videoUrl} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} muted onMouseOver={e => e.target.play()} onMouseOut={e => e.target.pause()} />
                  </div>
                  <div style={{ padding: '12px' }}>
                    <div style={{ fontWeight: 800, fontSize: '0.9rem', color: 'white' }}>{h.title}</div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--accent-cyan)', marginBottom: '8px' }}>by {h.username} • {h.type}</div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>{new Date(h.createdAt).toLocaleDateString()}</span>
                      <button className="btn btn-danger btn-sm" onClick={() => handleDeleteHighlight(h.id)}>Delete</button>
                    </div>
                  </div>
                </div>
              ))}
              {highlights.length === 0 && <p style={{ color: 'var(--text-muted)', textAlign: 'center', gridColumn: '1 / -1', padding: '40px' }}>No highlights found.</p>}
            </div>
          </div>
        )}

        {/* TAB: STAFF */}
        {activeTab === 'admins' && (
          <div className="card glass">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
              <h3 style={{ margin: 0 }}>Staff & Permissions</h3>
            </div>
            {isFullAdmin && (
            <div style={{ marginBottom: '30px', padding: '20px', background: 'rgba(56, 189, 248, 0.05)', borderRadius: '16px', border: '1px solid rgba(56, 189, 248, 0.2)' }}>
               <h4 style={{ marginBottom: '10px' }}>Add New Staff Member</h4>
               <UserSearchSelect users={allPlayers} selectedId={''} onSelect={id => handleUpdateAdminRole(id, 'isTournamentAdmin', true)} label="Search User by Name" onQueryChange={searchUsers} />
            </div>
            )}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
               {allPlayers.filter(p => p.isAdmin || p.isTournamentAdmin || p.isCupAdmin).map(p => {
                 const pinnedRoles = getPermanentRoles(p)
                 const isPinned = pinnedRoles.length > 0
                 return (
                 <div key={p.id} className="glass" style={{ padding: '16px', borderRadius: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
                    <div>
                      <div style={{ fontWeight: 700 }}>{p.username}{isPinned && <span style={{ marginLeft: '8px', fontSize: '0.65rem', padding: '2px 8px', borderRadius: '99px', background: 'rgba(16,185,129,0.15)', color: 'var(--success)', border: '1px solid rgba(16,185,129,0.4)' }}>PINNED</span>}</div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--accent-cyan)' }}>{p.email}</div>
                    </div>
                    <div style={{ display: 'flex', gap: '15px', alignItems: 'center' }}>
                       {isFullAdmin && ['isAdmin', 'isTournamentAdmin', 'isCupAdmin'].map(flag => (
                         <label key={flag} style={{ fontSize: '0.7rem', opacity: isPinned && pinnedRoles.includes(flag) ? 0.5 : 1 }}>
                           <input
                             type="checkbox"
                             checked={Boolean(p[flag])}
                             disabled={isPinned && pinnedRoles.includes(flag)}
                             onChange={e => handleUpdateAdminRole(p.id, flag, e.target.checked)}
                           />
                           <br/>{{ isAdmin: 'Super', isTournamentAdmin: 'Tourny', isCupAdmin: 'Cup' }[flag]}
                         </label>
                       ))}
                       {isFullAdmin && (
                         <button
                           className="btn btn-sm"
                           style={isPinned
                             ? { background: 'rgba(239,68,68,0.15)', color: '#f87171', border: '1px solid rgba(239,68,68,0.4)' }
                             : { background: 'rgba(16,185,129,0.15)', color: 'var(--success)', border: '1px solid rgba(16,185,129,0.4)' }}
                           onClick={() => handleTogglePermanentAdmin(p.id)}
                         >
                           {isPinned ? 'Unpin' : 'Make Permanent'}
                         </button>
                       )}
                    </div>
                 </div>
                 )
               })}
            </div>
          </div>
        )}

        {/* TAB: HIGHLIGHTS */}
        {activeTab === 'highlights' && (
          <div className="card glass">
            <h3>Home Screen Highlights</h3>
            <div className="glass" style={{ padding: '24px', borderRadius: '16px', marginTop: '20px', marginBottom: '24px' }}>
              <h4 style={{ marginBottom: '16px', color: 'var(--accent-cyan)' }}>Add New Highlight</h4>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '16px' }}>
                <UserSearchSelect
                  users={allPlayers}
                  selectedId={highlightForm.player}
                  onSelect={id => setHighlightForm({...highlightForm, player: id})}
                  label="Select Player"
                  onQueryChange={searchUsers}
                />
                <div className="form-group">
                  <label>Highlight Title</label>
                  <input
                    className="glass"
                    placeholder="e.g. Insane 170 Checkout!"
                    value={highlightForm.title}
                    onChange={e => setHighlightForm({...highlightForm, title: e.target.value})}
                  />
                </div>
                <div className="form-group">
                  <label>Type</label>
                  <select
                    className="glass"
                    value={highlightForm.type}
                    onChange={e => setHighlightForm({...highlightForm, type: e.target.value})}
                  >
                    <option value="180">180</option>
                    <option value="High Checkout">High Checkout</option>
                    <option value="Match Winning Double">Match Winning Double</option>
                    <option value="Epic Comeback">Epic Round</option>
                  </select>
                </div>
                <div className="form-group">
                  <label>Video File (MP4)</label>
                  <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                    <input
                      type="file"
                      accept="video/mp4,video/*"
                      onChange={handleHighlightVideoUpload}
                      style={{ fontSize: '0.8rem' }}
                    />
                    {isUploadingHl && <span style={{ color: 'var(--accent-cyan)', fontWeight: 800 }}>{hlUploadProgress}%</span>}
                  </div>
                </div>
              </div>

              <button
                className="btn btn-primary btn-block"
                style={{ marginTop: '20px' }}
                onClick={handleAddHighlight}
                disabled={isProcessing || isUploadingHl || !highlightForm.videoUrl || !highlightForm.player}
              >
                {isProcessing ? 'Saving...' : 'Add Highlight to Home'}
              </button>
            </div>

            <h4 style={{ marginBottom: '16px' }}>Existing Highlights</h4>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '16px' }}>
              {highlights.map(h => (
                <div key={h.id} className="glass" style={{ padding: '0', borderRadius: '12px', overflow: 'hidden', border: '1px solid rgba(255,255,255,0.05)' }}>
                  <div style={{ position: 'relative', paddingTop: '56.25%', background: '#000' }}>
                    <video src={h.videoUrl} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} muted onMouseOver={e => e.target.play()} onMouseOut={e => e.target.pause()} />
                  </div>
                  <div style={{ padding: '12px' }}>
                    <div style={{ fontWeight: 800, fontSize: '0.9rem', color: 'white' }}>{h.title}</div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--accent-cyan)', marginBottom: '8px' }}>by {h.username} • {h.type}</div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>{new Date(h.createdAt).toLocaleDateString()}</span>
                      <button className="btn btn-danger btn-sm" onClick={() => handleDeleteHighlight(h.id)}>Delete</button>
                    </div>
                  </div>
                </div>
              ))}
              {highlights.length === 0 && <p style={{ color: 'var(--text-muted)', textAlign: 'center', gridColumn: '1 / -1', padding: '40px' }}>No highlights found.</p>}
            </div>
          </div>
        )}

        {/* TAB: PLAYOFFS */}
        {activeTab === 'playoffs' && (
          <div className="card glass">
            <h3>Playoff Match Creation</h3>
            <div className="glass" style={{ padding: '24px', borderRadius: '16px', marginTop: '20px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
                <UserSearchSelect users={allPlayers} selectedId={playoffForm.player1} onSelect={id => setPlayoffForm({...playoffForm, player1: id})} label="Player 1" onQueryChange={searchUsers} />
                <UserSearchSelect users={allPlayers} selectedId={playoffForm.player2} onSelect={id => setPlayoffForm({...playoffForm, player2: id})} label="Player 2" onQueryChange={searchUsers} />
              </div>
              <button className="btn btn-primary btn-block" style={{ marginTop: '20px' }} onClick={handleCreatePlayoff}>Create Playoff</button>
            </div>
          </div>
        )}

        {/* TAB: HIGHLIGHTS */}
        {activeTab === 'highlights' && (
          <div className="card glass">
            <h3>Home Screen Highlights</h3>
            <div className="glass" style={{ padding: '24px', borderRadius: '16px', marginTop: '20px', marginBottom: '24px' }}>
              <h4 style={{ marginBottom: '16px', color: 'var(--accent-cyan)' }}>Add New Highlight</h4>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '16px' }}>
                <UserSearchSelect
                  users={allPlayers}
                  selectedId={highlightForm.player}
                  onSelect={id => setHighlightForm({...highlightForm, player: id})}
                  label="Select Player"
                  onQueryChange={searchUsers}
                />
                <div className="form-group">
                  <label>Highlight Title</label>
                  <input
                    className="glass"
                    placeholder="e.g. Insane 170 Checkout!"
                    value={highlightForm.title}
                    onChange={e => setHighlightForm({...highlightForm, title: e.target.value})}
                  />
                </div>
                <div className="form-group">
                  <label>Type</label>
                  <select
                    className="glass"
                    value={highlightForm.type}
                    onChange={e => setHighlightForm({...highlightForm, type: e.target.value})}
                  >
                    <option value="180">180</option>
                    <option value="High Checkout">High Checkout</option>
                    <option value="Match Winning Double">Match Winning Double</option>
                    <option value="Epic Comeback">Epic Round</option>
                  </select>
                </div>
                <div className="form-group">
                  <label>Video File (MP4)</label>
                  <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                    <input
                      type="file"
                      accept="video/mp4,video/*"
                      onChange={handleHighlightVideoUpload}
                      style={{ fontSize: '0.8rem' }}
                    />
                    {isUploadingHl && <span style={{ color: 'var(--accent-cyan)', fontWeight: 800 }}>{hlUploadProgress}%</span>}
                  </div>
                </div>
              </div>

              <button
                className="btn btn-primary btn-block"
                style={{ marginTop: '20px' }}
                onClick={handleAddHighlight}
                disabled={isProcessing || isUploadingHl || !highlightForm.videoUrl || !highlightForm.player}
              >
                {isProcessing ? 'Saving...' : 'Add Highlight to Home'}
              </button>
            </div>

            <h4 style={{ marginBottom: '16px' }}>Existing Highlights</h4>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '16px' }}>
              {highlights.map(h => (
                <div key={h.id} className="glass" style={{ padding: '0', borderRadius: '12px', overflow: 'hidden', border: '1px solid rgba(255,255,255,0.05)' }}>
                  <div style={{ position: 'relative', paddingTop: '56.25%', background: '#000' }}>
                    <video src={h.videoUrl} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} muted onMouseOver={e => e.target.play()} onMouseOut={e => e.target.pause()} />
                  </div>
                  <div style={{ padding: '12px' }}>
                    <div style={{ fontWeight: 800, fontSize: '0.9rem', color: 'white' }}>{h.title}</div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--accent-cyan)', marginBottom: '8px' }}>by {h.username} • {h.type}</div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>{new Date(h.createdAt).toLocaleDateString()}</span>
                      <button className="btn btn-danger btn-sm" onClick={() => handleDeleteHighlight(h.id)}>Delete</button>
                    </div>
                  </div>
                </div>
              ))}
              {highlights.length === 0 && <p style={{ color: 'var(--text-muted)', textAlign: 'center', gridColumn: '1 / -1', padding: '40px' }}>No highlights found.</p>}
            </div>
          </div>
        )}

        {/* TAB: SEASONS */}
        {activeTab === 'seasons' && (
          <div className="card glass">
            <h3>Season Management & Standings Reset</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '15px', marginTop: '20px' }}>
               <div className="glass" style={{ padding: '15px', borderRadius: '12px' }}><strong>ACTIVE SEASON:</strong> {adminData?.currentSeason || 'Not Set'}</div>

               {/* Standings Soft Reset Card */}
               <div className="glass" style={{ padding: '20px', borderRadius: '12px', border: '1px solid var(--warning)' }}>
                 <h4 style={{ color: 'var(--warning)', margin: '0 0 8px' }}>🔄 Standings Table Soft Reset</h4>
                 <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', margin: '0 0 16px' }}>
                   Clears all match stats on the Singles League table (0 Played, 0 Wins, 0 Points) for a fresh season or reset.
                 </p>
                 <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                   <button className="btn btn-warning btn-sm" onClick={handleSoftResetStandings}>
                     🔄 Soft Reset Standings Table Now
                   </button>
                   {adminData?.leagueTableResetAt && (
                     <button className="btn btn-secondary btn-sm" onClick={handleClearTableReset}>
                       ↩️ Restore All Match History
                     </button>
                   )}
                 </div>
               </div>

               {getSeasons().map(s => (
                 <div key={s.id} className="glass" style={{ padding: '12px', borderRadius: '10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span>{s.name}</span>
                    <button className="btn btn-secondary btn-sm" onClick={async () => { await updateAdminData({ currentSeason: s.name }); triggerDataRefresh('all'); showToast(`Active season set to ${s.name}`, 'success'); }}>Set Active</button>
                 </div>
               ))}
            </div>
          </div>
        )}

        {/* TAB: DIVISIONS & CAPTAINS */}
        {activeTab === 'divisions' && (
          <div className="card glass">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
              <div>
                <h3>🏆 Divisions & Captains</h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginTop: '6px' }}>Set who captains each division (shown on the Standings banner) and the best-of format that is enforced on result submission.</p>
              </div>
            </div>

            <div className="glass" style={{ padding: '24px', borderRadius: '16px', marginTop: '20px', marginBottom: '24px' }}>
              <h4 style={{ margin: 0, marginBottom: '16px', color: 'var(--accent-cyan)' }}>🛡️ Division Captains</h4>
              {DIVISION_EDITOR_DIVISIONS.map(d => (
                <div key={d} style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '12px', flexWrap: 'wrap' }}>
                  <label style={{ width: '150px', fontWeight: 800, fontSize: '0.85rem' }}>{d}</label>
                  <input
                    className="glass"
                    placeholder="Captain name (e.g. Simon)"
                    value={captainValues[d] || ''}
                    onChange={e => setCaptainDraft({ ...captainValues, [d]: e.target.value })}
                    style={{ flex: 1, minWidth: '200px' }}
                  />
                  <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>→ shown on the Standings banner</span>
                </div>
              ))}
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button className="btn btn-primary" onClick={saveDivisionCaptains} disabled={savingDivisions}>
                  {savingDivisions ? 'Saving...' : 'Save Captains'}
                </button>
              </div>
            </div>

            <div className="glass" style={{ padding: '24px', borderRadius: '16px' }}>
              <h4 style={{ margin: 0, marginBottom: '16px', color: 'var(--accent-cyan)' }}>🎯 Division Formats (Best Of)</h4>
              {DIVISION_EDITOR_DIVISIONS.map(d => {
                const bestOf = Number(formatValues[d]?.bestOf || DIVISION_FORMATS[d]?.bestOf || 8)
                const preview = getDivisionFormatLabel(formatFromBestOf(bestOf), d)
                return (
                  <div key={d} style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '12px', flexWrap: 'wrap' }}>
                    <label style={{ width: '150px', fontWeight: 800, fontSize: '0.85rem' }}>{d}</label>
                    <select
                      className="glass"
                      value={bestOf}
                      onChange={e => setFormatDraft({ ...formatValues, [d]: { bestOf: Number(e.target.value) } })}
                      style={{ width: '160px' }}
                    >
                      <option value={8}>Best of 8</option>
                      <option value={10}>Best of 10</option>
                      <option value={12}>Best of 12</option>
                      <option value={15}>Best of 15</option>
                    </select>
                    <span style={{ fontSize: '0.72rem', color: 'var(--accent-cyan)', fontWeight: 600 }}>{preview}</span>
                  </div>
                )
              })}
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button className="btn btn-primary" onClick={saveDivisionFormats} disabled={savingDivisions}>
                  {savingDivisions ? 'Saving...' : 'Save Formats'}
                </button>
              </div>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.72rem', marginTop: '12px' }}>
                The format is enforced when results are submitted — scores must fit the Best-of and First-to rules for the division.
              </p>
            </div>
          </div>
        )}

        {/* TAB: HIGHLIGHTS */}
        {activeTab === 'highlights' && (
          <div className="card glass">
            <h3>Home Screen Highlights</h3>
            <div className="glass" style={{ padding: '24px', borderRadius: '16px', marginTop: '20px', marginBottom: '24px' }}>
              <h4 style={{ marginBottom: '16px', color: 'var(--accent-cyan)' }}>Add New Highlight</h4>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '16px' }}>
                <UserSearchSelect
                  users={allPlayers}
                  selectedId={highlightForm.player}
                  onSelect={id => setHighlightForm({...highlightForm, player: id})}
                  label="Select Player"
                  onQueryChange={searchUsers}
                />
                <div className="form-group">
                  <label>Highlight Title</label>
                  <input
                    className="glass"
                    placeholder="e.g. Insane 170 Checkout!"
                    value={highlightForm.title}
                    onChange={e => setHighlightForm({...highlightForm, title: e.target.value})}
                  />
                </div>
                <div className="form-group">
                  <label>Type</label>
                  <select
                    className="glass"
                    value={highlightForm.type}
                    onChange={e => setHighlightForm({...highlightForm, type: e.target.value})}
                  >
                    <option value="180">180</option>
                    <option value="High Checkout">High Checkout</option>
                    <option value="Match Winning Double">Match Winning Double</option>
                    <option value="Epic Comeback">Epic Round</option>
                  </select>
                </div>
                <div className="form-group">
                  <label>Video File (MP4)</label>
                  <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                    <input
                      type="file"
                      accept="video/mp4,video/*"
                      onChange={handleHighlightVideoUpload}
                      style={{ fontSize: '0.8rem' }}
                    />
                    {isUploadingHl && <span style={{ color: 'var(--accent-cyan)', fontWeight: 800 }}>{hlUploadProgress}%</span>}
                  </div>
                </div>
              </div>

              <button
                className="btn btn-primary btn-block"
                style={{ marginTop: '20px' }}
                onClick={handleAddHighlight}
                disabled={isProcessing || isUploadingHl || !highlightForm.videoUrl || !highlightForm.player}
              >
                {isProcessing ? 'Saving...' : 'Add Highlight to Home'}
              </button>
            </div>

            <h4 style={{ marginBottom: '16px' }}>Existing Highlights</h4>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '16px' }}>
              {highlights.map(h => (
                <div key={h.id} className="glass" style={{ padding: '0', borderRadius: '12px', overflow: 'hidden', border: '1px solid rgba(255,255,255,0.05)' }}>
                  <div style={{ position: 'relative', paddingTop: '56.25%', background: '#000' }}>
                    <video src={h.videoUrl} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} muted onMouseOver={e => e.target.play()} onMouseOut={e => e.target.pause()} />
                  </div>
                  <div style={{ padding: '12px' }}>
                    <div style={{ fontWeight: 800, fontSize: '0.9rem', color: 'white' }}>{h.title}</div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--accent-cyan)', marginBottom: '8px' }}>by {h.username} • {h.type}</div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>{new Date(h.createdAt).toLocaleDateString()}</span>
                      <button className="btn btn-danger btn-sm" onClick={() => handleDeleteHighlight(h.id)}>Delete</button>
                    </div>
                  </div>
                </div>
              ))}
              {highlights.length === 0 && <p style={{ color: 'var(--text-muted)', textAlign: 'center', gridColumn: '1 / -1', padding: '40px' }}>No highlights found.</p>}
            </div>
          </div>
        )}

        {/* TAB: CUPS */}
        {activeTab === 'cups' && (
          <Suspense fallback={<div style={{ padding: '40px', textAlign: 'center' }}><div className="spinner"></div></div>}>
            <CupManagement />
          </Suspense>
        )}

        {/* TAB: MEMBERS */}
        {activeTab === 'players' && (
          <div className="card glass">
            <h3>Global Membership</h3>

            {/* Bulk action bar */}
            <div className="glass" style={{ padding: '16px', borderRadius: '12px', margin: '16px 0', border: '1px solid rgba(56, 189, 248, 0.2)', display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--accent-cyan)' }}>
                {selectedMemberIds.length} selected
              </span>
              <select
                className="glass"
                value={bulkDivision}
                onChange={(e) => setBulkDivision(e.target.value)}
                style={{ fontSize: '0.8rem', padding: '6px 10px', minWidth: '120px' }}
              >
                <option value="">Division...</option>
                <option value="Premier">Premier</option>
                <option value="Elite">Elite</option>
                <option value="Emerald 1">Emerald 1</option>
                <option value="Emerald 2">Emerald 2</option>
                <option value="Diamond">Diamond</option>
                <option value="Platinum">Platinum</option>
                <option value="Unassigned">Unassigned</option>
              </select>
              <button
                className="btn btn-primary btn-sm"
                onClick={handleBulkAssignDivision}
                disabled={isProcessing || selectedMemberIds.length === 0 || !bulkDivision}
              >
                Assign Division
              </button>
              <select
                className="glass"
                value={bulkSeason}
                onChange={(e) => setBulkSeason(e.target.value)}
                style={{ fontSize: '0.8rem', padding: '6px 10px', minWidth: '120px' }}
              >
                <option value="">Season...</option>
                {getSeasons().map(s => (
                  <option key={s.id} value={s.name}>{s.name}</option>
                ))}
              </select>
              <button
                className="btn btn-success btn-sm"
                onClick={handleBulkGrantElitePass}
                disabled={isProcessing || selectedMemberIds.length === 0}
              >
                Grant Elite Pass
              </button>
              {selectedMemberIds.length > 0 && (
                <button
                  className="btn btn-secondary btn-sm"
                  onClick={() => setSelectedMemberIds([])}
                >
                  Clear
                </button>
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '20px' }}>
              <input
                className="glass"
                type="text"
                placeholder="Search by name or email..."
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                style={{ padding: '10px 14px', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.1)', fontSize: '0.85rem', width: '100%', boxSizing: 'border-box' }}
              />
              {allPlayers
                .filter(p => {
                  if (!memberSearch.trim()) return true
                  const q = memberSearch.toLowerCase()
                  return p.username?.toLowerCase().includes(q) || p.email?.toLowerCase().includes(q) || p.nickname?.toLowerCase().includes(q)
                })
                .sort((a, b) => String(a.username || '').localeCompare(String(b.username || ''))).map(p => {
                const isSelected = selectedMemberIds.includes(p.id)
                return (
                  <div
                    key={p.id}
                    className="player-card glass"
                    style={{
                      padding: '12px 16px',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      border: isSelected ? '2px solid var(--accent-cyan)' : '1px solid transparent',
                      cursor: 'pointer'
                    }}
                    onClick={() => {
                      setSelectedMemberIds(prev =>
                        prev.includes(p.id) ? prev.filter(id => id !== p.id) : [...prev, p.id]
                      )
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => {}}
                        style={{ width: '18px', height: '18px', accentColor: 'var(--accent-cyan)' }}
                      />
                      <div>
                        <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <span>{p.username}</span>
                          {p.phoneNumber && <span style={{ fontSize: '0.8rem', color: 'var(--accent-cyan)', fontWeight: 600 }}>📱 {p.phoneNumber}</span>}
                        </div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                          {p.email} • {p.division || 'Unassigned'}
                          {p.phoneNumber ? <span style={{ color: 'var(--accent-cyan)', marginLeft: '8px' }}>📱 {p.phoneNumber}</span> : <span style={{ color: 'var(--warning)', marginLeft: '8px' }}>⚠️ No phone</span>}
                          {p.isSubscribed && <span style={{ color: 'var(--success)', marginLeft: '8px' }}>✓ Elite Pass</span>}
                        </div>
                        {(Number(p.warningCount) > 0 || Number(p.strikeCount) > 0) && (
                          <div style={{ fontSize: '0.75rem', marginTop: '4px' }}>
                            {Number(p.warningCount) > 0 && <span style={{ color: 'var(--warning)', fontWeight: 700 }}>⚠️ {p.warningCount} warning(s)</span>}
                            {Number(p.warningCount) > 0 && Number(p.strikeCount) > 0 && <span style={{ margin: '0 4px', opacity: 0.4 }}>•</span>}
                            {Number(p.strikeCount) > 0 && <span style={{ color: 'var(--error)', fontWeight: 800 }}>🚨 {p.strikeCount} strike(s)</span>}
                          </div>
                        )}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '10px' }}>
                      <button className="btn btn-secondary btn-sm" onClick={(e) => { e.stopPropagation(); navigate(`/profile/${p.id}`) }}>View</button>
                      {isFullAdmin && !isUserBanned(p) && <button className="btn btn-sm" style={{ background: 'rgba(251,191,36,0.15)', border: '1px solid rgba(251,191,36,0.4)', color: '#fbbf24' }} onClick={(e) => { e.stopPropagation(); handleGiveWarning(p.id) }}>⚠️ Warning</button>}
                      {isFullAdmin && Number(p.warningCount) > 0 && <button className="btn btn-secondary btn-sm" onClick={(e) => { e.stopPropagation(); handleRemoveWarning(p.id) }} title="Remove 1 Warning">➖ Warn</button>}
                      {isFullAdmin && <button className="btn btn-danger btn-sm" onClick={(e) => { e.stopPropagation(); handleGiveWarning(p.id, true) }}>🚨 Strike</button>}
                      {isFullAdmin && <button className="btn btn-secondary btn-sm" onClick={(e) => { e.stopPropagation(); handleResetDiscipline(p.id) }}>Reset</button>}
                      {isFullAdmin && isUserBanned(p)
                        ? <button className="btn btn-success btn-sm" onClick={(e) => { e.stopPropagation(); handleToggleBan(p.id, true) }}>Unban</button>
                        : isFullAdmin && <button className="btn btn-danger btn-sm" onClick={(e) => { e.stopPropagation(); handlePickBan(p) }}>Ban</button>}
                      {isFullAdmin && <button className="btn btn-warning btn-sm" onClick={(e) => { e.stopPropagation(); if (confirm(`🏳️ Apply season forfeit penalty to ${p.username}? They get automatic relegation + a 1-month ban (rule effective 1st Oct).`)) handleForfeitSeason(p.id) }}>🏳️ Forfeit</button>}
                      {isFullAdmin && <button className="btn btn-primary btn-sm" onClick={(e) => { e.stopPropagation(); handleUpdateAdminRole(p.id, 'isTournamentAdmin', true); setActiveTab('admins'); }}>Promote</button>}
                      {isFullAdmin && <button className="btn btn-danger btn-sm" onClick={(e) => { e.stopPropagation(); handleDeleteUser(p.id) }}>🗑️</button>}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* TAB: HIGHLIGHTS */}
        {activeTab === 'highlights' && (
          <div className="card glass">
            <h3>Home Screen Highlights</h3>
            <div className="glass" style={{ padding: '24px', borderRadius: '16px', marginTop: '20px', marginBottom: '24px' }}>
              <h4 style={{ marginBottom: '16px', color: 'var(--accent-cyan)' }}>Add New Highlight</h4>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '16px' }}>
                <UserSearchSelect
                  users={allPlayers}
                  selectedId={highlightForm.player}
                  onSelect={id => setHighlightForm({...highlightForm, player: id})}
                  label="Select Player"
                  onQueryChange={searchUsers}
                />
                <div className="form-group">
                  <label>Highlight Title</label>
                  <input
                    className="glass"
                    placeholder="e.g. Insane 170 Checkout!"
                    value={highlightForm.title}
                    onChange={e => setHighlightForm({...highlightForm, title: e.target.value})}
                  />
                </div>
                <div className="form-group">
                  <label>Type</label>
                  <select
                    className="glass"
                    value={highlightForm.type}
                    onChange={e => setHighlightForm({...highlightForm, type: e.target.value})}
                  >
                    <option value="180">180</option>
                    <option value="High Checkout">High Checkout</option>
                    <option value="Match Winning Double">Match Winning Double</option>
                    <option value="Epic Comeback">Epic Round</option>
                  </select>
                </div>
                <div className="form-group">
                  <label>Video File (MP4)</label>
                  <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                    <input
                      type="file"
                      accept="video/mp4,video/*"
                      onChange={handleHighlightVideoUpload}
                      style={{ fontSize: '0.8rem' }}
                    />
                    {isUploadingHl && <span style={{ color: 'var(--accent-cyan)', fontWeight: 800 }}>{hlUploadProgress}%</span>}
                  </div>
                </div>
              </div>

              <button
                className="btn btn-primary btn-block"
                style={{ marginTop: '20px' }}
                onClick={handleAddHighlight}
                disabled={isProcessing || isUploadingHl || !highlightForm.videoUrl || !highlightForm.player}
              >
                {isProcessing ? 'Saving...' : 'Add Highlight to Home'}
              </button>
            </div>

            <h4 style={{ marginBottom: '16px' }}>Existing Highlights</h4>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '16px' }}>
              {highlights.map(h => (
                <div key={h.id} className="glass" style={{ padding: '0', borderRadius: '12px', overflow: 'hidden', border: '1px solid rgba(255,255,255,0.05)' }}>
                  <div style={{ position: 'relative', paddingTop: '56.25%', background: '#000' }}>
                    <video src={h.videoUrl} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} muted onMouseOver={e => e.target.play()} onMouseOut={e => e.target.pause()} />
                  </div>
                  <div style={{ padding: '12px' }}>
                    <div style={{ fontWeight: 800, fontSize: '0.9rem', color: 'white' }}>{h.title}</div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--accent-cyan)', marginBottom: '8px' }}>by {h.username} • {h.type}</div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>{new Date(h.createdAt).toLocaleDateString()}</span>
                      <button className="btn btn-danger btn-sm" onClick={() => handleDeleteHighlight(h.id)}>Delete</button>
                    </div>
                  </div>
                </div>
              ))}
              {highlights.length === 0 && <p style={{ color: 'var(--text-muted)', textAlign: 'center', gridColumn: '1 / -1', padding: '40px' }}>No highlights found.</p>}
            </div>
          </div>
        )}

        {/* TAB: HIGHLIGHTS */}
        {activeTab === 'highlights' && (
          <div className="card glass">
            <h3>Home Screen Highlights</h3>
            <div className="glass" style={{ padding: '24px', borderRadius: '16px', marginTop: '20px', marginBottom: '24px' }}>
              <h4 style={{ marginBottom: '16px', color: 'var(--accent-cyan)' }}>Add New Highlight</h4>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '16px' }}>
                <UserSearchSelect
                  users={allPlayers}
                  selectedId={highlightForm.player}
                  onSelect={id => setHighlightForm({...highlightForm, player: id})}
                  label="Select Player"
                  onQueryChange={searchUsers}
                />
                <div className="form-group">
                  <label>Highlight Title</label>
                  <input
                    className="glass"
                    placeholder="e.g. Insane 170 Checkout!"
                    value={highlightForm.title}
                    onChange={e => setHighlightForm({...highlightForm, title: e.target.value})}
                  />
                </div>
                <div className="form-group">
                  <label>Type</label>
                  <select
                    className="glass"
                    value={highlightForm.type}
                    onChange={e => setHighlightForm({...highlightForm, type: e.target.value})}
                  >
                    <option value="180">180</option>
                    <option value="High Checkout">High Checkout</option>
                    <option value="Match Winning Double">Match Winning Double</option>
                    <option value="Epic Comeback">Epic Round</option>
                  </select>
                </div>
                <div className="form-group">
                  <label>Video File (MP4)</label>
                  <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                    <input
                      type="file"
                      accept="video/mp4,video/*"
                      onChange={handleHighlightVideoUpload}
                      style={{ fontSize: '0.8rem' }}
                    />
                    {isUploadingHl && <span style={{ color: 'var(--accent-cyan)', fontWeight: 800 }}>{hlUploadProgress}%</span>}
                  </div>
                </div>
              </div>

              <button
                className="btn btn-primary btn-block"
                style={{ marginTop: '20px' }}
                onClick={handleAddHighlight}
                disabled={isProcessing || isUploadingHl || !highlightForm.videoUrl || !highlightForm.player}
              >
                {isProcessing ? 'Saving...' : 'Add Highlight to Home'}
              </button>
            </div>

            <h4 style={{ marginBottom: '16px' }}>Existing Highlights</h4>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '16px' }}>
              {highlights.map(h => (
                <div key={h.id} className="glass" style={{ padding: '0', borderRadius: '12px', overflow: 'hidden', border: '1px solid rgba(255,255,255,0.05)' }}>
                  <div style={{ position: 'relative', paddingTop: '56.25%', background: '#000' }}>
                    <video src={h.videoUrl} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} muted onMouseOver={e => e.target.play()} onMouseOut={e => e.target.pause()} />
                  </div>
                  <div style={{ padding: '12px' }}>
                    <div style={{ fontWeight: 800, fontSize: '0.9rem', color: 'white' }}>{h.title}</div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--accent-cyan)', marginBottom: '8px' }}>by {h.username} • {h.type}</div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>{new Date(h.createdAt).toLocaleDateString()}</span>
                      <button className="btn btn-danger btn-sm" onClick={() => handleDeleteHighlight(h.id)}>Delete</button>
                    </div>
                  </div>
                </div>
              ))}
              {highlights.length === 0 && <p style={{ color: 'var(--text-muted)', textAlign: 'center', gridColumn: '1 / -1', padding: '40px' }}>No highlights found.</p>}
            </div>
          </div>
        )}

        {/* TAB: TROPHIES */}
        {activeTab === 'trophies' && (
          <div className="card glass">
            <h3>Trophy Room</h3>
            <div className="glass" style={{ padding: '24px', borderRadius: '16px', marginTop: '20px' }}>
              <UserSearchSelect users={allPlayers} selectedId={trophyForm.player} onSelect={id => setTrophyForm({...trophyForm, player: id})} label="Player" onQueryChange={searchUsers} />
              <input className="glass" placeholder="Trophy Name" value={trophyForm.name} onChange={e => setTrophyForm({...trophyForm, name: e.target.value})} style={{ marginTop: '15px' }} />
              <div style={{ display: 'flex', gap: '6px', marginTop: '10px', flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setTrophyForm({...trophyForm, icon: '🥇', name: trophyForm.name || 'League Winner'})}>🥇 League Winner</button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setTrophyForm({...trophyForm, icon: '🏆', name: trophyForm.name || 'Cup Winner'})}>🏆 Cup Winner</button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setTrophyForm({...trophyForm, icon: '🎯', name: trophyForm.name || 'High Checkout Winner'})}>🎯 High Checkout</button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setTrophyForm({...trophyForm, icon: '⭐', name: trophyForm.name || 'Player of the Month'})}>⭐ Player of Month</button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '15px', marginTop: '15px' }}>
                <input className="glass" placeholder="Icon (emoji)" value={trophyForm.icon} onChange={e => setTrophyForm({...trophyForm, icon: e.target.value})} />
                <select className="glass" value={trophyForm.season} onChange={e => setTrophyForm({...trophyForm, season: e.target.value})}>
                  <option value="">Season...</option>
                  {getSeasons().map(s => <option key={s.id} value={s.name}>{s.name}</option>)}
                </select>
              </div>
              <button className="btn btn-primary btn-block" style={{ marginTop: '15px' }} onClick={handleAwardTrophy}>Award Trophy</button>
            </div>
          </div>
        )}

        {/* TAB: HIGHLIGHTS */}
        {activeTab === 'highlights' && (
          <div className="card glass">
            <h3>Home Screen Highlights</h3>
            <div className="glass" style={{ padding: '24px', borderRadius: '16px', marginTop: '20px', marginBottom: '24px' }}>
              <h4 style={{ marginBottom: '16px', color: 'var(--accent-cyan)' }}>Add New Highlight</h4>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '16px' }}>
                <UserSearchSelect
                  users={allPlayers}
                  selectedId={highlightForm.player}
                  onSelect={id => setHighlightForm({...highlightForm, player: id})}
                  label="Select Player"
                  onQueryChange={searchUsers}
                />
                <div className="form-group">
                  <label>Highlight Title</label>
                  <input
                    className="glass"
                    placeholder="e.g. Insane 170 Checkout!"
                    value={highlightForm.title}
                    onChange={e => setHighlightForm({...highlightForm, title: e.target.value})}
                  />
                </div>
                <div className="form-group">
                  <label>Type</label>
                  <select
                    className="glass"
                    value={highlightForm.type}
                    onChange={e => setHighlightForm({...highlightForm, type: e.target.value})}
                  >
                    <option value="180">180</option>
                    <option value="High Checkout">High Checkout</option>
                    <option value="Match Winning Double">Match Winning Double</option>
                    <option value="Epic Comeback">Epic Round</option>
                  </select>
                </div>
                <div className="form-group">
                  <label>Video File (MP4)</label>
                  <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                    <input
                      type="file"
                      accept="video/mp4,video/*"
                      onChange={handleHighlightVideoUpload}
                      style={{ fontSize: '0.8rem' }}
                    />
                    {isUploadingHl && <span style={{ color: 'var(--accent-cyan)', fontWeight: 800 }}>{hlUploadProgress}%</span>}
                  </div>
                </div>
              </div>

              <button
                className="btn btn-primary btn-block"
                style={{ marginTop: '20px' }}
                onClick={handleAddHighlight}
                disabled={isProcessing || isUploadingHl || !highlightForm.videoUrl || !highlightForm.player}
              >
                {isProcessing ? 'Saving...' : 'Add Highlight to Home'}
              </button>
            </div>

            <h4 style={{ marginBottom: '16px' }}>Existing Highlights</h4>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '16px' }}>
              {highlights.map(h => (
                <div key={h.id} className="glass" style={{ padding: '0', borderRadius: '12px', overflow: 'hidden', border: '1px solid rgba(255,255,255,0.05)' }}>
                  <div style={{ position: 'relative', paddingTop: '56.25%', background: '#000' }}>
                    <video src={h.videoUrl} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} muted onMouseOver={e => e.target.play()} onMouseOut={e => e.target.pause()} />
                  </div>
                  <div style={{ padding: '12px' }}>
                    <div style={{ fontWeight: 800, fontSize: '0.9rem', color: 'white' }}>{h.title}</div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--accent-cyan)', marginBottom: '8px' }}>by {h.username} • {h.type}</div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>{new Date(h.createdAt).toLocaleDateString()}</span>
                      <button className="btn btn-danger btn-sm" onClick={() => handleDeleteHighlight(h.id)}>Delete</button>
                    </div>
                  </div>
                </div>
              ))}
              {highlights.length === 0 && <p style={{ color: 'var(--text-muted)', textAlign: 'center', gridColumn: '1 / -1', padding: '40px' }}>No highlights found.</p>}
            </div>
          </div>
        )}

        {/* TAB: HALL OF FAME */}
        {activeTab === 'halloffame' && (
          <div className="card glass">
            <h3>Hall of Fame Management</h3>
            <div className="glass" style={{ padding: '24px', borderRadius: '16px', marginTop: '20px', marginBottom: '24px' }}>
              <UserSearchSelect users={allPlayers} selectedId={hallOfFameForm.player} onSelect={id => setHallOfFameForm({...hallOfFameForm, player: id})} label="Select Player" onQueryChange={searchUsers} />
              <input className="glass" placeholder="Hall of Fame Title (e.g. Season 1 Champion)" value={hallOfFameForm.name} onChange={e => setHallOfFameForm({...hallOfFameForm, name: e.target.value})} style={{ marginTop: '15px' }} />
              <div style={{ display: 'flex', gap: '6px', marginTop: '10px', flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setHallOfFameForm({...hallOfFameForm, icon: '🥇', name: hallOfFameForm.name || 'League Winner'})}>🥇 League Winner</button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setHallOfFameForm({...hallOfFameForm, icon: '🏆', name: hallOfFameForm.name || 'Cup Winner'})}>🏆 Cup Winner</button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setHallOfFameForm({...hallOfFameForm, icon: '🎯', name: hallOfFameForm.name || 'High Checkout Winner'})}>🎯 High Checkout</button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setHallOfFameForm({...hallOfFameForm, icon: '⭐', name: hallOfFameForm.name || 'Player of the Month'})}>⭐ Player of Month</button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '15px', marginTop: '15px' }}>
                <input className="glass" placeholder="Icon (emoji)" value={hallOfFameForm.icon} onChange={e => setHallOfFameForm({...hallOfFameForm, icon: e.target.value})} />
                <select className="glass" value={hallOfFameForm.season} onChange={e => setHallOfFameForm({...hallOfFameForm, season: e.target.value})}>
                  <option value="">Season...</option>
                  {getSeasons().map(s => <option key={s.id} value={s.name}>{s.name}</option>)}
                </select>
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '15px', fontSize: '0.9rem' }}>
                <input type="checkbox" checked={hallOfFameForm.visible} onChange={e => setHallOfFameForm({...hallOfFameForm, visible: e.target.checked})} />
                Visible on Home Screen
              </label>
              <div style={{ marginTop: '15px' }}>
                <label style={{ display: 'block', marginBottom: '8px', fontSize: '0.8rem', color: 'var(--text-muted)' }}>Player Image (optional)</label>
                <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
                  <input type="file" accept="image/*" onChange={handleHallOfFameImage} className="glass" style={{ padding: '10px', flex: 1 }} />
                  {hallOfFameForm.image && (
                    <img src={hallOfFameForm.image} alt="Preview" style={{ width: '48px', height: '48px', borderRadius: '10px', objectFit: 'cover', border: '1px solid rgba(251,191,36,0.4)' }} />
                  )}
                </div>
              </div>
              <button className="btn btn-primary btn-block" style={{ marginTop: '15px' }} onClick={handleAddHallOfFame}>Add to Hall of Fame</button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {hallOfFame.sort((a, b) => new Date(b.awardedAt) - new Date(a.awardedAt)).map(entry => (
                <div key={entry.id} className="glass" style={{ padding: '16px', borderRadius: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '15px' }}>
                    {entry.imageUrl ? (
                      <img src={entry.imageUrl} alt="" style={{ width: '48px', height: '48px', borderRadius: '10px', objectFit: 'cover' }} />
                    ) : (
                      <div style={{ fontSize: '2rem' }}>{entry.icon || '🏆'}</div>
                    )}
                    <div>
                      <div style={{ fontWeight: 800 }}>{entry.username}</div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--accent-cyan)' }}>{entry.name}</div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{entry.season}</div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                    <button
                      className={`btn btn-sm ${entry.visible ? 'btn-success' : 'btn-secondary'}`}
                      onClick={() => handleToggleHallOfFameVisibility(entry.id, entry.visible)}
                    >
                      {entry.visible ? 'Visible' : 'Hidden'}
                    </button>
                    <button className="btn btn-danger btn-sm" onClick={() => handleRemoveHallOfFame(entry.id)}>🗑️</button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB: HOME TOURNAMENTS */}
        {activeTab === 'hometournaments' && (
          <div className="card glass">
            <h3>Home Screen Tournaments</h3>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginTop: '8px' }}>These appear on the Home page beneath the Season Timer with a link to the tournament website.</p>
            <div className="glass" style={{ padding: '24px', borderRadius: '16px', marginTop: '20px', marginBottom: '24px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                <h4 style={{ margin: 0, color: 'var(--accent-cyan)' }}>{editingTournamentId ? 'Edit Tournament' : 'Add New Tournament'}</h4>
                {editingTournamentId && (
                  <button className="btn btn-sm btn-secondary" onClick={() => { setEditingTournamentId(null); setHomeTournamentForm({ title: '', date: '', linkUrl: '', password: '', visible: true }) }}>Cancel Edit</button>
                )}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '16px' }}>
                <input className="glass" placeholder="Tournament title (e.g. World Darts Championship)" value={homeTournamentForm.title} onChange={e => setHomeTournamentForm({...homeTournamentForm, title: e.target.value})} />
                <input type="date" className="glass" value={homeTournamentForm.date} onChange={e => setHomeTournamentForm({...homeTournamentForm, date: e.target.value})} />
                <input className="glass" placeholder="Website link (https://...)" value={homeTournamentForm.linkUrl} onChange={e => setHomeTournamentForm({...homeTournamentForm, linkUrl: e.target.value})} />
                <input className="glass" placeholder="Entry password (optional - shown on Home)" value={homeTournamentForm.password} onChange={e => setHomeTournamentForm({...homeTournamentForm, password: e.target.value})} />
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '15px', fontSize: '0.9rem' }}>
                <input type="checkbox" checked={homeTournamentForm.visible} onChange={e => setHomeTournamentForm({...homeTournamentForm, visible: e.target.checked})} />
                Visible on Home Screen
              </label>
              <button className="btn btn-primary btn-block" style={{ marginTop: '15px' }} onClick={handleSaveHomeTournament}>{editingTournamentId ? 'Save Changes' : 'Add Tournament'}</button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {homeTournaments.length === 0 && <p style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '30px' }}>No tournaments added yet.</p>}
              {homeTournaments.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)).map(entry => (
                <div key={entry.id} className="glass" style={{ padding: '16px', borderRadius: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 800 }}>{entry.title}</div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{entry.date ? `📅 ${new Date(entry.date).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}` : 'No date set'}</div>
                    {entry.linkUrl && <a href={entry.linkUrl} target="_blank" rel="noopener noreferrer" style={{ fontSize: '0.75rem', color: 'var(--accent-cyan)' }}>{entry.linkUrl}</a>}
                    {entry.password && <div style={{ fontSize: '0.75rem', color: '#fbbf24', fontWeight: 700, marginTop: '4px' }}>🔑 {entry.password}</div>}
                  </div>
                  <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                    <span className="btn btn-sm btn-secondary" style={{ cursor: 'default' }}>{entry.visible ? 'Visible' : 'Hidden'}</span>
                    <button className="btn btn-sm btn-secondary" onClick={() => handleEditHomeTournament(entry)}>✏️</button>
                    <button className="btn btn-danger btn-sm" onClick={() => handleRemoveHomeTournament(entry)}>🗑️</button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB: SUGGESTIONS */}
        {activeTab === 'suggestions' && (
          <div className="card glass">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
              <div>
                <h3>💡 Suggestion Box</h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginTop: '6px' }}>Player ideas submitted from the Suggestion Box page. Update their status so players can see the outcome.</p>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '20px' }}>
              {suggestions.length === 0 && <p style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '30px' }}>No suggestions yet.</p>}
              {suggestions
                .sort((a, b) => (Number(b.votes) || 0) - (Number(a.votes) || 0))
                .map(s => {
                  const openCount = (s.voters || []).length || Number(s.votes) || 0
                  return (
                    <div key={s.id} className="glass" style={{ padding: '16px', borderRadius: '12px', border: String(s.status || 'open') === 'open' ? '1px solid var(--accent-cyan)' : '1px solid var(--border)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', flexWrap: 'wrap' }}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                            <span style={{ fontWeight: 800 }}>{s.title}</span>
                            <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', background: 'rgba(255,255,255,0.06)', padding: '3px 8px', borderRadius: '8px' }}>{s.category}</span>
                            <span style={{ fontSize: '0.7rem', fontWeight: 800 }}>👍 {openCount}</span>
                          </div>
                          <div style={{ color: 'var(--text-muted)', fontSize: '0.9rem', marginTop: '6px', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{s.message}</div>
                          <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '8px' }}>from {s.username} • {s.createdAt ? new Date(s.createdAt).toLocaleString() : ''}</div>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', alignItems: 'flex-end' }}>
                          <select
                            className="glass"
                            style={{ padding: '8px 10px' }}
                            value={String(s.status || 'open')}
                            onChange={e => handleSetSuggestionStatus(s.id, e.target.value)}
                          >
                            <option value="open">Open</option>
                            <option value="in progress">In Progress</option>
                            <option value="planned">Planned</option>
                            <option value="added">Added</option>
                            <option value="declined">Declined</option>
                          </select>
                          <button className="btn btn-danger btn-sm" onClick={() => handleDeleteSuggestion(s)}>🗑️ Delete</button>
                        </div>
                      </div>
                    </div>
                  )
                })}
            </div>
          </div>
        )}

        {/* TAB: HIGHLIGHTS */}
        {activeTab === 'highlights' && (
          <div className="card glass">
            <h3>Home Screen Highlights</h3>
            <div className="glass" style={{ padding: '24px', borderRadius: '16px', marginTop: '20px', marginBottom: '24px' }}>
              <h4 style={{ marginBottom: '16px', color: 'var(--accent-cyan)' }}>Add New Highlight</h4>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '16px' }}>
                <UserSearchSelect
                  users={allPlayers}
                  selectedId={highlightForm.player}
                  onSelect={id => setHighlightForm({...highlightForm, player: id})}
                  label="Select Player"
                  onQueryChange={searchUsers}
                />
                <div className="form-group">
                  <label>Highlight Title</label>
                  <input
                    className="glass"
                    placeholder="e.g. Insane 170 Checkout!"
                    value={highlightForm.title}
                    onChange={e => setHighlightForm({...highlightForm, title: e.target.value})}
                  />
                </div>
                <div className="form-group">
                  <label>Type</label>
                  <select
                    className="glass"
                    value={highlightForm.type}
                    onChange={e => setHighlightForm({...highlightForm, type: e.target.value})}
                  >
                    <option value="180">180</option>
                    <option value="High Checkout">High Checkout</option>
                    <option value="Match Winning Double">Match Winning Double</option>
                    <option value="Epic Comeback">Epic Round</option>
                  </select>
                </div>
                <div className="form-group">
                  <label>Video File (MP4)</label>
                  <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                    <input
                      type="file"
                      accept="video/mp4,video/*"
                      onChange={handleHighlightVideoUpload}
                      style={{ fontSize: '0.8rem' }}
                    />
                    {isUploadingHl && <span style={{ color: 'var(--accent-cyan)', fontWeight: 800 }}>{hlUploadProgress}%</span>}
                  </div>
                </div>
              </div>

              <button
                className="btn btn-primary btn-block"
                style={{ marginTop: '20px' }}
                onClick={handleAddHighlight}
                disabled={isProcessing || isUploadingHl || !highlightForm.videoUrl || !highlightForm.player}
              >
                {isProcessing ? 'Saving...' : 'Add Highlight to Home'}
              </button>
            </div>

            <h4 style={{ marginBottom: '16px' }}>Existing Highlights</h4>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '16px' }}>
              {highlights.map(h => (
                <div key={h.id} className="glass" style={{ padding: '0', borderRadius: '12px', overflow: 'hidden', border: '1px solid rgba(255,255,255,0.05)' }}>
                  <div style={{ position: 'relative', paddingTop: '56.25%', background: '#000' }}>
                    <video src={h.videoUrl} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} muted onMouseOver={e => e.target.play()} onMouseOut={e => e.target.pause()} />
                  </div>
                  <div style={{ padding: '12px' }}>
                    <div style={{ fontWeight: 800, fontSize: '0.9rem', color: 'white' }}>{h.title}</div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--accent-cyan)', marginBottom: '8px' }}>by {h.username} • {h.type}</div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>{new Date(h.createdAt).toLocaleDateString()}</span>
                      <button className="btn btn-danger btn-sm" onClick={() => handleDeleteHighlight(h.id)}>Delete</button>
                    </div>
                  </div>
                </div>
              ))}
              {highlights.length === 0 && <p style={{ color: 'var(--text-muted)', textAlign: 'center', gridColumn: '1 / -1', padding: '40px' }}>No highlights found.</p>}
            </div>
          </div>
        )}

        {/* TAB: LEAGUE NEWS */}
        {activeTab === 'news' && (
          <div className="card glass">
            <h3>League News & Announcements</h3>

            <div className="glass" style={{ padding: '24px', borderRadius: '16px', marginTop: '20px', marginBottom: '24px' }}>
              <h4 style={{ marginBottom: '16px', color: 'var(--accent-cyan)' }}>Post New Announcement</h4>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div className="form-group">
                  <label>Title</label>
                  <input
                    className="glass"
                    placeholder="Announcement Title"
                    value={newsForm.title}
                    onChange={e => setNewsForm({...newsForm, title: e.target.value})}
                  />
                </div>
                <div className="form-group">
                  <label>Message (supports line breaks)</label>
                  <textarea
                    className="glass"
                    placeholder="Enter announcement details..."
                    style={{ minHeight: '120px', padding: '12px' }}
                    value={newsForm.message}
                    onChange={e => setNewsForm({...newsForm, message: e.target.value})}
                  />
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={newsForm.pinned}
                    onChange={e => setNewsForm({...newsForm, pinned: e.target.checked})}
                  />
                  Pin to top of feed
                </label>

                <button
                  className="btn btn-primary btn-block"
                  onClick={handleCreateNews}
                  disabled={isProcessing || !newsForm.title || !newsForm.message}
                >
                  {isProcessing ? 'Posting...' : 'Post Announcement'}
                </button>
              </div>
            </div>

            <h4 style={{ marginBottom: '16px' }}>Manage Recent News</h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {getNews().map(n => (
                <div key={n.id} className="glass" style={{ padding: '16px', borderRadius: '12px', border: n.pinned ? '1px solid var(--accent-cyan)' : '1px solid rgba(255,255,255,0.05)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <div>
                      <div style={{ fontWeight: 800, fontSize: '1rem' }}>
                        {n.pinned && <span style={{ color: 'var(--accent-cyan)', marginRight: '8px' }}>📌</span>}
                        {n.title}
                      </div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                        by {n.authorName} • {new Date(n.createdAt).toLocaleString()}
                      </div>
                      <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginTop: '8px', whiteSpace: 'pre-wrap' }}>
                        {n.message.length > 200 ? n.message.substring(0, 200) + '...' : n.message}
                      </p>
                    </div>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button className="btn btn-secondary btn-sm" onClick={() => togglePinNews(n.id, n.pinned)}>
                        {n.pinned ? 'Unpin' : 'Pin'}
                      </button>
                      <button className="btn btn-danger btn-sm" onClick={() => { if(confirm('Delete news item?')) deleteNews(n.id) }}>
                        Delete
                      </button>
                    </div>
                  </div>
                </div>
              ))}
              {getNews().length === 0 && (
                <p style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '40px' }}>No news items found.</p>
              )}
            </div>
          </div>
        )}

        {/* TAB: SURVEYS */}
        {activeTab === 'surveys' && (
          <div className="card glass">
            <h3>Surveys</h3>
            <div className="card glass" style={{ marginTop: '20px' }}>
              <input value={surveyForm.title} onChange={e => setSurveyForm({...surveyForm, title: e.target.value})} placeholder="Survey Title" />
              <button className="btn btn-primary btn-block" style={{ marginTop: '15px' }} onClick={handleCreateSurvey}>Publish Survey</button>
            </div>
          </div>
        )}

        {/* TAB: HIGHLIGHTS */}
        {activeTab === 'highlights' && (
          <div className="card glass">
            <h3>Home Screen Highlights</h3>
            <div className="glass" style={{ padding: '24px', borderRadius: '16px', marginTop: '20px', marginBottom: '24px' }}>
              <h4 style={{ marginBottom: '16px', color: 'var(--accent-cyan)' }}>Add New Highlight</h4>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '16px' }}>
                <UserSearchSelect
                  users={allPlayers}
                  selectedId={highlightForm.player}
                  onSelect={id => setHighlightForm({...highlightForm, player: id})}
                  label="Select Player"
                  onQueryChange={searchUsers}
                />
                <div className="form-group">
                  <label>Highlight Title</label>
                  <input
                    className="glass"
                    placeholder="e.g. Insane 170 Checkout!"
                    value={highlightForm.title}
                    onChange={e => setHighlightForm({...highlightForm, title: e.target.value})}
                  />
                </div>
                <div className="form-group">
                  <label>Type</label>
                  <select
                    className="glass"
                    value={highlightForm.type}
                    onChange={e => setHighlightForm({...highlightForm, type: e.target.value})}
                  >
                    <option value="180">180</option>
                    <option value="High Checkout">High Checkout</option>
                    <option value="Match Winning Double">Match Winning Double</option>
                    <option value="Epic Comeback">Epic Round</option>
                  </select>
                </div>
                <div className="form-group">
                  <label>Video File (MP4)</label>
                  <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                    <input
                      type="file"
                      accept="video/mp4,video/*"
                      onChange={handleHighlightVideoUpload}
                      style={{ fontSize: '0.8rem' }}
                    />
                    {isUploadingHl && <span style={{ color: 'var(--accent-cyan)', fontWeight: 800 }}>{hlUploadProgress}%</span>}
                  </div>
                </div>
              </div>

              <button
                className="btn btn-primary btn-block"
                style={{ marginTop: '20px' }}
                onClick={handleAddHighlight}
                disabled={isProcessing || isUploadingHl || !highlightForm.videoUrl || !highlightForm.player}
              >
                {isProcessing ? 'Saving...' : 'Add Highlight to Home'}
              </button>
            </div>

            <h4 style={{ marginBottom: '16px' }}>Existing Highlights</h4>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '16px' }}>
              {highlights.map(h => (
                <div key={h.id} className="glass" style={{ padding: '0', borderRadius: '12px', overflow: 'hidden', border: '1px solid rgba(255,255,255,0.05)' }}>
                  <div style={{ position: 'relative', paddingTop: '56.25%', background: '#000' }}>
                    <video src={h.videoUrl} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} muted onMouseOver={e => e.target.play()} onMouseOut={e => e.target.pause()} />
                  </div>
                  <div style={{ padding: '12px' }}>
                    <div style={{ fontWeight: 800, fontSize: '0.9rem', color: 'white' }}>{h.title}</div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--accent-cyan)', marginBottom: '8px' }}>by {h.username} • {h.type}</div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>{new Date(h.createdAt).toLocaleDateString()}</span>
                      <button className="btn btn-danger btn-sm" onClick={() => handleDeleteHighlight(h.id)}>Delete</button>
                    </div>
                  </div>
                </div>
              ))}
              {highlights.length === 0 && <p style={{ color: 'var(--text-muted)', textAlign: 'center', gridColumn: '1 / -1', padding: '40px' }}>No highlights found.</p>}
            </div>
          </div>
        )}

        {/* TAB: MAINTENANCE */}
        {activeTab === 'maintenance' && (
          <div className="card glass" style={{ padding: '32px' }}>
            <h3>System Maintenance</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '24px', marginTop: '20px' }}>
              <div className="glass" style={{ padding: '24px' }}>
                <h4>Recovery Tools</h4>
                <button className="btn btn-success btn-sm btn-block" onClick={handleHealUserDivisions}>Heal Divisions</button>
                <button className="btn btn-secondary btn-sm btn-block" onClick={handleBulkSyncAnalytics} style={{ marginTop: '10px' }}>Analytics Sync</button>
              </div>
              <div className="glass" style={{ padding: '24px' }}>
                <h4>Permanent Admins</h4>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: '12px' }}>
                  Pins every current staff member's roles so they are restored automatically if ever cleared. Pinned roles cannot be unticked until unpinned.
                </p>
                <button
                  className="btn btn-success btn-sm btn-block"
                  onClick={handlePinAllCurrentAdmins}
                  disabled={isPinningAdmins}
                >
                  {isPinningAdmins ? 'Pinning...' : `Pin ${allPlayers.filter(p => !p.isGuest && (p.isAdmin || p.isTournamentAdmin || p.isCupAdmin || ADMIN_EMAILS.includes(String(p?.email || '').toLowerCase()))).length} Current Admins`}
                </button>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.75rem', marginTop: '10px' }}>
                  Currently pinned: {allPlayers.filter(p => getPermanentRoles(p).length > 0).length}
                </p>
              </div>
              <div className="glass" style={{ padding: '24px' }}>
                <h4>Approval Count Correction</h4>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: '12px' }}>
                  Override an admin's total approvals on the dashboard chart. Use this to backfill a correct baseline.
                </p>
                <div style={{ marginBottom: '12px' }}>
                  <label style={{ fontSize: '0.8rem', opacity: 0.7 }}>Admin</label>
                  <UserSearchSelect
                    users={allPlayers.filter(u => u?.isAdmin || u?.isTournamentAdmin || u?.isCupAdmin || ADMIN_EMAILS.includes(String(u?.email || '').toLowerCase()))}
                    selectedId={approvalCountForm.player}
                    onSelect={id => setApprovalCountForm({ ...approvalCountForm, player: id })}
                    onQueryChange={searchUsers}
                  />
                </div>
                <div style={{ marginBottom: '12px' }}>
                  <label style={{ fontSize: '0.8rem', opacity: 0.7 }}>Total approvals</label>
                  <input
                    type="number"
                    min="0"
                    className="glass"
                    style={{ width: '100%', marginTop: '6px' }}
                    value={approvalCountForm.total}
                    onChange={e => setApprovalCountForm({ ...approvalCountForm, total: e.target.value })}
                    placeholder="0"
                  />
                </div>
                <button
                  className="btn btn-secondary btn-sm btn-block"
                  onClick={handleSetApprovalCount}
                  disabled={isSettingApprovals || !approvalCountForm.player || approvalCountForm.total === ''}
                >
                  {isSettingApprovals ? 'Saving...' : 'Set Count'}
                </button>
              </div>
              <div className="glass" style={{ padding: '24px', background: adminData?.isMaintenanceMode ? 'rgba(239, 68, 68, 0.1)' : 'rgba(16, 185, 129, 0.05)' }}>
                <h4>Maintenance Mode</h4>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: '12px' }}>
                  {adminData?.isMaintenanceMode ? '⚠️ The site is currently locked for non-admin players.' : 'All players can access the site.'}
                </p>
                <div style={{ marginBottom: '12px' }}>
                  <label style={{ fontSize: '0.8rem', opacity: 0.7 }}>Message shown to players</label>
                  <input
                    className="glass"
                    placeholder="e.g. We are updating the site. Back soon!"
                    value={adminData?.maintenanceMessage || ''}
                    onChange={e => updateAdminData({ maintenanceMessage: e.target.value })}
                    style={{ width: '100%', marginTop: '6px' }}
                  />
                </div>
                <button className="btn btn-block" style={{ background: adminData?.isMaintenanceMode ? 'var(--success)' : 'var(--error)', color: 'white' }} onClick={() => updateAdminData({ isMaintenanceMode: !adminData?.isMaintenanceMode })}>
                  {adminData?.isMaintenanceMode ? '✅ Disable Maintenance Mode' : '🔴 Enable Maintenance Mode'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TAB: HIGHLIGHTS */}
        {activeTab === 'highlights' && (
          <div className="card glass">
            <h3>Home Screen Highlights</h3>
            <div className="glass" style={{ padding: '24px', borderRadius: '16px', marginTop: '20px', marginBottom: '24px' }}>
              <h4 style={{ marginBottom: '16px', color: 'var(--accent-cyan)' }}>Add New Highlight</h4>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '16px' }}>
                <UserSearchSelect
                  users={allPlayers}
                  selectedId={highlightForm.player}
                  onSelect={id => setHighlightForm({...highlightForm, player: id})}
                  label="Select Player"
                  onQueryChange={searchUsers}
                />
                <div className="form-group">
                  <label>Highlight Title</label>
                  <input
                    className="glass"
                    placeholder="e.g. Insane 170 Checkout!"
                    value={highlightForm.title}
                    onChange={e => setHighlightForm({...highlightForm, title: e.target.value})}
                  />
                </div>
                <div className="form-group">
                  <label>Type</label>
                  <select
                    className="glass"
                    value={highlightForm.type}
                    onChange={e => setHighlightForm({...highlightForm, type: e.target.value})}
                  >
                    <option value="180">180</option>
                    <option value="High Checkout">High Checkout</option>
                    <option value="Match Winning Double">Match Winning Double</option>
                    <option value="Epic Comeback">Epic Round</option>
                  </select>
                </div>
                <div className="form-group">
                  <label>Video File (MP4)</label>
                  <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                    <input
                      type="file"
                      accept="video/mp4,video/*"
                      onChange={handleHighlightVideoUpload}
                      style={{ fontSize: '0.8rem' }}
                    />
                    {isUploadingHl && <span style={{ color: 'var(--accent-cyan)', fontWeight: 800 }}>{hlUploadProgress}%</span>}
                  </div>
                </div>
              </div>

              <button
                className="btn btn-primary btn-block"
                style={{ marginTop: '20px' }}
                onClick={handleAddHighlight}
                disabled={isProcessing || isUploadingHl || !highlightForm.videoUrl || !highlightForm.player}
              >
                {isProcessing ? 'Saving...' : 'Add Highlight to Home'}
              </button>
            </div>

            <h4 style={{ marginBottom: '16px' }}>Existing Highlights</h4>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '16px' }}>
              {highlights.map(h => (
                <div key={h.id} className="glass" style={{ padding: '0', borderRadius: '12px', overflow: 'hidden', border: '1px solid rgba(255,255,255,0.05)' }}>
                  <div style={{ position: 'relative', paddingTop: '56.25%', background: '#000' }}>
                    <video src={h.videoUrl} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} muted onMouseOver={e => e.target.play()} onMouseOut={e => e.target.pause()} />
                  </div>
                  <div style={{ padding: '12px' }}>
                    <div style={{ fontWeight: 800, fontSize: '0.9rem', color: 'white' }}>{h.title}</div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--accent-cyan)', marginBottom: '8px' }}>by {h.username} • {h.type}</div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>{new Date(h.createdAt).toLocaleDateString()}</span>
                      <button className="btn btn-danger btn-sm" onClick={() => handleDeleteHighlight(h.id)}>Delete</button>
                    </div>
                  </div>
                </div>
              ))}
              {highlights.length === 0 && <p style={{ color: 'var(--text-muted)', textAlign: 'center', gridColumn: '1 / -1', padding: '40px' }}>No highlights found.</p>}
            </div>
          </div>
        )}

        {/* TAB: AUDIT LOGS */}
        {activeTab === 'audit' && (
          <div className="card glass animate-fade-in">
            <h3 className="card-title">System Audit Log</h3>
            <div className="glass" style={{ maxHeight: '600px', overflowY: 'auto', borderRadius: '12px' }}>
               {loadingLogs ? <div style={{ padding: '40px' }}><div className="spinner"></div></div> : auditLogs.map(log => (
                 <div key={log.id} style={{ padding: '16px', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ fontWeight: 800 }}>{log.action}</span><span>{new Date(log.timestamp).toLocaleString()}</span></div>
                    <div>{log.details}</div>
                 </div>
               ))}
            </div>
          </div>
        )}

        {/* TAB: HIGHLIGHTS */}
        {activeTab === 'highlights' && (
          <div className="card glass">
            <h3>Home Screen Highlights</h3>
            <div className="glass" style={{ padding: '24px', borderRadius: '16px', marginTop: '20px', marginBottom: '24px' }}>
              <h4 style={{ marginBottom: '16px', color: 'var(--accent-cyan)' }}>Add New Highlight</h4>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '16px' }}>
                <UserSearchSelect
                  users={allPlayers}
                  selectedId={highlightForm.player}
                  onSelect={id => setHighlightForm({...highlightForm, player: id})}
                  label="Select Player"
                  onQueryChange={searchUsers}
                />
                <div className="form-group">
                  <label>Highlight Title</label>
                  <input
                    className="glass"
                    placeholder="e.g. Insane 170 Checkout!"
                    value={highlightForm.title}
                    onChange={e => setHighlightForm({...highlightForm, title: e.target.value})}
                  />
                </div>
                <div className="form-group">
                  <label>Type</label>
                  <select
                    className="glass"
                    value={highlightForm.type}
                    onChange={e => setHighlightForm({...highlightForm, type: e.target.value})}
                  >
                    <option value="180">180</option>
                    <option value="High Checkout">High Checkout</option>
                    <option value="Match Winning Double">Match Winning Double</option>
                    <option value="Epic Comeback">Epic Round</option>
                  </select>
                </div>
                <div className="form-group">
                  <label>Video File (MP4)</label>
                  <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                    <input
                      type="file"
                      accept="video/mp4,video/*"
                      onChange={handleHighlightVideoUpload}
                      style={{ fontSize: '0.8rem' }}
                    />
                    {isUploadingHl && <span style={{ color: 'var(--accent-cyan)', fontWeight: 800 }}>{hlUploadProgress}%</span>}
                  </div>
                </div>
              </div>

              <button
                className="btn btn-primary btn-block"
                style={{ marginTop: '20px' }}
                onClick={handleAddHighlight}
                disabled={isProcessing || isUploadingHl || !highlightForm.videoUrl || !highlightForm.player}
              >
                {isProcessing ? 'Saving...' : 'Add Highlight to Home'}
              </button>
            </div>

            <h4 style={{ marginBottom: '16px' }}>Existing Highlights</h4>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '16px' }}>
              {highlights.map(h => (
                <div key={h.id} className="glass" style={{ padding: '0', borderRadius: '12px', overflow: 'hidden', border: '1px solid rgba(255,255,255,0.05)' }}>
                  <div style={{ position: 'relative', paddingTop: '56.25%', background: '#000' }}>
                    <video src={h.videoUrl} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} muted onMouseOver={e => e.target.play()} onMouseOut={e => e.target.pause()} />
                  </div>
                  <div style={{ padding: '12px' }}>
                    <div style={{ fontWeight: 800, fontSize: '0.9rem', color: 'white' }}>{h.title}</div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--accent-cyan)', marginBottom: '8px' }}>by {h.username} • {h.type}</div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>{new Date(h.createdAt).toLocaleDateString()}</span>
                      <button className="btn btn-danger btn-sm" onClick={() => handleDeleteHighlight(h.id)}>Delete</button>
                    </div>
                  </div>
                </div>
              ))}
              {highlights.length === 0 && <p style={{ color: 'var(--text-muted)', textAlign: 'center', gridColumn: '1 / -1', padding: '40px' }}>No highlights found.</p>}
            </div>
          </div>
        )}

      </div>

      {previewImage && (
        <div
          className="modal-overlay animate-fade-in"
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0,0,0,0.9)',
            zIndex: 99999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
            cursor: 'pointer'
          }}
          onClick={() => setPreviewImage(null)}
        >
          <img
            src={previewImage}
            alt="Preview"
            style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', borderRadius: '8px', boxShadow: '0 0 40px rgba(0,0,0,0.5)' }}
          />
          <button
            style={{
              position: 'absolute',
              top: '20px',
              right: '20px',
              background: 'white',
              color: 'black',
              border: 'none',
              borderRadius: '50%',
              width: '40px',
              height: '40px',
              fontSize: '24px',
              fontWeight: 'bold',
              cursor: 'pointer'
            }}
            onClick={() => setPreviewImage(null)}
          >×</button>
        </div>
      )}
    </div>
  )
}
