import React, { useState, useMemo, useEffect } from 'react'
import { useAuth } from '../context/AuthContextInternal'
import Breadcrumbs from '../components/Breadcrumbs'
import { useToast } from '../context/ToastContext'
import { DART_BOT_LEVELS, getBotLevelInfo } from '../utils/dartBotLevels'
import { DRILLS_INFO } from '../utils/careerDrills'
import {
  loadPlayerCareer,
  savePlayerCareer,
  calculateLevelFromXP,
  recordBotMatchResult,
  addCareerXP
} from '../utils/playerCareer'
import LogDrillModal from '../components/LogDrillModal'

export default function PlayerCareer() {
  const { user, adminData } = useAuth()
  const { showToast } = useToast()

  const [careerState, setCareerState] = useState(() => loadPlayerCareer(user))
  const [activeTab, setActiveTab] = useState('overview') // 'overview' | 'bot_matches' | 'training' | 'records'
  const [activeDrillModalId, setActiveDrillModalId] = useState(null)

  const isEmailAdmin = user?.email && ['evierhys13@gmail.com', 'admin@elitearrows.com'].includes(user.email.toLowerCase())
  const isAdmin = Boolean(isEmailAdmin || user?.isAdmin || user?.isTournamentAdmin || user?.isCupAdmin)

  const refreshState = () => {
    setCareerState(loadPlayerCareer(user))
  }

  useEffect(() => {
    refreshState()
  }, [user])

  const levelInfo = useMemo(() => {
    return calculateLevelFromXP(careerState.persona.xp || 0)
  }, [careerState.persona.xp])

  const [botForm, setBotForm] = useState({
    botLevel: 10,
    won: true,
    myScore: 4,
    botScore: 2,
    myAvg: '',
    my180s: 0,
    myHighestCheckout: ''
  })

  const [personaForm, setPersonaForm] = useState({
    nickname: careerState.persona.nickname || 'The Arrow',
    favoriteDouble: careerState.persona.favoriteDouble || 'D20'
  })

  const handleSavePersona = (e) => {
    e.preventDefault()
    const updated = { ...careerState }
    updated.persona.nickname = personaForm.nickname.trim()
    updated.persona.favoriteDouble = personaForm.favoriteDouble
    savePlayerCareer(updated)
    setCareerState(updated)
    showToast('Persona preferences updated!', 'success')
  }

  const handleLogBotMatch = (e) => {
    e.preventDefault()
    const levelNum = Number(botForm.botLevel) || 1
    const avg = parseFloat(botForm.myAvg) || 0
    const checkout = parseInt(botForm.myHighestCheckout) || 0
    const ones = parseInt(botForm.my180s) || 0

    const result = recordBotMatchResult(user, {
      botLevel: levelNum,
      won: botForm.won,
      myScore: Number(botForm.myScore),
      botScore: Number(botForm.botScore),
      myAvg: avg,
      my180s: ones,
      myHighestCheckout: checkout
    })

    showToast(`DartBot Match Logged & Approved! +${result.xpGained} XP 🎯`, 'success')
    refreshState()
    setBotForm({
      botLevel: 10,
      won: true,
      myScore: 4,
      botScore: 2,
      myAvg: '',
      my180s: 0,
      myHighestCheckout: ''
    })
  }

  const handleUnverifyMatch = (matchId) => {
    if (!window.confirm('Admin: Unverify and remove this bot match entry?')) return
    const updated = { ...careerState }
    updated.botStats.history = updated.botStats.history.filter(m => m.id !== matchId)
    savePlayerCareer(updated)
    setCareerState(updated)
    showToast('Match entry unverified and removed.', 'info')
  }

  const handleUnverifyDrill = (drillRecordId) => {
    if (!window.confirm('Admin: Unverify and remove this drill result entry?')) return
    const updated = { ...careerState }
    updated.drillStats.history = updated.drillStats.history.filter(d => d.id !== drillRecordId)
    savePlayerCareer(updated)
    setCareerState(updated)
    showToast('Drill result unverified and removed.', 'info')
  }

  return (
    <div className="page animate-fade-in" style={{ maxWidth: '1280px', margin: '0 auto', padding: '24px 16px' }}>
      <Breadcrumbs items={[{ label: 'Home', path: '/home' }, { label: 'Player Career Hub' }]} />

      {/* Page Header */}
      <div className="page-header" style={{ marginBottom: '24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '14px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <h1 className="page-title text-gradient" style={{ fontSize: '2.5rem', margin: 0, fontWeight: 900, letterSpacing: '-0.5px' }}>
              🎯 Player Career Hub
            </h1>
            <span className="badge" style={{ background: 'linear-gradient(135deg, rgba(168, 85, 247, 0.3), rgba(126, 34, 206, 0.4))', color: '#e9d5ff', border: '1px solid rgba(192, 132, 252, 0.5)', fontWeight: 800, padding: '6px 14px', borderRadius: '999px', fontSize: '0.8rem' }}>
              2027 Pro Circuit
            </span>
          </div>
          <p style={{ color: 'var(--text-muted)', marginTop: '6px', fontSize: '0.92rem' }}>
            Log DartCounter Bot matches & practice session results to build your career legacy.
          </p>
        </div>

        {isAdmin && (
          <div className="badge" style={{ background: 'linear-gradient(135deg, rgba(234, 179, 8, 0.2), rgba(161, 98, 7, 0.3))', color: '#fde047', border: '1px solid rgba(234, 179, 8, 0.5)', fontWeight: 800, padding: '8px 18px', borderRadius: '14px', fontSize: '0.85rem' }}>
            🛡️ Admin Career Access Active
          </div>
        )}
      </div>

      {/* HERO PRO PASS CARD */}
      <div className="card animate-fade-in-up" style={{
        background: 'linear-gradient(135deg, rgba(24, 15, 45, 0.95), rgba(15, 23, 42, 0.98), rgba(46, 16, 101, 0.9))',
        border: '1px solid rgba(192, 132, 252, 0.45)',
        borderRadius: '24px',
        padding: '28px',
        marginBottom: '28px',
        boxShadow: '0 20px 50px rgba(0, 0, 0, 0.6), 0 0 45px rgba(147, 51, 234, 0.25), inset 0 0 30px rgba(147, 51, 234, 0.1)',
        position: 'relative',
        overflow: 'hidden'
      }}>
        <div style={{ position: 'absolute', right: '-20px', top: '-20px', fontSize: '10rem', opacity: 0.04, pointerEvents: 'none', userSelect: 'none' }}>🎯</div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '20px', position: 'relative', zIndex: 2 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
            <div style={{ position: 'relative' }}>
              <div style={{
                width: '76px',
                height: '76px',
                borderRadius: '50%',
                background: 'linear-gradient(135deg, #a855f7 0%, #3b82f6 100%)',
                color: '#fff',
                fontWeight: 900,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '2.1rem',
                border: '3px solid #fde047',
                boxShadow: '0 0 25px rgba(251, 191, 36, 0.5), inset 0 0 10px rgba(255,255,255,0.4)'
              }}>
                {levelInfo.level}
              </div>
              <span style={{ position: 'absolute', bottom: '-4px', right: '-4px', background: '#fbbf24', color: '#000', fontSize: '0.65rem', fontWeight: 900, padding: '2px 6px', borderRadius: '6px', textTransform: 'uppercase' }}>
                PRO
              </span>
            </div>

            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <h2 style={{ color: '#fff', fontSize: '1.6rem', fontWeight: 900, margin: 0 }}>
                  {user?.username || 'Player'}
                </h2>
                <span className="badge" style={{ background: 'rgba(192, 132, 252, 0.2)', color: '#d8b4fe', border: '1px solid rgba(192, 132, 252, 0.4)', fontWeight: 800, padding: '4px 12px', borderRadius: '8px' }}>
                  "{careerState.persona.nickname}"
                </span>
              </div>
              <div style={{ fontSize: '0.88rem', color: '#cbd5e1', marginTop: '4px' }}>
                Career Level <strong>{levelInfo.level}</strong> • Favorite Double: <strong style={{ color: '#fbbf24' }}>{careerState.persona.favoriteDouble}</strong>
              </div>
            </div>
          </div>

          <div style={{ textAlign: 'right', minWidth: '220px', background: 'rgba(0,0,0,0.3)', padding: '14px 20px', borderRadius: '16px', border: '1px solid rgba(255,255,255,0.08)' }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '1px' }}>TOTAL CAREER XP</div>
            <div style={{ fontSize: '1.6rem', fontWeight: 900, color: '#38bdf8', letterSpacing: '0.5px' }}>
              {careerState.persona.xp || 0} <span style={{ fontSize: '0.8rem', color: '#c084fc', fontWeight: 800 }}>XP</span>
            </div>
          </div>
        </div>

        {/* Progress Bar */}
        <div style={{ marginTop: '22px', position: 'relative', zIndex: 2 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', color: '#cbd5e1', fontWeight: 700, marginBottom: '8px' }}>
            <span>Level {levelInfo.level} Progress</span>
            <span style={{ color: '#c084fc', fontWeight: 800 }}>{levelInfo.currentLevelXP} / {levelInfo.xpNeededForNextLevel} XP ({levelInfo.progressPct}%)</span>
          </div>
          <div style={{ height: '12px', background: 'rgba(0,0,0,0.5)', borderRadius: '999px', overflow: 'hidden', border: '1px solid rgba(255,255,255,0.15)' }}>
            <div style={{ width: `${levelInfo.progressPct}%`, height: '100%', background: 'linear-gradient(90deg, #38bdf8 0%, #c084fc 50%, #f43f5e 100%)', boxShadow: '0 0 15px rgba(192, 132, 252, 0.6)', transition: 'width 0.4s ease' }} />
          </div>
        </div>
      </div>

      {/* TABS BAR */}
      <div className="division-tabs" style={{ marginBottom: '28px', display: 'flex', gap: '10px', overflowX: 'auto', paddingBottom: '6px' }}>
        <button
          className={`division-tab ${activeTab === 'overview' ? 'active' : ''}`}
          onClick={() => setActiveTab('overview')}
          style={{ padding: '10px 22px', fontWeight: 800, borderRadius: '999px' }}
        >
          🏠 Career Overview
        </button>
        <button
          className={`division-tab ${activeTab === 'bot_matches' ? 'active' : ''}`}
          onClick={() => setActiveTab('bot_matches')}
          style={{ padding: '10px 22px', fontWeight: 800, borderRadius: '999px' }}
        >
          🤖 Log DartBot Match
        </button>
        <button
          className={`division-tab ${activeTab === 'training' ? 'active' : ''}`}
          onClick={() => setActiveTab('training')}
          style={{ padding: '10px 22px', fontWeight: 800, borderRadius: '999px' }}
        >
          🎯 Training Center ({DRILLS_INFO.length})
        </button>
        <button
          className={`division-tab ${activeTab === 'records' ? 'active' : ''}`}
          onClick={() => setActiveTab('records')}
          style={{ padding: '10px 22px', fontWeight: 800, borderRadius: '999px' }}
        >
          🏆 All 9 Drill High Scores
        </button>
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'overview' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
          {/* Top KPI Cards Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '18px' }}>
            <div className="card glass animate-fade-in-up" style={{ padding: '22px', borderRadius: '18px', border: '1px solid rgba(139, 92, 246, 0.35)', background: 'linear-gradient(135deg, rgba(139, 92, 246, 0.15), rgba(76, 29, 149, 0.25))' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.5px' }}>DartBot Record</span>
                <span style={{ fontSize: '1.2rem' }}>🤖</span>
              </div>
              <div style={{ fontSize: '2rem', fontWeight: 900, color: '#fff', lineHeight: 1.1 }}>
                {careerState.botStats.wins}W - {careerState.botStats.losses}L
              </div>
              <div style={{ fontSize: '0.8rem', color: '#10b981', fontWeight: 800, marginTop: '6px' }}>
                {careerState.botStats.played > 0 ? Math.round((careerState.botStats.wins / careerState.botStats.played) * 100) : 0}% Win Rate
              </div>
            </div>

            <div className="card glass animate-fade-in-up" style={{ padding: '22px', borderRadius: '18px', border: '1px solid rgba(139, 92, 246, 0.35)', background: 'linear-gradient(135deg, rgba(139, 92, 246, 0.15), rgba(76, 29, 149, 0.25))' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.5px' }}>Highest Bot Defeated</span>
                <span style={{ fontSize: '1.2rem' }}>👑</span>
              </div>
              <div style={{ fontSize: '2rem', fontWeight: 900, color: '#fbbf24', lineHeight: 1.1 }}>
                {careerState.botStats.highestBotDefeated > 0 ? `Level ${careerState.botStats.highestBotDefeated}` : 'None Yet'}
              </div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '6px' }}>
                {careerState.botStats.highestBotDefeated > 0 ? getBotLevelInfo(careerState.botStats.highestBotDefeated).name : 'Log matches to progress'}
              </div>
            </div>

            <div className="card glass animate-fade-in-up" style={{ padding: '22px', borderRadius: '18px', border: '1px solid rgba(139, 92, 246, 0.35)', background: 'linear-gradient(135deg, rgba(139, 92, 246, 0.15), rgba(76, 29, 149, 0.25))' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.5px' }}>121 Checkout Best</span>
                <span style={{ fontSize: '1.2rem' }}>🎯</span>
              </div>
              <div style={{ fontSize: '2rem', fontWeight: 900, color: '#38bdf8', lineHeight: 1.1 }}>
                Target {careerState.drillStats.checkout121Best || 121}
              </div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '6px' }}>9 Darts Checkout Drill</div>
            </div>

            <div className="card glass animate-fade-in-up" style={{ padding: '22px', borderRadius: '18px', border: '1px solid rgba(139, 92, 246, 0.35)', background: 'linear-gradient(135deg, rgba(139, 92, 246, 0.15), rgba(76, 29, 149, 0.25))' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.5px' }}>Bob's 27 High Score</span>
                <span style={{ fontSize: '1.2rem' }}>🔥</span>
              </div>
              <div style={{ fontSize: '2rem', fontWeight: 900, color: '#e879f9', lineHeight: 1.1 }}>
                {careerState.drillStats.bobs27Best || 27} <span style={{ fontSize: '1rem', color: 'var(--text-muted)' }}>PTS</span>
              </div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '6px' }}>Doubles Practice</div>
            </div>
          </div>

          {/* Persona Settings Form Card */}
          <div className="card glass animate-fade-in-up" style={{ padding: '28px', borderRadius: '22px', border: '1px solid rgba(192, 132, 252, 0.35)', background: 'linear-gradient(135deg, rgba(24, 15, 45, 0.8), rgba(15, 23, 42, 0.85))' }}>
            <h3 style={{ margin: '0 0 16px', color: 'var(--accent-cyan)', fontSize: '1.25rem', fontWeight: 900 }}>⚙️ Customise Career Persona</h3>
            <form onSubmit={handleSavePersona} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '18px', alignItems: 'end' }}>
              <div className="form-group" style={{ margin: 0 }}>
                <label style={{ fontSize: '0.8rem', fontWeight: 800, marginBottom: '6px', display: 'block', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                  Player Nickname
                </label>
                <input
                  type="text"
                  className="glass"
                  value={personaForm.nickname}
                  onChange={e => setPersonaForm({ ...personaForm, nickname: e.target.value })}
                  placeholder="e.g. The Wizard"
                  style={{ width: '100%', padding: '12px 14px', borderRadius: '12px', fontSize: '1rem', fontWeight: 700 }}
                />
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label style={{ fontSize: '0.8rem', fontWeight: 800, marginBottom: '6px', display: 'block', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                  Favorite Checkout Double (All Board Segment Options)
                </label>
                <select
                  className="glass"
                  value={personaForm.favoriteDouble}
                  onChange={e => setPersonaForm({ ...personaForm, favoriteDouble: e.target.value })}
                  style={{ width: '100%', padding: '12px 14px', borderRadius: '12px', fontSize: '1rem', fontWeight: 700 }}
                >
                  {['D20', 'D19', 'D18', 'D17', 'D16', 'D15', 'D14', 'D13', 'D12', 'D11', 'D10', 'D9', 'D8', 'D7', 'D6', 'D5', 'D4', 'D3', 'D2', 'D1', 'Bull'].map(d => (
                    <option key={d} value={d} style={{ background: '#0f172a', color: '#fff' }}>{d}</option>
                  ))}
                </select>
              </div>

              <button
                type="submit"
                className="btn"
                style={{
                  fontWeight: 900,
                  height: '46px',
                  borderRadius: '12px',
                  background: 'linear-gradient(135deg, #a855f7 0%, #6d28d9 100%)',
                  color: '#fff',
                  border: '1px solid rgba(192, 132, 252, 0.4)',
                  boxShadow: '0 8px 25px rgba(168, 85, 247, 0.3)',
                  cursor: 'pointer'
                }}
              >
                Save Persona Details
              </button>
            </form>
          </div>
        </div>
      )}

      {/* TAB 2: LOG DARTBOT MATCH */}
      {activeTab === 'bot_matches' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '24px' }}>
          {/* Form Card */}
          <div className="card glass animate-fade-in-up" style={{ padding: '28px', borderRadius: '22px', border: '1px solid rgba(192, 132, 252, 0.35)', background: 'linear-gradient(135deg, rgba(24, 15, 45, 0.8), rgba(15, 23, 42, 0.85))' }}>
            <h3 style={{ margin: '0 0 8px', color: 'var(--accent-cyan)', fontSize: '1.25rem', fontWeight: 900 }}>
              📝 Log DartCounter Bot Match
            </h3>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem', marginBottom: '22px', lineHeight: '1.5' }}>
              Submit results from matches played against DartCounter DartBots. Matches are <strong>automatically approved</strong> upon submission.
            </p>

            <form onSubmit={handleLogBotMatch} style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
              <div className="form-group" style={{ margin: 0 }}>
                <label style={{ fontSize: '0.8rem', fontWeight: 800, marginBottom: '6px', display: 'block', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                  DartCounter Bot Level (1 to 20)
                </label>
                <select
                  className="glass"
                  value={botForm.botLevel}
                  onChange={e => setBotForm({ ...botForm, botLevel: Number(e.target.value) })}
                  style={{ width: '100%', padding: '12px 14px', fontWeight: 800, borderRadius: '12px' }}
                >
                  {DART_BOT_LEVELS.map(b => (
                    <option key={b.level} value={b.level} style={{ background: '#0f172a', color: '#fff' }}>
                      {b.name} — ({b.category})
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label style={{ fontSize: '0.8rem', fontWeight: 800, marginBottom: '6px', display: 'block', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Match Result</label>
                <div style={{ display: 'flex', gap: '12px' }}>
                  <button
                    type="button"
                    className={`btn ${botForm.won ? 'btn-success' : 'btn-secondary'}`}
                    onClick={() => setBotForm({ ...botForm, won: true })}
                    style={{ flex: 1, fontWeight: 900, padding: '12px', borderRadius: '10px' }}
                  >
                    🏆 Won Match
                  </button>
                  <button
                    type="button"
                    className={`btn ${!botForm.won ? 'btn-danger' : 'btn-secondary'}`}
                    onClick={() => setBotForm({ ...botForm, won: false })}
                    style={{ flex: 1, fontWeight: 900, padding: '12px', borderRadius: '10px' }}
                  >
                    ❌ Lost Match
                  </button>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                <div className="form-group" style={{ margin: 0 }}>
                  <label style={{ fontSize: '0.8rem', fontWeight: 800, marginBottom: '6px', display: 'block', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Your Legs Won</label>
                  <input
                    type="number"
                    className="glass"
                    value={botForm.myScore}
                    onChange={e => setBotForm({ ...botForm, myScore: e.target.value })}
                    style={{ width: '100%', padding: '12px 14px', borderRadius: '12px', fontWeight: 800 }}
                    min="0"
                    required
                  />
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label style={{ fontSize: '0.8rem', fontWeight: 800, marginBottom: '6px', display: 'block', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Bot Legs Won</label>
                  <input
                    type="number"
                    className="glass"
                    value={botForm.botScore}
                    onChange={e => setBotForm({ ...botForm, botScore: e.target.value })}
                    style={{ width: '100%', padding: '12px 14px', borderRadius: '12px', fontWeight: 800 }}
                    min="0"
                    required
                  />
                </div>
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label style={{ fontSize: '0.8rem', fontWeight: 800, marginBottom: '6px', display: 'block', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Your 3-Dart Average</label>
                <input
                  type="number"
                  step="0.01"
                  className="glass"
                  placeholder="e.g. 62.45"
                  value={botForm.myAvg}
                  onChange={e => setBotForm({ ...botForm, myAvg: e.target.value })}
                  style={{ width: '100%', padding: '12px 14px', borderRadius: '12px', fontWeight: 800 }}
                  required
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                <div className="form-group" style={{ margin: 0 }}>
                  <label style={{ fontSize: '0.8rem', fontWeight: 800, marginBottom: '6px', display: 'block', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Your 180s</label>
                  <input
                    type="number"
                    className="glass"
                    value={botForm.my180s}
                    onChange={e => setBotForm({ ...botForm, my180s: e.target.value })}
                    style={{ width: '100%', padding: '12px 14px', borderRadius: '12px', fontWeight: 800 }}
                    min="0"
                  />
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label style={{ fontSize: '0.8rem', fontWeight: 800, marginBottom: '6px', display: 'block', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Highest Checkout</label>
                  <input
                    type="number"
                    className="glass"
                    placeholder="e.g. 120"
                    value={botForm.myHighestCheckout}
                    onChange={e => setBotForm({ ...botForm, myHighestCheckout: e.target.value })}
                    style={{ width: '100%', padding: '12px 14px', borderRadius: '12px', fontWeight: 800 }}
                  />
                </div>
              </div>

              <button
                type="submit"
                className="btn"
                style={{
                  padding: '14px',
                  fontWeight: 900,
                  fontSize: '1rem',
                  borderRadius: '12px',
                  background: 'linear-gradient(135deg, #a855f7 0%, #6d28d9 100%)',
                  color: '#fff',
                  border: '1px solid rgba(192, 132, 252, 0.4)',
                  boxShadow: '0 8px 25px rgba(168, 85, 247, 0.3)',
                  cursor: 'pointer',
                  marginTop: '6px'
                }}
              >
                Submit & Approve Bot Match
              </button>
            </form>
          </div>

          {/* History Card */}
          <div className="card glass animate-fade-in-up" style={{ padding: '28px', borderRadius: '22px', border: '1px solid rgba(255,255,255,0.08)' }}>
            <h3 style={{ margin: '0 0 18px', color: '#fff', fontSize: '1.25rem', fontWeight: 900 }}>
              📜 Logged Bot Match History ({careerState.botStats.history.length})
            </h3>

            {careerState.botStats.history.length === 0 ? (
              <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>
                No DartBot matches logged yet. Play on DartCounter and log your results here to earn XP!
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', maxHeight: '520px', overflowY: 'auto' }}>
                {careerState.botStats.history.map(m => {
                  const botInfo = getBotLevelInfo(m.botLevel)
                  return (
                    <div key={m.id} className="glass" style={{ padding: '14px 18px', borderRadius: '14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderLeft: m.won ? '4px solid #10b981' : '4px solid #ef4444', background: 'rgba(255,255,255,0.02)' }}>
                      <div>
                        <div style={{ fontWeight: 900, color: '#fff', fontSize: '1rem' }}>
                          <span style={{ color: m.won ? '#10b981' : '#ef4444' }}>{m.won ? 'WON' : 'LOST'}</span> {m.myScore}–{m.botScore} vs Level {m.botLevel}
                        </div>
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                          {botInfo.name} • Avg: <strong style={{ color: '#38bdf8' }}>{m.myAvg}</strong> {m.my180s > 0 ? `• 180s: ${m.my180s}` : ''} {m.myHighestCheckout > 0 ? `• HC: ${m.myHighestCheckout}` : ''}
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span className="badge" style={{ background: 'rgba(52, 211, 153, 0.15)', color: '#34d399', fontSize: '0.7rem', fontWeight: 800, padding: '4px 10px', borderRadius: '999px' }}>
                          Auto-Approved
                        </span>
                        {isAdmin && (
                          <button
                            className="btn btn-danger btn-sm"
                            style={{ padding: '4px 10px', fontSize: '0.72rem', borderRadius: '8px' }}
                            onClick={() => handleUnverifyMatch(m.id)}
                            title="Admin: Unverify / Delete entry"
                          >
                            Unverify
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: TRAINING CENTER */}
      {activeTab === 'training' && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', flexWrap: 'wrap', gap: '12px' }}>
            <h2 style={{ color: '#fff', fontSize: '1.4rem', fontWeight: 900, margin: 0 }}>
              🎯 DartCounter Training Drills ({DRILLS_INFO.length})
            </h2>
            <button
              className="btn"
              onClick={() => setActiveDrillModalId(DRILLS_INFO[0].id)}
              style={{ padding: '10px 20px', fontWeight: 900, borderRadius: '12px', background: 'linear-gradient(135deg, #a855f7 0%, #6d28d9 100%)', color: '#fff', border: '1px solid rgba(192, 132, 252, 0.4)', boxShadow: '0 8px 25px rgba(168, 85, 247, 0.3)' }}
            >
              + Log Drill Result 🎯
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '20px' }}>
            {DRILLS_INFO.map(drill => (
              <div key={drill.id} className="card glass animate-fade-in-up" style={{ padding: '24px', borderRadius: '20px', border: '1px solid rgba(192, 132, 252, 0.35)', background: 'linear-gradient(145deg, rgba(24, 15, 45, 0.8), rgba(15, 23, 42, 0.85))', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', boxShadow: '0 12px 35px rgba(0,0,0,0.5)' }}>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
                    <div style={{ width: '48px', height: '48px', borderRadius: '14px', background: 'rgba(139, 92, 246, 0.2)', border: '1px solid rgba(139, 92, 246, 0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.6rem' }}>
                      {drill.icon}
                    </div>
                    <span className="badge" style={{ background: 'rgba(192, 132, 252, 0.2)', color: '#d8b4fe', fontWeight: 800, padding: '4px 12px', borderRadius: '999px', fontSize: '0.75rem' }}>
                      {drill.category}
                    </span>
                  </div>

                  <h3 style={{ color: '#fff', fontSize: '1.2rem', fontWeight: 900, margin: '0 0 8px' }}>
                    {drill.name}
                  </h3>
                  <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', lineHeight: '1.6', margin: '0 0 20px' }}>
                    {drill.description}
                  </p>
                </div>

                <button
                  className="btn btn-block"
                  onClick={() => setActiveDrillModalId(drill.id)}
                  style={{
                    fontWeight: 900,
                    padding: '12px',
                    borderRadius: '12px',
                    background: 'linear-gradient(135deg, #a855f7 0%, #6d28d9 100%)',
                    color: '#fff',
                    border: '1px solid rgba(192, 132, 252, 0.4)',
                    boxShadow: '0 8px 20px rgba(168, 85, 247, 0.25)',
                    cursor: 'pointer'
                  }}
                >
                  Log Drill Result 🎯
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: HIGH SCORES & PERSONAL BESTS */}
      {activeTab === 'records' && (
        <div className="card glass animate-fade-in-up" style={{ padding: '28px', borderRadius: '24px', border: '1px solid rgba(255,255,255,0.08)', background: 'linear-gradient(145deg, rgba(24, 15, 45, 0.8), rgba(15, 23, 42, 0.85))' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', flexWrap: 'wrap', gap: '12px' }}>
            <h3 style={{ margin: 0, color: 'var(--accent-cyan)', fontSize: '1.3rem', fontWeight: 900 }}>
              🏆 Personal Bests for All 9 Training Drills
            </h3>
            <button
              className="btn btn-secondary btn-sm"
              onClick={() => setActiveDrillModalId(DRILLS_INFO[0].id)}
              style={{ fontWeight: 800, padding: '8px 16px', borderRadius: '10px' }}
            >
              + Log New Result
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '16px', marginBottom: '28px' }}>
            <div className="glass" style={{ padding: '18px', borderRadius: '16px', border: '1px solid rgba(56, 189, 248, 0.3)' }}>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.5px' }}>121 CHECKOUT BEST</div>
              <div style={{ fontSize: '1.6rem', fontWeight: 900, color: '#38bdf8', marginTop: '4px' }}>Target {careerState.drillStats.checkout121Best || 121}</div>
            </div>
            <div className="glass" style={{ padding: '18px', borderRadius: '16px', border: '1px solid rgba(232, 121, 249, 0.3)' }}>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.5px' }}>BOB'S 27 HIGH SCORE</div>
              <div style={{ fontSize: '1.6rem', fontWeight: 900, color: '#e879f9', marginTop: '4px' }}>{careerState.drillStats.bobs27Best || 27} PTS</div>
            </div>
            <div className="glass" style={{ padding: '18px', borderRadius: '16px', border: '1px solid rgba(251, 191, 36, 0.3)' }}>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.5px' }}>HALVE IT BEST SCORE</div>
              <div style={{ fontSize: '1.6rem', fontWeight: 900, color: '#fbbf24', marginTop: '4px' }}>{careerState.drillStats.halveItBest || 0} PTS</div>
            </div>
            <div className="glass" style={{ padding: '18px', borderRadius: '16px', border: '1px solid rgba(16, 185, 129, 0.3)' }}>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.5px' }}>SCORE TRAINING BEST AVG</div>
              <div style={{ fontSize: '1.6rem', fontWeight: 900, color: '#10b981', marginTop: '4px' }}>{careerState.drillStats.scoreTrainingBestAvg || 0}</div>
            </div>
            <div className="glass" style={{ padding: '18px', borderRadius: '16px', border: '1px solid rgba(167, 139, 250, 0.3)' }}>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.5px' }}>SINGLES ACCURACY BEST</div>
              <div style={{ fontSize: '1.6rem', fontWeight: 900, color: '#a78bfa', marginTop: '4px' }}>{careerState.drillStats.singlesTrainingBestPct || 0}%</div>
            </div>
            <div className="glass" style={{ padding: '18px', borderRadius: '16px', border: '1px solid rgba(56, 189, 248, 0.3)' }}>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.5px' }}>AROUND CLOCK FEWEST DARTS</div>
              <div style={{ fontSize: '1.6rem', fontWeight: 900, color: '#38bdf8', marginTop: '4px' }}>
                {careerState.drillStats.aroundClockBestDarts < 999 ? `${careerState.drillStats.aroundClockBestDarts} Darts` : 'None'}
              </div>
            </div>
            <div className="glass" style={{ padding: '18px', borderRadius: '16px', border: '1px solid rgba(244, 63, 94, 0.3)' }}>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.5px' }}>DOUBLES ACCURACY BEST</div>
              <div style={{ fontSize: '1.6rem', fontWeight: 900, color: '#f43f5e', marginTop: '4px' }}>{careerState.drillStats.doublesTrainingBestPct || 0}%</div>
            </div>
            <div className="glass" style={{ padding: '18px', borderRadius: '16px', border: '1px solid rgba(52, 211, 153, 0.3)' }}>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.5px' }}>RANDOM CHECKOUTS MOST</div>
              <div style={{ fontSize: '1.6rem', fontWeight: 900, color: '#34d399', marginTop: '4px' }}>{careerState.drillStats.randomCheckoutBestCount || 0} Hit</div>
            </div>
            <div className="glass" style={{ padding: '18px', borderRadius: '16px', border: '1px solid rgba(251, 191, 36, 0.3)' }}>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.5px' }}>SHANGHAI BEST SCORE</div>
              <div style={{ fontSize: '1.6rem', fontWeight: 900, color: '#fbbf24', marginTop: '4px' }}>{careerState.drillStats.shanghaiBestScore || 0} PTS</div>
            </div>
          </div>

          <h4 style={{ color: '#fff', fontSize: '1.05rem', fontWeight: 900, marginBottom: '14px' }}>Recent Drill Practice Sessions ({careerState.drillStats.history.length})</h4>
          {careerState.drillStats.history.length === 0 ? (
            <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>No drill sessions logged yet.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: '420px', overflowY: 'auto' }}>
              {careerState.drillStats.history.map(h => (
                <div key={h.id} className="glass" style={{ padding: '12px 16px', borderRadius: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.88rem', background: 'rgba(255,255,255,0.02)' }}>
                  <div>
                    <span><strong style={{ color: '#fff' }}>{h.drillName}</strong> — Score: <strong style={{ color: 'var(--accent-cyan)' }}>{h.score}</strong></span>
                    {h.isNewBest && <span style={{ color: '#fbbf24', fontWeight: 800, fontSize: '0.75rem', marginLeft: '10px' }}>⭐ Personal Best</span>}
                  </div>
                  {isAdmin && (
                    <button
                      className="btn btn-danger btn-sm"
                      style={{ padding: '4px 10px', fontSize: '0.72rem', borderRadius: '8px' }}
                      onClick={() => handleUnverifyDrill(h.id)}
                      title="Admin: Unverify / Delete drill entry"
                    >
                      Unverify
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* LOG DRILL MODAL */}
      {activeDrillModalId && (
        <LogDrillModal
          initialDrillId={activeDrillModalId}
          user={user}
          onClose={() => { setActiveDrillModalId(null); refreshState(); }}
          onComplete={() => refreshState()}
        />
      )}
    </div>
  )
}
