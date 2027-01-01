import { useState, useMemo, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContextInternal'
import { useToast } from '../context/ToastContext'
import {
  PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis,
  CartesianGrid, Tooltip, Legend, ResponsiveContainer, AreaChart, Area,
  RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis, LineChart, Line
} from 'recharts'
import { derivePlayerStatsFromResults } from '../utils/playerStats'
import { isLeagueResult } from '../utils/leagueResults'
import { getLeaguePoints, getForfeitWinPoints } from '../utils/leagueScoring'
import { getPlayersWithEffectiveDivisions } from '../utils/leagueStandings'
import Breadcrumbs from '../components/Breadcrumbs'
import CountUp from '../components/CountUp'

const DIVISION_COLORS = {
  'Premier': '#ec4899',
  'Premier Division': '#ec4899',
  'Pro League': '#ec4899',
  'Elite': '#fbbf24',
  'Emerald 1': '#10b981',
  'Emerald 2': '#34d399',
  'Diamond': '#38bdf8',
  'Platinum': '#818cf8',
  'Unassigned': '#6B7280'
}

const DIVISIONS = ['Premier', 'Elite', 'Emerald 1', 'Emerald 2', 'Diamond']

const TOOLTIP_STYLE = {
  background: 'rgba(15, 23, 42, 0.92)',
  border: '1px solid var(--border)',
  borderRadius: '12px',
  fontSize: '12px',
  color: 'var(--text-primary)',
  boxShadow: '0 10px 30px rgba(0,0,0,0.5)',
  backdropFilter: 'blur(8px)'
}

const avgColor = (a) => {
  if (!(a > 0)) return 'var(--text-muted)'
  if (a >= 65) return '#10b981'
  if (a >= 55) return '#fbbf24'
  if (a >= 45) return '#f97316'
  return '#ef4444'
}

function Ring({ value, max, size = 110, stroke = 10, color, label, display }) {
  const pct = Math.min(Math.max((Number(value) / (max || 1)) * 100, 0), 100)
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const off = c - (pct / 100) * c
  return (
    <div style={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={off} />
      </svg>
      <div style={{
        position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center', textAlign: 'center'
      }}>
        <div style={{ fontWeight: 900, fontSize: size * 0.22, color, lineHeight: 1.1 }}>{display ?? value}</div>
        <div style={{ fontSize: 9, color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em', marginTop: 2 }}>{label}</div>
      </div>
    </div>
  )
}

const StatTile = ({ icon, value, label, color, sub }) => (
  <div className="stat-card glass glass-hover" style={{ ...festiveCardStyle, padding: 0, borderRadius: '20px' }}>
    <FestiveLights count={5} />
    <div style={{ padding: '18px 16px', position: 'relative', zIndex: 2 }}>
      <div style={{ position: 'absolute', top: '10px', right: '12px', fontSize: '1.4rem', opacity: 0.35 }}>{icon}</div>
      <div className="stat-value" style={{ color, fontSize: '2rem', marginBottom: '4px' }}>
        {value}
      </div>
      <div className="stat-label" style={{ fontSize: '0.68rem', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 800 }}>{label}</div>
      {sub && <div style={{ fontSize: '0.66rem', color: 'var(--text-muted)', marginTop: '4px' }}>{sub}</div>}
    </div>
  </div>
)

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const formatMonthLabel = (ym) => {
  const [y, m] = String(ym || '').split('-')
  const idx = Number(m) - 1
  if (Number.isNaN(idx) || idx < 0 || idx > 11) return ym
  return `${MONTH_LABELS[idx]} ${String(y).slice(2)}`
}

const seasonIndexOf = (name) => {
  const m = String(name || '').match(/(\d+)/)
  return m ? parseInt(m[1], 10) : 0
}

const buildMonthlyMetrics = (resultRows, pickStats) => {
  const monthly = {}
  resultRows.forEach(r => {
    const matchDate = r.date || r.submittedAt || r.approvedAt
    const month = String(matchDate || '').substring(0, 7)
    if (!month || month.length !== 7) return
    if (!monthly[month]) monthly[month] = { month, avgSum: 0, avgCount: 0, nineSum: 0, nineCount: 0, coMax: 0, dsSum: 0, dsCount: 0 }
    const row = monthly[month]
    const picked = pickStats(r)
    ;(Array.isArray(picked) ? picked : [picked]).forEach(s => {
      if (!s) return
      const avg = Number(s.avg || 0)
      if (avg > 0) { row.avgSum += avg; row.avgCount++ }
      const nine = Number(s.nineDartAvg || 0)
      if (nine > 0) { row.nineSum += nine; row.nineCount++ }
      const co = Number(s.highestCheckout || 0)
      if (co > row.coMax) row.coMax = co
      const ds = Number(s.doubleSuccess)
      if (Number.isFinite(ds)) { row.dsSum += ds; row.dsCount++ }
    })
  })
  return Object.values(monthly).sort((a, b) => a.month.localeCompare(b.month)).map(m => ({
    label: formatMonthLabel(m.month),
    avg: m.avgCount ? Number((m.avgSum / m.avgCount).toFixed(2)) : 0,
    nineDart: m.nineCount ? Number((m.nineSum / m.nineCount).toFixed(2)) : 0,
    checkout: m.coMax || 0,
    checkoutPct: m.dsCount ? Number((m.dsSum / m.dsCount).toFixed(1)) : 0
  }))
}

const festiveCardStyle = {
  position: 'relative',
  overflow: 'hidden',
  background: 'linear-gradient(135deg, rgba(26, 11, 11, 0.95), rgba(11, 41, 28, 0.95), rgba(26, 11, 11, 0.95))',
  border: '4px solid',
  borderImage: 'linear-gradient(90deg, #ef4444, #34d399, #fbbf24, #38bdf8, #ec4899, #ef4444) 1',
  animation: 'tinselShimmer 3s ease-in-out infinite',
  boxShadow: '0 20px 60px rgba(0,0,0,0.8), 0 0 40px rgba(239, 68, 68, 0.3)'
}

function FestiveLights({ count = 10 }) {
  return (
    <div style={{ position: 'relative', background: 'rgba(5, 10, 8, 0.85)', padding: '8px 14px', borderBottom: '1px solid rgba(255,255,255,0.15)', overflow: 'hidden', zIndex: 11 }}>
      <style>{`@keyframes twinkleBulb{0%,100%{opacity:.35;transform:scale(.9)}50%{opacity:1;transform:scale(1.15)}}@keyframes tinselShimmer{0%{filter:hue-rotate(0deg) brightness(1) drop-shadow(0 0 15px rgba(239,68,68,.7))}50%{filter:hue-rotate(25deg) brightness(1.35) drop-shadow(0 0 28px rgba(16,185,129,.9))}100%{filter:hue-rotate(0deg) brightness(1) drop-shadow(0 0 15px rgba(239,68,68,.7))}}`}</style>
      <div style={{ position: 'absolute', top: '8px', left: 0, right: 0, height: '2px', background: 'rgba(255,255,255,0.25)' }} />
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', position: 'relative', zIndex: 2, padding: '0 6px' }}>
        {Array.from({ length: count }, (_, idx) => ['#ef4444', '#10b981', '#38bdf8', '#fbbf24', '#ec4899'][idx % 5]).map((color, idx) => (
          <div key={idx} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <div style={{ width: '2px', height: '4px', background: 'rgba(255,255,255,0.4)' }} />
            <div style={{
              width: '10px', height: '14px', borderRadius: '50% 50% 45% 45%',
              backgroundColor: color, boxShadow: `0 0 6px ${color}, 0 0 12px ${color}`,
              animation: 'twinkleBulb 1.2s ease-in-out infinite', animationDelay: `${idx * 0.12}s`
            }} />
          </div>
        ))}
      </div>
    </div>
  )
}

function FestiveCard({ children, className = '', style = {}, contentStyle = {}, lights = 10 }) {
  return (
    <div className={`card glass ${className}`.trim()} style={{ ...festiveCardStyle, padding: 0, borderRadius: '20px', ...style }}>
      <FestiveLights count={lights} />
      <div style={{ padding: '22px', position: 'relative', zIndex: 2, ...contentStyle }}>{children}</div>
    </div>
  )
}

function TrendPill({ active, onClick, children }) {
  return (
    <button onClick={onClick} style={{
      border: 'none', borderRadius: '99px', padding: '4px 12px', fontSize: '0.68rem', fontWeight: 800, cursor: 'pointer',
      background: active ? 'var(--accent-cyan)' : 'transparent', color: active ? '#0b051d' : 'var(--text-muted)'
    }}>{children}</button>
  )
}

function MetricTrendChart({ title, subtitle, data, dataKey, color, unit = '', decimals = 1, yDomain }) {
  const [curve, setCurve] = useState(false)
  const hasData = Array.isArray(data) && data.some(d => Number(d[dataKey]) > 0)
  return (
    <FestiveCard contentStyle={{ padding: '18px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px', flexWrap: 'wrap' }}>
        <div>
          <h3 className="card-title" style={{ margin: 0 }}>{title}</h3>
          {subtitle && <p style={{ color: 'var(--text-muted)', fontSize: '0.7rem', margin: '2px 0 0' }}>{subtitle}</p>}
        </div>
        <div style={{ display: 'flex', gap: '2px', background: 'rgba(255,255,255,0.05)', padding: '3px', borderRadius: '99px', border: '1px solid var(--border)' }}>
          <TrendPill active={!curve} onClick={() => setCurve(false)}>Straight</TrendPill>
          <TrendPill active={curve} onClick={() => setCurve(true)}>Curve</TrendPill>
        </div>
      </div>
      <div style={{ height: '230px', width: '100%', marginTop: '10px' }}>
        {hasData ? (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 10, right: 14, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
              <XAxis dataKey="label" stroke="var(--text-muted)" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} minTickGap={16} />
              <YAxis stroke="var(--text-muted)" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} domain={yDomain || ['auto', 'auto']} />
              <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v) => [`${Number(v).toFixed(decimals)}${unit}`, title]} />
              <Line type={curve ? 'monotone' : 'linear'} dataKey={dataKey} stroke={color} strokeWidth={3} dot={{ r: 3.5, fill: color, stroke: 'var(--bg-primary)', strokeWidth: 1.5 }} activeDot={{ r: 6 }} connectNulls />
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px dashed var(--border)', borderRadius: '14px' }}>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.8rem', margin: 0 }}>No {title.toLowerCase()} data for this season yet.</p>
          </div>
        )}
      </div>
    </FestiveCard>
  )
}

