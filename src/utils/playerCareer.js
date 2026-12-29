/**
 * Player Career State & Persistence
 * Single-player career persona, XP, levels, bot match records, and training drill high scores.
 */

const LOCAL_STORAGE_KEY = 'eliteArrowsPlayerCareer'

export function getInitialCareerState(user) {
  return {
    persona: {
      name: user?.username || user?.name || 'Pro Player',
      nickname: 'The Arrow',
      favoriteDouble: 'D20',
      level: 1,
      xp: 0,
      createdAt: new Date().toISOString(),
    },
    botStats: {
      played: 0,
      wins: 0,
      losses: 0,
      highestBotDefeated: 0,
      history: []
    },
    drillStats: {
      checkout121Best: 121,
      bobs27Best: 27,
      halveItBest: 0,
      scoreTrainingBestAvg: 0,
      aroundClockBestDarts: 999,
      shanghaiBestScore: 0,
      history: []
    }
  }
}

export function loadPlayerCareer(user) {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      return parsed
    }
  } catch (e) {
    console.error('Error loading Player Career state:', e)
  }
  return getInitialCareerState(user)
}

export function savePlayerCareer(state) {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(state))
  } catch (e) {
    console.error('Error saving Player Career state:', e)
  }
}

export function calculateLevelFromXP(totalXP) {
  let level = 1
  let xpNeeded = 250
  let currentXP = totalXP || 0

  while (currentXP >= xpNeeded) {
    currentXP -= xpNeeded
    level += 1
    xpNeeded = level * 250
  }

  return {
    level,
    currentLevelXP: currentXP,
    xpNeededForNextLevel: xpNeeded,
    progressPct: Math.min(100, Math.round((currentXP / xpNeeded) * 100))
  }
}

export function addCareerXP(user, xpAmount, sourceLabel = 'Activity') {
  const state = loadPlayerCareer(user)
  const currentTotalXP = (state.persona.xp || 0) + xpAmount
  state.persona.xp = currentTotalXP

  const levelInfo = calculateLevelFromXP(currentTotalXP)
  state.persona.level = levelInfo.level

  savePlayerCareer(state)
  return { state, levelInfo, xpGained: xpAmount, sourceLabel }
}

export function recordBotMatchResult(user, { botLevel, won, myScore, botScore, myAvg, my180s, myHighestCheckout }) {
  const state = loadPlayerCareer(user)
  state.botStats.played += 1
  if (won) {
    state.botStats.wins += 1
    if (botLevel > state.botStats.highestBotDefeated) {
      state.botStats.highestBotDefeated = botLevel
    }
  } else {
    state.botStats.losses += 1
  }

  const matchRecord = {
    id: `bot_match_${Date.now()}`,
    date: new Date().toISOString(),
    botLevel,
    won,
    myScore,
    botScore,
    myAvg: Math.round((myAvg || 0) * 100) / 100,
    my180s: my180s || 0,
    myHighestCheckout: myHighestCheckout || 0
  }

  state.botStats.history.unshift(matchRecord)
  if (state.botStats.history.length > 50) {
    state.botStats.history.pop()
  }

  // XP Calculations
  let xpEarned = won ? 150 : 50
  xpEarned += (my180s || 0) * 30
  if (myHighestCheckout >= 100) xpEarned += 40
  xpEarned += Math.round(myAvg || 0)

  savePlayerCareer(state)
  return addCareerXP(user, xpEarned, won ? `Defeated Level ${botLevel} Bot` : `Completed Match vs Level ${botLevel} Bot`)
}

export function recordDrillResult(user, drillId, score, extraDetails = {}) {
  const state = loadPlayerCareer(user)
  const stats = state.drillStats

  let isNewBest = false
  if (drillId === '121_checkout') {
    if (score > (stats.checkout121Best || 121)) {
      stats.checkout121Best = score
      isNewBest = true
    }
  } else if (drillId === 'bobs_27') {
    if (score > (stats.bobs27Best || 27)) {
      stats.bobs27Best = score
      isNewBest = true
    }
  } else if (drillId === 'halve_it') {
    if (score > (stats.halveItBest || 0)) {
      stats.halveItBest = score
      isNewBest = true
    }
  } else if (drillId === 'score_training') {
    if (score > (stats.scoreTrainingBestAvg || 0)) {
      stats.scoreTrainingBestAvg = score
      isNewBest = true
    }
  } else if (drillId === 'singles_training') {
    if (score > (stats.singlesTrainingBestPct || 0)) {
      stats.singlesTrainingBestPct = score
      isNewBest = true
    }
  } else if (drillId === 'around_the_clock') {
    if (score < (stats.aroundClockBestDarts || 999)) {
      stats.aroundClockBestDarts = score
      isNewBest = true
    }
  } else if (drillId === 'doubles_training') {
    if (score > (stats.doublesTrainingBestPct || 0)) {
      stats.doublesTrainingBestPct = score
      isNewBest = true
    }
  } else if (drillId === 'random_checkout') {
    if (score > (stats.randomCheckoutBestCount || 0)) {
      stats.randomCheckoutBestCount = score
      isNewBest = true
    }
  } else if (drillId === 'shanghai') {
    if (score > (stats.shanghaiBestScore || 0)) {
      stats.shanghaiBestScore = score
      isNewBest = true
    }
  }

  const drillRecord = {
    id: `drill_${Date.now()}`,
    date: new Date().toISOString(),
    drillId,
    score,
    isNewBest,
    ...extraDetails
  }

  stats.history.unshift(drillRecord)
  if (stats.history.length > 50) {
    stats.history.pop()
  }

  let xpEarned = 75
  if (isNewBest) xpEarned += 75

  savePlayerCareer(state)
  return addCareerXP(user, xpEarned, `Completed Drill (${extraDetails.drillName || 'Training'})`)
}
