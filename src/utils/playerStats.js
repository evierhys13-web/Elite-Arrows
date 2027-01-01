import { getLeaguePoints, getForfeitWinPoints } from './leagueScoring'
import { getResultEffectiveTime, getResultPlayerId, isLeagueResult, isSuperLeagueResult, isPlayoffResult } from './leagueResults'
import { getResultIdentityKey } from './resultIdentity'
import { getSeasonYear } from './seasonEligibility'

export const DEFAULT_LEAGUE_TABLE_RESET_AT = '2020-01-01T00:00:00.000Z'

const toNumber = (value) => {
  const number = Number(value)
  return Number.isFinite(number) ? number : 0
}

const getResetTime = (adminData) => {
  const resetTimes = [DEFAULT_LEAGUE_TABLE_RESET_AT, adminData?.leagueTableResetAt]
    .map(value => value ? new Date(value).getTime() : 0)
    .filter(value => Number.isFinite(value) && value > 0)
  return resetTimes.length ? Math.max(...resetTimes) : 0
}

const isWithinPeriod = (result, period) => {
  if (!period || period === 'all') return true
  const resultTime = new Date(result.date || result.approvedAt || result.submittedAt || 0).getTime()
  if (!Number.isFinite(resultTime)) return false

  const now = new Date()
  const cutoff = new Date(now)
  if (period === 'week') cutoff.setDate(now.getDate() - 7)
  if (period === 'month') cutoff.setMonth(now.getMonth() - 1)
  if (period === 'quarter') cutoff.setMonth(now.getMonth() - 3)
  if (period === 'year') cutoff.setFullYear(now.getFullYear() - 1)
  return resultTime >= cutoff.getTime()
}

export const resultHasProof = (result) => Boolean(
  result?.proofImage ||
  result?.proof ||
  result?.proofUrl ||
  result?.proofImageUrl ||
  result?.proofFile ||
  result?.hasProofImage
)

export const getApprovedResultsForStats = (results = [], options = {}) => {
  const {
    fixtures = [],
    adminData = null,
    leagueOnly = false,
    superLeagueOnly = false,
    includeReset = true,
    timePeriod = 'all',
    requireProof = false,
    currentSeason = null,
    year = null,
    includePlayoffs = true,
    dedupe = true
  } = options

  const fixturesById = Object.fromEntries(fixtures.map(fixture => [String(fixture.id), fixture]))
  const resetTime = includeReset ? getResetTime(adminData) : 0

  const approvedResults = results.filter(result => {
    if (String(result.status || '').toLowerCase() !== 'approved') return false
    if (result.excludeFromLeague) return false

    if (requireProof && !resultHasProof(result) && !result.forfeit) return false

    if (year && year !== 'all') {
      const targetYear = Number(year)
      const resYear = getSeasonYear(result.season, result.date || result.submittedAt || result.approvedAt)
      if (resYear !== targetYear) return false
    }

    // Apply Soft Reset filter (if resetTime is set)
    if (resetTime > 0) {
      const effectiveTime = getResultEffectiveTime(result)
      if (effectiveTime <= resetTime) return false
    }

    // If explicitly synced to standings by admin, include immediately!
    if (result.syncToStandings === true) {
      return true
    } else if (currentSeason) {
      const resSeason = String(result.season || '').replace(/\s+/g, '').toLowerCase()
      const actSeason = String(currentSeason).replace(/\s+/g, '').toLowerCase()

      const isSeason6Target = actSeason.includes('6') || actSeason.includes('season6') || actSeason.includes('elitearrowsseason6')

      if (isSeason6Target) {
        const isOtherSeason = (resSeason.includes('4') || resSeason.includes('season4') || resSeason.includes('5') || resSeason.includes('season5') || resSeason.includes('1') || resSeason.includes('season1')) && !resSeason.includes('6')
        if (isOtherSeason) return false

        const matchTime = new Date(result.date || result.submittedAt || result.approvedAt || 0).getTime()
        const oct12026 = new Date('2026-10-01T00:00:00.000Z').getTime()
        const nowTime = Date.now()
        if (Number.isFinite(matchTime) && matchTime > 0) {
          if (matchTime < oct12026 || matchTime > nowTime) {
            return false
          }
        }
      } else {
        if (resSeason && resSeason !== actSeason && !resSeason.includes(actSeason) && !actSeason.includes(resSeason)) {
          return false
        }
      }
    }

    if (superLeagueOnly) {
      if (!isSuperLeagueResult(result, fixturesById)) return false
      return isWithinPeriod(result, timePeriod)
    }

    const leagueResult = isLeagueResult(result, fixturesById)
    const playoffResult = isPlayoffResult(result, fixturesById)

    // If we only want league games, exclude playoffs and other types
    if (leagueOnly) {
      if (!leagueResult) return false
      // Defense-in-depth: explicitly exclude any result with cup/tournament markers
      if (result.cupId || result.matchId || result.tournamentId) return false
      const gt = String(result.gameType || '').toLowerCase().trim()
      const nonLeague = ['cup', 'friendly', 'playoff', 'tournament', 'super league', 'champions league', 'friendly league', 'open league']
      if (nonLeague.some(t => gt.includes(t))) return false
    }

    // Fallback check if playoffs are explicitly wanted
    if (!leagueResult && !playoffResult) return false

    return isWithinPeriod(result, timePeriod)
  })

  // Single-source result sets (e.g. a dedicated Firestore fetch) are already unique
  // per document - signature dedup could wrongly merge distinct games.
  if (!dedupe) return approvedResults

  // 2. Merge duplicates based on logical identity as a fallback
  const uniqueResults = []
  const seenIdentities = new Set()

  // Process in reverse (newest first) to keep the most recent version of a result if identity matches
  const sortedByRecency = [...approvedResults].sort((a, b) => {
    const timeA = new Date(a.date || a.submittedAt || 0).getTime()
    const timeB = new Date(b.date || b.submittedAt || 0).getTime()
    return timeB - timeA
  })

  sortedByRecency.forEach(result => {
    const identity = getResultIdentityKey(result)
    if (!seenIdentities.has(identity)) {
      seenIdentities.add(identity)
      uniqueResults.push(result)
    }
  })

  return uniqueResults
}

