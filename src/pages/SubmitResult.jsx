import { useEffect, useRef, useState, useMemo } from 'react'
import { useAuth } from '../context/AuthContextInternal'
import { useSearchParams, useNavigate } from 'react-router-dom'
import { db, doc, setDoc, collection, getDocs } from '../firebase'
import { storage, ref, uploadString, uploadBytes, uploadBytesResumable, getDownloadURL } from '../firebaseStorage'
import { useToast } from '../context/ToastContext'
import { logResultSubmitted } from '../utils/analytics'
import { getDivisionFormat } from '../context/constants'
import UserSearchSelect from '../components/UserSearchSelect'
import Confetti from '../components/Confetti'

const SUBMITTABLE_GAME_TYPES = ['League', 'Cup', 'Playoff', 'Doubles League']

// Champions League is retired from player submissions. Fixtures and deep links
// can still carry the old label, so anything unrecognised falls back to League
// rather than silently creating a Champions League result.
function resolveGameType(raw) {
  const value = String(raw || '').trim()
  if (!value) return 'League'
  const exact = SUBMITTABLE_GAME_TYPES.find((t) => t.toLowerCase() === value.toLowerCase())
  if (exact) return exact
  if (/champions|super\s*league/i.test(value)) return 'League'
  const alias = SUBMITTABLE_GAME_TYPES.find((t) => value.toLowerCase().includes(t.toLowerCase().split(' ')[0]))
  return alias || 'League'
}

const INITIAL_RESULT_FORM = {
  gameType: 'League',
  opponent: '',
  team1Id: '',
  yourScore: '',
  opponentScore: '',
  bestOf: '3',
  firstTo: '3',
  your180s: '',
  opponent180s: '',
  yourHighestCheckout: '',
  opponentHighestCheckout: '',
  yourDoubleSuccess: '',
  opponentDoubleSuccess: '',
  proofImage: '',
  proofImageBlob: null,
  proofImage2: '',
  proofImageBlob2: null,
  proofVideo: '',
  proofVideoFile: null,
  highlightUrl: '',
  isHighlight: false,
  highlightTitle: '',
  season: '',
  partner: '',
  opponent2: '',
  yourScore2: '',
  opponentScore2: '',
  yourDuoId: '',
  yourAvg: '',
  opponentAvg: '',
  your9DartAvg: '',
  opponent9DartAvg: '',
  cupFormatType: 'legs',
  yourSets: '',
  opponentSets: '',
  highlightVideoFile: null,
  highlightVideoUrl: ''
}

