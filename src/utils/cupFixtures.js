export const isJediOrPadawanCup = (cupOrName) => {
  const name = typeof cupOrName === 'string' ? cupOrName : cupOrName?.name
  const lower = String(name || '').toLowerCase()
  return lower.includes('jedi') || lower.includes('padawan')
}

export const getGroupMatchPairKey = (group, player1, player2) => {
  const pair = [String(player1 || ''), String(player2 || '')].sort().join('|')
  return `${String(group || '')}|${pair}`
}

const isMatchPlayedDefault = (m) => {
  if (!m) return false
  if (m.winner) return true
  const s1 = m.score1
  const s2 = m.score2
  return (
    s1 !== null && s1 !== undefined && s1 !== '' &&
    s2 !== null && s2 !== undefined && s2 !== ''
  )
}

/**
 * For Jedi & Padawan cups, players only play each other once (1x) in the group stage.
 * If an existing cup still has duplicate (e.g. iteration 2) group-stage matches in
 * Firestore, keep any already-played match(es) for a pairing and drop extra unplayed
 * duplicates; if neither has been played, keep only the first (lowest iteration).
 */
export const getEffectiveCupMatches = (cup, isPlayedFn = null) => {
  if (!cup || !Array.isArray(cup.matches)) return []
  if (!isJediOrPadawanCup(cup)) return cup.matches

  const checkPlayed = typeof isPlayedFn === 'function' ? isPlayedFn : isMatchPlayedDefault
  const pairBuckets = new Map()

  cup.matches.forEach((m, idx) => {
    if (!m || m.stage !== 'groups' || !m.player1 || !m.player2) return
    const key = getGroupMatchPairKey(m.group, m.player1, m.player2)
    if (!pairBuckets.has(key)) pairBuckets.set(key, [])
    pairBuckets.get(key).push({ match: m, idx, played: Boolean(checkPlayed(m)) })
  })

  const keptIndices = new Set()
  pairBuckets.forEach((entries) => {
    const playedEntries = entries.filter(e => e.played)
    if (playedEntries.length > 0) {
      playedEntries.forEach(e => keptIndices.add(e.idx))
    } else {
      const sorted = [...entries].sort((a, b) => (Number(a.match.iteration) || 1) - (Number(b.match.iteration) || 1))
      keptIndices.add(sorted[0].idx)
    }
  })

  return cup.matches.filter((m, idx) => {
    if (!m || m.stage !== 'groups' || !m.player1 || !m.player2) return true
    return keptIndices.has(idx)
  })
}

/**
 * Deduplicates unplayed group-stage fixtures for Jedi & Padawan cups so each
 * pairing only appears once and is hidden once that pairing has been played/submitted.
 */
