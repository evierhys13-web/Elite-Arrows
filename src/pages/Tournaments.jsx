import { useState, useEffect, useMemo } from 'react'
import { useAuth } from '../context/AuthContextInternal'
import { db, collection, addDoc, getDocs, query, orderBy, doc, deleteDoc, setDoc } from '../firebase'
import UserSearchSelect from '../components/UserSearchSelect'
import { useToast } from '../context/ToastContext'
import Breadcrumbs from '../components/Breadcrumbs'

export default function Tournaments() {
  const { user, getAllUsers, searchUsers } = useAuth()
  const { showToast } = useToast()
  const [tournaments, setTournaments] = useState([])
  const [manualEntries, setManualEntries] = useState([])
  const [showAddForm, setShowAddForm] = useState(false)
  const [showManualAdmin, setShowManualAdmin] = useState(false)
  const [loading, setLoading] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [activeTab, setActiveTab] = useState('friday') // 'friday', 'leaderboard', 'archive'

  const [manualForm, setManualForm] = useState({
    userId: '',
    wins: '0',
    podiums23: '0',
    participations: '1',
    count180s: '0',
    count170s: '0',
    bonusPoints: '0'
  })

  // Countdown timer for next Friday at 8 PM
  const [timeLeft, setTimeLeft] = useState({ days: 0, hours: 0, minutes: 0, seconds: 0 })

  useEffect(() => {
    const calcCountdown = () => {
      const now = new Date()
      const nextFriday = new Date(now)
      nextFriday.setDate(now.getDate() + (5 + 7 - now.getDay()) % 7)
      nextFriday.setHours(20, 0, 0, 0)
      if (now > nextFriday) {
        nextFriday.setDate(nextFriday.getDate() + 7)
      }
      const diff = nextFriday - now
      if (diff > 0) {
        setTimeLeft({
          days: Math.floor(diff / (1000 * 60 * 60 * 24)),
          hours: Math.floor((diff / (1000 * 60 * 60)) % 24),
          minutes: Math.floor((diff / (1000 * 60)) % 60),
          seconds: Math.floor((diff / 1000) % 60)
        })
      }
    }
    calcCountdown()
    const timer = setInterval(calcCountdown, 1000)
    return () => clearInterval(timer)
  }, [])

  const allUsers = getAllUsers()

  const [form, setForm] = useState({
    name: '',
    date: new Date().toISOString().split('T')[0],
    winnerId: '',
    runnerUpId: '',
    thirdPlaceId: '',
    games: [{ p1: '', p2: '', s1: '', s2: '' }]
  })

  useEffect(() => {
    fetchTournaments()
    fetchManualEntries()
  }, [])

  const fetchTournaments = async () => {
    try {
      const q = query(collection(db, 'tournament_records'), orderBy('date', 'desc'))
      const snap = await getDocs(q)
      setTournaments(snap.docs.map(d => ({ id: d.id, ...d.data() })))
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  const fetchManualEntries = async () => {
    try {
      const snap = await getDocs(collection(db, 'tournament_manual_entries'))
      const cloudEntries = snap.docs.map(d => ({ id: d.id, ...d.data() }))
      setManualEntries(cloudEntries)
      localStorage.setItem('eliteArrowsTournamentManualEntries', JSON.stringify(cloudEntries))
    } catch (err) {
      console.warn('Firestore fetch manual entries failed, loading from localStorage:', err)
      const local = localStorage.getItem('eliteArrowsTournamentManualEntries')
      if (local) {
        try { setManualEntries(JSON.parse(local)) } catch (e) {}
      }
    }
  }

  const handleAddGame = () => {
    setForm({ ...form, games: [...form.games, { p1: '', p2: '', s1: '', s2: '' }] })
  }

  const handleRemoveGame = (index) => {
    const newGames = form.games.filter((_, i) => i !== index)
    setForm({ ...form, games: newGames })
  }

  const updateGame = (index, field, value) => {
    const newGames = [...form.games]
    newGames[index][field] = value
    setForm({ ...form, games: newGames })
  }

  const handleSubmit = async () => {
    if (!form.name || !form.winnerId) {
      showToast('Tournament Name and Winner are required.', 'error')
      return
    }
    setIsSubmitting(true)
    try {
      await addDoc(collection(db, 'tournament_records'), {
        ...form,
        createdAt: new Date().toISOString(),
        recordedBy: user.id
      })
      showToast('Tournament record saved!', 'success')
      setShowAddForm(false)
      setForm({ name: '', date: new Date().toISOString().split('T')[0], winnerId: '', runnerUpId: '', thirdPlaceId: '', games: [{ p1: '', p2: '', s1: '', s2: '' }] })
      fetchTournaments()
    } catch (err) {
      showToast('Error saving: ' + err.message, 'error')
    } finally {
      setIsSubmitting(false)
    }
  }

  const deleteTournament = async (id) => {
    if (!window.confirm('Delete this tournament record?')) return
    try {
      await deleteDoc(doc(db, 'tournament_records', id))
      showToast('Tournament deleted', 'info')
      fetchTournaments()
    } catch (err) {
      showToast('Error deleting: ' + err.message, 'error')
    }
  }

  const archiveAllHistory = async () => {
    if (!window.confirm('Are you sure you want to archive all tournament history? This will clear active records.')) return
    try {
      for (const t of tournaments) {
        await deleteDoc(doc(db, 'tournament_records', t.id))
      }
      setTournaments([])
      showToast('All tournament history archived successfully!', 'success')
    } catch (e) {
      showToast('Archive failed: ' + e.message, 'error')
    }
  }

  const handleSaveManualEntry = async (e) => {
    e.preventDefault()
    if (!manualForm.userId) {
      showToast('Please select a player', 'error')
      return
    }
    const entryId = `manual_${manualForm.userId}`
    const newEntry = {
      id: entryId,
      userId: manualForm.userId,
      wins: Number(manualForm.wins) || 0,
      podiums23: Number(manualForm.podiums23) || 0,
      participations: Number(manualForm.participations) || 0,
      count180s: Number(manualForm.count180s) || 0,
      count170s: Number(manualForm.count170s) || 0,
      bonusPoints: Number(manualForm.bonusPoints) || 0,
      updatedAt: new Date().toISOString()
    }

    setManualEntries(prev => {
      const filtered = prev.filter(item => item.id !== entryId)
      const updated = [...filtered, newEntry]
      localStorage.setItem('eliteArrowsTournamentManualEntries', JSON.stringify(updated))
      return updated
    })

    try {
      await setDoc(doc(db, 'tournament_manual_entries', entryId), newEntry, { merge: true })
      showToast('Manual leaderboard entry saved!', 'success')
    } catch (err) {
      console.warn('Firestore write failed, saved locally:', err)
      showToast('Manual entry saved locally!', 'success')
    }

    setManualForm({ userId: '', wins: '0', podiums23: '0', participations: '1', count180s: '0', count170s: '0', bonusPoints: '0' })
  }

  const deleteManualEntry = async (id) => {
    setManualEntries(prev => {
      const updated = prev.filter(item => item.id !== id)
      localStorage.setItem('eliteArrowsTournamentManualEntries', JSON.stringify(updated))
      return updated
    })
    try {
      await deleteDoc(doc(db, 'tournament_manual_entries', id))
      showToast('Manual entry removed', 'info')
    } catch (e) {
      showToast('Manual entry removed locally', 'info')
    }
  }

  const getUsername = (id) => {
    if (!id) return 'TBD'
    return allUsers.find(u => String(u.id) === String(id))?.username || 'Unknown'
  }

  // Calculate Comprehensive Tournament Leaderboard
  const tournamentLeaderboard = useMemo(() => {
    const stats = {}

    // 1. Calculate from tournament records
    tournaments.forEach(t => {
      const participants = new Set()
      if (t.winnerId) {
        const wId = String(t.winnerId)
        participants.add(wId)
        if (!stats[wId]) stats[wId] = { id: wId, wins: 0, podiums23: 0, participations: 0, count180s: 0, count170s: 0, bonusPoints: 0 }
        stats[wId].wins += 1
      }
      if (t.runnerUpId) {
        const rId = String(t.runnerUpId)
        participants.add(rId)
        if (!stats[rId]) stats[rId] = { id: rId, wins: 0, podiums23: 0, participations: 0, count180s: 0, count170s: 0, bonusPoints: 0 }
        stats[rId].podiums23 += 1
      }
      if (t.thirdPlaceId) {
        const tId = String(t.thirdPlaceId)
        participants.add(tId)
        if (!stats[tId]) stats[tId] = { id: tId, wins: 0, podiums23: 0, participations: 0, count180s: 0, count170s: 0, bonusPoints: 0 }
        stats[tId].podiums23 += 1
      }
      if (t.games) {
        t.games.forEach(g => {
          if (g.p1) participants.add(String(g.p1))
          if (g.p2) participants.add(String(g.p2))
        })
      }
      participants.forEach(pId => {
        if (!stats[pId]) stats[pId] = { id: pId, wins: 0, podiums23: 0, participations: 0, count180s: 0, count170s: 0, bonusPoints: 0 }
        stats[pId].participations += 1
      })
    })

    // 2. Merge manual admin entries
    manualEntries.forEach(m => {
      const uId = String(m.userId)
      if (!stats[uId]) {
        stats[uId] = { id: uId, wins: 0, podiums23: 0, participations: 0, count180s: 0, count170s: 0, bonusPoints: 0 }
      }
      stats[uId].wins += Number(m.wins) || 0
      stats[uId].podiums23 += Number(m.podiums23) || 0
      stats[uId].participations += Number(m.participations) || 0
      stats[uId].count180s += Number(m.count180s) || 0
      stats[uId].count170s += Number(m.count170s) || 0
      stats[uId].bonusPoints += Number(m.bonusPoints) || 0
    })

    // 3. Scoring Formula:
    // 1st (Wins) = 3 pts
    // 2nd & 3rd (Podiums) = 2 pts
    // Participation = 1 pt per tournament
    // 180s & 170s = +1 pt each
    return Object.values(stats)
      .map(s => {
        const winPts = s.wins * 3
        const podiumPts = s.podiums23 * 2
        const partPts = s.participations * 1
        const statPts = s.count180s + s.count170s + s.bonusPoints
        const totalScore = winPts + podiumPts + partPts + statPts
        return { ...s, score: totalScore }
      })
      .sort((a, b) => b.score - a.score || b.wins - a.wins || b.podiums23 - a.podiums23)
  }, [tournaments, manualEntries])

  if (loading) return <div className="page glass"><div style={{ padding: '60px', textAlign: 'center', color: 'var(--accent-cyan)', fontWeight: 800 }}>Loading Tournaments...</div></div>

  return (
    <div className="page animate-fade-in" style={{ maxWidth: '1200px', margin: '0 auto', padding: '15px' }}>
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

      <Breadcrumbs items={[{ label: 'Home', path: '/home' }, { label: 'Tournaments' }]} />

      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '25px', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <h1 className="page-title text-gradient" style={{ fontSize: '2.5rem', margin: 0 }}>🎄 Festive Tournaments 🎯</h1>
          <p style={{ color: 'var(--text-muted)', margin: '4px 0 0' }}>Round Robin + Knockout Format • Friday 8PM Christmas Events</p>
        </div>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          {(user?.isAdmin || user?.isTournamentAdmin) && (
            <>
              <button className="btn btn-secondary" onClick={() => setShowManualAdmin(!showManualAdmin)}>
                {showManualAdmin ? 'Close Manual Editor' : '🛡️ Manage Leaderboard Points'}
              </button>
              <button className="btn btn-primary" onClick={() => setShowAddForm(!showAddForm)}>
                {showAddForm ? 'Cancel' : '+ Record Result'}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: '8px', marginBottom: '25px', overflowX: 'auto', paddingBottom: '4px' }}>
        <button
          className={`btn btn-sm ${activeTab === 'friday' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setActiveTab('friday')}
          style={{ borderRadius: '99px', minWidth: '160px', fontWeight: 800 }}
        >
          🎄 Friday 8PM Tournaments
        </button>
        <button
          className={`btn btn-sm ${activeTab === 'leaderboard' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setActiveTab('leaderboard')}
          style={{ borderRadius: '99px', minWidth: '160px', fontWeight: 800 }}
        >
          🏆 Tournament Leaderboard
        </button>
        <button
          className={`btn btn-sm ${activeTab === 'archive' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setActiveTab('archive')}
          style={{ borderRadius: '99px', minWidth: '160px', fontWeight: 800 }}
        >
          📜 Tournament History ({tournaments.length})
        </button>
      </div>

      {/* ADMIN MANUAL LEADERBOARD EDITOR */}
      {showManualAdmin && (user?.isAdmin || user?.isTournamentAdmin) && (
        <div className="card glass animate-slide-up" style={{ marginBottom: '30px', border: '2px solid #10b981', padding: '24px', borderRadius: '18px' }}>
          <h3 style={{ marginBottom: '16px', color: '#34d399' }}>🛡️ Admin: Manual Leaderboard Point Adjustments</h3>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: '20px' }}>
            Manually add or adjust points, wins, 180s, and 170s for any player on the tournament leaderboard.
          </p>
          <form onSubmit={handleSaveManualEntry} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '15px', alignItems: 'end' }}>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label style={{ fontSize: '0.75rem', fontWeight: 700, marginBottom: '4px', display: 'block' }}>Player</label>
              <UserSearchSelect users={allUsers} selectedId={manualForm.userId} onSelect={id => setManualForm({...manualForm, userId: id})} label="Select Player" onQueryChange={searchUsers} />
            </div>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label style={{ fontSize: '0.75rem', fontWeight: 700, marginBottom: '4px', display: 'block' }}>1st Place Wins (+3pts)</label>
              <input type="number" value={manualForm.wins} onChange={e => setManualForm({...manualForm, wins: e.target.value})} style={{ background: 'var(--bg-primary)', padding: '10px', borderRadius: '8px', border: '1px solid var(--border)', color: '#fff', width: '100%' }} />
            </div>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label style={{ fontSize: '0.75rem', fontWeight: 700, marginBottom: '4px', display: 'block' }}>2nd/3rd Podiums (+2pts)</label>
              <input type="number" value={manualForm.podiums23} onChange={e => setManualForm({...manualForm, podiums23: e.target.value})} style={{ background: 'var(--bg-primary)', padding: '10px', borderRadius: '8px', border: '1px solid var(--border)', color: '#fff', width: '100%' }} />
            </div>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label style={{ fontSize: '0.75rem', fontWeight: 700, marginBottom: '4px', display: 'block' }}>Participations (+1pt)</label>
              <input type="number" value={manualForm.participations} onChange={e => setManualForm({...manualForm, participations: e.target.value})} style={{ background: 'var(--bg-primary)', padding: '10px', borderRadius: '8px', border: '1px solid var(--border)', color: '#fff', width: '100%' }} />
            </div>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label style={{ fontSize: '0.75rem', fontWeight: 700, marginBottom: '4px', display: 'block' }}>180s Hit (+1pt)</label>
              <input type="number" value={manualForm.count180s} onChange={e => setManualForm({...manualForm, count180s: e.target.value})} style={{ background: 'var(--bg-primary)', padding: '10px', borderRadius: '8px', border: '1px solid var(--border)', color: '#fff', width: '100%' }} />
            </div>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label style={{ fontSize: '0.75rem', fontWeight: 700, marginBottom: '4px', display: 'block' }}>170+ Checkouts (+1pt)</label>
              <input type="number" value={manualForm.count170s} onChange={e => setManualForm({...manualForm, count170s: e.target.value})} style={{ background: 'var(--bg-primary)', padding: '10px', borderRadius: '8px', border: '1px solid var(--border)', color: '#fff', width: '100%' }} />
            </div>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label style={{ fontSize: '0.75rem', fontWeight: 700, marginBottom: '4px', display: 'block' }}>Extra Bonus Pts</label>
              <input type="number" value={manualForm.bonusPoints} onChange={e => setManualForm({...manualForm, bonusPoints: e.target.value})} style={{ background: 'var(--bg-primary)', padding: '10px', borderRadius: '8px', border: '1px solid var(--border)', color: '#fff', width: '100%' }} />
            </div>
            <button type="submit" className="btn btn-primary" style={{ padding: '11px', fontWeight: 800 }}>Save Entry</button>
          </form>

          {manualEntries.length > 0 && (
            <div style={{ marginTop: '20px' }}>
              <h4 style={{ fontSize: '0.8rem', textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: '10px' }}>Current Manual Overrides</h4>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {manualEntries.map(m => {
                  const u = allUsers.find(x => String(x.id) === String(m.userId))
                  return (
                    <div key={m.id} style={{ display: 'flex', alignItems: 'center', gap: '8px', background: 'rgba(255,255,255,0.05)', padding: '6px 12px', borderRadius: '8px', fontSize: '0.85rem' }}>
                      <span>{u?.username || m.userId}: <strong>{m.wins}</strong> wins, <strong>{m.count180s}</strong> 180s, <strong>{m.count170s}</strong> 170s</span>
                      <button onClick={() => deleteManualEntry(m.id)} style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', fontWeight: 'bold' }}>×</button>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ADD FORM MODAL / CARD */}
      {showAddForm && (
        <div className="card glass animate-slide-up" style={{ marginBottom: '30px', border: '2px solid var(--accent-cyan)', padding: '24px', borderRadius: '18px' }}>
          <h3 style={{ marginBottom: '20px', color: 'var(--accent-cyan)' }}>Record Tournament Result</h3>
          
          <div className="form-group" style={{ marginBottom: '16px' }}>
            <label style={{ fontWeight: 700, marginBottom: '6px', display: 'block' }}>Tournament Name</label>
            <input type="text" value={form.name} onChange={e => setForm({...form, name: e.target.value})} placeholder="e.g. Christmas Friday Knockout #1" style={{ width: '100%', padding: '12px', borderRadius: '8px', background: 'var(--bg-primary)', border: '1px solid var(--border)', color: '#fff' }} />
          </div>

          <div className="form-group" style={{ marginBottom: '16px' }}>
            <label style={{ fontWeight: 700, marginBottom: '6px', display: 'block' }}>Date</label>
            <input type="date" value={form.date} onChange={e => setForm({...form, date: e.target.value})} style={{ width: '100%', padding: '12px', borderRadius: '8px', background: 'var(--bg-primary)', border: '1px solid var(--border)', color: '#fff' }} />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '15px', marginBottom: '20px' }}>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label style={{ fontWeight: 700, marginBottom: '6px', display: 'block' }}>🏆 1st Place (Winner - 3pts)</label>
              <UserSearchSelect users={allUsers} selectedId={form.winnerId} onSelect={id => setForm({...form, winnerId: id})} label="Select Winner" onQueryChange={searchUsers} />
            </div>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label style={{ fontWeight: 700, marginBottom: '6px', display: 'block' }}>🥈 2nd Place (Runner-up - 2pts)</label>
              <UserSearchSelect users={allUsers} selectedId={form.runnerUpId} onSelect={id => setForm({...form, runnerUpId: id})} label="Select Runner-up" onQueryChange={searchUsers} />
            </div>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label style={{ fontWeight: 700, marginBottom: '6px', display: 'block' }}>🥉 3rd Place (- 2pts)</label>
              <UserSearchSelect users={allUsers} selectedId={form.thirdPlaceId} onSelect={id => setForm({...form, thirdPlaceId: id})} label="Select 3rd Place" onQueryChange={searchUsers} />
            </div>
          </div>

          <div style={{ marginTop: '20px' }}>
            <h4 style={{ marginBottom: '15px', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--accent-cyan)' }}>Match Log (Round Robin & Knockout)</h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {form.games.map((game, idx) => (
                <div key={idx} style={{
                  display: 'grid',
                  gridTemplateColumns: 'minmax(120px, 1fr) 70px 70px minmax(120px, 1fr) 40px',
                  gap: '8px',
                  alignItems: 'end',
                  background: 'rgba(255,255,255,0.02)',
                  padding: '12px',
                  borderRadius: '12px',
                  border: '1px solid rgba(255,255,255,0.05)'
                }}>
                  <UserSearchSelect users={allUsers} selectedId={game.p1} onSelect={id => updateGame(idx, 'p1', id)} label="P1" onQueryChange={searchUsers} />
                  <div className="form-group" style={{ marginBottom: 0 }}><input type="number" placeholder="S1" value={game.s1} onChange={e => updateGame(idx, 's1', e.target.value)} style={{ background: 'var(--bg-primary)', padding: '10px', borderRadius: '8px', border: '1px solid var(--border)', color: '#fff' }} /></div>
                  <div className="form-group" style={{ marginBottom: 0 }}><input type="number" placeholder="S2" value={game.s2} onChange={e => updateGame(idx, 's2', e.target.value)} style={{ background: 'var(--bg-primary)', padding: '10px', borderRadius: '8px', border: '1px solid var(--border)', color: '#fff' }} /></div>
                  <UserSearchSelect users={allUsers} selectedId={game.p2} onSelect={id => updateGame(idx, 'p2', id)} label="P2" onQueryChange={searchUsers} />
                  <button className="btn btn-danger" style={{ padding: '8px', height: '42px', minWidth: '40px' }} onClick={() => handleRemoveGame(idx)}>×</button>
                </div>
              ))}
            </div>
            <button className="btn btn-secondary btn-sm" onClick={handleAddGame} style={{ marginTop: '12px' }}>+ Add Match</button>
          </div>

          <button className="btn btn-primary btn-block" style={{ marginTop: '25px', padding: '14px', fontWeight: 800 }} onClick={handleSubmit} disabled={isSubmitting}>
            {isSubmitting ? 'Saving Tournament...' : 'Post Tournament Results'}
          </button>
        </div>
      )}

      {/* TAB 1: FRIDAY 8PM CHRISTMAS TOURNAMENTS */}
      {activeTab === 'friday' && (
        <div style={{ display: 'grid', gap: '24px' }}>
          {/* Main Hero Christmas Tournament Banner */}
          <div style={{
            padding: '36px 24px',
            borderRadius: '24px',
            position: 'relative',
            overflow: 'hidden',
            background: 'linear-gradient(135deg, rgba(26, 11, 11, 0.95), rgba(11, 41, 28, 0.95), rgba(26, 11, 11, 0.95))',
            border: '6px solid',
            borderImage: 'linear-gradient(90deg, #ef4444, #34d399, #fbbf24, #38bdf8, #ec4899, #ef4444) 1',
            animation: 'tinselShimmer 3s ease-in-out infinite',
            boxShadow: '0 25px 90px rgba(0, 0, 0, 0.9), 0 0 70px rgba(239, 68, 68, 0.7), 0 0 110px rgba(16, 185, 129, 0.6), inset 0 0 50px rgba(251, 191, 36, 0.4)',
            textAlign: 'center'
          }}>
            {/* Christmas Lights Wire at Top */}
            <div style={{ position: 'relative', background: 'rgba(5, 10, 8, 0.85)', padding: '10px 16px', margin: '-36px -24px 28px -24px', borderBottom: '1px solid rgba(255,255,255,0.15)', overflow: 'hidden' }}>
              <div style={{ position: 'absolute', top: '10px', left: 0, right: 0, height: '2px', background: 'rgba(255,255,255,0.25)' }} />
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', position: 'relative', zIndex: 2, padding: '0 8px' }}>
                {['#ef4444', '#10b981', '#38bdf8', '#fbbf24', '#ec4899', '#ef4444', '#10b981', '#38bdf8', '#fbbf24', '#ec4899', '#ef4444', '#10b981'].map((color, idx) => (
                  <div key={idx} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                    <div style={{ width: '2px', height: '6px', background: 'rgba(255,255,255,0.4)' }} />
                    <div style={{
                      width: '12px',
                      height: '16px',
                      borderRadius: '50% 50% 45% 45%',
                      backgroundColor: color,
                      boxShadow: `0 0 8px ${color}, 0 0 16px ${color}`,
                      animation: `twinkleBulb 1.2s ease-in-out infinite`,
                      animationDelay: `${idx * 0.12}s`
                    }} />
                  </div>
                ))}
              </div>
            </div>

            {/* Watermark Emojis */}
            <div style={{ position: 'absolute', right: '30px', bottom: '20px', fontSize: '10rem', opacity: 0.04, pointerEvents: 'none', userSelect: 'none' }}>🎄</div>
            <div style={{ position: 'absolute', left: '30px', top: '80px', fontSize: '9rem', opacity: 0.04, pointerEvents: 'none', userSelect: 'none' }}>⛄</div>

            <span style={{ fontSize: '3rem', display: 'block', marginBottom: '12px' }}>🎅🎯</span>
            <h2 className="text-gradient" style={{ fontSize: '2.2rem', fontWeight: 900, marginBottom: '12px' }}>
              Weekly Friday Christmas Knockouts
            </h2>
            <p style={{ fontSize: '1.1rem', color: '#fca5a5', fontWeight: 800, marginBottom: '24px' }}>
              Every Friday at 8:00 PM • Round Robin + Knockout Format
            </p>

            {/* Countdown Clock */}
            <div style={{
              display: 'flex',
              justifyContent: 'center',
              gap: '15px',
              marginBottom: '30px',
              flexWrap: 'wrap'
            }}>
              {Object.entries(timeLeft).map(([label, val]) => (
                <div key={label} style={{
                  background: 'rgba(0, 0, 0, 0.6)',
                  border: '2px solid rgba(251, 191, 36, 0.4)',
                  borderRadius: '14px',
                  padding: '14px 18px',
                  minWidth: '80px'
                }}>
                  <div style={{ fontSize: '1.8rem', fontWeight: 900, color: '#fbbf24', fontFamily: 'monospace' }}>{val}</div>
                  <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 800, marginTop: '2px' }}>{label}</div>
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', gap: '12px', justifyContent: 'center', flexWrap: 'wrap' }}>
              <button
                className="btn btn-primary btn-lg"
                onClick={() => showToast('🎉 You have registered interest for this Friday at 8 PM Tournament! Good luck!', 'success')}
                style={{ padding: '14px 30px', fontSize: '1.05rem', fontWeight: 900, background: 'linear-gradient(135deg, #10b981, #047857)' }}
              >
                🎄 Register / Join Next Friday 8PM
              </button>
            </div>
          </div>

          {/* Info Card */}
          <div className="card glass" style={{ padding: '24px', borderRadius: '18px', border: '1px solid rgba(16, 185, 129, 0.3)' }}>
            <h3 style={{ color: 'var(--accent-cyan)', marginBottom: '14px', fontSize: '1.2rem', fontWeight: 900 }}>🎁 Tournament Format & Scoring Rules</h3>
            <ul style={{ color: 'var(--text-primary)', paddingLeft: '20px', lineHeight: '1.8', fontSize: '0.95rem', margin: 0 }}>
              <li><strong>Schedule:</strong> Every Friday night sharp at 8:00 PM.</li>
              <li><strong>Tournament Format:</strong> <span style={{ color: '#fbbf24', fontWeight: 800 }}>Round Robin Stage</span> followed by <span style={{ color: '#38bdf8', fontWeight: 800 }}>Knockout Elimination Bracket</span>.</li>
              <li><strong>Leaderboard Points System:</strong>
                <ul style={{ marginTop: '6px', marginBottom: '6px' }}>
                  <li>🏆 <strong>1st Place (Winner):</strong> 3 Points</li>
                  <li>🥈🥉 <strong>2nd & 3rd Place:</strong> 2 Points</li>
                  <li>🏅 <strong>All Participants:</strong> 1 Point (Participation)</li>
                  <li>💯 <strong>180s & 170+ Checkouts:</strong> +1 Additional Point per 180 or 170+ checkout!</li>
                </ul>
              </li>
              <li><strong>Festive Rewards:</strong> Custom holiday walk-ons and Christmas trophy badges awarded to the podium finishers!</li>
            </ul>
          </div>
        </div>
      )}

      {/* TAB 2: TOURNAMENT LEADERBOARD */}
      {activeTab === 'leaderboard' && (
        <div className="card glass" style={{ padding: '24px', borderRadius: '18px', border: '1px solid rgba(251, 191, 36, 0.3)' }}>
          <div style={{ textAlign: 'center', marginBottom: '25px' }}>
            <h2 className="text-gradient" style={{ fontSize: '1.8rem', fontWeight: 900, marginBottom: '6px' }}>🏆 Tournament Leaderboard</h2>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>Scoring: 1st (3pts) • 2nd & 3rd (2pts) • Participation (1pt) • 180s/170s (+1pt)</p>
          </div>

          {tournamentLeaderboard.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '50px', color: 'var(--text-muted)' }}>
              <div style={{ fontSize: '3rem', marginBottom: '12px' }}>📊</div>
              <p>No tournament standings recorded yet. Play Friday 8PM tournaments or add points via admin panel!</p>
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '600px' }}>
                <thead>
                  <tr style={{ background: 'rgba(0,0,0,0.35)', color: 'white', fontSize: '0.75rem', textTransform: 'uppercase', fontWeight: 900 }}>
                    <th style={{ padding: '14px', width: '60px', textAlign: 'center' }}>Rank</th>
                    <th style={{ padding: '14px', textAlign: 'left' }}>Player</th>
                    <th style={{ padding: '14px', textAlign: 'center' }}>1st 🏆</th>
                    <th style={{ padding: '14px', textAlign: 'center' }}>2nd/3rd 🥈</th>
                    <th style={{ padding: '14px', textAlign: 'center' }}>Played 🏅</th>
                    <th style={{ padding: '14px', textAlign: 'center' }}>180s/170s 💯</th>
                    <th style={{ padding: '14px', textAlign: 'center', color: '#fbbf24' }}>Total Points</th>
                  </tr>
                </thead>
                <tbody>
                  {tournamentLeaderboard.map((row, idx) => {
                    const u = allUsers.find(x => String(x.id) === String(row.id))
                    const rankBadge = idx === 0 ? '👑 1' : idx === 1 ? '🥈 2' : idx === 2 ? '🥉 3' : `#${idx + 1}`
                    const rowBg = idx === 0
                      ? 'linear-gradient(90deg, rgba(251, 191, 36, 0.25) 0%, rgba(251, 191, 36, 0.05) 100%)'
                      : idx === 1
                      ? 'linear-gradient(90deg, rgba(203, 213, 225, 0.2) 0%, rgba(203, 213, 225, 0.04) 100%)'
                      : idx === 2
                      ? 'linear-gradient(90deg, rgba(217, 119, 6, 0.2) 0%, rgba(217, 119, 6, 0.04) 100%)'
                      : 'transparent'

                    return (
                      <tr key={row.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.06)', background: rowBg, fontSize: '0.95rem' }}>
                        <td style={{ textAlign: 'center', fontWeight: 900, padding: '14px', color: idx === 0 ? '#fbbf24' : idx === 1 ? '#cbd5e1' : idx === 2 ? '#d97706' : 'var(--text-muted)' }}>
                          {rankBadge}
                        </td>
                        <td style={{ padding: '14px', fontWeight: 800, color: '#fff' }}>
                          {u?.username || u?.name || row.id}
                        </td>
                        <td style={{ textAlign: 'center', fontWeight: 800, color: '#34d399' }}>{row.wins}</td>
                        <td style={{ textAlign: 'center', fontWeight: 800, color: '#38bdf8' }}>{row.podiums23}</td>
                        <td style={{ textAlign: 'center', fontWeight: 800, color: '#a78bfa' }}>{row.participations}</td>
                        <td style={{ textAlign: 'center', fontWeight: 800, color: '#fbbf24' }}>{row.count180s + row.count170s}</td>
                        <td style={{ textAlign: 'center', fontWeight: 900, color: '#fbbf24', fontSize: '1.1rem' }}>{row.score}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: ARCHIVE & RECORDS */}
      {activeTab === 'archive' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {(user?.isAdmin || user?.isTournamentAdmin) && tournaments.length > 0 && (
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button className="btn btn-danger btn-sm" onClick={archiveAllHistory}>
                📦 Archive All Tournament History
              </button>
            </div>
          )}

          {tournaments.length === 0 ? (
            <div className="card glass" style={{ textAlign: 'center', padding: '60px' }}>
              <div style={{ fontSize: '3rem', marginBottom: '20px' }}>📜</div>
              <h3 style={{ color: 'var(--text-muted)' }}>No Historical Tournaments</h3>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>Past tournament records will appear here.</p>
            </div>
          ) : (
            tournaments.map(t => (
              <div key={t.id} className="card glass" style={{ padding: '24px', border: '1px solid rgba(129, 140, 248, 0.1)', borderRadius: '18px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '20px' }}>
                  <div>
                    <h2 className="text-gradient" style={{ fontSize: '1.4rem', fontWeight: 900, marginBottom: '4px' }}>{t.name}</h2>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', background: 'rgba(255,255,255,0.05)', padding: '3px 8px', borderRadius: '4px' }}>{new Date(t.date).toLocaleDateString(undefined, { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' })}</span>
                  </div>
                  {(user?.isAdmin || user?.isTournamentAdmin) && (
                    <button
                      onClick={() => deleteTournament(t.id)}
                      style={{ background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.2)', color: 'var(--error)', padding: '6px 10px', borderRadius: '6px', cursor: 'pointer', fontSize: '0.8rem' }}
                    >
                      🗑️ Delete
                    </button>
                  )}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '16px', marginBottom: '20px' }}>
                  <div style={{ background: 'rgba(16, 185, 129, 0.05)', border: '1px solid rgba(16, 185, 129, 0.2)', padding: '14px', borderRadius: '14px', textAlign: 'center' }}>
                    <div style={{ fontSize: '1.4rem', marginBottom: '4px' }}>🏆</div>
                    <div style={{ fontSize: '0.65rem', color: '#34d399', textTransform: 'uppercase', fontWeight: 800 }}>1st Place</div>
                    <div style={{ fontSize: '1rem', fontWeight: 900, color: '#fff', marginTop: '4px' }}>{getUsername(t.winnerId)}</div>
                  </div>
                  <div style={{ background: 'rgba(56, 189, 248, 0.05)', border: '1px solid rgba(56, 189, 248, 0.2)', padding: '14px', borderRadius: '14px', textAlign: 'center' }}>
                    <div style={{ fontSize: '1.4rem', marginBottom: '4px' }}>🥈</div>
                    <div style={{ fontSize: '0.65rem', color: '#38bdf8', textTransform: 'uppercase', fontWeight: 800 }}>2nd Place</div>
                    <div style={{ fontSize: '1rem', fontWeight: 900, color: '#fff', marginTop: '4px' }}>{getUsername(t.runnerUpId)}</div>
                  </div>
                  {t.thirdPlaceId && (
                    <div style={{ background: 'rgba(217, 119, 6, 0.05)', border: '1px solid rgba(217, 119, 6, 0.2)', padding: '14px', borderRadius: '14px', textAlign: 'center' }}>
                      <div style={{ fontSize: '1.4rem', marginBottom: '4px' }}>🥉</div>
                      <div style={{ fontSize: '0.65rem', color: '#fbbf24', textTransform: 'uppercase', fontWeight: 800 }}>3rd Place</div>
                      <div style={{ fontSize: '1rem', fontWeight: 900, color: '#fff', marginTop: '4px' }}>{getUsername(t.thirdPlaceId)}</div>
                    </div>
                  )}
                </div>

                {t.games && t.games.length > 0 && t.games.some(g => g.p1 && g.p2) && (
                  <div>
                    <h4 style={{ fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--text-muted)', marginBottom: '10px' }}>Match Results (Round Robin / Knockout)</h4>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      {t.games.filter(g => g.p1 && g.p2).map((g, i) => (
                        <div key={i} style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 14px', background: 'rgba(255,255,255,0.02)', borderRadius: '10px', fontSize: '0.88rem', border: '1px solid rgba(255,255,255,0.04)' }}>
                          <span style={{ fontWeight: 700 }}>{getUsername(g.p1)}</span>
                          <span style={{ fontWeight: 900, color: 'var(--accent-cyan)' }}>{g.s1} - {g.s2}</span>
                          <span style={{ fontWeight: 700 }}>{getUsername(g.p2)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  )
}
