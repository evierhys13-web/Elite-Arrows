export const getActiveCupFixtures = (cupsData, existingResults = []) => {
  if (!Array.isArray(cupsData)) return []
  const syntheticFixtures = []
  const activeCups = cupsData.filter(c => c && c.status !== 'completed')

  activeCups.forEach(cup => {
    if (!Array.isArray(cup.matches)) return

    cup.matches.forEach(m => {
      if (!m || !m.player1 || !m.player2 || m.winner) return

      // Check if result already submitted/approved for this cup match
      const hasResult = existingResults.some(r =>
        String(r.cupId) === String(cup.id) &&
        String(r.matchId || '') === String(m.id) &&
        String(r.status || '').toLowerCase() !== 'rejected'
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