function MonthlyMetricsGrid({ series, seasonLabel }) {
  return (
    <div style={{ marginBottom: '24px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px', flexWrap: 'wrap' }}>
        <h3 className="card-title" style={{ margin: 0, fontSize: '1.15rem' }}>📈 Month-by-Month Trends</h3>
        <span style={{ fontSize: '0.66rem', fontWeight: 800, color: 'var(--text-muted)', background: 'rgba(255,255,255,0.06)', padding: '3px 10px', borderRadius: '99px', border: '1px solid var(--border)' }}>{seasonLabel}</span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))', gap: '20px' }}>
        <MetricTrendChart title="3-Dart Average" subtitle="Mean match average" data={series} dataKey="avg" color="#38bdf8" decimals={2} />
        <MetricTrendChart title="9-Dart Average" subtitle="Mean 9-dart average" data={series} dataKey="nineDart" color="#a78bfa" decimals={2} />
        <MetricTrendChart title="Highest Checkout" subtitle="Best finish per month" data={series} dataKey="checkout" color="#10b981" decimals={0} />
        <MetricTrendChart title="Checkout %" subtitle="Mean double success" data={series} dataKey="checkoutPct" color="#fbbf24" unit="%" decimals={1} yDomain={[0, 100]} />
      </div>
    </div>
  )
}

function calcStdDev(values) {
  if (values.length === 0) return 0
  const mean = values.reduce((a, b) => a + b, 0) / values.length
  const sqDiffs = values.map(v => Math.pow(v - mean, 2))
  return Math.sqrt(sqDiffs.reduce((a, b) => a + b, 0) / values.length)
}