export default function SubmitResult() {
  const { user, getAllUsers, getFixtures, getResults, getCups, updateResults, updateFixtures, triggerDataRefresh, notifyAdmins, adminData, getSeasons, searchUsers } = useAuth()
  const { showToast } = useToast()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const cameraInputRef = useRef(null)
  const uploadInputRef = useRef(null)
  const [formData, setFormData] = useState(INITIAL_RESULT_FORM)
  const [submitted, setSubmitted] = useState(false)
  const [triggerConfetti, setTriggerConfetti] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [error, setError] = useState('')
  const [successMessage, setSuccessMessage] = useState('')
  const [submittedFixtureId, setSubmittedFixtureId] = useState(null)
  const [openLeagueDuos, setOpenLeagueDuos] = useState(() => {
    try {
      const saved = localStorage.getItem('eliteArrowsDoublesTeams')
      return saved ? JSON.parse(saved) : []
    } catch {
      return []
    }
  })

  // Background upload states
  const [isUploadingProof, setIsUploadingProof] = useState(false)
  const [proofUrl, setUploadedProofUrl] = useState('')
  const [proofVideoUrl, setUploadedVideoUrl] = useState('')
  const [uploadError, setUploadError] = useState('')
  const currentUploadTaskId = useRef(null)

  // Highlight upload states
  const [isUploadingHighlight, setIsUploadingHighlight] = useState(false)
  const [hlVideoUrl, setHlVideoUrl] = useState('')
  const [hlUploadProgress, setHlUploadProgress] = useState(0)

  const adjustScore = (field, delta) => {
    setFormData(prev => {
      const current = parseInt(prev[field]) || 0
      const nextVal = Math.max(0, current + delta)
      return { ...prev, [field]: String(nextVal) }
    })
  }

  const setQuickScore = (your, opp) => {
    setFormData(prev => ({
      ...prev,
      yourScore: String(your),
      opponentScore: String(opp)
    }))
  }

  const fixtureIdParam = searchParams.get('fixtureId')
  const opponentParam = searchParams.get('opponent')
  const gameTypeParam = searchParams.get('gameType')
  const seasonParam = searchParams.get('season')

  const allUsers = getAllUsers()
  const allFixtures = getFixtures()
  const allResults = getResults()
  const seasons = getSeasons()

  const getFixturePlayerIds = (fixture) => {
    const player1Id = fixture.player1Id || fixture.player1
    const player2Id = fixture.player2Id || fixture.player2
    return { player1Id, player2Id }
  }

  const getFixtureOpponentId = (fixture) => {
    const { player1Id, player2Id } = getFixturePlayerIds(fixture)
    if (String(player1Id) === String(user.id)) return player2Id
    if (String(player2Id) === String(user.id)) return player1Id
    return null
  }

  const getDisplayName = (profile, fallback = 'Unknown player') => (
    profile?.username || profile?.name || profile?.displayName || profile?.email || fallback
  )

  const getDuoDisplayName = (duo) => {
    if (!duo) return 'Unknown Duo'
    const u1 = allUsers.find(u => String(u.id) === String(duo.p1Id))
    const u2 = allUsers.find(u => String(u.id) === String(duo.p2Id))

    const playersStr = (u1 && u2) ? `(${u1.username} & ${u2.username})` : ''

    if (duo.teamName) return `${duo.teamName} ${playersStr}`

    if (duo.captainId) {
      const cap = allUsers.find(u => String(u.id) === String(duo.captainId))
      if (cap) return `${cap.username}'s Team ${playersStr}`
    }

    return u1 && u2 ? `${u1.username} & ${u2.username}` : `Unnamed Team (${duo.id})`
  }

  const isLocked = new Date() < new Date("2026-07-01T00:00:00")
  const isAdmin = user?.isAdmin || user?.isTournamentAdmin || user?.isCupAdmin

// Robust season detection. The live season is authoritative: when a season is
// active we always file into it, so a stale ?season= link (e.g. an old schedule
// card) can't file a new result into a previous season.
const getDefaultSeason = () => {
  const active = adminData?.currentSeason
  if (active) return active
  return formData.season || searchParams.get('season') || 'Season 1'
}

  const currentSeasonLabel = getDefaultSeason()
  const targetSeasonDoc = seasons.find(s => s.name === currentSeasonLabel)

  const playersWithDivisions = useMemo(() => {
    if (!allUsers) return []
    const staged = targetSeasonDoc?.stagedDivisions || {}
    return allUsers.map(u => {
      const uid = String(u.id)
      const sDiv = staged[uid] || staged[u.id]
      return {
        ...u,
        effectiveDiv: sDiv || u.division || 'Unassigned'
      }
    })
  }, [allUsers, targetSeasonDoc])

  const userEffectiveDiv = useMemo(() => {
    if (!user) return 'Unassigned'
    return playersWithDivisions.find(u => String(u.id) === String(user.id))?.effectiveDiv || 'Unassigned'
  }, [playersWithDivisions, user])

  const availablePlayers = useMemo(() => {
    if (!user) return []
    return playersWithDivisions.filter(u => String(u.id) !== String(user.id))
  }, [playersWithDivisions, user])

  const opponentOptions = useMemo(() => {
    if (!user) return []

    let baseOptions = availablePlayers

    if (formData.gameType === 'League') {
      baseOptions = availablePlayers.filter(u => u.effectiveDiv === userEffectiveDiv)

      // Filter out players already played 1x in the current season for League matches
      const playedOpponentIds = allResults
        .filter(r =>
          r.gameType === 'League' &&
          r.season === currentSeasonLabel &&
          String(r.status).toLowerCase() !== 'rejected' &&
          (String(r.player1Id) === String(user.id) || String(r.player2Id) === String(user.id))
        )
        .map(r => String(r.player1Id) === String(user.id) ? String(r.player2Id) : String(r.player1Id))

      baseOptions = baseOptions.filter(u => !playedOpponentIds.includes(String(u.id)))
    }

    return baseOptions
  }, [availablePlayers, formData.gameType, userEffectiveDiv, allResults, currentSeasonLabel, user.id])

  const effectiveDivision = useMemo(() => {
    if (!user) return 'Unassigned'
    return userEffectiveDiv
  }, [userEffectiveDiv, user])

  const leagueFormat = useMemo(() => getDivisionFormat(userEffectiveDiv, adminData), [userEffectiveDiv, adminData])

  // League games are locked to the format of the player's division, so the
  // best-of / first-to values can never drift from the division rules.
  useEffect(() => {
    if (formData.gameType !== 'League') return
    const fmt = getDivisionFormat(userEffectiveDiv, adminData)
    if (String(formData.bestOf) !== String(fmt.bestOf) || String(formData.firstTo) !== String(fmt.firstTo)) {
      setFormData(prev => ({ ...prev, bestOf: String(fmt.bestOf), firstTo: String(fmt.firstTo) }))
    }
  }, [formData.gameType, formData.bestOf, formData.firstTo, userEffectiveDiv, adminData])

  useEffect(() => {
    const fetchDuos = async () => {
      try {
        const snap = await getDocs(collection(db, 'openLeagueDuos'))
        const fetched = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }))
        if (fetched.length > 0) {
          setOpenLeagueDuos(fetched)
          localStorage.setItem('eliteArrowsDoublesTeams', JSON.stringify(fetched))
        }
      } catch (e) {
        console.error("Failed to fetch duos", e)
      }
    }
    fetchDuos()
  }, [])

  const getDuoOptionLabel = (d) => {
    if (!d) return 'Team'
    if (d.teamName) return d.teamName
    const usersList = allUsers || []
    const u1 = usersList.find(u => String(u.id) === String(d.p1Id))
    const u2 = usersList.find(u => String(u.id) === String(d.p2Id))
    if (u1 && u2) return `${u1.username} & ${u2.username}`
    if (u1) return `${u1.username} & Partner`
    if (u2) return `Partner & ${u2.username}`
    return `Team (${String(d.id).substring(0, 8)})`
  }

  useEffect(() => {
    // The active season always wins, including over an explicit ?season= param,
    // so results can never be filed into a previous season after a rollover.
    if (adminData?.currentSeason && formData.season !== adminData.currentSeason) {
      setFormData(prev => ({ ...prev, season: adminData.currentSeason }))
    }
  }, [adminData?.currentSeason, formData.season])

  const userSubmittedResults = allResults
    .filter(result => (
      String(result.submittedBy || '') === String(user.id) ||
      String(result.player1Id || '') === String(user.id) ||
      String(result.player2Id || '') === String(user.id)
    ))
    .filter(result => ['pending', 'approved', 'rejected'].includes(String(result.status || '').toLowerCase()))
    .sort((a, b) => new Date(b.submittedAt || b.updatedAt || b.approvedAt || b.date || 0) - new Date(a.submittedAt || a.updatedAt || a.approvedAt || a.date || 0))
    .slice(0, 5)

  const cupFixtures = useMemo(() => {
    if (!getCups || typeof getCups !== 'function') return []
    const cupsData = getCups()
    if (!Array.isArray(cupsData)) return []

    const isAdmin = user?.isAdmin || user?.isTournamentAdmin || user?.isCupAdmin

    return allFixtures.filter((fixture) => {
      if (!fixture.cupId) return false
      const status = String(fixture.status).toLowerCase()
      if (['approved', 'result_submitted', 'completed'].includes(status)) return false

      // Only show fixtures for cups that actually exist
      const cup = cupsData.find(c => String(c.id) === String(fixture.cupId))
      if (!cup) return false
      if (cup.status === 'completed') return false

      // Only show matches for the currently active round of the cup
      const currentRound = cup.currentRound !== undefined ? cup.currentRound : 1
      if (currentRound !== undefined && currentRound !== null && fixture.round !== undefined && fixture.round !== null) {
        if (currentRound === 0 && fixture.round !== 0) return false
        if (currentRound > 0 && fixture.round !== currentRound) return false
      }

      const { player1Id, player2Id } = getFixturePlayerIds(fixture)

      // Match must have both players assigned to be "playable"
      if (!player1Id || !player2Id) return false

      if (String(player1Id) === String(user.id) || String(player2Id) === String(user.id)) return true

      if (cup.isDoubles) {
        const team1 = openLeagueDuos.find(d => String(d.id) === String(player1Id)) || (cup.customTeams || []).find(t => String(t.id) === String(player1Id))
        const team2 = openLeagueDuos.find(d => String(d.id) === String(player2Id)) || (cup.customTeams || []).find(t => String(t.id) === String(player2Id))
        const isUserInTeam1 = team1 && (String(team1.p1Id) === String(user.id) || String(team1.p2Id) === String(user.id))
        const isUserInTeam2 = team2 && (String(team2.p1Id) === String(user.id) || String(team2.p2Id) === String(user.id))
        if (isUserInTeam1 || isUserInTeam2) return true
      }

      return false
    })
  }, [allFixtures, getCups, user, openLeagueDuos])

  const currentUserName = getDisplayName(user, 'You')

  const selectedFixture = fixtureIdParam && String(fixtureIdParam) !== String(submittedFixtureId)
    ? allFixtures.find((fixture) => String(fixture.id) === String(fixtureIdParam))
    : null

  const isFixtureResultSent = selectedFixture && (
    allResults.some(r => String(r.fixtureId || '') === String(selectedFixture.id) && String(r.status).toLowerCase() !== 'rejected')
  )

  useEffect(() => {
    if (isFixtureResultSent) {
      setError('A result has already been submitted for this fixture.')
    }
  }, [isFixtureResultSent])

  useEffect(() => {
    if (selectedFixture) {
      if (selectedFixture.cupId) {
        // For Cup matches, the "opponent" field stores the FIXTURE ID
        setFormData((prev) => ({
          ...prev,
          gameType: 'Cup',
          opponent: String(selectedFixture.id),
          bestOf: selectedFixture.bestOf ? selectedFixture.bestOf.toString() : prev.bestOf,
          firstTo: selectedFixture.firstTo ? selectedFixture.firstTo.toString() : prev.firstTo,
          yourAvg: '',
          opponentAvg: '',
          your9DartAvg: '',
          opponent9DartAvg: ''
        }))
      } else {
        const opponentId = getFixtureOpponentId(selectedFixture)
        setFormData((prev) => ({
          ...prev,
          gameType: resolveGameType(selectedFixture.gameType),
          opponent: opponentId || '',
          season: adminData?.currentSeason || searchParams.get('season') || prev.season,
          bestOf: selectedFixture.bestOf ? selectedFixture.bestOf.toString() : prev.bestOf,
          firstTo: selectedFixture.firstTo ? selectedFixture.firstTo.toString() : prev.firstTo
        }))
      }
    } else if (opponentParam || gameTypeParam) {
      const resolved = resolveGameType(gameTypeParam)
      const fmt = resolved === 'League' ? getDivisionFormat(userEffectiveDiv, adminData) : null
      const isHomeParam = searchParams.get('isHome') !== 'false'

      let initialTeam1Id = ''
      let initialOpponent = opponentParam || ''

      if (resolved === 'Doubles League') {
        const userDuo = openLeagueDuos.find(d => String(d.p1Id) === String(user.id) || String(d.p2Id) === String(user.id))
        if (userDuo) {
          if (isHomeParam) {
            initialTeam1Id = userDuo.id
            initialOpponent = opponentParam || ''
          } else {
            initialTeam1Id = opponentParam || ''
            initialOpponent = userDuo.id
          }
        }
      }

      setFormData(prev => ({
        ...prev,
        opponent: initialOpponent,
        team1Id: resolved === 'Doubles League' ? initialTeam1Id : prev.team1Id,
        gameType: resolved,
        season: adminData?.currentSeason || searchParams.get('season') || prev.season,
        bestOf: fmt ? String(fmt.bestOf) : prev.bestOf,
        firstTo: fmt ? String(fmt.firstTo) : prev.firstTo
      }))
    }
  }, [selectedFixture, opponentParam, gameTypeParam, searchParams, user.id, userEffectiveDiv])

  const checkExistingLeagueMatch = (opponentId) => {
    const existingMatches = allResults.filter(r => {
      const isSameSeason = r.season === currentSeasonLabel
      const isLeagueGame = r.gameType === 'League'
      const sameDivision = r.division === effectiveDivision
      const isBetweenPlayers = (String(r.player1Id) === String(user.id) && String(r.player2Id) === String(opponentId)) ||
                                 (String(r.player2Id) === String(user.id) && String(r.player1Id) === String(opponentId))
      const isNotRejected = String(r.status).toLowerCase() !== 'rejected'
      return isSameSeason && isLeagueGame && sameDivision && isBetweenPlayers && isNotRejected
    })
    
    return existingMatches.length > 0 ? existingMatches[0] : null
  }

  const userDuos = useMemo(() => {
    if (!user) return []
    return openLeagueDuos.filter(d =>
      String(d.p1Id) === String(user.id) ||
      String(d.p2Id) === String(user.id)
    )
  }, [openLeagueDuos, user])

  const detectedUserDuo = userDuos.length > 0 ? userDuos[0] : null

  useEffect(() => {
    if (formData.gameType === 'Cup' && !formData.opponent && cupFixtures.length === 1) {
      setFormData(prev => ({ ...prev, opponent: String(cupFixtures[0].id) }))
    }
  }, [formData.gameType, cupFixtures])

  const handleChange = (e) => {
    const { name, value } = e.target
    setFormData(prev => ({ ...prev, [name]: value }))
    setSubmitted(false)
    setSuccessMessage('')
    if (name === 'opponent' || name === 'gameType') {
      setError('')
    }
    if (name === 'gameType') {
      if (value === 'League') {
const fmt = getDivisionFormat(userEffectiveDiv, adminData)
        setFormData(prev => ({
          ...prev,
          opponent: availablePlayers.find(p => p.id === prev.opponent)?.division === user.division ? prev.opponent : '',
          bestOf: String(fmt.bestOf),
          firstTo: String(fmt.firstTo)
        }))
      } else if (value === 'Cup') {
        setFormData(prev => ({ ...prev, opponent: '', bestOf: '3', firstTo: '2' }))
      } else if (value === 'Playoff') {
        setFormData(prev => ({ ...prev, bestOf: '3', firstTo: '2' }))
      } else if (value === 'Doubles League') {
        setFormData(prev => ({
          ...prev,
          season: 'Doubles League',
          bestOf: '7',
          firstTo: '4',
          team1Id: '',
          opponent: ''
        }))
      } else {
        setFormData(prev => ({ ...prev, bestOf: '3', firstTo: '2' }))
      }
    }
  }

  const handleImageUpload = (e, index = 1) => {
    const file = e.target.files[0]
    if (file) {
      if (file.size > 10 * 1024 * 1024) {
        setError('Image is too large. Please pick a smaller one.')
        return
      }

      setUploadError('')
      if (index === 1) {
        setUploadedProofUrl('')
        setUploadedVideoUrl('')
      }
      setUploadProgress(0)

      // 1. Instant local preview
      const reader = new FileReader()
      reader.onloadend = () => {
        const image = new Image()
        image.onload = async () => {
          const canvas = document.createElement('canvas')
          const maxDimension = 800 // Optimized for Firestore storage
          const scale = Math.min(1, maxDimension / Math.max(image.width, image.height))
          canvas.width = Math.max(1, Math.round(image.width * scale))
          canvas.height = Math.max(1, Math.round(image.height * scale))

          const ctx = canvas.getContext('2d')
          ctx.drawImage(image, 0, 0, canvas.width, canvas.height)

          let quality = 0.50
          let compressedDataUrl = canvas.toDataURL('image/jpeg', quality)

          // Ensure it's under 400KB to safely fit in Firestore 1MB document
          while (compressedDataUrl.length > 400000 && quality > 0.15) {
            quality -= 0.1
            compressedDataUrl = canvas.toDataURL('image/jpeg', quality)
          }

          const fieldName = index === 1 ? 'proofImage' : 'proofImage2'
          const blobName = index === 1 ? 'proofImageBlob' : 'proofImageBlob2'

          setFormData(prev => ({
            ...prev,
            [fieldName]: compressedDataUrl,
            [blobName]: null,
            ...(index === 1 ? { proofVideo: '', proofVideoFile: null } : {})
          }))

          setIsUploadingProof(false) // No more background upload for images
          setSuccessMessage(index === 1 ? 'Image 1 ready!' : 'Image 2 ready!')
        }
        image.src = reader.result
      }
      reader.readAsDataURL(file)
    }
  }

  const handleVideoUpload = (e) => {
    const file = e.target.files[0]
    if (file) {
      if (file.size > 20 * 1024 * 1024) {
        setError('Video must be less than 20MB.')
        return
      }

      setUploadError('')
      setUploadedProofUrl('')
      setUploadedVideoUrl('')
      setIsUploadingProof(true)
      setUploadProgress(1)

      const videoUrl = URL.createObjectURL(file)
      setFormData(prev => ({
        ...prev,
        proofVideo: videoUrl,
        proofVideoFile: file,
        proofImage: '',
        proofImageBlob: null
      }))

      const resultId = Date.now().toString()
      const storageRef = ref(storage, `results/${resultId}_video.mp4`)
      currentUploadTaskId.current = resultId

      const uploadTask = uploadBytesResumable(storageRef, file)
      uploadTask.on('state_changed',
        (snapshot) => {
          const progress = (snapshot.bytesTransferred / snapshot.totalBytes) * 100
          setUploadProgress(Math.max(1, Math.round(progress)))
        },
        (err) => {
          setUploadError("Video upload failed.")
          setIsUploadingProof(false)
        },
        async () => {
          const url = await getDownloadURL(uploadTask.snapshot.ref)
          setUploadedVideoUrl(url)
          setIsUploadingProof(false)
        }
      )
    }
  }

  const handleHighlightVideoUpload = (e) => {
    const file = e.target.files[0]
    if (file) {
      if (file.size > 20 * 1024 * 1024) {
        showToast('Highlight video must be less than 20MB.', 'error')
        return
      }

      setIsUploadingHighlight(true)
      setHlUploadProgress(1)

      const videoUrl = URL.createObjectURL(file)
      setFormData(prev => ({
        ...prev,
        highlightVideoFile: file,
        highlightVideoUrl: videoUrl
      }))

      const hlId = `hl_raw_${Date.now()}`
      const storageRef = ref(storage, `highlights/${hlId}.mp4`)

      const uploadTask = uploadBytesResumable(storageRef, file)
      uploadTask.on('state_changed',
        (snapshot) => {
          const progress = (snapshot.bytesTransferred / snapshot.totalBytes) * 100
          setHlUploadProgress(Math.max(1, Math.round(progress)))
        },
        (err) => {
          showToast("Highlight upload failed.", 'error')
          setIsUploadingHighlight(false)
        },
        async () => {
          const url = await getDownloadURL(uploadTask.snapshot.ref)
          setHlVideoUrl(url)
          setIsUploadingHighlight(false)
          showToast('Highlight video ready!', 'success')
        }
      )
    }
  }

  const clearProofInputs = () => {
    if (cameraInputRef.current) cameraInputRef.current.value = ''
    if (uploadInputRef.current) uploadInputRef.current.value = ''
  }

  const removeVideo = () => {
    if (formData.proofVideo && formData.proofVideo.startsWith('blob:')) {
      URL.revokeObjectURL(formData.proofVideo)
    }
    setFormData(prev => ({ ...prev, proofVideo: '', proofVideoFile: null }))
    setUploadedVideoUrl('')
    setUploadProgress(0)
    setIsUploadingProof(false)
    clearProofInputs()
  }

  const removeImage = (index = 1) => {
    const fieldName = index === 1 ? 'proofImage' : 'proofImage2'
    const blobName = index === 1 ? 'proofImageBlob' : 'proofImageBlob2'
    setFormData(prev => ({ ...prev, [fieldName]: '', [blobName]: null }))
    if (index === 1) {
      setUploadedProofUrl('')
      setIsUploadingProof(false)
    }
    clearProofInputs()
  }

  const resetFormAfterSuccessfulSubmit = (fixtureId = null) => {
    if (fixtureId) {
      setSubmittedFixtureId(String(fixtureId))
    }
    setFormData({
      ...INITIAL_RESULT_FORM,
      season: adminData?.currentSeason || 'Elite Arrows Season 6'
    })
    setHlVideoUrl('')
    setHlUploadProgress(0)
    setUploadedProofUrl('')
    setUploadedVideoUrl('')
    setUploadProgress(0)
    setIsUploadingProof(false)
    setIsUploadingHighlight(false)
    clearProofInputs()
    if (typeof window !== 'undefined' && window.location.pathname.includes('submit-result')) {
      window.history.replaceState(null, '', '/submit-result')
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (user?.isGuest) {
      showToast('Account Required: Guests cannot submit match results. Please register to participate in the league!', 'error')
      return
    }
    setError('')
    setSuccessMessage('')

    if (!formData.opponent) {
      setError('Please select an opponent')
      return
    }
    
    if (!formData.yourScore || !formData.opponentScore) {
      setError('Please enter both scores')
      return
    }

    if (formData.gameType === 'Cup') {
      if (!formData.yourAvg || !formData.opponentAvg) {
        setError('3-dart average is required for Cup matches.')
        return
      }
    }

    if (!formData.proofImage && !formData.proofVideo) {
      setError('Proof of result (screenshot, photo, or video) is required for all match submissions.')
      return
    }
    
    const opponentDuo = null
    const yourDuo = null

    const opponentUser = !opponentDuo ? playersWithDivisions.find(u => String(u.id) === String(formData.opponent)) : null

    const submitterName = getDisplayName(user, 'You')
    const opponentName = opponentDuo ? getDuoDisplayName(opponentDuo) : getDisplayName(opponentUser, formData.opponent || 'Selected opponent')
    
    if (formData.gameType === 'League' && opponentUser) {
      if (opponentUser.effectiveDiv !== userEffectiveDiv) {
        setError('League results can only be submitted against players in your division.')
        return
      }

      const existingMatch = checkExistingLeagueMatch(opponentUser.id)
      if (existingMatch) {
        setError(`You've already played ${opponentName} in a league match this season. Only one league match per opponent is allowed.`)
        return
      }
    }

    if (formData.gameType === 'League') {
      const fmt = getDivisionFormat(userEffectiveDiv, adminData)
      if (Number(formData.bestOf) !== fmt.bestOf || Number(formData.firstTo) !== fmt.firstTo) {
        setError(`League games in the ${userEffectiveDiv} division must be Best of ${fmt.bestOf} (First to ${fmt.firstTo} legs)`)
        return
      }
      const legsWon = Number(formData.yourScore) || 0
      const legsLost = Number(formData.opponentScore) || 0
      if (legsWon > fmt.firstTo || legsLost > fmt.firstTo) {
        setError(`Scores cannot exceed ${fmt.firstTo} legs for a Best of ${fmt.bestOf} match`)
        return
      }
      const totalLegs = legsWon + legsLost
      if (totalLegs !== fmt.bestOf && !(legsWon === fmt.firstTo || legsLost === fmt.firstTo)) {
        setError(`Invalid scoreline: a Best of ${fmt.bestOf} match must reach ${fmt.firstTo} legs to finish, or total exactly ${fmt.bestOf} legs on a draw.`)
        return
      }
    }

    let cupFixture = null
    let cupId = null
    let matchId = null
    if (formData.gameType === 'Cup') {
      // Find the fixture either by the specific ID (new dropdown mode) or by opponent search (fallback)
      cupFixture = allFixtures.find(f => String(f.id) === String(formData.opponent)) ||
                   cupFixtures.find(f => getFixtureOpponentId(f) === formData.opponent)

      if (!cupFixture) {
        setError('Please select a valid cup match')
        return
      }
      if (cupFixture) {
        cupId = cupFixture.cupId
        matchId = cupFixture.matchId
      }
    }

    const matchingResults = allResults.filter((result) => {
      if (formData.gameType === 'Cup' && cupId && matchId) {
        return result.cupId === cupId && result.matchId === matchId && String(result.status).toLowerCase() !== 'rejected'
      }

      if (selectedFixture?.id) {
        return String(result.fixtureId || '') === String(selectedFixture.id) && String(result.status).toLowerCase() !== 'rejected'
      }

      const isSameSeason = result.season === currentSeasonLabel
      const isSameType = result.gameType === formData.gameType
      const isBetweenPlayers = (String(result.player1Id) === String(user.id) && String(result.player2Id) === String(formData.opponent)) ||
                                 (String(result.player2Id) === String(user.id) && String(result.player1Id) === String(formData.opponent))
      const isNotRejected = String(result.status).toLowerCase() !== 'rejected'
      return isSameSeason && isSameType && isBetweenPlayers && isNotRejected
    })

    if (formData.gameType === 'League' && matchingResults.length >= 1) {
       setError(`A ${formData.gameType} result for this matchup has already been submitted and is currently ${matchingResults[0].status}.`)
       return
    }

    try {
      setIsSubmitting(true)

      const resultId = Date.now().toString()

      const opponentUser = allUsers.find(u => u.id === formData.opponent) || null

      const submitterName = getDisplayName(user, 'You')
      const opponentName = getDisplayName(opponentUser, formData.opponent || 'Selected opponent')

      const fixtureForResult = cupFixture || selectedFixture

      // Determine correct player names/IDs for Cup matches (especially if admin is submitting)
      let finalPlayer1Name = submitterName
      let finalPlayer1Id = user.id
      let finalPlayer2Name = opponentName
      let finalPlayer2Id = opponentUser?.id || formData.opponent

      if (formData.gameType === 'Cup' && fixtureForResult) {
          const p1Id = fixtureForResult.player1Id || fixtureForResult.player1
          const p2Id = fixtureForResult.player2Id || fixtureForResult.player2
          finalPlayer1Id = p1Id
          finalPlayer2Id = p2Id

          const cupsData = typeof getCups === 'function' ? getCups() : []
          const cup = cupsData.find(c => String(c.id) === String(fixtureForResult.cupId))

          if (cup?.isDoubles) {
            const team1 = openLeagueDuos.find(d => String(d.id) === String(p1Id)) || (cup.customTeams || []).find(t => String(t.id) === String(p1Id))
            const team2 = openLeagueDuos.find(d => String(d.id) === String(p2Id)) || (cup.customTeams || []).find(t => String(t.id) === String(p2Id))

            const getTeamDisplayName = (team) => {
              if (!team) return 'Team'
              if (team.teamName) return team.teamName
              const u1 = allUsers.find(u => String(u.id) === String(team.p1Id))
              const u2 = allUsers.find(u => String(u.id) === String(team.p2Id))
              if (u1 && u2) return `${u1.username} & ${u2.username}`
              return 'Team'
            }

            finalPlayer1Name = getTeamDisplayName(team1)
            finalPlayer2Name = getTeamDisplayName(team2)
          } else {
            const p1 = allUsers.find(u => String(u.id) === String(p1Id))
            const p2 = allUsers.find(u => String(u.id) === String(p2Id))
            finalPlayer1Name = getDisplayName(p1, 'Player 1')
            finalPlayer2Name = getDisplayName(p2, 'Player 2')
          }
      }

      const cupsDataForSubmit = typeof getCups === 'function' ? getCups() : []
      const submitCup = fixtureForResult ? cupsDataForSubmit.find(c => String(c.id) === String(fixtureForResult.cupId)) : null

      let submitterIsPlayer1 = String(finalPlayer1Id) === String(user.id)
      let submitterIsPlayer2 = String(finalPlayer2Id) === String(user.id)

      if (submitCup?.isDoubles) {
        const team1 = openLeagueDuos.find(d => String(d.id) === String(finalPlayer1Id)) || (submitCup.customTeams || []).find(t => String(t.id) === String(finalPlayer1Id))
        const team2 = openLeagueDuos.find(d => String(d.id) === String(finalPlayer2Id)) || (submitCup.customTeams || []).find(t => String(t.id) === String(finalPlayer2Id))
        const isUserInTeam1 = team1 && (String(team1.p1Id) === String(user.id) || String(team1.p2Id) === String(user.id))
        const isUserInTeam2 = team2 && (String(team2.p1Id) === String(user.id) || String(team2.p2Id) === String(user.id))
        if (isUserInTeam2 && !isUserInTeam1) {
          submitterIsPlayer2 = true
          submitterIsPlayer1 = false
        } else if (isUserInTeam1) {
          submitterIsPlayer1 = true
          submitterIsPlayer2 = false
        }
      }

      const needScoreSwap =
        (submitterIsPlayer2 && !submitterIsPlayer1) ||
        (!submitterIsPlayer1 && !submitterIsPlayer2 && String(finalPlayer1Id) === String(formData.opponent))
      let player1Score = formData.yourScore
      let player2Score = formData.opponentScore
      if (needScoreSwap) {
        player1Score = formData.opponentScore
        player2Score = formData.yourScore
      }
      const player1Stats = {
        '180s': parseInt(needScoreSwap ? formData.opponent180s : formData.your180s) || 0,
        highestCheckout: parseInt(needScoreSwap ? formData.opponentHighestCheckout : formData.yourHighestCheckout) || 0,
        doubleSuccess: parseFloat(needScoreSwap ? formData.opponentDoubleSuccess : formData.yourDoubleSuccess) || 0,
        avg: parseFloat(needScoreSwap ? formData.opponentAvg : formData.yourAvg) || 0,
        nineDartAvg: parseFloat(needScoreSwap ? formData.opponent9DartAvg : formData.your9DartAvg) || 0
      }
      const player2Stats = {
        '180s': parseInt(needScoreSwap ? formData.your180s : formData.opponent180s) || 0,
        highestCheckout: parseInt(needScoreSwap ? formData.yourHighestCheckout : formData.opponentHighestCheckout) || 0,
        doubleSuccess: parseFloat(needScoreSwap ? formData.yourDoubleSuccess : formData.opponentDoubleSuccess) || 0,
        avg: parseFloat(needScoreSwap ? formData.yourAvg : formData.opponentAvg) || 0,
        nineDartAvg: parseFloat(needScoreSwap ? formData.your9DartAvg : formData.opponent9DartAvg) || 0
      }

      // Helper for creating the document structure
      const createResultDoc = (s1, s2, idSuffix = '', proofOverride = null) => {
        const resId = resultId + idSuffix
        const team1 = formData.gameType === 'Doubles League' ? openLeagueDuos.find(d => d.id === formData.team1Id) : null
        const team2 = formData.gameType === 'Doubles League' ? openLeagueDuos.find(d => d.id === formData.opponent) : null

        const docData = {
          id: resId,
          firestoreId: resId,
          player1: team1 ? (team1.teamName || 'Team 1') : finalPlayer1Name,
          player1Id: team1 ? team1.id : finalPlayer1Id,
          player2: team2 ? (team2.teamName || 'Team 2') : finalPlayer2Name,
          player2Id: team2 ? team2.id : finalPlayer2Id,
          ...(formData.gameType === 'Doubles League' && {
            team1Id: formData.team1Id,
            team2Id: formData.opponent
          }),
          ...(formData.gameType === 'Cup' && {
            cupFormatType: formData.cupFormatType || 'legs',
            ...(formData.cupFormatType === 'sets' && formData.yourSets !== '' && {
              sets1: parseInt(formData.yourSets) || 0,
              sets2: parseInt(formData.opponentSets) || 0
            })
          }),
          score1: parseInt(s1),
          score2: parseInt(s2),
          division: effectiveDivision,
          gameType: formData.gameType,
          season: formData.gameType === 'Doubles League' ? 'Doubles League' : (formData.season || adminData?.currentSeason || 'Season 1'),
          date: new Date().toISOString().split('T')[0],
          submittedAt: new Date().toISOString(),
          bestOf: formData.bestOf,
          firstTo: formData.firstTo,
          player1Stats,
          player2Stats,
          status: 'pending',
          submittedBy: user.id,
          proofImage: proofOverride || finalProofUrl || '',
          proofImage2: formData.proofImage2 || '',
          proofVideo: finalVideoUrl || '',
          ...(fixtureForResult?.id && { fixtureId: fixtureForResult.id }),
          ...(cupId && { cupId, matchId }),
          ...(cupFixture?.cupName && { cupName: cupFixture.cupName }),
          ...(cupFixture?.startScore && { startScore: cupFixture.startScore })
        }

        return docData
      }

      // Use either the Storage URL (for videos) or the Base64 data (for images)
      // Images are now saved directly in Firestore for immediate submission.
      let finalProofUrl = proofUrl || formData.proofImage
      let finalVideoUrl = proofVideoUrl

      // Videos are too large for Firestore, so we MUST wait for them specifically
      if (!finalProofUrl && formData.proofVideoFile && !finalVideoUrl) {
        setSuccessMessage('Finishing video upload...')
        let videoWait = 0
        const videoCheck = async () => {
          return new Promise((resolve) => {
            const interval = setInterval(() => {
              videoWait++
              if (proofVideoUrl || videoWait > 40) { // 20s
                clearInterval(interval)
                resolve()
              }
            }, 500)
          })
        }
        await videoCheck()
        finalVideoUrl = proofVideoUrl
        if (!finalVideoUrl) {
          throw new Error("Video upload is taking too long. Use a photo for an instant submission.")
        }
      }

      // Also wait for highlight video if specifically uploaded
      let finalHlVideoUrl = hlVideoUrl
      if (formData.highlightVideoFile && !finalHlVideoUrl) {
        setSuccessMessage('Finishing highlight video upload...')
        let hlWait = 0
        const hlCheck = async () => {
          return new Promise((resolve) => {
            const interval = setInterval(() => {
              hlWait++
              if (hlVideoUrl || hlWait > 60) { // 30s
                clearInterval(interval)
                resolve()
              }
            }, 500)
          })
        }
        await hlCheck()
        finalHlVideoUrl = hlVideoUrl
      }

      if (!finalProofUrl && !finalVideoUrl) {
        throw new Error("Match proof is required. Please select a photo or video.")
      }

      setSuccessMessage('Saving match results...')

      const currentResults = [...allResults]

      let finalResultObj;
      finalResultObj = createResultDoc(player1Score, player2Score)
      await setDoc(doc(db, 'results', finalResultObj.id), finalResultObj)
      currentResults.push(finalResultObj)

      setSuccessMessage('Done!')

      // Background updates
      if (formData.isHighlight || finalVideoUrl || formData.highlightUrl || finalHlVideoUrl) {
        const highlightId = `hl_${resultId}`
        setDoc(doc(db, 'highlights', highlightId), {
          id: highlightId,
          userId: user.id,
          username: submitterName,
          title: formData.highlightTitle || `${formData.gameType} Highlight vs ${opponentName}`,
          videoUrl: finalHlVideoUrl || finalVideoUrl || formData.highlightUrl || '',
          imageUrl: finalProofUrl || '',
          resultId: resultId,
          likes: 0,
          createdAt: new Date().toISOString(),
          type: formData.your180s > 0 ? '180' : 'High Checkout'
        }).catch(() => {})
      }

      try {
        updateResults(currentResults)
      } catch (e) {}

      const fixtureToUpdate = cupFixture || selectedFixture
      if (fixtureToUpdate) {
        const updatedFixtures = [...getFixtures()]
        const fixtureIndex = updatedFixtures.findIndex((fixture) => String(fixture.id) === String(fixtureToUpdate.id))
        if (fixtureIndex !== -1) {
          updatedFixtures[fixtureIndex] = {
            ...updatedFixtures[fixtureIndex],
            status: 'result_submitted',
            resultId,
            updatedAt: new Date().toISOString()
          }
          updateFixtures(updatedFixtures)
          setDoc(doc(db, 'fixtures', updatedFixtures[fixtureIndex].id.toString()), updatedFixtures[fixtureIndex], { merge: true }).catch(() => {})
        }
      }

      if (typeof triggerDataRefresh === 'function') {
        triggerDataRefresh('results')
        triggerDataRefresh('fixtures')
      }

      logResultSubmitted(formData.gameType, user.division)
      setSubmitted(true)

      const isHighScore = parseInt(formData.your180s) > 0 || parseInt(formData.yourHighestCheckout) >= 100
      if (isHighScore) setTriggerConfetti(true)

      setError('')
      resetFormAfterSuccessfulSubmit(fixtureToUpdate?.id)
      showToast?.('Result submitted!', 'success')

      setTimeout(() => {
        if (window.history.length > 1) navigate(-1)
        else navigate('/home')
      }, 1000)

      notifyAdmins(
        'New Result Pending',
        `${submitterName} submitted a result: ${finalResultObj.player1} ${finalResultObj.score1}-${finalResultObj.score2} ${finalResultObj.player2}`,
        { type: 'result_submitted', resultId: finalResultObj.id, url: '/admin?tab=results' }
      ).catch(() => {})
    } catch (e) {
      console.error('FATAL: Error submitting result:', e)
      setError('Error submitting result: ' + (e.message || 'Please try again.'))
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } finally {
      setIsSubmitting(false)
    }
  }

  const getOpponentStatus = (opponentId) => {
    const existingMatch = checkExistingLeagueMatch(opponentId)
    if (existingMatch) {
      return { played: true, result: existingMatch }
    }
    return { played: false }
  }

  const getResultStatusDisplay = (status) => {
    const normalized = String(status || 'pending').toLowerCase()
    if (normalized === 'approved') return { label: 'Approved', color: 'var(--success)' }
    if (normalized === 'rejected') return { label: 'Rejected', color: 'var(--error)' }
    return { label: 'Pending admin approval', color: 'var(--warning)' }
  }

  if (submitted) {
    return (
      <div className="page" style={{ maxWidth: '600px', margin: '100px auto', textAlign: 'center' }}>
        <Confetti trigger={triggerConfetti} />
        <div className="card glass animate-bounce-in" style={{ padding: '40px' }}>
          <div style={{ fontSize: '4rem', marginBottom: '20px' }}>✅</div>
          <h2 className="text-gradient" style={{ fontSize: '2rem', marginBottom: '16px' }}>Result Submitted!</h2>
          <p style={{ color: 'var(--text-muted)', marginBottom: '30px' }}>
            Your match result has been sent for admin approval.
            You will be redirected shortly...
          </p>
          <div style={{ display: 'flex', gap: '12px', justifyContent: 'center' }}>
            <button className="btn btn-primary" onClick={() => navigate('/home')}>Go to Home</button>
            <button className="btn btn-secondary" onClick={() => navigate('/table')}>View Standings</button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="page" style={{ maxWidth: '800px', margin: '0 auto', padding: '15px' }}>
      <div className="page-header" style={{ marginBottom: '25px', textAlign: 'center' }}>
        <h1 className="page-title" style={{ fontSize: '1.8rem', color: 'var(--accent-cyan)' }}>Submit Match Result</h1>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>Enter the details of your recent match for league or friendly play.</p>
      </div>

      <div className="card glass animate-fade-in" style={{
        padding: '25px',
        borderRadius: '16px',
        overflow: 'hidden',
        position: 'relative',
        background: 'rgba(15, 23, 42, 0.75)',
        border: '1px solid rgba(255, 255, 255, 0.1)',
        boxShadow: '0 20px 60px rgba(0, 0, 0, 0.4)'
      }}>

        {user?.isGuest && (
          <div style={{
            background: 'rgba(239, 68, 68, 0.12)',
            border: '1px solid var(--error)',
            borderRadius: '12px',
            padding: '18px 20px',
            marginBottom: '25px',
            textAlign: 'center'
          }}>
            <div style={{ fontSize: '1.6rem', marginBottom: '6px' }}>🔒</div>
            <h3 style={{ margin: '0 0 6px', color: '#fca5a5', fontSize: '1.1rem' }}>Guest Preview Mode</h3>
            <p style={{ margin: '0 0 14px', fontSize: '0.88rem', color: 'var(--text-muted)', lineHeight: '1.5' }}>
              Guest users have full access to explore features across Elite Arrows. However, submitting official match results requires a registered member account.
            </p>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => navigate('/auth')}
            >
              Sign In or Create Account
            </button>
          </div>
        )}
        <form className="submit-result-form" onSubmit={handleSubmit} style={{ maxWidth: 'none' }}>
          <div className="form-group" style={{ marginBottom: '25px' }}>
            <label style={{ fontWeight: '600', marginBottom: '10px', display: 'block' }}>Match Type</label>
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              {SUBMITTABLE_GAME_TYPES.map(type => (
                <button
                  key={type}
                  type="button"
                  className={`btn ${formData.gameType === type ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => handleChange({ target: { name: 'gameType', value: type } })}
                  style={{ flex: 1, minWidth: '120px' }}
                >
                  {type === 'Cup' ? 'Cup Match' : type === 'League' ? 'Singles League' : type}
                </button>
              ))}
            </div>
          </div>

          <div className="form-group" style={{ marginBottom: '25px' }}>
            <label style={{ fontWeight: '600', marginBottom: '8px', display: 'block' }}>Season</label>
            {formData.gameType === 'Doubles League' ? (
              <div style={{ padding: '12px', background: 'var(--bg-primary)', borderRadius: '8px', border: '1px solid var(--border)', fontWeight: 800, color: 'var(--accent-cyan)' }}>
                Doubles League (Standalone Competition)
              </div>
            ) : (
              <select
                name="season"
                value={formData.season}
                onChange={handleChange}
                className="glass"
                style={{ width: '100%', padding: '12px', borderRadius: '8px' }}
              >
                {adminData?.currentSeason
                  ? <option value={adminData.currentSeason}>{adminData.currentSeason} (Active)</option>
                  : seasons.map(s => <option key={s.id} value={s.name}>{s.name} {s.isArchived ? '(Archived)' : '(Active)'}</option>)}
                {!adminData?.currentSeason && !seasons.find(s => s.name === 'Season 1') && <option value="Season 1">Season 1</option>}
              </select>
            )}
          </div>

          {error && (
            <div style={{ 
              padding: '12px', 
              background: 'rgba(239, 68, 68, 0.1)', 
              border: '1px solid #ef4444',
              borderRadius: '8px',
              color: '#ef4444',
              marginBottom: '20px',
              fontSize: '0.9rem'
            }}>
              {error}
            </div>
          )}

          {successMessage && (
            <div style={{
              padding: '12px',
              background: 'rgba(34, 197, 94, 0.12)',
              border: '1px solid var(--success)',
              borderRadius: '8px',
              color: 'var(--success)',
              marginBottom: '20px',
              fontSize: '0.9rem',
              fontWeight: 700,
              textAlign: 'center'
            }}>
              {successMessage}
            </div>
          )}

          <div style={{
            display: 'grid',
            gridTemplateColumns: '1fr auto 1fr',
            alignItems: 'center',
            gap: '15px',
            marginBottom: '30px',
            background: 'var(--bg-secondary)',
            padding: '20px',
            borderRadius: '12px',
            border: '1px solid var(--border)'
          }} className="match-players-grid">
            <div style={{ textAlign: 'center' }}>
              <label style={{ fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '1px', color: 'var(--text-muted)', display: 'block', marginBottom: '8px' }}>
                {formData.gameType === 'Doubles League' ? 'Home Team 🏠' : 'You'}
              </label>
              <div style={{ display: 'grid', gap: '8px' }}>
                {formData.gameType === 'Doubles League' ? (
                  <select
                    name="team1Id"
                    value={formData.team1Id || ''}
                    onChange={handleChange}
                    required
                    style={{ width: '100%', padding: '12px', borderRadius: '8px', background: 'var(--bg-primary)', border: '2px solid var(--accent-cyan)', color: 'var(--text)', fontWeight: 800 }}
                  >
                    <option value="">Select Home Team...</option>
                    {openLeagueDuos.length === 0 ? (
                      <option value="" disabled>No teams found (Create teams in Doubles League)</option>
                    ) : (
                      openLeagueDuos.map(d => (
                        <option key={d.id} value={d.id}>{getDuoOptionLabel(d)}</option>
                      ))
                    )}
                  </select>
                ) : (
                  <div style={{
                    padding: '12px',
                    background: 'var(--bg-primary)',
                    borderRadius: '8px',
                    fontWeight: 'bold',
                    border: '1px solid var(--border)',
                    color: 'var(--accent-cyan)'
                  }}>
                    {currentUserName}
                  </div>
                )}
              </div>
            </div>

            <div style={{ fontSize: '1.2rem', fontWeight: 'bold', color: 'var(--text-muted)' }}>VS</div>

            <div style={{ textAlign: 'center' }}>
              <label style={{ fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '1px', color: 'var(--text-muted)', display: 'block', marginBottom: '8px' }}>
                {formData.gameType === 'Doubles League' ? 'Away Team ✈️' : formData.gameType === 'Cup' ? 'Select Match' : 'Opponent'}
              </label>
              <div style={{ display: 'grid', gap: '8px' }}>
                {formData.gameType === 'Doubles League' ? (
                  <select
                    name="opponent"
                    value={formData.opponent || ''}
                    onChange={handleChange}
                    required
                    style={{ width: '100%', padding: '12px', borderRadius: '8px', background: 'var(--bg-primary)', border: '2px solid var(--accent-cyan)', color: 'var(--text)', fontWeight: 800 }}
                  >
                    <option value="">Select Away Team...</option>
                    {openLeagueDuos.length === 0 ? (
                      <option value="" disabled>No teams found (Create teams in Doubles League)</option>
                    ) : (
                      openLeagueDuos.filter(d => d.id !== formData.team1Id).map(d => (
                        <option key={d.id} value={d.id}>{getDuoOptionLabel(d)}</option>
                      ))
                    )}
                  </select>
                ) : formData.gameType === 'Cup' ? (
                  <select
                    name="opponent"
                    value={formData.opponent}
                    onChange={handleChange}
                    required
                    disabled={!!selectedFixture}
                    style={{
                      width: '100%',
                      padding: '12px',
                      borderRadius: '8px',
                      background: 'var(--bg-primary)',
                      border: '2px solid var(--accent-cyan)',
                      color: 'var(--text)',
                      fontWeight: 800,
                      opacity: selectedFixture ? 0.8 : 1,
                      cursor: selectedFixture ? 'not-allowed' : 'pointer'
                    }}
                  >
                    {cupFixtures.length === 0 ? (
                      <option value="">No active cup matches found</option>
                    ) : (
                      <>
                        {cupFixtures.length > 1 && <option value="">Choose your match...</option>}
                        {cupFixtures.sort((a,b) => (a.cupName || '').localeCompare(b.cupName || '')).map(f => {
                          const cupsData = (typeof getCups === 'function') ? getCups() : []
                          const cup = Array.isArray(cupsData) ? cupsData.find(c => String(c.id) === String(f.cupId)) : null

                          const p1Id = f.player1Id || f.player1
                          const p2Id = f.player2Id || f.player2

                          const getCompetitorLabel = (id, cObj) => {
                            if (!id) return 'TBD'
                            if (cObj?.isDoubles || cObj?.customTeams) {
                              const customTeam = (cObj.customTeams || []).find(t => String(t.id) === String(id))
                              if (customTeam) {
                                if (customTeam.teamName) return customTeam.teamName
                                const u1 = allUsers.find(u => String(u.id) === String(customTeam.p1Id))
                                const u2 = allUsers.find(u => String(u.id) === String(customTeam.p2Id))
                                if (u1 && u2) return `${u1.username} & ${u2.username}`
                              }
                              for (const c of cupsData) {
                                const t = (c.customTeams || []).find(team => String(team.id) === String(id))
                                if (t) {
                                  if (t.teamName) return t.teamName
                                  const u1 = allUsers.find(u => String(u.id) === String(t.p1Id))
                                  const u2 = allUsers.find(u => String(u.id) === String(t.p2Id))
                                  if (u1 && u2) return `${u1.username} & ${u2.username}`
                                }
                              }
                              const duo = openLeagueDuos.find(d => String(d.id) === String(id))
                              if (duo) {
                                if (duo.teamName) return duo.teamName
                                const u1 = allUsers.find(u => String(u.id) === String(duo.p1Id))
                                const u2 = allUsers.find(u => String(u.id) === String(duo.p2Id))
                                if (u1 && u2) return `${u1.username} & ${u2.username}`
                              }
                            }
                            const u = allUsers.find(user => String(user.id) === String(id))
                            return u?.username || u?.name || (id.length > 20 ? 'Team' : id)
                          }

                          const p1Name = getCompetitorLabel(p1Id, cup)
                          const p2Name = getCompetitorLabel(p2Id, cup)

                          const getRoundNameShort = (round) => {
                            if (round === 0) return 'Groups'
                            return `R${round}`
                          }

                          const label = `${cup?.name?.substring(0, 15) || 'Cup'} - ${getRoundNameShort(f.round)}: ${p1Name} vs ${p2Name}`

                          return (
                            <option key={f.id} value={f.id}>
                              {label}
                            </option>
                          )
                        })}
                      </>
                    )}
                  </select>
                ) : (
                  <UserSearchSelect
                    users={opponentOptions}
                    selectedId={formData.opponent}
                    onSelect={id => handleChange({ target: { name: 'opponent', value: id } })}
                    placeholder="Search by name..."
                    label=""
                    onQueryChange={searchUsers}
                  />
                )}
              </div>
            </div>
          </div>

          {formData.gameType === 'Cup' && (
            <div className="card glass" style={{ padding: '16px', marginBottom: '20px', border: '1px solid var(--accent-cyan)' }}>
              <label style={{ fontWeight: '700', marginBottom: '10px', display: 'block', color: 'var(--accent-cyan)' }}>Cup Match Format</label>
              <div style={{ display: 'flex', gap: '20px' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontWeight: 600 }}>
                  <input
                    type="radio"
                    name="cupFormatType"
                    value="legs"
                    checked={formData.cupFormatType !== 'sets'}
                    onChange={() => setFormData(prev => ({ ...prev, cupFormatType: 'legs' }))}
                    style={{ width: '18px', height: '18px' }}
                  />
                  <span>Best of Legs</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontWeight: 600 }}>
                  <input
                    type="radio"
                    name="cupFormatType"
                    value="sets"
                    checked={formData.cupFormatType === 'sets'}
                    onChange={() => setFormData(prev => ({ ...prev, cupFormatType: 'sets' }))}
                    style={{ width: '18px', height: '18px' }}
                  />
                  <span>Best of Sets (and Legs)</span>
                </label>
              </div>
            </div>
          )}

          {formData.gameType === 'Cup' && formData.cupFormatType === 'sets' && (
            <div style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '20px',
              marginBottom: '20px'
            }}>
              <div className="form-group">
                <label style={{ fontWeight: '600', marginBottom: '8px', display: 'block' }}>Your Sets Won</label>
                <input
                  type="number"
                  name="yourSets"
                  value={formData.yourSets}
                  onChange={handleChange}
                  min="0"
                  style={{ fontSize: '1.2rem', textAlign: 'center', padding: '15px' }}
                  placeholder="0"
                />
              </div>
              <div className="form-group">
                <label style={{ fontWeight: '600', marginBottom: '8px', display: 'block' }}>Opponent Sets Won</label>
                <input
                  type="number"
                  name="opponentSets"
                  value={formData.opponentSets}
                  onChange={handleChange}
                  min="0"
                  style={{ fontSize: '1.2rem', textAlign: 'center', padding: '15px' }}
                  placeholder="0"
                />
              </div>
            </div>
          )}

          {/* Quick 1-Tap Score Presets for Best of 12, 10, 8, 7, 5 */}
          <div style={{ marginBottom: '24px', background: 'rgba(255,255,255,0.03)', padding: '16px', borderRadius: '14px', border: '1px solid rgba(255,255,255,0.08)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap', gap: '6px' }}>
              <label style={{ fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.5px', color: 'var(--accent-cyan)', fontWeight: 800, margin: 0 }}>
                ⚡ Quick Score Presets (1-Tap Fill)
              </label>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 700 }}>
                Format: Best of {formData.bestOf || '12'} / First to {formData.firstTo || '7'}
              </span>
            </div>

            {/* Dynamic & Common Preset Groups */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {/* Best of 12 Group (First to 7 or Draw 6-6) */}
              {(String(formData.bestOf) === '12' || String(formData.firstTo) === '7' || formData.gameType === 'League') && (
                <div>
                  <div style={{ fontSize: '0.7rem', color: '#fbbf24', fontWeight: 800, marginBottom: '6px', textTransform: 'uppercase' }}>
                    🏆 Best of 12 (First to 7 / 6-6 Draw)
                  </div>
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    {[
                      [7, 0], [7, 1], [7, 2], [7, 3], [7, 4], [7, 5], [6, 6],
                      [5, 7], [4, 7], [3, 7], [2, 7], [1, 7], [0, 7]
                    ].map(([ys, os]) => {
                      const isSelected = String(formData.yourScore) === String(ys) && String(formData.opponentScore) === String(os);
                      const isDraw = ys === os;
                      return (
                        <button
                          key={`b12-${ys}-${os}`}
                          type="button"
                          onClick={() => setQuickScore(ys, os)}
                          style={{
                            padding: '6px 12px',
                            borderRadius: '8px',
                            fontWeight: 800,
                            fontSize: '0.82rem',
                            cursor: 'pointer',
                            background: isSelected
                              ? 'linear-gradient(135deg, var(--accent-primary), #6344ef)'
                              : isDraw ? 'rgba(251, 191, 36, 0.15)' : 'rgba(255,255,255,0.06)',
                            border: isSelected
                              ? '1px solid var(--accent-primary)'
                              : isDraw ? '1px solid rgba(251, 191, 36, 0.4)' : '1px solid rgba(255,255,255,0.12)',
                            color: isSelected ? '#ffffff' : isDraw ? '#fbbf24' : 'var(--text-primary)',
                            boxShadow: isSelected ? '0 4px 12px rgba(217, 70, 239, 0.35)' : 'none',
                            transition: 'all 0.15s ease'
                          }}
                        >
                          {ys} - {os}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Best of 10 Group (First to 6 or Draw 5-5) */}
              {(String(formData.bestOf) === '10' || String(formData.firstTo) === '6' || formData.gameType === 'League') && (
                <div>
                  <div style={{ fontSize: '0.7rem', color: '#38bdf8', fontWeight: 800, marginBottom: '6px', textTransform: 'uppercase' }}>
                    🎯 Best of 10 (First to 6 / 5-5 Draw)
                  </div>
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    {[
                      [6, 0], [6, 1], [6, 2], [6, 3], [6, 4], [5, 5],
                      [4, 6], [3, 6], [2, 6], [1, 6], [0, 6]
                    ].map(([ys, os]) => {
                      const isSelected = String(formData.yourScore) === String(ys) && String(formData.opponentScore) === String(os);
                      const isDraw = ys === os;
                      return (
                        <button
                          key={`b10-${ys}-${os}`}
                          type="button"
                          onClick={() => setQuickScore(ys, os)}
                          style={{
                            padding: '6px 12px',
                            borderRadius: '8px',
                            fontWeight: 800,
                            fontSize: '0.82rem',
                            cursor: 'pointer',
                            background: isSelected
                              ? 'linear-gradient(135deg, var(--accent-primary), #6344ef)'
                              : isDraw ? 'rgba(251, 191, 36, 0.15)' : 'rgba(255,255,255,0.06)',
                            border: isSelected
                              ? '1px solid var(--accent-primary)'
                              : isDraw ? '1px solid rgba(251, 191, 36, 0.4)' : '1px solid rgba(255,255,255,0.12)',
                            color: isSelected ? '#ffffff' : isDraw ? '#fbbf24' : 'var(--text-primary)',
                            boxShadow: isSelected ? '0 4px 12px rgba(217, 70, 239, 0.35)' : 'none',
                            transition: 'all 0.15s ease'
                          }}
                        >
                          {ys} - {os}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Best of 8 Group (First to 5 or Draw 4-4) */}
              {(String(formData.bestOf) === '8' || String(formData.firstTo) === '5' || formData.gameType === 'League') && (
                <div>
                  <div style={{ fontSize: '0.7rem', color: '#e879f9', fontWeight: 800, marginBottom: '6px', textTransform: 'uppercase' }}>
                    🔥 Best of 8 (First to 5 / 4-4 Draw)
                  </div>
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    {[
                      [5, 0], [5, 1], [5, 2], [5, 3], [4, 4],
                      [3, 5], [2, 5], [1, 5], [0, 5]
                    ].map(([ys, os]) => {
                      const isSelected = String(formData.yourScore) === String(ys) && String(formData.opponentScore) === String(os);
                      const isDraw = ys === os;
                      return (
                        <button
                          key={`b8-${ys}-${os}`}
                          type="button"
                          onClick={() => setQuickScore(ys, os)}
                          style={{
                            padding: '6px 12px',
                            borderRadius: '8px',
                            fontWeight: 800,
                            fontSize: '0.82rem',
                            cursor: 'pointer',
                            background: isSelected
                              ? 'linear-gradient(135deg, var(--accent-primary), #6344ef)'
                              : isDraw ? 'rgba(251, 191, 36, 0.15)' : 'rgba(255,255,255,0.06)',
                            border: isSelected
                              ? '1px solid var(--accent-primary)'
                              : isDraw ? '1px solid rgba(251, 191, 36, 0.4)' : '1px solid rgba(255,255,255,0.12)',
                            color: isSelected ? '#ffffff' : isDraw ? '#fbbf24' : 'var(--text-primary)',
                            boxShadow: isSelected ? '0 4px 12px rgba(217, 70, 239, 0.35)' : 'none',
                            transition: 'all 0.15s ease'
                          }}
                        >
                          {ys} - {os}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Best of 7 & 5 Short Formats */}
              <div>
                <div style={{ fontSize: '0.7rem', color: '#10b981', fontWeight: 800, marginBottom: '6px', textTransform: 'uppercase' }}>
                  ⚡ Short Formats (Best of 7 & 5)
                </div>
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  {[
                    [4, 0], [4, 1], [4, 2], [4, 3], [3, 4], [2, 4], [1, 4], [0, 4],
                    [3, 0], [3, 1], [3, 2], [2, 3], [1, 3], [0, 3]
                  ].map(([ys, os]) => {
                    const isSelected = String(formData.yourScore) === String(ys) && String(formData.opponentScore) === String(os);
                    return (
                      <button
                        key={`b7-${ys}-${os}`}
                        type="button"
                        onClick={() => setQuickScore(ys, os)}
                        style={{
                          padding: '6px 12px',
                          borderRadius: '8px',
                          fontWeight: 800,
                          fontSize: '0.82rem',
                          cursor: 'pointer',
                          background: isSelected
                            ? 'linear-gradient(135deg, var(--accent-primary), #6344ef)'
                            : 'rgba(255,255,255,0.06)',
                          border: isSelected
                            ? '1px solid var(--accent-primary)'
                            : '1px solid rgba(255,255,255,0.12)',
                          color: isSelected ? '#ffffff' : 'var(--text-primary)',
                          boxShadow: isSelected ? '0 4px 12px rgba(217, 70, 239, 0.35)' : 'none',
                          transition: 'all 0.15s ease'
                        }}
                      >
                        {ys} - {os}
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
          </div>

          <div style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '16px',
            marginBottom: '30px'
          }}>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label style={{ fontWeight: '700', marginBottom: '8px', display: 'block' }}>
                {formData.gameType === 'Doubles League' ? 'Home Legs Won 🏠' : 'Your Legs Won'}
              </label>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => adjustScore('yourScore', -1)}
                  style={{
                    width: '44px',
                    height: '48px',
                    borderRadius: '10px',
                    background: 'rgba(255,255,255,0.08)',
                    border: '1px solid rgba(255,255,255,0.15)',
                    color: '#fff',
                    fontSize: '1.4rem',
                    fontWeight: 900,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    userSelect: 'none'
                  }}
                >
                  −
                </button>
                <input
                  type="number"
                  name="yourScore"
                  value={formData.yourScore}
                  onChange={handleChange}
                  min="0"
                  required
                  style={{ fontSize: '1.4rem', fontWeight: 900, textAlign: 'center', padding: '10px', height: '48px' }}
                  placeholder="0"
                />
                <button
                  type="button"
                  onClick={() => adjustScore('yourScore', 1)}
                  style={{
                    width: '44px',
                    height: '48px',
                    borderRadius: '10px',
                    background: 'rgba(56, 189, 248, 0.25)',
                    border: '1px solid rgba(56, 189, 248, 0.5)',
                    color: '#38bdf8',
                    fontSize: '1.4rem',
                    fontWeight: 900,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    userSelect: 'none'
                  }}
                >
                  +
                </button>
              </div>
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label style={{ fontWeight: '700', marginBottom: '8px', display: 'block' }}>
                {formData.gameType === 'Doubles League' ? 'Away Legs Won ✈️' : 'Opponent Legs Won'}
              </label>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => adjustScore('opponentScore', -1)}
                  style={{
                    width: '44px',
                    height: '48px',
                    borderRadius: '10px',
                    background: 'rgba(255,255,255,0.08)',
                    border: '1px solid rgba(255,255,255,0.15)',
                    color: '#fff',
                    fontSize: '1.4rem',
                    fontWeight: 900,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    userSelect: 'none'
                  }}
                >
                  −
                </button>
                <input
                  type="number"
                  name="opponentScore"
                  value={formData.opponentScore}
                  onChange={handleChange}
                  min="0"
                  required
                  style={{ fontSize: '1.4rem', fontWeight: 900, textAlign: 'center', padding: '10px', height: '48px' }}
                  placeholder="0"
                />
                <button
                  type="button"
                  onClick={() => adjustScore('opponentScore', 1)}
                  style={{
                    width: '44px',
                    height: '48px',
                    borderRadius: '10px',
                    background: 'rgba(56, 189, 248, 0.25)',
                    border: '1px solid rgba(56, 189, 248, 0.5)',
                    color: '#38bdf8',
                    fontSize: '1.4rem',
                    fontWeight: 900,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    userSelect: 'none'
                  }}
                >
                  +
                </button>
              </div>
            </div>
          </div>

          <div style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '20px',
            marginBottom: '30px',
            padding: '20px',
            background: 'var(--bg-secondary)',
            borderRadius: '12px'
          }}>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label style={{ fontSize: '0.85rem' }}>{formData.gameType === 'Cup' ? `Best of (${formData.cupFormatType === 'sets' ? 'sets' : 'legs'})` : 'Best of (legs)'}</label>
              {formData.gameType === 'League' ? (
                <div style={{ padding: '10px 12px', borderRadius: '8px', background: 'var(--bg-primary)', border: '1px solid var(--border)', fontWeight: 700 }}>
                  Best of {formData.bestOf} {leagueFormat?.noDraw ? '(no draws)' : ''}
                </div>
              ) : (
                <select name="bestOf" value={formData.bestOf} onChange={handleChange} style={{ background: 'var(--bg-primary)' }}>
                  <option value="1">Best of 1</option>
                  <option value="3">Best of 3</option>
                  <option value="5">Best of 5</option>
                  <option value="7">Best of 7</option>
                  <option value="8">Best of 8</option>
                  <option value="9">Best of 9</option>
                  <option value="10">Best of 10</option>
                  <option value="11">Best of 11</option>
                  <option value="12">Best of 12</option>
                  <option value="13">Best of 13</option>
                  <option value="15">Best of 15</option>
                </select>
              )}
            </div>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label style={{ fontSize: '0.85rem' }}>{formData.gameType === 'Cup' ? `First to (${formData.cupFormatType === 'sets' ? 'sets' : 'legs'})` : 'First to (legs)'}</label>
              {formData.gameType === 'League' ? (
                <div style={{ padding: '10px 12px', borderRadius: '8px', background: 'var(--bg-primary)', border: '1px solid var(--border)', fontWeight: 700 }}>
                  First to {formData.firstTo} legs
                </div>
              ) : (
                <input
                  type="number"
                  name="firstTo"
                  value={formData.firstTo}
                  onChange={handleChange}
                  min="1"
                  style={{ background: 'var(--bg-primary)' }}
                />
              )}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px', marginBottom: '30px' }}>
            <div style={{
              padding: '20px',
              background: 'rgba(77, 168, 218, 0.05)',
              borderRadius: '12px',
              border: '1px solid rgba(77, 168, 218, 0.2)'
            }}>
              <h4 style={{ marginBottom: '15px', color: 'var(--accent-cyan)', fontSize: '0.9rem', textTransform: 'uppercase' }}>Your Stats</h4>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label style={{ fontSize: '0.8rem' }}>180s</label>
                  <input
                    type="number"
                    name="your180s"
                    value={formData.your180s}
                    onChange={handleChange}
                    min="0"
                    placeholder="0"
                  />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label style={{ fontSize: '0.8rem' }}>3-Dart Average</label>
                  <input
                    type="number"
                    step="0.01"
                    name="yourAvg"
                    value={formData.yourAvg}
                    onChange={handleChange}
                    min="0"
                    placeholder="0.00"
                    required={formData.gameType === 'Cup'}
                  />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label style={{ fontSize: '0.8rem' }}>9-Dart Average</label>
                  <input
                    type="number"
                    step="0.01"
                    name="your9DartAvg"
                    value={formData.your9DartAvg}
                    onChange={handleChange}
                    min="0"
                    placeholder="0.00"
                  />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label style={{ fontSize: '0.8rem' }}>Highest Checkout</label>
                  <input
                    type="number"
                    name="yourHighestCheckout"
                    value={formData.yourHighestCheckout}
                    onChange={handleChange}
                    min="0"
                    placeholder="0"
                  />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                    <label style={{ fontSize: '0.8rem' }}>Checkout Success %</label>
                    <input
                      type="number"
                      name="yourDoubleSuccess"
                      value={formData.yourDoubleSuccess}
                      onChange={handleChange}
                      min="0"
                      max="100"
                      step="0.01"
                      placeholder="0"
                    />
                  </div>
              </div>
            </div>

            <div style={{
              padding: '20px',
              background: 'rgba(255, 255, 255, 0.03)',
              borderRadius: '12px',
              border: '1px solid var(--border)'
            }}>
              <h4 style={{ marginBottom: '15px', color: 'var(--text-muted)', fontSize: '0.9rem', textTransform: 'uppercase' }}>Opponent Stats</h4>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label style={{ fontSize: '0.8rem' }}>180s</label>
                  <input
                    type="number"
                    name="opponent180s"
                    value={formData.opponent180s}
                    onChange={handleChange}
                    min="0"
                    placeholder="0"
                  />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label style={{ fontSize: '0.8rem' }}>3-Dart Average</label>
                  <input
                    type="number"
                    step="0.01"
                    name="opponentAvg"
                    value={formData.opponentAvg}
                    onChange={handleChange}
                    min="0"
                    placeholder="0.00"
                    required={formData.gameType === 'Cup'}
                  />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label style={{ fontSize: '0.8rem' }}>9-Dart Average</label>
                  <input
                    type="number"
                    step="0.01"
                    name="opponent9DartAvg"
                    value={formData.opponent9DartAvg}
                    onChange={handleChange}
                    min="0"
                    placeholder="0.00"
                  />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label style={{ fontSize: '0.8rem' }}>Highest Checkout</label>
                  <input
                    type="number"
                    name="opponentHighestCheckout"
                    value={formData.opponentHighestCheckout}
                    onChange={handleChange}
                    min="0"
                    placeholder="0"
                  />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                    <label style={{ fontSize: '0.8rem' }}>Checkout Success %</label>
                    <input
                      type="number"
                      name="opponentDoubleSuccess"
                      value={formData.opponentDoubleSuccess}
                      onChange={handleChange}
                      min="0"
                      max="100"
                      step="0.01"
                      placeholder="0"
                    />
                  </div>
              </div>
            </div>
          </div>

          <div className="form-group" style={{ marginBottom: '30px' }}>
            <label style={{ fontSize: '0.9rem', fontWeight: '600', display: 'block', marginBottom: '12px' }}>
              Proof of Result (Photo/Screenshot/Video)
              {isUploadingProof && <span style={{ marginLeft: '10px', color: 'var(--accent-cyan)', fontSize: '0.8rem' }}>• Uploading: {uploadProgress}%</span>}
            </label>
            
            {!formData.proofImage && !formData.proofVideo ? (
              <div
                className="result-proof-picker"
                style={{ 
                  border: '2px dashed var(--border)', 
                  borderRadius: '12px',
                  padding: '30px 20px',
                  textAlign: 'center',
                  cursor: 'pointer',
                  background: 'var(--bg-secondary)',
                  width: '100%',
                  color: 'var(--text)',
                  position: 'relative',
                  overflow: 'hidden'
                }}
              >
                {isUploadingProof && (
                  <div style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    right: 0,
                    bottom: 0,
                    background: 'rgba(0,0,0,0.7)',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    zIndex: 10
                  }}>
                    <div className="spinner" style={{ marginBottom: '10px' }}></div>
                    <div style={{ color: '#fff', fontSize: '0.9rem' }}>Uploading {uploadProgress}%</div>
                  </div>
                )}
                <div className="result-proof-actions" style={{ display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap' }}>
                  <div className="result-proof-native-button result-proof-camera" style={{ flex: 1, minWidth: '120px' }}>
                    <span style={{ fontSize: '0.85rem' }}>📷 Photo</span>
                    <input
                      ref={cameraInputRef}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      aria-label="Take Photo"
                      onClick={(e) => { e.currentTarget.value = '' }}
                      onChange={(e) => handleImageUpload(e, 1)}
                      className="result-proof-input"
                      disabled={isUploadingProof}
                    />
                  </div>
                  <div className="result-proof-native-button result-proof-upload" style={{ flex: 1, minWidth: '120px' }}>
                    <span style={{ fontSize: '0.85rem' }}>📁 Image</span>
                    <input
                      ref={uploadInputRef}
                      type="file"
                      accept="image/*"
                      aria-label="Upload Screenshot"
                      onClick={(e) => { e.currentTarget.value = '' }}
                      onChange={(e) => handleImageUpload(e, 1)}
                      className="result-proof-input"
                      disabled={isUploadingProof}
                    />
                  </div>
                  <div className="result-proof-native-button result-proof-video" style={{ flex: 1, minWidth: '120px', background: 'var(--accent-primary)' }}>
                      <span style={{ fontSize: '0.85rem' }}>🎬 Video</span>
                      <input
                        type="file"
                        accept="video/*"
                        aria-label="Upload Video"
                        onClick={(e) => { e.currentTarget.value = '' }}
                        onChange={handleVideoUpload}
                        className="result-proof-input"
                        disabled={isUploadingProof}
                      />
                    </div>
                </div>
              </div>
            ) : formData.proofImage ? (
              <div style={{ position: 'relative', textAlign: 'center' }}>
                {isUploadingProof && (
                  <div style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    right: 0,
                    bottom: 0,
                    background: 'rgba(0,0,0,0.5)',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: '12px',
                    zIndex: 10
                  }}>
                    <div className="spinner" style={{ marginBottom: '10px' }}></div>
                    <div style={{ color: '#fff', fontSize: '0.9rem', fontWeight: 'bold' }}>{uploadProgress < 100 ? `Sending ${uploadProgress}%` : 'Nearly Done...'}</div>
                  </div>
                )}
                <img
                  src={formData.proofImage} 
                  alt="Proof" 
                  style={{ maxWidth: '100%', maxHeight: '300px', borderRadius: '12px', border: '1px solid var(--border)', opacity: isUploadingProof ? 0.5 : 1 }}
                />
                {!isUploadingProof && (
                  <button
                    type="button"
                    onClick={() => removeImage(1)}
                    style={{
                      position: 'absolute',
                      top: '10px',
                      right: '10px',
                      background: '#ef4444',
                      color: 'white',
                      border: 'none',
                      borderRadius: '50%',
                      width: '32px',
                      height: '32px',
                      cursor: 'pointer',
                      fontSize: '20px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      boxShadow: '0 2px 10px rgba(0,0,0,0.3)'
                    }}
                  >
                    ×
                  </button>
                )}
              </div>
            ) : (
              <div style={{ position: 'relative', textAlign: 'center' }}>
                {isUploadingProof && (
                  <div style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    right: 0,
                    bottom: 0,
                    background: 'rgba(0,0,0,0.5)',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: '12px',
                    zIndex: 10
                  }}>
                    <div className="spinner" style={{ marginBottom: '10px' }}></div>
                    <div style={{ color: '#fff', fontSize: '0.9rem', fontWeight: 'bold' }}>Uploading {uploadProgress}%</div>
                  </div>
                )}
                <video
                  src={formData.proofVideo}
                  controls
                  style={{ maxWidth: '100%', maxHeight: '300px', borderRadius: '12px', border: '1px solid var(--border)', opacity: isUploadingProof ? 0.5 : 1 }}
                />
                {!isUploadingProof && (
                  <button
                    type="button"
                    onClick={() => removeVideo()}
                    style={{
                      position: 'absolute',
                      top: '10px',
                      right: '10px',
                      background: '#ef4444',
                      color: 'white',
                      border: 'none',
                      borderRadius: '50%',
                      width: '32px',
                      height: '32px',
                      cursor: 'pointer',
                      fontSize: '20px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      boxShadow: '0 2px 10px rgba(0,0,0,0.3)'
                    }}
                  >
                    ×
                  </button>
                )}
              </div>
            )}

            {uploadError && <div style={{ color: '#ef4444', fontSize: '0.85rem', marginTop: '8px', textAlign: 'center' }}>⚠️ {uploadError}</div>}
          </div>

          <div className="card glass" style={{ marginBottom: '30px', padding: '20px', border: '1px solid var(--accent-cyan)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '12px' }}>
              <input
                type="checkbox"
                id="isHighlight"
                checked={formData.isHighlight}
                onChange={(e) => setFormData(prev => ({ ...prev, isHighlight: e.target.checked }))}
                style={{ width: '20px', height: '20px' }}
              />
              <label htmlFor="isHighlight" style={{ fontWeight: 'bold', color: 'var(--accent-cyan)' }}>Add to my High Finish Videos 🎬</label>
            </div>
            {formData.isHighlight && (
              <div style={{ display: 'grid', gap: '12px' }}>
                <input
                  placeholder="Highlight Title (e.g. My first 180!)"
                  value={formData.highlightTitle}
                  onChange={(e) => setFormData(prev => ({ ...prev, highlightTitle: e.target.value }))}
                  style={{ width: '100%', padding: '10px', borderRadius: '8px', background: 'var(--bg-primary)', border: '1px solid var(--border)' }}
                />

                <div style={{ padding: '12px', background: 'rgba(255,255,255,0.03)', borderRadius: '12px', border: '1px solid var(--border)' }}>
                  <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '8px', display: 'block' }}>
                    Upload MP4 Highlight 🎬
                    {isUploadingHighlight && <span style={{ color: 'var(--accent-cyan)', marginLeft: '8px' }}>• {hlUploadProgress}%</span>}
                  </label>
                  {formData.highlightVideoUrl ? (
                    <div style={{ position: 'relative' }}>
                      <video src={formData.highlightVideoUrl} style={{ width: '100%', maxHeight: '150px', borderRadius: '8px' }} controls />
                      <button
                        type="button"
                        onClick={() => {
                          setFormData(prev => ({ ...prev, highlightVideoFile: null, highlightVideoUrl: '' }))
                          setHlVideoUrl('')
                          setHlUploadProgress(0)
                        }}
                        style={{ position: 'absolute', top: -10, right: -10, background: '#ef4444', color: '#fff', border: 'none', borderRadius: '50%', width: '24px', height: '24px', cursor: 'pointer' }}
                      >
                        ×
                      </button>
                    </div>
                  ) : (
                    <input
                      type="file"
                      accept="video/mp4,video/x-m4v,video/*"
                      onChange={handleHighlightVideoUpload}
                      style={{ fontSize: '0.8rem' }}
                    />
                  )}
                </div>

                <input
                  placeholder="Or paste Video URL (YouTube/TikTok/Spotify)"
                  value={formData.highlightUrl}
                  onChange={(e) => setFormData(prev => ({ ...prev, highlightUrl: e.target.value }))}
                  style={{ width: '100%', padding: '10px', borderRadius: '8px', background: 'var(--bg-primary)', border: '1px solid var(--border)' }}
                />
              </div>
            )}
          </div>

          <button 
            type="submit"
            className={`btn ${submitted ? 'btn-success' : 'btn-primary'} btn-block`}
            disabled={submitted || isSubmitting || user?.isGuest}
            style={{
              padding: '20px',
              fontSize: '1.1rem',
              fontWeight: '700',
              borderRadius: '12px',
              position: 'relative',
              overflow: 'hidden',
              minHeight: '80px',
              transition: 'all 0.3s ease'
            }}
          >
            {isSubmitting ? (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '10px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <div className="spinner" style={{ width: '24px', height: '24px', border: '3px solid rgba(255,255,255,0.3)', borderTopColor: '#fff' }}></div>
                  <div style={{ textAlign: 'left' }}>
                    <div style={{ fontSize: '1rem', lineHeight: 1.2 }}>
                      {uploadProgress > 0 && uploadProgress < 100 ? `Sending Video... ${uploadProgress}%` : 'Saving Results...'}
                    </div>
                    <div style={{ fontSize: '0.75rem', opacity: 0.8, fontWeight: '400', marginTop: '2px' }}>
                      {successMessage || (uploadProgress > 0 ? 'This may take a moment' : 'Finalizing match data')}
                    </div>
                  </div>
                </div>
                {uploadProgress > 0 && uploadProgress < 100 && (
                  <div style={{ width: '100%', height: '6px', background: 'rgba(255,255,255,0.15)', borderRadius: '3px', overflow: 'hidden' }}>
                    <div style={{
                      width: `${uploadProgress}%`,
                      height: '100%',
                      background: 'var(--accent-cyan)',
                      boxShadow: '0 0 10px var(--accent-cyan)',
                      transition: 'width 0.4s cubic-bezier(0.4, 0, 0.2, 1)'
                    }}></div>
                  </div>
                )}
              </div>
            ) : submitted ? (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px' }}>
                <span style={{ fontSize: '1.5rem' }}>✅</span>
                <span>Submitted Successfully!</span>
              </div>
            ) : user?.isGuest ? (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px' }}>
                <span style={{ fontSize: '1.2rem' }}>🔒</span>
                <span>Sign In Required to Submit</span>
              </div>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px' }}>
                <span style={{ fontSize: '1.2rem' }}>🚀</span>
                <span>Submit Match Result</span>
              </div>
            )}
          </button>

          <p style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.8rem', marginTop: '15px' }}>
            Results are sent to admins for approval
          </p>

          <div style={{ textAlign: 'center', marginTop: '30px', paddingTop: '15px', borderTop: '1px solid rgba(255,255,255,0.1)', fontSize: '0.8rem', color: '#fca5a5', fontWeight: 800, letterSpacing: '0.5px', position: 'relative', zIndex: 1 }}>
            🎄 May your trebles land true and your checkouts be high! Happy Holidays from Elite Arrows 🎯🎁
          </div>
        </form>
      </div>

      {userSubmittedResults.length > 0 && (
        <div className="card" style={{ marginTop: '30px', padding: '20px' }}>
          <h3 className="card-title" style={{ fontSize: '1.1rem', marginBottom: '20px' }}>Your Recent Submissions</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {userSubmittedResults.map(result => {
              const statusDisplay = getResultStatusDisplay(result.status)
              const proofUploaded = Boolean(result.proofImage || result.hasProofImage)
              return (
                <div
                  key={result.id || result.firestoreId}
                  style={{
                    padding: '15px',
                    background: 'var(--bg-secondary)',
                    borderRadius: '10px',
                    border: '1px solid var(--border)',
                    display: 'grid',
                    gap: '8px'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', alignItems: 'center' }}>
                    <span style={{ fontWeight: '700', fontSize: '0.95rem' }}>
                      {result.player1} <span style={{ color: 'var(--accent-cyan)' }}>{result.score1}-{result.score2}</span> {result.player2}
                    </span>
                    <span style={{
                      color: statusDisplay.color,
                      fontSize: '0.75rem',
                      fontWeight: 800,
                      textTransform: 'uppercase',
                      padding: '4px 8px',
                      background: 'rgba(0,0,0,0.2)',
                      borderRadius: '4px'
                    }}>
                      {statusDisplay.label}
                    </span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                    <span>{result.gameType} • {result.date}</span>
                    <span>{proofUploaded ? '🖼️ Proof Attached' : '❌ No Proof'}</span>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