export const createEmptyPlayerStats = (player = {}) => ({
  id: player.id,
  username: player.username,
  nickname: player.nickname,
  division: player.division || 'Unassigned',
  profilePicture: player.profilePicture,
  played: 0,
  wins: 0,
  losses: 0,
  draws: 0,
  points: 0,
  legsWon: 0,
  legsLost: 0,
  legDiff: 0,
  '180s': 0,
  '170s': 0,
  highestCheckout: 0,
  doubleSuccessTotal: 0,
  doubleSuccessCount: 0,
  doubleSuccess: 0,
  averageTotal: 0,
  averageCount: 0,
  average: 0,
  form: [],
  history: []
})

const addResultToPlayer = (stats, result, playerNumber, opponentScore, score, countsForPoints, scoringOptions = {}, adminData = null) => {
  const submittedStats = result[`player${playerNumber}Stats`] || {}
  const isForfeit = Boolean(result.forfeit)
  const effectiveScore = isForfeit ? 0 : score
  const effectiveOpponentScore = isForfeit ? 0 : opponentScore
  stats.played += 1
  stats.legsWon += effectiveScore
  stats.legsLost += effectiveOpponentScore
  stats.legDiff = stats.legsWon - stats.legsLost
  if (countsForPoints) {
    if (isForfeit) {
      stats.points += score > opponentScore ? getForfeitWinPoints(stats.division, adminData) : 0
    } else {
      stats.points += getLeaguePoints(effectiveScore, effectiveOpponentScore, scoringOptions)
    }
  }

  if (score > opponentScore) {
    stats.wins += 1
    stats.form.push('W')
  } else if (score < opponentScore) {
    stats.losses += 1
    stats.form.push('L')
  } else {
    stats.draws += 1
    stats.form.push('D')
  }

  stats.history.push({
    date: result.date || result.submittedAt,
    score,
    opponentScore,
    '180s': toNumber(submittedStats['180s'] ?? submittedStats._180s),
    highestCheckout: toNumber(submittedStats.highestCheckout)
  })

  stats['180s'] += toNumber(submittedStats['180s'] ?? submittedStats._180s)
  stats['170s'] += toNumber(submittedStats['170s'] ?? submittedStats._170s)
  stats.highestCheckout = Math.max(stats.highestCheckout, toNumber(submittedStats.highestCheckout))

  if (submittedStats.doubleSuccess !== undefined && submittedStats.doubleSuccess !== null && submittedStats.doubleSuccess !== '') {
    stats.doubleSuccessTotal += toNumber(submittedStats.doubleSuccess)
    stats.doubleSuccessCount += 1
    stats.doubleSuccess = Number((stats.doubleSuccessTotal / stats.doubleSuccessCount).toFixed(2))
  }

  const matchAvg = toNumber(submittedStats.avg)
  if (matchAvg > 0) {
    stats.averageTotal += matchAvg
    stats.averageCount += 1
    stats.average = Number((stats.averageTotal / stats.averageCount).toFixed(2))
  }

  const explicitAvg = toNumber(result[`player${playerNumber}ExplicitAverage`])
  if (explicitAvg > 0) stats.average = Math.min(70, explicitAvg)
}