export default function Statistics() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user, getAllUsers, getResults, getFixtures, adminData, forceFetchResults, triggerDataRefresh, getSeasons, fetchResultsBySeason } = useAuth()
  const { showToast } = useToast()
  const [isSyncing, setIsSyncing] = useState(false)
  const [selectedSeason, setSelectedSeason] = useState(adminData?.currentSeason || 'Elite Arrows Season 9')
  const [selectedYear, setSelectedYear] = useState('2027')
  const [hasInitializedSeason, setHasInitializedSeason] = useState(false)
  const [selectedDivFilter, setSelectedDivFilter] = useState('all')
  const [allLeagueResults, setAllLeagueResults] = useState(null)

  const allUsers = getAllUsers()
  const results = getResults()
  const fixtures = getFixtures()
  const seasons = getSeasons()

  useEffect(() => {
    if (adminData?.currentSeason && !hasInitializedSeason) {
      setSelectedSeason(adminData.currentSeason)
      setHasInitializedSeason(true)
    }
  }, [adminData?.currentSeason, hasInitializedSeason])

  useEffect(() => {
    let cancelled = false
    const fetchAll = async () => {
      try {
        const { collection, getDocs } = await import('../firebase')
        const snap = await getDocs(collection.default ? collection.default : collection)
        if (cancelled) return
        const usable = snap.docs.map(d => ({ ...d.data(), id: d.data().id || d.id, firestoreId: d.id }))
          .filter(r => {
            const status = String(r.status || '').toLowerCase()
            if (status === 'approved') return true
            return !status && r.score1 !== undefined && r.score2 !== undefined
          })
        setAllLeagueResults(usable)
      } catch (e) {
        console.error('Error fetching all-time results:', e)
      }
    }
    fetchAll()
    return () => { cancelled = true }
  }, [])

  const approvedResults = useMemo(() =>
    results.filter(r =>
      String(r.status || '').toLowerCase() === 'approved' &&
      (!r.season || r.season === selectedSeason)
    ), [results, selectedSeason])

  const currentSeasonNum = seasonIndexOf(selectedSeason) || seasonIndexOf(adminData?.currentSeason) || 6

  const seasonsToLoad = useMemo(() => {
    const set = new Set()
    if (selectedSeason) set.add(selectedSeason)
    ;(seasons || []).forEach(s => {
      if (s?.name && seasonIndexOf(s.name) >= 4) set.add(s.name)
    })
    ;['Season 4', 'Season 5'].forEach(n => set.add(n))
    return [...set]
  }, [seasons, selectedSeason])

  useEffect(() => {
    seasonsToLoad.forEach(n => { fetchResultsBySeason(n).catch(() => {}) })
  }, [seasonsToLoad, fetchResultsBySeason])

  const trendResults = useMemo(() =>
    results.filter(r => {
      if (String(r.status || '').toLowerCase() !== 'approved') return false
      const num = seasonIndexOf(r.season)
      return (num || currentSeasonNum) >= 4
    }), [results, currentSeasonNum])

  const activeSeasonDoc = useMemo(
    () => (seasons || []).find(s => s.name === selectedSeason),
    [seasons, selectedSeason]
  )

  const usersWithCorrectDivisions = useMemo(
    () => getPlayersWithEffectiveDivisions(allUsers, activeSeasonDoc, selectedSeason, adminData),
    [allUsers, activeSeasonDoc, selectedSeason, adminData]
  )

  const isPlayerView = Boolean(id)

  const viewedUser = useMemo(() => {
    if (!id) return null
    return usersWithCorrectDivisions.find(u => String(u.id) === String(id))
  }, [usersWithCorrectDivisions, id])

  const playerStatsMap = useMemo(() => derivePlayerStatsFromResults(usersWithCorrectDivisions, results, {
    fixtures,
    adminData,
    leagueOnly: true,
    year: selectedYear,
    currentSeason: selectedYear === '2027' ? selectedSeason : null
  }), [usersWithCorrectDivisions, results, fixtures, adminData, selectedSeason, selectedYear])

  const allTimeStatsMap = useMemo(() => derivePlayerStatsFromResults(usersWithCorrectDivisions, allLeagueResults || results, {
    fixtures, adminData, leagueOnly: true, timePeriod: 'all', includeReset: false, dedupe: false
  }), [usersWithCorrectDivisions, results, allLeagueResults, fixtures, adminData])

  const playerAllTime = useMemo(() => {
    if (!id || !allTimeStatsMap) return null
    return allTimeStatsMap[String(id)] || null
  }, [allTimeStatsMap, id])

  const playerSeasonal = useMemo(() => {
    if (!id) return null
    return derivePlayerStatsFromResults(usersWithCorrectDivisions, approvedResults, {
      fixtures, adminData, leagueOnly: true
    })[String(id)] || null
  }, [usersWithCorrectDivisions, approvedResults, fixtures, adminData, id])

  const seasonAllPlayers = useMemo(() => derivePlayerStatsFromResults(usersWithCorrectDivisions, approvedResults, {
    fixtures, adminData, leagueOnly: true
  }), [usersWithCorrectDivisions, approvedResults, fixtures, adminData])

  const personalStats = useMemo(() => {
    if (!id) return null
    const fixturesById = Object.fromEntries((fixtures || []).map(f => [String(f.id), f]))
    const userResults = approvedResults.filter(r =>
      (String(r.player1Id) === String(id) || String(r.player2Id) === String(id)) &&
      isLeagueResult(r, fixturesById)
    )
    const stats = { played: 0, wins: 0, losses: 0, draws: 0, points: 0, legsWon: 0, legsLost: 0, total180s: 0, highestCheckout: 0, nineDartTotal: 0, nineDartCount: 0 }
    const monthlyData = {}
    const checkoutTrend = []
    const legsPerMatchValues = []
    const formGuide = []

    const sorted = [...userResults].sort((a, b) => String(a.date || a.submittedAt || '').localeCompare(String(b.date || b.submittedAt || '')))

    sorted.forEach(r => {
      const isP1 = String(r.player1Id) === String(id)
      const myScore = isP1 ? Number(r.score1) : Number(r.score2)
      const theirScore = isP1 ? Number(r.score2) : Number(r.score1)
      const myStats = isP1 ? r.player1Stats : r.player2Stats
      const oppName = isP1 ? r.player2 : r.player1
      const matchDate = r.date || r.submittedAt || r.approvedAt
      const isForfeit = Boolean(r.forfeit)
      const effMy = isForfeit ? 0 : myScore
      const effTheir = isForfeit ? 0 : theirScore

      stats.played++
      stats.legsWon += effMy
      stats.legsLost += effTheir
      if (myScore > theirScore) stats.wins++
      else if (myScore < theirScore) stats.losses++
      else stats.draws++
      stats.points += isForfeit ? (myScore > theirScore ? getForfeitWinPoints(r.division, adminData) : 0) : getLeaguePoints(myScore, theirScore)
      stats.total180s += Number(myStats?.['180s'] || 0)
      if (Number(myStats?.highestCheckout || 0) > stats.highestCheckout) stats.highestCheckout = Number(myStats.highestCheckout)
      const nineDart = Number(myStats?.nineDartAvg || 0)
      if (nineDart > 0) { stats.nineDartTotal += nineDart; stats.nineDartCount += 1 }

      legsPerMatchValues.push(effMy)
      if (myStats?.doubleSuccess !== undefined) checkoutTrend.push({ date: matchDate, doubleSuccess: parseFloat(myStats.doubleSuccess) })
      const result = myScore > theirScore ? 'W' : myScore < theirScore ? 'L' : 'D'
      formGuide.push({ date: matchDate, result, opponent: oppName, score: isForfeit ? '🏳️' : `${myScore}-${theirScore}` })

      const month = String(matchDate || '').substring(0, 7)
      if (month && month.length === 7) {
        if (!monthlyData[month]) monthlyData[month] = { month, wins: 0, losses: 0, draws: 0, legsWon: 0, legsLost: 0 }
        const mRow = monthlyData[month]
        mRow.legsWon += myScore
        mRow.legsLost += theirScore
        if (myScore > theirScore) mRow.wins++
        else if (myScore < theirScore) mRow.losses++
        else mRow.draws++
      }
    })

    const consistency = calcStdDev(legsPerMatchValues)
    const radarData = [
      { metric: 'Win Rate', value: stats.played > 0 ? (stats.wins / stats.played) * 100 : 0 },
      { metric: 'Leg Diff', value: stats.played > 0 ? Math.min(Math.max(50 + (stats.legsWon - stats.legsLost) * 5, 0), 100) : 0 },
      { metric: '180s', value: stats.played > 0 ? Math.min((stats.total180s / stats.played) * 50, 100) : 0 },
      { metric: 'Points', value: stats.played > 0 ? Math.min((stats.points / (stats.played * 8)) * 100, 100) : 0 },
      { metric: 'Consistency', value: Math.max(100 - consistency * 20, 0) }
    ]

    return {
      ...stats,
      nineDartAvg: stats.nineDartCount > 0 ? Number((stats.nineDartTotal / stats.nineDartCount).toFixed(1)) : 0,
      winRate: stats.played > 0 ? ((stats.wins / stats.played) * 100).toFixed(1) : 0,
      monthlyData: Object.values(monthlyData).sort((a, b) => a.month.localeCompare(b.month)),
      checkoutTrend,
      radarData,
      last5Matches: formGuide.slice(-5)
    }
  }, [approvedResults, id, fixtures, adminData])

  const leagueStats = useMemo(() => {
    const divisionData = {}
    usersWithCorrectDivisions.forEach(u => {
      const div = u.division || 'Unassigned'
      if (div === 'Unassigned' || div === 'Emerald') return
      if (!divisionData[div]) {
        divisionData[div] = { name: div, roster: 0, playerCount: 0, total180s: 0, matchesPlayed: 0, playerGames: 0, avgAvg: 0, avgPlayerCount: 0, topCheckout: 0 }
      }
      divisionData[div].roster++
      const ps = playerStatsMap[String(u.id)]
      if (ps && ps.played > 0) {
        divisionData[div].playerCount++
        if (ps.average > 0) {
          divisionData[div].avgAvg += ps.average
          divisionData[div].avgPlayerCount++
        }
      }
    })
    approvedResults.forEach(r => {
      const p1 = usersWithCorrectDivisions.find(u => String(u.id) === String(r.player1Id))
      const p2 = usersWithCorrectDivisions.find(u => String(u.id) === String(r.player2Id))
      const d1 = p1?.division
      const d2 = p2?.division
      if (d1 && divisionData[d1]) {
        const div = divisionData[d1]
        div.playerGames++
        div.total180s += Number(r.player1Stats?.['180s'] || 0)
        if (Number(r.player1Stats?.highestCheckout || 0) > div.topCheckout) div.topCheckout = Number(r.player1Stats.highestCheckout)
      }
      if (d2 && divisionData[d2]) {
        const div = divisionData[d2]
        div.playerGames++
        div.total180s += Number(r.player2Stats?.['180s'] || 0)
        if (Number(r.player2Stats?.highestCheckout || 0) > div.topCheckout) div.topCheckout = Number(r.player2Stats.highestCheckout)
      }
      const involved = new Set([d1, d2].filter(Boolean))
      involved.forEach(d => { if (divisionData[d]) divisionData[d].matchesPlayed++ })
    })
    return Object.values(divisionData)
      .filter(div => div.name !== 'Unassigned' && div.name !== 'Emerald' && div.roster > 0)
      .map(div => ({
        ...div,
        avgAvg: div.avgPlayerCount > 0 ? (div.avgAvg / div.avgPlayerCount).toFixed(1) : '0',
        avg180s: div.playerGames > 0 ? (div.total180s / div.playerGames).toFixed(2) : 0
      }))
  }, [usersWithCorrectDivisions, approvedResults, playerStatsMap])

  const leagueMonthlyMetrics = useMemo(() =>
    buildMonthlyMetrics(trendResults, r => [r.player1Stats, r.player2Stats])
  , [trendResults])

  const personalTrendMetrics = useMemo(() => {
    if (!id) return []
    const fixturesById = Object.fromEntries((fixtures || []).map(f => [String(f.id), f]))
    const userResults = trendResults.filter(r =>
      (String(r.player1Id) === String(id) || String(r.player2Id) === String(id)) &&
      isLeagueResult(r, fixturesById)
    )
    return buildMonthlyMetrics(userResults, r => (String(r.player1Id) === String(id) ? r.player1Stats : r.player2Stats))
  }, [trendResults, id, fixtures])

  const division180sByDivision = useMemo(() => {
    const divPlayers = {}
    usersWithCorrectDivisions.forEach(u => {
      const div = u.division
      if (div && DIVISIONS.includes(div)) {
        if (!divPlayers[div]) divPlayers[div] = []
        divPlayers[div].push(String(u.id))
      }
    })
    return DIVISIONS.map(div => {
      const pids = new Set(divPlayers[div] || [])
      let total180s = 0
      let matchesPlayed = 0
      approvedResults.forEach(r => {
        const p1 = String(r.player1Id)
        const p2 = String(r.player2Id)
        const p1InDiv = pids.has(p1)
        const p2InDiv = pids.has(p2)
        if (p1InDiv || p2InDiv) matchesPlayed++
        if (p1InDiv) total180s += Number(r.player1Stats?.['180s'] || 0)
        if (p2InDiv) total180s += Number(r.player2Stats?.['180s'] || 0)
      })
      return { division: div, total180s, matchesPlayed, avg180s: matchesPlayed > 0 ? (total180s / matchesPlayed).toFixed(2) : '0' }
    })
  }, [usersWithCorrectDivisions, approvedResults])

  const filteredDiv180s = useMemo(() => {
    if (selectedDivFilter === 'all') return division180sByDivision
    return division180sByDivision.filter(d => d.division === selectedDivFilter)
  }, [division180sByDivision, selectedDivFilter])

  if (isPlayerView && !viewedUser) {
    return (
      <div className="page animate-fade-in">
        <Breadcrumbs items={[{ label: 'Home', path: '/home' }, { label: 'Statistics', path: '/statistics' }, { label: 'Player Not Found' }]} />
        <div className="card glass" style={{ ...festiveCardStyle, padding: '60px 24px', textAlign: 'center' }}>
          <p style={{ color: 'var(--text-muted)', marginBottom: '16px' }}>Player not found.</p>
          <button className="btn btn-primary" onClick={() => navigate('/statistics')}>Back to Statistics</button>
        </div>
      </div>
    )
  }

  return (
    <div className="page animate-fade-in">
      <Breadcrumbs items={[
        { label: 'Home', path: '/home' },
        { label: 'Statistics', path: '/statistics' },
        ...(isPlayerView ? [{ label: viewedUser?.username || 'Player' }] : [])
      ]} />

      <div className="page-header" style={{ marginBottom: '28px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <h1 className="page-title text-gradient" style={{ fontSize: '2.2rem', margin: 0 }}>
            {isPlayerView ? viewedUser?.username : '📊 Statistics'}
          </h1>
          <p style={{ color: 'var(--text-muted)', margin: '6px 0 0' }}>
            {isPlayerView ? `${viewedUser?.division || 'Unassigned'} Division` : 'League-wide performance insights'}
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <select
            className="glass"
            value={isPlayerView ? 'personal' : 'league'}
            onChange={e => {
              if (e.target.value === 'personal') {
                if (user?.id && !user?.isGuest) navigate(`/statistics/${user.id}`)
              } else {
                navigate('/statistics')
              }
            }}
            style={{ padding: '8px 12px', borderRadius: '99px', fontSize: '0.8rem', border: '1px solid rgba(255,255,255,0.1)', color: 'var(--text-primary)', fontWeight: 600 }}
          >
            <option value="league">League Stats</option>
            <option value="personal" disabled={!user?.id || user?.isGuest}>Personal Stats</option>
          </select>
          <select
            className="glass"
            value={selectedSeason}
            onChange={e => setSelectedSeason(e.target.value)}
            style={{ padding: '8px 12px', borderRadius: '99px', fontSize: '0.8rem', border: '1px solid rgba(255,255,255,0.1)', color: 'var(--text-primary)', fontWeight: 600 }}
          >
            {seasons.map(s => <option key={s.id} value={s.name}>{s.name}</option>)}
            {!seasons.find(s => s.name === 'Season 4') && <option value="Season 4">Season 4</option>}
          </select>
          <button
            className="btn btn-secondary glass"
            disabled={isSyncing}
            onClick={async () => {
              setIsSyncing(true)
              showToast?.('Syncing data...', 'info')
              try {
                if (forceFetchResults) await forceFetchResults()
                else triggerDataRefresh('all')
                showToast?.('Data synchronized!', 'success')
              } catch { showToast?.('Sync failed.', 'error') }
              setIsSyncing(false)
            }}
            style={{ padding: '8px 16px', borderRadius: '99px', fontSize: '0.8rem', minWidth: '80px' }}
          >
            {isSyncing ? '…' : '↻ Sync'}
          </button>
        </div>
      </div>

      {/* Year Filter Chips */}
      <div className="card glass" style={{ padding: '14px 18px', borderRadius: '16px', marginBottom: '24px', border: '1px solid rgba(139, 92, 246, 0.3)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase' }}>Tracking Year:</span>
          {[
            { key: '2027', label: '🗓️ 2027 (Current Year)' },
            { key: '2026', label: '📅 2026' },
            { key: 'all', label: '⭐ All-Time' }
          ].map(y => (
            <button
              key={y.key}
              className={`btn btn-sm ${selectedYear === y.key ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setSelectedYear(y.key)}
              style={{
                fontWeight: 800,
                fontSize: '0.78rem',
                borderRadius: '999px',
                padding: '6px 16px',
                background: selectedYear === y.key ? 'linear-gradient(135deg, #38bdf8, #0284c7)' : undefined,
                color: selectedYear === y.key ? '#fff' : undefined
              }}
            >
              {y.label}
            </button>
          ))}
        </div>
      </div>

      {isPlayerView ? (
        <PlayerView
          user={viewedUser}
          personalStats={personalStats}
          allTime={playerAllTime}
          seasonal={playerSeasonal}
          seasonName={selectedSeason}
          trendMetrics={personalTrendMetrics}
          onBack={() => navigate('/statistics')}
        />
      ) : (
        <DivisionOverview
          leagueStats={leagueStats}
          filteredDiv180s={filteredDiv180s}
          selectedDivFilter={selectedDivFilter}
          setSelectedDivFilter={setSelectedDivFilter}
          approvedResults={approvedResults}
          seasonAllPlayers={seasonAllPlayers}
          seasonName={selectedSeason}
          fixtures={fixtures}
          allUsers={allUsers}
          navigate={navigate}
          leagueMonthlyMetrics={leagueMonthlyMetrics}
        />
      )}
    </div>
  )
}

function Avatar({ user, size = 72 }) {
  return (
    <div style={{
      width: size, height: size, borderRadius: '50%', flexShrink: 0, overflow: 'hidden',
      background: 'linear-gradient(135deg, var(--accent-primary), var(--accent-cyan))',
      border: '3px solid rgba(255,255,255,0.15)', boxShadow: '0 0 0 4px rgba(0,0,0,0.25), 0 8px 24px rgba(0,0,0,0.4)'
    }}>
      {user?.profilePicture
        ? <img src={user.profilePicture} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        : <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', fontWeight: 900, fontSize: size * 0.42, color: '#0b051d' }}>
            {(user?.username || '?').charAt(0).toUpperCase()}
          </div>}
    </div>
  )
}

function PlayerView({ user, personalStats, allTime, seasonal, seasonName, trendMetrics, onBack }) {
  if (!personalStats) return (
    <div className="card glass" style={{ ...festiveCardStyle, padding: '60px 24px', textAlign: 'center' }}>
      <p style={{ color: 'var(--text-muted)' }}>No stats available for this player.</p>
    </div>
  )

  const formColor = (r) => r === 'W' ? 'var(--success)' : r === 'L' ? 'var(--error)' : 'var(--text-muted)'
  const seasonAvg = Number(seasonal?.average) || 0
  const winRate = Number(personalStats.winRate) || 0
  const seasonDoubles = (() => {
    const d = Number(seasonal?.doubleSuccess)
    return Number.isFinite(d) ? d : null
  })()

  const checkoutTrendForChart = useMemo(() => {
    const raw = personalStats.checkoutTrend || []
    if (raw.length < 2) return raw
    const n = raw.length
    const xs = raw.map((_, i) => i)
    const ys = raw.map(p => Number(p.doubleSuccess) || 0)
    const meanX = xs.reduce((a, b) => a + b, 0) / n
    const meanY = ys.reduce((a, b) => a + b, 0) / n
    const num = xs.reduce((s, x, i) => s + (x - meanX) * (ys[i] - meanY), 0)
    const den = xs.reduce((s, x) => s + (x - meanX) * (x - meanX), 0)
    const slope = den === 0 ? 0 : num / den
    const intercept = meanY - slope * meanX
    return raw.map((p, i) => ({ ...p, trend: Number((intercept + slope * i).toFixed(2)) }))
  }, [personalStats.checkoutTrend])

  return (
    <div>
      {/* PLAYER HERO */}
      <div className="card glass" style={{ ...festiveCardStyle, padding: 0, marginBottom: '24px', borderRadius: '24px' }}>
        <FestiveLights count={12} />
        <div style={{ padding: '28px', position: 'relative', zIndex: 2 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '24px', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', gap: '18px', alignItems: 'center', minWidth: 0 }}>
              <Avatar user={user} size={84} />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 900, fontSize: '1.6rem', color: 'white', lineHeight: 1.2 }}>{user?.username}</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '6px', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '0.72rem', fontWeight: 800, padding: '4px 12px', borderRadius: '99px', color: DIVISION_COLORS[user?.division] || 'var(--text-muted)', background: `${DIVISION_COLORS[user?.division] || '#888'}1f`, border: `1px solid ${DIVISION_COLORS[user?.division] || '#888'}55` }}>
                    {(user?.division || 'Unassigned').toUpperCase()}
                  </span>
                  <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)' }}>
                    {personalStats.played} matches · {personalStats.points} pts · {personalStats.wins}W {personalStats.losses}L{personalStats.draws ? ` ${personalStats.draws}D` : ''}
                  </span>
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '8px', lineHeight: 1.5 }}>
                  {seasonAvg > 0 && <span style={{ color: 'var(--accent-cyan)', fontWeight: 800 }}>{seasonAvg.toFixed(1)} 3-dart avg</span>}
                  {seasonAvg > 0 && <span> · </span>}
                  <span>Best checkout <strong style={{ color: 'var(--accent-cyan)' }}>{personalStats.highestCheckout || '—'}</strong></span>
                  <span> · {seasonName} <strong style={{ color: '#fbbf24' }}>{personalStats.total180s || 0}</strong> maxes</span>
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '20px', alignItems: 'center', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}>
                <div style={{ fontSize: '1.6rem' }}>🎯</div>
                <Ring value={seasonAvg} max={75} size={104} stroke={10} color={avgColor(seasonAvg)} label="Season Avg" display={seasonAvg > 0 ? seasonAvg.toFixed(1) : '—'} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}>
                <div style={{ fontSize: '1.6rem' }}>🏅</div>
                <Ring value={winRate} max={100} size={104} stroke={10} color="#10b981" label="Win Rate" display={`${winRate.toFixed(1)}%`} />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* PERSONAL SEASON STATS */}
      <div className="card glass" style={{ ...festiveCardStyle, padding: '24px', marginBottom: '24px', borderRadius: '22px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px', marginBottom: '18px' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
              <h2 className="page-title" style={{ fontSize: '1.3rem', margin: 0 }}>Personal Season Stats</h2>
              <span style={{ fontSize: '0.68rem', fontWeight: 800, color: 'var(--text-muted)', background: 'rgba(255,255,255,0.06)', padding: '4px 12px', borderRadius: '99px', border: '1px solid var(--border)' }}>{seasonName}</span>
            </div>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.82rem', margin: '6px 0 0' }}>
              {seasonName} form — games, points, average, finishing and big scores.
            </p>
          </div>
        </div>

        {Number(seasonal?.played) > 0 || personalStats.played > 0 ? (
          <>
            <div className="home-stats-grid" style={{ marginBottom: '16px' }}>
              <StatTile icon="🎯" value={<CountUp end={Number(seasonal?.played) || personalStats.played} />} label="Games Played" color="#10b981" />
              <StatTile icon="📊" value={<CountUp end={Number(seasonal?.points) || personalStats.points} />} label="Points" color="#38bdf8" />
              <StatTile icon="⚔️" value={`${Number(seasonal?.wins) || personalStats.wins}-${Number(seasonal?.losses) || personalStats.losses}${Number(seasonal?.draws) || personalStats.draws ? `-${Number(seasonal?.draws) || personalStats.draws}` : ''}`} label="Record (W-L-D)" color="#a78bfa" />
              <StatTile icon="🎯" value={seasonAvg > 0 ? seasonAvg.toFixed(1) : '—'} label="3-Dart Avg" color={avgColor(seasonAvg)} />
              <StatTile icon="🎯" value={personalStats.nineDartAvg > 0 ? personalStats.nineDartAvg.toFixed(1) : '—'} label="9-Dart Avg" color={avgColor(personalStats.nineDartAvg)} />
              <StatTile icon="🐟" value={seasonDoubles !== null ? `${seasonDoubles.toFixed(0)}%` : '—'} label="Doubles %" color={seasonDoubles !== null && seasonDoubles >= 40 ? '#10b981' : '#f97316'} />
              <StatTile icon="💥" value={Number(seasonal?.highestCheckout) > 0 ? seasonal.highestCheckout : '—'} label="Best Checkout" color="#ef4444" />
              <StatTile icon="💯" value={<CountUp end={Number(seasonal?.['180s']) || 0} />} label="180s" color="#fbbf24" />
              <StatTile icon="📏" value={`${(Number(seasonal?.legsWon) || 0)}-${(Number(seasonal?.legsLost) || 0)}`} label="Legs Won-Lost" color="#10b981" />
            </div>
          </>
        ) : (
          <div style={{ textAlign: 'center', padding: '24px', border: '1px dashed var(--border)', borderRadius: '14px' }}>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', margin: 0 }}>No season league matches recorded for this player yet — stats will appear once they've played.</p>
          </div>
        )}
      </div>

      {/* FORM GUIDE */}
      {personalStats.last5Matches.length > 0 && (
        <div className="card glass" style={{ ...festiveCardStyle, padding: '20px', marginBottom: '24px', borderRadius: '20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <h3 className="card-title" style={{ margin: 0, fontSize: '1.1rem' }}>📅 Form Guide</h3>
              <span style={{ fontSize: '0.62rem', fontWeight: 800, color: 'var(--text-muted)', background: 'rgba(255,255,255,0.06)', padding: '3px 10px', borderRadius: '99px', border: '1px solid var(--border)' }}>{seasonName} · League</span>
            </div>
            <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 700 }}>Last {personalStats.last5Matches.length}</span>
          </div>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            {personalStats.last5Matches.map((m, i) => (
              <div key={i} style={{
                display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px', padding: '12px 14px',
                background: 'rgba(255,255,255,0.04)', borderRadius: '14px', border: '1px solid var(--border)', minWidth: '86px'
              }}>
                <span style={{
                  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '40px', height: '40px',
                  borderRadius: '12px', background: formColor(m.result), color: '#0b051d', fontWeight: 900, fontSize: '1rem',
                  boxShadow: `0 0 0 2px ${formColor(m.result)}33, 0 4px 12px ${formColor(m.result)}44`
                }}>{m.result}</span>
                <div style={{ textAlign: 'center', minWidth: 0 }}>
                  <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'white', whiteSpace: 'nowrap', maxWidth: '96px', overflow: 'hidden', textOverflow: 'ellipsis' }}>{m.opponent}</div>
                  <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>{m.score}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SEASON HIGHLIGHTS */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px', flexWrap: 'wrap' }}>
        <h3 className="card-title" style={{ margin: 0, fontSize: '1.15rem' }}>Season Highlights</h3>
        <span style={{ fontSize: '0.66rem', fontWeight: 800, color: 'var(--text-muted)', background: 'rgba(255,255,255,0.06)', padding: '3px 10px', borderRadius: '99px', border: '1px solid var(--border)' }}>{seasonName} · League only</span>
      </div>
      <div className="home-stats-grid" style={{ marginBottom: '24px' }}>
        <StatTile icon="🎯" value={<CountUp end={personalStats.played} />} label="Matches" color="#10b981" />
        <StatTile icon="🏅" value={<span><CountUp end={personalStats.winRate} decimals={1} />%</span>} label="Win Rate" color="#38bdf8" />
        <StatTile icon="💯" value={<CountUp end={personalStats.total180s || 0} />} label="180s" color="#fbbf24" />
        <StatTile icon="🐟" value={<CountUp end={personalStats.highestCheckout || 0} />} label="Highest Checkout" color="#a78bfa" />
        <StatTile icon="⚔️" value={<CountUp end={personalStats.legsWon} />} label="Legs Won" color="#10b981" />
        <StatTile icon="🔥" value={<CountUp end={personalStats.legsLost} />} label="Legs Lost" color="#ef4444" />
        <StatTile icon="👑" value={<CountUp end={personalStats.wins} />} label="Wins" color="#10b981" />
        <StatTile icon="📉" value={<CountUp end={personalStats.losses} />} label="Losses" color="#ef4444" />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))', gap: '20px' }}>
        <div className="card glass" style={{ ...festiveCardStyle, padding: '18px', borderRadius: '20px' }}>
          <h3 className="card-title">Performance Radar</h3>
          <div style={{ height: '300px', width: '100%' }}>
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={personalStats.radarData}>
                <PolarGrid stroke="var(--border)" />
                <PolarAngleAxis dataKey="metric" tick={{ fill: 'var(--text-muted)', fontSize: 10, fontWeight: 600 }} />
                <PolarRadiusAxis tick={false} axisLine={false} />
                <Radar name="Player" dataKey="value" stroke="var(--accent-cyan)" fill="var(--accent-cyan)" fillOpacity={0.35} strokeWidth={2} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card glass" style={{ ...festiveCardStyle, padding: '18px', borderRadius: '20px' }}>
          <h3 className="card-title">Monthly Wins vs Losses</h3>
          <div style={{ height: '300px', width: '100%' }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={personalStats.monthlyData} barGap={4}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis dataKey="month" stroke="var(--text-muted)" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis stroke="var(--text-muted)" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
                <Tooltip cursor={{ fill: 'rgba(255,255,255,0.04)' }} contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="wins" fill="var(--success)" radius={[6, 6, 0, 0]} name="Wins" maxBarSize={26} />
                <Bar dataKey="losses" fill="var(--error)" radius={[6, 6, 0, 0]} name="Losses" maxBarSize={26} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card glass" style={{ ...festiveCardStyle, padding: '18px', borderRadius: '20px' }}>
          <h3 className="card-title">Legs Comparison</h3>
          <div style={{ height: '300px', width: '100%' }}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={personalStats.monthlyData}>
                <defs>
                  <linearGradient id="colorWon" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--success)" stopOpacity={0.35}/>
                    <stop offset="95%" stopColor="var(--success)" stopOpacity={0}/>
                  </linearGradient>
                  <linearGradient id="colorLost" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--error)" stopOpacity={0.35}/>
                    <stop offset="95%" stopColor="var(--error)" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis dataKey="month" stroke="var(--text-muted)" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis stroke="var(--text-muted)" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Area type="monotone" dataKey="legsWon" stroke="var(--success)" strokeWidth={2.5} fillOpacity={1} fill="url(#colorWon)" name="Legs Won" />
                <Area type="monotone" dataKey="legsLost" stroke="var(--error)" strokeWidth={2.5} fillOpacity={1} fill="url(#colorLost)" name="Legs Lost" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {personalStats.checkoutTrend.length > 0 && (
          <div className="card glass" style={{ ...festiveCardStyle, padding: '18px', borderRadius: '20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 className="card-title" style={{ margin: 0 }}>Checkout Success — Linear Trend</h3>
            </div>
            <div style={{ display: 'flex', gap: '14px', alignItems: 'center', margin: '10px 0 4px', fontSize: '0.7rem', color: 'var(--text-muted)' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <span style={{ width: '18px', height: '4px', borderRadius: '99px', background: 'var(--accent-cyan)' }} /> Trend (linear fit)
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <span style={{ width: '10px', height: '10px', borderRadius: '50%', background: 'var(--warning)' }} /> Actual matches
              </span>
            </div>
            <div style={{ height: '300px', width: '100%' }}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={checkoutTrendForChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="date" stroke="var(--text-muted)" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
                  <YAxis stroke="var(--text-muted)" domain={[0, 100]} tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Line type="linear" dataKey="doubleSuccess" stroke="rgba(251,191,36,0.4)" strokeWidth={1.5} dot={{ r: 4, fill: 'var(--warning)', stroke: 'var(--bg-primary)', strokeWidth: 1.5 }} name="Checkout %" />
                  <Line type="linear" dataKey="trend" stroke="var(--accent-cyan)" strokeWidth={3} strokeLinecap="round" dot={false} activeDot={{ r: 5 }} name="Trend" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </div>

      <MonthlyMetricsGrid series={trendMetrics || []} seasonLabel="Season 4 → Present" />
    </div>
  )
}

function DivisionOverview({ leagueStats, filteredDiv180s, selectedDivFilter, setSelectedDivFilter, approvedResults, seasonAllPlayers, seasonName, fixtures, allUsers, navigate, leagueMonthlyMetrics }) {
  const totalPlayers = useMemo(() => allUsers.filter(u => DIVISIONS.includes(u?.division)).length, [allUsers])
  const totalMatches = approvedResults.length
  const total180s = approvedResults.reduce((acc, r) => acc + Number(r.player1Stats?.['180s'] || 0) + Number(r.player2Stats?.['180s'] || 0), 0)
  const seasonHighCO = Math.max(...approvedResults.map(r => Math.max(Number(r.player1Stats?.highestCheckout || 0), Number(r.player2Stats?.highestCheckout || 0))), 0)

  return (
    <div className="animate-fade-in">
      {/* HERO TILES */}
      <div className="home-stats-grid" style={{ marginBottom: '30px' }}>
        <StatTile icon="👥" value={<CountUp end={totalPlayers} />} label="Total Players" color="#38bdf8" />
        <StatTile icon="🏏" value={<CountUp end={totalMatches} />} label="Matches Played" color="#a78bfa" />
        <StatTile icon="💯" value={<CountUp end={total180s} />} label="Total 180s" color="#fbbf24" />
        <StatTile icon="🐟" value={<CountUp end={seasonHighCO} />} label="Season High CO" color="#10b981" />
      </div>

      {/* DIVISION CARDS */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '16px', marginBottom: '30px' }}>
        {leagueStats.length === 0 ? (
          <div className="card glass" style={{ ...festiveCardStyle, padding: '30px', textAlign: 'center', gridColumn: '1 / -1' }}>
            <p style={{ color: 'var(--text-muted)' }}>No match data in this season yet.</p>
          </div>
        ) : leagueStats.map(div => {
          const color = DIVISION_COLORS[div.name] || 'var(--accent-cyan)'
          return (
            <div key={div.name} className="card glass glass-hover" style={{
              padding: '22px', borderRadius: '20px', textAlign: 'center', position: 'relative', overflow: 'hidden',
              border: `1px solid ${color}44`, background: `linear-gradient(170deg, ${color}1a, rgba(15,23,42,0.45))`
            }}>
              <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '4px', background: color }} />
              <div style={{ fontWeight: 900, fontSize: '1.15rem', color, letterSpacing: '0.02em' }}>{div.name}</div>
              <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.1em', marginTop: '2px' }}>Division</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginTop: '18px' }}>
                <div>
                  <div style={{ fontSize: '1.4rem', fontWeight: 900, color: 'white' }}>{div.roster}</div>
                  <div style={{ fontSize: '0.62rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Players</div>
                </div>
                <div>
                  <div style={{ fontSize: '1.4rem', fontWeight: 900, color: avgColor(Number(div.avgAvg)) }}>{div.avgAvg}</div>
                  <div style={{ fontSize: '0.62rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Avg</div>
                </div>
                <div>
                  <div style={{ fontSize: '1.4rem', fontWeight: 900, color: '#fbbf24' }}>{Number(div.avg180s) > 0 ? div.avg180s : '—'}</div>
                  <div style={{ fontSize: '0.62rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>180s / Player Game</div>
                </div>
                <div>
                  <div style={{ fontSize: '1.4rem', fontWeight: 900, color: 'var(--accent-cyan)' }}>{div.topCheckout || '—'}</div>
                  <div style={{ fontSize: '0.62rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Top CO</div>
                </div>
              </div>
            </div>
          )
        })}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))', gap: '20px', marginBottom: '24px' }}>
        <div className="card glass" style={{ ...festiveCardStyle, padding: '18px', borderRadius: '20px' }}>
          <h3 className="card-title">3-Dart Average by Division</h3>
          <div style={{ height: '300px', width: '100%' }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={leagueStats} barCategoryGap="24%">
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis dataKey="name" stroke="var(--text-muted)" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis stroke="var(--text-muted)" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
                <Tooltip cursor={{ fill: 'rgba(255,255,255,0.04)' }} contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="avgAvg" radius={[8, 8, 0, 0]} name="3-Dart Avg" maxBarSize={46}>
                  {leagueStats.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={DIVISION_COLORS[entry.name] || 'var(--accent-cyan)'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card glass" style={{ ...festiveCardStyle, padding: '18px', borderRadius: '20px' }}>
          <h3 className="card-title">180s Distribution</h3>
          <div style={{ height: '300px', width: '100%' }}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={leagueStats} dataKey="total180s" nameKey="name" cx="50%" cy="50%" outerRadius={78} paddingAngle={4}
                  label={({ name, percent }) => `${name.substring(0, 3)} ${(percent * 100).toFixed(0)}%`}
                  labelStyle={{ fontSize: '11px', fontWeight: 700, fill: 'var(--text-muted)' }}>
                  {leagueStats.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={DIVISION_COLORS[entry.name] || '#7C5CFC'} stroke="rgba(15,23,42,0.6)" strokeWidth={2} />
                  ))}
                </Pie>
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend iconSize={10} wrapperStyle={{ fontSize: '11px', color: 'var(--text-muted)' }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="card glass" style={{ ...festiveCardStyle, padding: '22px', marginBottom: '24px', borderRadius: '20px' }}>
        <h3 className="card-title" style={{ margin: 0, marginBottom: '16px', fontSize: '1.1rem' }}>📋 Division Performance Summary</h3>
        <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
          <table style={{ width: '100%', minWidth: '450px', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--border)', fontSize: '0.65rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                <th style={{ padding: '12px 8px' }}>Division</th>
                <th style={{ padding: '12px 8px', textAlign: 'center' }}>Players</th>
                <th style={{ padding: '12px 8px', textAlign: 'center' }}>3-Dart Avg</th>
                <th style={{ padding: '12px 8px', textAlign: 'center' }}>Avg 180s</th>
                <th style={{ padding: '12px 8px', textAlign: 'right' }}>Top CO</th>
              </tr>
            </thead>
            <tbody>
              {leagueStats.sort((a, b) => Number(b.avgAvg) - Number(a.avgAvg)).map((div, i) => {
                const color = DIVISION_COLORS[div.name] || 'var(--accent-cyan)'
                return (
                  <tr key={i} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                    <td style={{ padding: '12px 8px', fontSize: '0.85rem', fontWeight: 800 }}>
                      <span style={{ display: 'inline-block', width: '10px', height: '10px', borderRadius: '50%', background: color, marginRight: '10px', boxShadow: `0 0 8px ${color}` }} />
                      {div.name}
                    </td>
                    <td style={{ padding: '12px 8px', textAlign: 'center', fontSize: '0.85rem', color: 'white' }}>{div.roster}</td>
                    <td style={{ padding: '12px 8px', fontWeight: 800, textAlign: 'center', fontSize: '0.88rem', color: avgColor(Number(div.avgAvg)) }}>{div.avgAvg}</td>
                    <td style={{ padding: '12px 8px', textAlign: 'center', fontSize: '0.85rem', fontWeight: 700, color: '#fbbf24' }}>{div.avg180s}</td>
                    <td style={{ padding: '12px 8px', color: 'var(--success)', fontWeight: 800, textAlign: 'right', fontSize: '0.88rem' }}>{div.topCheckout || '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card glass" style={{ ...festiveCardStyle, padding: '22px', borderRadius: '20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '10px' }}>
          <h3 className="card-title" style={{ margin: 0, fontSize: '1.1rem' }}>💯 180s by Division</h3>
          <div className="division-tabs" style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            {[{ key: 'all', label: 'All' }, ...DIVISIONS.map(d => ({ key: d, label: d }))].map(tab => (
              <button key={tab.key} className={`division-tab ${selectedDivFilter === tab.key ? 'active' : ''}`} onClick={() => setSelectedDivFilter(tab.key)} style={{ fontSize: '0.72rem', padding: '6px 14px' }}>
                {tab.label}
              </button>
            ))}
          </div>
        </div>
        <div style={{ height: '300px', width: '100%' }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={filteredDiv180s} barCategoryGap="24%">
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
              <XAxis dataKey="division" stroke="var(--text-muted)" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis stroke="var(--text-muted)" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
              <Tooltip cursor={{ fill: 'rgba(255,255,255,0.04)' }} contentStyle={TOOLTIP_STYLE} />
              <Bar dataKey="total180s" radius={[8, 8, 0, 0]} name="Total 180s" maxBarSize={46}>
                {filteredDiv180s.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={DIVISION_COLORS[entry.division] || 'var(--accent-cyan)'} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <MonthlyMetricsGrid series={leagueMonthlyMetrics || []} seasonLabel="Season 4 → Present" />

      <SeasonPlayerBrowser
        seasonStatsMap={seasonAllPlayers}
        results={approvedResults}
        seasonName={seasonName}
        divFilter={selectedDivFilter}
        fixtures={fixtures}
        allUsers={allUsers}
        navigate={navigate}
      />
    </div>
  )
}

function SeasonPlayerBrowser({ seasonStatsMap, results, seasonName, divFilter, fixtures, allUsers, navigate }) {
  const [search, setSearch] = useState('')
  const [expandedId, setExpandedId] = useState(null)
  const [expandedProofs, setExpandedProofs] = useState({})

  const fixturesById = useMemo(() =>
    Object.fromEntries((fixtures || []).map(f => [String(f.id), f])),
  [fixtures])

  const leagueResults = useMemo(() =>
    results.filter(r => isLeagueResult(r, fixturesById)),
  [results, fixturesById])

  const toggleProof = (rid, field) => setExpandedProofs(prev => ({ ...prev, [`${rid}_${field}`]: !prev[`${rid}_${field}`] }))

  const niceDate = (r) => {
    const raw = r.date || r.submittedAt || r.createdAt
    if (!raw) return '—'
    const d = new Date(raw)
    if (isNaN(d.getTime())) return '—'
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })
  }

  const players = useMemo(() => {
    const q = search.trim().toLowerCase()
    return allUsers
      .filter(u => DIVISIONS.includes(u?.division))
      .filter(u => !divFilter || divFilter === 'all' || u.division === divFilter)
      .filter(u => !q || String(u?.username || u?.name || '').toLowerCase().includes(q))
      .map(u => {
        const s = seasonStatsMap?.[String(u.id)] || null
        return {
          ...u,
          stats: s,
          hasGames: Number(s?.played) > 0
        }
      })
      .sort((a, b) => (Number(b.stats?.points) || 0) - (Number(a.stats?.points) || 0) || String(a.username || '').localeCompare(String(b.username || '')))
  }, [allUsers, seasonStatsMap, divFilter, search])

  const userResults = (id) => leagueResults
    .filter(r => String(r.player1Id) === String(id) || String(r.player2Id) === String(id))
    .slice()
    .sort((a, b) => new Date(b.submittedAt || b.date || 0) - new Date(a.submittedAt || a.date || 0))

  const viewFor = (r, id) => {
    const isP1 = String(r.player1Id) === String(id)
    const oppId = isP1 ? r.player2Id : r.player1Id
    const opp = allUsers.find(u => String(u.id) === String(oppId))
    const myScore = Number(isP1 ? r.score1 : r.score2) || 0
    const oppScore = Number(isP1 ? r.score2 : r.score1) || 0
    const forfeit = Boolean(r.forfeit)
    const result = forfeit ? 'W' : myScore > oppScore ? 'W' : myScore < oppScore ? 'L' : 'D'
    return { isP1, opp, myScore, oppScore, result, forfeit }
  }

  const chip = (label, value, color) => (
    <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', padding: '6px 10px', borderRadius: '10px', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)', minWidth: '52px' }}>
      <span style={{ fontSize: '0.85rem', fontWeight: 900, color, lineHeight: 1 }}>{value}</span>
      <span style={{ fontSize: '0.56rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{label}</span>
    </span>
  )

  const proofButtons = (r) => {
    const hasImage = Boolean(r.proofImage || r.proofVideo || r.hasProofImage)
    return (
      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
        {r.proofImage && (
          <button onClick={() => toggleProof(r.id, '1')} style={{ fontSize: '0.66rem', padding: '5px 10px', borderRadius: '8px', border: '1px solid rgba(0,212,255,0.3)', background: expandedProofs[`${r.id}_1`] ? 'var(--accent-cyan)' : 'rgba(0,212,255,0.1)', color: expandedProofs[`${r.id}_1`] ? '#000' : '#fff', cursor: 'pointer', whiteSpace: 'nowrap' }}>
            {expandedProofs[`${r.id}_1`] ? 'Hide Proof' : '🖼️ Proof'}
          </button>
        )}
        {r.proofImage2 && (
          <button onClick={() => toggleProof(r.id, '2')} style={{ fontSize: '0.66rem', padding: '5px 10px', borderRadius: '8px', border: '1px solid rgba(0,212,255,0.3)', background: expandedProofs[`${r.id}_2`] ? 'var(--accent-cyan)' : 'rgba(0,212,255,0.1)', color: expandedProofs[`${r.id}_2`] ? '#000' : '#fff', cursor: 'pointer', whiteSpace: 'nowrap' }}>
            {expandedProofs[`${r.id}_2`] ? 'Hide Proof 2' : '🖼️ Proof 2'}
          </button>
        )}
        {r.proofVideo && (
          <button onClick={() => window.open(r.proofVideo, '_blank')} style={{ fontSize: '0.66rem', padding: '5px 10px', borderRadius: '8px', border: '1px solid rgba(16,185,129,0.4)', background: 'rgba(16,185,129,0.12)', color: '#fff', cursor: 'pointer', whiteSpace: 'nowrap' }}>
            ▶️ Video
          </button>
        )}
        {!hasImage && <span style={{ fontSize: '0.62rem', color: 'var(--text-muted)' }}>No proof</span>}
      </div>
    )
  }

  const proofImageCells = (r) => {
    if (!expandedProofs[`${r.id}_1`] && !expandedProofs[`${r.id}_2`]) return null
    return (
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '8px' }}>
        {expandedProofs[`${r.id}_1`] && r.proofImage && (
          <img src={r.proofImage} alt="Proof" style={{ maxWidth: '220px', width: '100%', borderRadius: '8px', border: '1px solid var(--border)' }} />
        )}
        {expandedProofs[`${r.id}_2`] && r.proofImage2 && (
          <img src={r.proofImage2} alt="Proof 2" style={{ maxWidth: '220px', width: '100%', borderRadius: '8px', border: '1px solid var(--border)' }} />
        )}
      </div>
    )
  }

  const playersWithGames = players.filter(p => p.hasGames)
  const playersNoGames = players.filter(p => !p.hasGames)

  return (
    <div className="card glass" style={{ ...festiveCardStyle, padding: '22px', borderRadius: '20px', marginTop: '24px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '10px', marginBottom: '6px' }}>
        <div>
          <h3 className="card-title" style={{ margin: 0, fontSize: '1.15rem' }}>🙌 Personal Season Stats & Results</h3>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.78rem', margin: '6px 0 0' }}>
            Every player's {seasonName} (or current season) stats, their league results and the proof attached to each game.
          </p>
        </div>
        <span style={{ fontSize: '0.66rem', fontWeight: 800, color: 'var(--text-muted)', background: 'rgba(255,255,255,0.06)', padding: '4px 12px', borderRadius: '99px', border: '1px solid var(--border)' }}>{seasonName}</span>
      </div>

      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', margin: '14px 0 18px', alignItems: 'center' }}>
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search players…"
          style={{ flex: '1', minWidth: '180px', background: 'rgba(255,255,255,0.06)', border: '1px solid var(--border)', borderRadius: '12px', padding: '9px 14px', fontSize: '0.82rem', color: '#fff', outline: 'none' }}
        />
        <div className="division-tabs" style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          {[{ key: 'all', label: 'All' }, ...DIVISIONS.map(d => ({ key: d, label: d }))].map(tab => (
            <button key={tab.key} className={`division-tab ${divFilter === tab.key ? 'active' : ''}`} onClick={() => setSelectedDivFilter(tab.key)} style={{ fontSize: '0.72rem', padding: '6px 14px' }}>
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {players.length === 0 && (
        <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', padding: '16px', textAlign: 'center' }}>No players match this filter.</p>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {playersWithGames.map(p => (
          <div key={p.id}>
            <div className="card glass glass-hover" style={{ ...festiveCardStyle, padding: 0, overflow: 'hidden', borderRadius: '16px' }}>
              <div onClick={() => setExpandedId(expandedId === p.id ? null : p.id)} style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '14px', padding: '12px 16px', flexWrap: 'wrap' }}>
                <Avatar user={p} size={44} />
                <div style={{ flex: 1, minWidth: '130px' }}>
                  <div style={{ fontWeight: 800, fontSize: '0.95rem', color: '#fff' }}>{p.username || p.name || 'Player'}</div>
                  <div style={{ fontSize: '0.66rem', fontWeight: 700, color: DIVISION_COLORS[p.division] || 'var(--text-muted)', marginTop: '3px', letterSpacing: '0.04em' }}>{p.division?.toUpperCase()}</div>
                </div>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {chip('GP', p.stats?.played || 0, 'white')}
                  {chip('Avg', p.stats?.average > 0 ? Number(p.stats.average).toFixed(1) : '—', avgColor(Number(p.stats?.average)))}
                  {chip('W-L-D', `${p.stats?.wins || 0}-${p.stats?.losses || 0}${p.stats?.draws ? `-${p.stats.draws}` : ''}`, p.stats?.wins > 0 ? 'var(--success)' : 'var(--error)')}
                  {chip('Pts', p.stats?.points || 0, 'var(--accent-cyan)')}
                  {chip('180s', p.stats?.['180s'] || 0, '#fbbf24')}
                  {chip('CO', p.stats?.highestCheckout > 0 ? p.stats.highestCheckout : '—', '#ef4444')}
                </div>
                <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem', transform: expandedId === p.id ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }}>▼</span>
              </div>

              {expandedId === p.id && (
                <div style={{ borderTop: '1px solid rgba(255,255,255,0.06)', padding: '14px 16px', background: 'rgba(0,0,0,0.15)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '10px' }}>
                    <span style={{ fontSize: '0.78rem', fontWeight: 800, color: '#fff' }}>{seasonName} League Results</span>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button className="btn btn-ghost btn-sm" onClick={() => navigate(`/statistics/${p.id}`)} style={{ fontSize: '0.68rem', padding: '5px 12px' }}>Full Stats →</button>
                    </div>
                  </div>
                  <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
                    <table style={{ width: '100%', minWidth: '560px', borderCollapse: 'collapse' }}>
                      <thead>
                        <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--border)', fontSize: '0.62rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                          <th style={{ padding: '8px' }}>Date</th>
                          <th style={{ padding: '8px', textAlign: 'center' }}>Score</th>
                          <th style={{ padding: '8px' }}>Opponent</th>
                          <th style={{ padding: '8px', textAlign: 'center' }}>Result</th>
                          <th style={{ padding: '8px' }}>Proof</th>
                        </tr>
                      </thead>
                      <tbody>
                        {userResults(p.id).map(r => {
                          const v = viewFor(r, p.id)
                          const resColor = v.result === 'W' ? 'var(--success)' : v.result === 'L' ? 'var(--error)' : 'var(--text-muted)'
                          return (
                            <tr key={r.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)', fontSize: '0.8rem' }}>
                              <td style={{ padding: '10px 8px', color: 'var(--text-muted)', whiteSpace: 'nowrap', fontSize: '0.75rem' }}>{niceDate(r)}</td>
                              <td style={{ padding: '10px 8px', textAlign: 'center', fontWeight: 800, color: '#fff' }}>{v.forfeit ? '🏳️' : `${v.myScore} – ${v.oppScore}`}</td>
                              <td style={{ padding: '10px 8px' }}>
                                <span style={{ fontWeight: 700, color: '#fff' }}>{v.opp?.username || v.opp?.name || 'Unknown'}</span>
                                {v.opp?.division && <span style={{ fontSize: '0.6rem', marginLeft: '6px', color: DIVISION_COLORS[v.opp.division] || 'var(--text-muted)' }}>{v.opp.division}</span>}
                              </td>
                              <td style={{ padding: '10px 8px', textAlign: 'center' }}>
                                <span style={{ fontWeight: 900, color: resColor, fontSize: '0.85rem' }}>{v.result}</span>
                              </td>
                              <td style={{ padding: '10px 8px' }}>
                                {proofButtons(r)}
                                {proofImageCells(r)}
                              </td>
                            </tr>
                          )
                        })}
                        {userResults(p.id).length === 0 && (
                          <tr><td colSpan="5" style={{ padding: '14px', color: 'var(--text-muted)', textAlign: 'center', fontSize: '0.78rem' }}>No league results this season.</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {playersNoGames.length > 0 && (
        <div style={{ marginTop: '20px' }}>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.72rem', margin: '0 0 10px' }}>No season matches yet</p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            {playersNoGames.map(p => (
              <button key={p.id} onClick={() => navigate(`/statistics/${p.id}`)} style={{ display: 'flex', alignItems: 'center', gap: '8px', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '99px', padding: '5px 8px', cursor: 'pointer', fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                <Avatar user={p} size={26} />
                {p.username || p.name}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}