export const dedupeJediPadawanGroupFixtures = (
  fixtures,
  cupsData = [],
  allFixtures = fixtures,
  existingResults = []
) => {
  if (!Array.isArray(fixtures)) return []
  const cupsList = Array.isArray(cupsData) ? cupsData : []
  const allFixturesList = Array.isArray(allFixtures) ? allFixtures : fixtures
  const resultsList = Array.isArray(existingResults) ? existingResults : []

  const cupById = new Map()
  cupsList.forEach(c => {
    if (c && c.id !== undefined && c.id !== null) cupById.set(String(c.id), c)
  })

  const playedPairs = new Set()
  const preferredMatchIdByPair = new Map()

  cupsList.forEach(cup => {
    if (!cup || !isJediOrPadawanCup(cup)) return
    const cupIdStr = String(cup.id)

    const effective = getEffectiveCupMatches(cup)
    effective.forEach(m => {
      if (!m || m.stage !== 'groups' || !m.player1 || !m.player2) return
      const fullKey = `${cupIdStr}|${getGroupMatchPairKey(m.group, m.player1, m.player2)}`
      if (!preferredMatchIdByPair.has(fullKey)) {
        preferredMatchIdByPair.set(fullKey, String(m.id))
      }
      if (isMatchPlayedDefault(m)) {
        playedPairs.add(fullKey)
        playedPairs.add(`${cupIdStr}|${getGroupMatchPairKey('', m.player1, m.player2)}`)
      }
    })
  })

  allFixturesList.forEach(f => {
    if (!f || !f.cupId || f._deleted) return
    const cup = cupById.get(String(f.cupId))
    if (!cup || !isJediOrPadawanCup(cup)) return
    const isGroup = f.stage === 'groups' || Number(f.round) === 0
    if (!isGroup) return
    const status = String(f.status || '').toLowerCase()
    if (!['approved', 'result_submitted', 'completed'].includes(status)) return
    const p1 = f.player1Id || f.player1
    const p2 = f.player2Id || f.player2
    if (!p1 || !p2) return
    playedPairs.add(`${String(cup.id)}|${getGroupMatchPairKey(f.group, p1, p2)}`)
    playedPairs.add(`${String(cup.id)}|${getGroupMatchPairKey('', p1, p2)}`)
  })

  resultsList.forEach(r => {
    if (!r || !r.cupId) return
    const cup = cupById.get(String(r.cupId))
    if (!cup || !isJediOrPadawanCup(cup)) return
    if (String(r.status || '').toLowerCase() === 'rejected') return
    const p1 = r.player1Id || r.player1
    const p2 = r.player2Id || r.player2
    if (!p1 || !p2) return
    const matchedGroupMatch = (cup.matches || []).find(m => m && m.stage === 'groups' && (
      String(m.id) === String(r.matchId || '') ||
      (
        (String(m.player1) === String(p1) && String(m.player2) === String(p2)) ||
        (String(m.player1) === String(p2) && String(m.player2) === String(p1))
      )
    ))
    if (matchedGroupMatch) {
      playedPairs.add(`${String(cup.id)}|${getGroupMatchPairKey(matchedGroupMatch.group, p1, p2)}`)
      playedPairs.add(`${String(cup.id)}|${getGroupMatchPairKey('', p1, p2)}`)
    }
  })

  // Sort so preferred (iteration 1) matchIds win when deduplicating
  const scored = fixtures.map((f, originalIdx) => {
    const cup = f?.cupId ? cupById.get(String(f.cupId)) : null
    const isGroupJedi = cup && isJediOrPadawanCup(cup) && (f.stage === 'groups' || Number(f.round) === 0)
    if (!isGroupJedi) return { f, originalIdx, isGroupJedi: false, priority: 0 }
    const p1 = f.player1Id || f.player1
    const p2 = f.player2Id || f.player2
    const fullKey = `${String(cup.id)}|${getGroupMatchPairKey(f.group, p1, p2)}`
    const preferredId = preferredMatchIdByPair.get(fullKey)
    const isPreferred = preferredId && String(f.matchId || '') === preferredId
    const looksLikeIter2 = /_2_\d+_\d+/.test(String(f.matchId || f.id || ''))
    const priority = isPreferred ? 0 : (looksLikeIter2 ? 2 : 1)
    return { f, originalIdx, isGroupJedi: true, cupIdStr: String(cup.id), p1, p2, fullKey, priority }
  })

  const chosenByPair = new Map()
  scored.forEach(item => {
    if (!item.isGroupJedi || !item.p1 || !item.p2) return
    const looseKey = `${item.cupIdStr}|${getGroupMatchPairKey('', item.p1, item.p2)}`
    if (playedPairs.has(item.fullKey) || playedPairs.has(looseKey)) return
    const existing = chosenByPair.get(item.fullKey)
    if (!existing || item.priority < existing.priority) {
      chosenByPair.set(item.fullKey, item)
    }
  })

  const keptOriginalIndices = new Set()
  chosenByPair.forEach(item => keptOriginalIndices.add(item.originalIdx))

  return scored
    .filter(item => {
      if (!item.isGroupJedi || !item.p1 || !item.p2) return true
      return keptOriginalIndices.has(item.originalIdx)
    })
    .map(item => item.f)
}

export const getActiveCupFixtures = (cupsData, existingResults = []) => {
  if (!Array.isArray(cupsData)) return []
  const syntheticFixtures = []
  const activeCups = cupsData.filter(c => c && c.status !== 'completed')

  activeCups.forEach(cup => {
    if (!Array.isArray(cup.matches)) return

    const cupMatches = getEffectiveCupMatches(cup, m => {
      if (isMatchPlayedDefault(m)) return true
      return existingResults.some(r =>
        String(r.cupId) === String(cup.id) &&
        String(r.status || '').toLowerCase() !== 'rejected' &&
        (
          String(r.matchId || '') === String(m.id) ||
          (m.stage === 'groups' && (
            (String(r.player1Id) === String(m.player1) && String(r.player2Id) === String(m.player2)) ||
            (String(r.player1Id) === String(m.player2) && String(r.player2Id) === String(m.player1))
          ))
        )
      )
    })

    cupMatches.forEach(m => {
      if (!m || !m.player1 || !m.player2 || m.winner) return

      // Check if result already submitted/approved for this cup match
      const hasResult = existingResults.some(r =>
        String(r.cupId) === String(cup.id) &&
        String(r.status || '').toLowerCase() !== 'rejected' &&
        (
          String(r.matchId || '') === String(m.id) ||
          (isJediOrPadawanCup(cup) && m.stage === 'groups' && (
            (String(r.player1Id) === String(m.player1) && String(r.player2Id) === String(m.player2)) ||
            (String(r.player1Id) === String(m.player2) && String(r.player2Id) === String(m.player1))
          ))
        )
      )
      if (hasResult) return

      const fmt = cup.roundFormats?.[m.round || 1] || { startScore: 501, bestOf: 3, firstTo: 2 }
      syntheticFixtures.push({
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
    })
  })

  return syntheticFixtures
}

export const getCompetitorDisplayName = (id, cup, cupsData = [], allUsers = [], openDuos = []) => {
  if (!id) return 'Unknown'
  if (String(id) === 'BYE') return 'BYE'
  const targetCup = (cup?.id ? cupsData.find(c => String(c.id) === String(cup.id)) : null) || cupsData.find(c => c && Array.isArray(c.customTeams) && c.customTeams.some(t => String(t.id) === String(id)))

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

  for (const c of cupsData) {
    const name = searchCustomTeams(c)
    if (name) return name
  }

  const duo = openDuos.find(d => String(d.id) === String(id))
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