export const derivePlayerStatsFromResults = (users = [], results = [], options = {}) => {
  const {
    fixtures = [],
    adminData = null,
    leagueOnly = false,
    superLeagueOnly = false,
    includeReset = true,
    timePeriod = 'all',
    requireProof = false,
    currentSeason = null,
    includePlayoffs = true
  } = options

  const statsByPlayerId = {}

  if (!Array.isArray(users)) {
    console.warn('derivePlayerStatsFromResults: users is not an array', users)
    return {}
  }

  users.forEach(user => {
    if (user && user.id) {
      statsByPlayerId[String(user.id)] = createEmptyPlayerStats(user)
    }
  })

  const fixturesList = Array.isArray(fixtures) ? fixtures : []
  const fixturesById = Object.fromEntries(fixturesList.map(fixture => [String(fixture.id), fixture]))

  const resultsList = Array.isArray(results) ? results : []
  const approvedResults = getApprovedResultsForStats(resultsList, {
    fixtures: fixturesList,
    adminData,
    leagueOnly,
    superLeagueOnly,
    includeReset,
    timePeriod,
    requireProof,
    currentSeason
  })

  // Sort results by date ascending to get form in correct order
  const sortedResults = [...approvedResults].sort((a, b) => {
    const timeA = new Date(a.date || a.submittedAt || 0).getTime()
    const timeB = new Date(b.date || b.submittedAt || 0).getTime()
    return timeA - timeB
  })

  sortedResults.forEach(result => {
    if (!result) return
    const player1Id = getResultPlayerId(result, 1, users)
    const player2Id = getResultPlayerId(result, 2, users)
    const score1 = toNumber(result.score1)
    const score2 = toNumber(result.score2)

    const isSuper = isSuperLeagueResult(result, fixturesById)
    const isPlayoff = isPlayoffResult(result, fixturesById)

    if (isPlayoff && !includePlayoffs) return

    const countsForPoints = (isSuper || isLeagueResult(result, fixturesById)) && !isPlayoff
    const scoringOptions = { noDrawBonus: isSuper || isPlayoff, noWinBonus: isSuper, isChampionsLeague: isSuper }

    if (player1Id && statsByPlayerId[player1Id]) {
      addResultToPlayer(statsByPlayerId[player1Id], result, 1, score2, score1, countsForPoints, scoringOptions, adminData)
    }
    if (player2Id && statsByPlayerId[player2Id]) {
      addResultToPlayer(statsByPlayerId[player2Id], result, 2, score1, score2, countsForPoints, scoringOptions, adminData)
    }
  })

  // Apply manual stats adjustments (admin overrides)
  // Only apply to Season 1 / Legacy or when viewing Overall (null season)
  const isLegacySeason = !currentSeason || ['season1', '2026', 'legacy'].includes(String(currentSeason).replace(/\s+/g, '').toLowerCase())

  if (isLegacySeason) {
    users.forEach(user => {
      if (user && user.id) {
        const id = String(user.id)
        const overrides = (superLeagueOnly ? user.manualSuperStats : user.manualStats)
        if (overrides && statsByPlayerId[id]) {
          // We treat manual stats as absolute overrides for the main columns if provided
          statsByPlayerId[id].played = overrides.played ?? statsByPlayerId[id].played
          statsByPlayerId[id].wins = overrides.wins ?? statsByPlayerId[id].wins
          statsByPlayerId[id].draws = overrides.draws ?? statsByPlayerId[id].draws
          statsByPlayerId[id].losses = overrides.losses ?? statsByPlayerId[id].losses
          statsByPlayerId[id].points = overrides.points ?? statsByPlayerId[id].points
          statsByPlayerId[id].legsWon = overrides.legsWon ?? statsByPlayerId[id].legsWon
          statsByPlayerId[id].legsLost = overrides.legsLost ?? statsByPlayerId[id].legsLost
          statsByPlayerId[id].legDiff = statsByPlayerId[id].legsWon - statsByPlayerId[id].legsLost
        }
      }
    })
  }

  return statsByPlayerId
}

export const getPersistedPlayerStats = (stats = createEmptyPlayerStats()) => ({
  played: stats.played || 0,
  wins: stats.wins || 0,
  losses: stats.losses || 0,
  draws: stats.draws || 0,
  points: stats.points || 0,
  legsWon: stats.legsWon || 0,
  legsLost: stats.legsLost || 0,
  legDiff: stats.legDiff || 0,
  '180s': stats['180s'] || 0,
  '170s': stats['170s'] || 0,
  highestCheckout: stats.highestCheckout || 0,
  doubleSuccess: stats.doubleSuccess || 0
})
