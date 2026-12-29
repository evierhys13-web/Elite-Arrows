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

  // Reload state on tab switch or updates
  const refreshState = () => {
    setCareerState(loadPlayerCareer(user))
  }

  useEffect(() => {
    refreshState()
  }, [user])

  const levelInfo = useMemo(() => {
    return calculateLevelFromXP(careerState.persona.xp || 0)
  }, [careerState.persona.xp])

  // Form State for Logging DartBot Match from DartCounter
  const [botForm, setBotForm] = useState({
    botLevel: 10,
    won: true,
    myScore: 4,
    botScore: 2,
    myAvg: '',
    my180s: 0,
    myHighestCheckout: ''
  })

  // Form State for Persona Customization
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
    <div className="page animate-fade-in" style={{ maxWidth: '1200px', margin: '0 auto', padding: '20px 16px' }}>
      <Breadcrumbs items={[{ label: 'Home', path: '/home' }, { label: 'Player Career Hub' }]} />

      {/* Header */}
      <div className="page-header" style={{ marginBottom: '24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <h1 className="page-title text-gradient" style={{ fontSize: '2.4rem', margin: 0, fontWeight: 900 }}>
              🎯 Player Career Hub
            </h1>
            <span className="badge" style={{ background: 'rgba(139, 92, 246, 0.25)', color: '#d8b4fe', border: '1px solid rgba(139, 92, 246, 0.4)', fontWeight: 800 }}>
              2027 Sandbox
            </span>
          </div>
          <p style={{ color: 'var(--text-muted)', marginTop: '4px' }}>
            Train with DartCounter drills & log matches against 20 DartBot levels anytime.
          </p>
        </div>

        {isAdmin && (
          <div className="badge" style={{ background: 'rgba(234, 179, 8, 0.2)', color: '#fde047', border: '1px solid rgba(234, 179, 8, 0.4)', fontWeight: 800, padding: '8px 16px', borderRadius: '12px' }}>
            🛡️ Admin Testing Access Active
          </div>
        )}
      </div>

      {/* LEVEL & XP PROGRESS CARD */}
      <div className="card animate-fade-in-up" style={{
        background: 'linear-gradient(135deg, rgba(139, 92, 246, 0.22), rgba(76, 29, 149, 0.35))',
        border: '1px solid rgba(139, 92, 246, 0.5)',
        borderRadius: '20px',
        padding: '24px',
        marginBottom: '24px',
        boxShadow: '0 10px 30px rgba(139, 92, 246, 0.2)'
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
            <div style={{ width: '64px', height: '64px', borderRadius: '50%', background: 'var(--accent-cyan)', color: '#0f172a', fontWeight: 900, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.8rem', border: '3px solid #fff', boxShadow: '0 0 20px rgba(0, 212, 255, 0.5)' }}>
              {levelInfo.level}
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <h2 style={{ color: '#fff', fontSize: '1.4rem', fontWeight: 900, margin: 0 }}>
                  {user?.username || 'Player'}
                </h2>
                <span style={{ fontSize: '0.9rem', color: '#d8b4fe', fontWeight: 700 }}>
                  "{careerState.persona.nickname}"
                </span>
              </div>
              <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                Career Level {levelInfo.level} • Favorite Double: <strong>{careerState.persona.favoriteDouble}</strong>
              </div>
            </div>
          </div>

          <div style={{ textAlign: 'right', minWidth: '200px' }}>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 800 }}>XP PROGRESSION</div>
            <div style={{ fontSize: '1.3rem', fontWeight: 900, color: '#38bdf8' }}>
              {careerState.persona.xp || 0} <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>TOTAL XP</span>
            </div>
          </div>
        </div>

        {/* Progress Bar */}
        <div style={{ marginTop: '18px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 700, marginBottom: '6px' }}>
            <span>Level {levelInfo.level}</span>
            <span>{levelInfo.currentLevelXP} / {levelInfo.xpNeededForNextLevel} XP to Level {levelInfo.level + 1}</span>
          </div>
          <div style={{ height: '10px', background: 'rgba(0,0,0,0.4)', borderRadius: '999px', overflow: 'hidden', border: '1px solid rgba(255,255,255,0.1)' }}>
            <div style={{ width: `${levelInfo.progressPct}%`, height: '100%', background: 'linear-gradient(90deg, #38bdf8, #a855f7, #ec4899)', transition: 'width 0.4s ease' }} />
          </div>
        </div>
      </div>

      {/* TABS */}
      <div className="division-tabs" style={{ marginBottom: '24px' }}>
        <button className={`division-tab ${activeTab === 'overview' ? 'active' : ''}`} onClick={() => setActiveTab('overview')}>
          🏠 Career Overview
        </button>
        <button className={`division-tab ${activeTab === 'bot_matches' ? 'active' : ''}`} onClick={() => setActiveTab('bot_matches')}>
          🤖 Log DartBot Match
        </button>
        <button className={`division-tab ${activeTab === 'training' ? 'active' : ''}`} onClick={() => setActiveTab('training')}>
          🎯 Training Center ({DRILLS_INFO.length})
        </button>
        <button className={`division-tab ${activeTab === 'records' ? 'active' : ''}`} onClick={() => setActiveTab('records')}>
          📊 Drill High Scores
        </button>
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'overview' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
          {/* KPI Stats Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px' }}>
            <div className="card glass" style={{ padding: '20px', borderRadius: '16px', border: '1px solid rgba(255,255,255,0.08)' }}>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 700 }}>DartBot Record</div>
              <div style={{ fontSize: '1.8rem', fontWeight: 900, color: '#fff', margin: '4px 0' }}>
                {careerState.botStats.wins}W - {careerState.botStats.losses}L
              </div>
              <div style={{ fontSize: '0.75rem', color: '#10b981', fontWeight: 800 }}>
                {careerState.botStats.played > 0 ? Math.round((careerState.botStats.wins / careerState.botStats.played) * 100) : 0}% Win Rate
              </div>
            </div>

            <div className="card glass" style={{ padding: '20px', borderRadius: '16px', border: '1px solid rgba(255,255,255,0.08)' }}>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 700 }}>Highest Bot Defeated</div>
              <div style={{ fontSize: '1.8rem', fontWeight: 900, color: '#fbbf24', margin: '4px 0' }}>
                {careerState.botStats.highestBotDefeated > 0 ? `Level ${careerState.botStats.highestBotDefeated}` : 'None Yet'}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                {careerState.botStats.highestBotDefeated > 0 ? getBotLevelInfo(careerState.botStats.highestBotDefeated).name : 'Log matches to progress'}
              </div>
            </div>

            <div className="card glass" style={{ padding: '20px', borderRadius: '16px', border: '1px solid rgba(255,255,255,0.08)' }}>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 700 }}>121 Checkout Best</div>
              <div style={{ fontSize: '1.8rem', fontWeight: 900, color: '#38bdf8', margin: '4px 0' }}>
                Target {careerState.drillStats.checkout121Best || 121}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>9 Darts Checkout Drill</div>
            </div>

            <div className="card glass" style={{ padding: '20px', borderRadius: '16px', border: '1px solid rgba(255,255,255,0.08)' }}>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 700 }}>Bob's 27 High Score</div>
              <div style={{ fontSize: '1.8rem', fontWeight: 900, color: '#e879f9', margin: '4px 0' }}>
                {careerState.drillStats.bobs27Best || 27} PTS
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Doubles Practice</div>
            </div>
          </div>

          {/* Persona Settings */}
          <div className="card glass" style={{ padding: '24px', borderRadius: '20px', border: '1px solid rgba(139, 92, 246, 0.3)' }}>
            <h3 style={{ margin: '0 0 16px', color: 'var(--accent-cyan)', fontSize: '1.15rem' }}>⚙️ Customise Career Persona</h3>
            <form onSubmit={handleSavePersona} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px', alignItems: 'end' }}>
              <div className="form-group" style={{ margin: 0 }}>
                <label style={{ fontSize: '0.8rem', fontWeight: 700, marginBottom: '6px', display: 'block' }}>Player Nickname</label>
                <input
                  type="text"
                  className="glass"
                  value={personaForm.nickname}
                  onChange={e => setPersonaForm({ ...personaForm, nickname: e.target.value })}
                  placeholder="e.g. The Wizard"
                  style={{ width: '100%', padding: '12px' }}
                />
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label style={{ fontSize: '0.8rem', fontWeight: 700, marginBottom: '6px', display: 'block' }}>Favorite Checkout Double</label>
                <select
                  className="glass"
                  value={personaForm.favoriteDouble}
                  onChange={e => setPersonaForm({ ...personaForm, favoriteDouble: e.target.value })}
                  style={{ width: '100%', padding: '12px' }}
                >
                  {['D20', 'D19', 'D18', 'D17', 'D16', 'D15', 'D14', 'D13', 'D12', 'D11', 'D10', 'D9', 'D8', 'D7', 'D6', 'D5', 'D4', 'D3', 'D2', 'D1', 'Bull'].map(d => (
                    <option key={d} value={d} style={{ background: '#111827', color: '#fff' }}>{d}</option>
                  ))}
                </select>
              </div>

              <button type="submit" className="btn btn-primary" style={{ fontWeight: 800, height: '44px' }}>
                Save Persona Details
              </button>
            </form>
          </div>
        </div>
      )}

      {/* TAB 2: LOG DARTBOT MATCH */}
      {activeTab === 'bot_matches' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '24px' }}>
          {/* Form Card */}
          <div className="card glass" style={{ padding: '24px', borderRadius: '20px', border: '1px solid rgba(139, 92, 246, 0.4)' }}>
            <h3 style={{ margin: '0 0 8px', color: 'var(--accent-cyan)', fontSize: '1.2rem' }}>
              📝 Log DartCounter Bot Match
            </h3>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: '20px' }}>
              Submit results from matches played against DartCounter DartBots. Matches are <strong>automatically approved</strong> upon submission.
            </p>

            <form onSubmit={handleLogBotMatch} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div className="form-group">
                <label style={{ fontSize: '0.8rem', fontWeight: 700, marginBottom: '6px', display: 'block' }}>
                  DartCounter Bot Level (1 to 20)
                </label>
                <select
                  className="glass"
                  value={botForm.botLevel}
                  onChange={e => setBotForm({ ...botForm, botLevel: Number(e.target.value) })}
                  style={{ width: '100%', padding: '12px', fontWeight: 700 }}
                >
                  {DART_BOT_LEVELS.map(b => (
                    <option key={b.level} value={b.level} style={{ background: '#111827', color: '#fff' }}>
                      {b.name} — ({b.category})
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label style={{ fontSize: '0.8rem', fontWeight: 700, marginBottom: '6px', display: 'block' }}>Match Result</label>
                <div style={{ display: 'flex', gap: '10px' }}>
                  <button
                    type="button"
                    className={`btn ${botForm.won ? 'btn-success' : 'btn-secondary'}`}
                    onClick={() => setBotForm({ ...botForm, won: true })}
                    style={{ flex: 1, fontWeight: 800 }}
                  >
                    🏆 Won Match
                  </button>
                  <button
                    type="button"
                    className={`btn ${!botForm.won ? 'btn-danger' : 'btn-secondary'}`}
                    onClick={() => setBotForm({ ...botForm, won: false })}
                    style={{ flex: 1, fontWeight: 800 }}
                  >
                    ❌ Lost Match
                  </button>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div className="form-group" style={{ margin: 0 }}>
                  <label style={{ fontSize: '0.8rem', fontWeight: 700, marginBottom: '6px', display: 'block' }}>Your Legs Won</label>
                  <input
                    type="number"
                    className="glass"
                    value={botForm.myScore}
                    onChange={e => setBotForm({ ...botForm, myScore: e.target.value })}
                    style={{ width: '100%', padding: '12px' }}
                    min="0"
                    required
                  />
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label style={{ fontSize: '0.8rem', fontWeight: 700, marginBottom: '6px', display: 'block' }}>Bot Legs Won</label>
                  <input
                    type="number"
                    className="glass"
                    value={botForm.botScore}
                    onChange={e => setBotForm({ ...botForm, botScore: e.target.value })}
                    style={{ width: '100%', padding: '12px' }}
                    min="0"
                    required
                  />
                </div>
              </div>

              <div className="form-group">
                <label style={{ fontSize: '0.8rem', fontWeight: 700, marginBottom: '6px', display: 'block' }}>Your 3-Dart Average</label>
                <input
                  type="number"
                  step="0.01"
                  className="glass"
                  placeholder="e.g. 62.45"
                  value={botForm.myAvg}
                  onChange={e => setBotForm({ ...botForm, myAvg: e.target.value })}
                  style={{ width: '100%', padding: '12px' }}
                  required
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div className="form-group" style={{ margin: 0 }}>
                  <label style={{ fontSize: '0.8rem', fontWeight: 700, marginBottom: '6px', display: 'block' }}>Your 180s</label>
                  <input
                    type="number"
                    className="glass"
                    value={botForm.my180s}
                    onChange={e => setBotForm({ ...botForm, my180s: e.target.value })}
                    style={{ width: '100%', padding: '12px' }}
                    min="0"
                  />
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label style={{ fontSize: '0.8rem', fontWeight: 700, marginBottom: '6px', display: 'block' }}>Highest Checkout</label>
                  <input
                    type="number"
                    className="glass"
                    placeholder="e.g. 120"
                    value={botForm.myHighestCheckout}
                    onChange={e => setBotForm({ ...botForm, myHighestCheckout: e.target.value })}
                    style={{ width: '100%', padding: '12px' }}
                  />
                </div>
              </div>

              <button type="submit" className="btn btn-primary" style={{ padding: '14px', fontWeight: 900, marginTop: '8px' }}>
                Submit & Approve Bot Match
              </button>
            </form>
          </div>

          {/* History Card */}
          <div className="card glass" style={{ padding: '24px', borderRadius: '20px', border: '1px solid rgba(255,255,255,0.08)' }}>
            <h3 style={{ margin: '0 0 16px', color: '#fff', fontSize: '1.2rem' }}>
              📜 Logged Bot Match History ({careerState.botStats.history.length})
            </h3>

            {careerState.botStats.history.length === 0 ? (
              <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                No DartBot matches logged yet. Play on DartCounter and log your results here to earn XP!
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: '480px', overflowY: 'auto' }}>
                {careerState.botStats.history.map(m => {
                  const botInfo = getBotLevelInfo(m.botLevel)
                  return (
                    <div key={m.id} className="glass" style={{ padding: '12px 16px', borderRadius: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderLeft: m.won ? '4px solid #10b981' : '4px solid #ef4444' }}>
                      <div>
                        <div style={{ fontWeight: 800, color: '#fff', fontSize: '0.95rem' }}>
                          <span style={{ color: m.won ? '#10b981' : '#ef4444' }}>{m.won ? 'WON' : 'LOST'}</span> {m.myScore}–{m.botScore} vs Level {m.botLevel}
                        </div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                          {botInfo.name} • Avg: {m.myAvg} {m.my180s > 0 ? `• 180s: ${m.my180s}` : ''} {m.myHighestCheckout > 0 ? `• HC: ${m.myHighestCheckout}` : ''}
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span className="badge" style={{ background: 'rgba(52, 211, 153, 0.15)', color: '#34d399', fontSize: '0.7rem', fontWeight: 800 }}>
                          Auto-Approved
                        </span>
                        {isAdmin && (
                          <button
                            className="btn btn-danger btn-sm"
                            style={{ padding: '4px 8px', fontSize: '0.7rem' }}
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
          <h2 style={{ color: '#fff', fontSize: '1.3rem', fontWeight: 900, marginBottom: '16px' }}>
            🎯 DartCounter Training Suite
          </h2>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '20px' }}>
            {DRILLS_INFO.map(drill => (
              <div key={drill.id} className="card glass animate-fade-in-up" style={{ padding: '20px', borderRadius: '18px', border: '1px solid rgba(139, 92, 246, 0.3)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                    <span style={{ fontSize: '2rem' }}>{drill.icon}</span>
                    <span className="badge" style={{ background: 'rgba(139, 92, 246, 0.25)', color: '#d8b4fe', fontWeight: 800 }}>
                      {drill.category}
                    </span>
                  </div>

                  <h3 style={{ color: '#fff', fontSize: '1.15rem', fontWeight: 900, margin: '0 0 6px' }}>
                    {drill.name}
                  </h3>
                  <p style={{ color: 'var(--text-muted)', fontSize: '0.82rem', lineHeight: '1.5', margin: '0 0 16px' }}>
                    {drill.description}
                  </p>
                </div>

                <button
                  className="btn btn-primary btn-block"
                  onClick={() => setActiveDrillModalId(drill.id)}
                  style={{ fontWeight: 800, padding: '12px' }}
                >
                  Log Drill Result 🎯
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: HIGH SCORES */}
      {activeTab === 'records' && (
        <div className="card glass" style={{ padding: '24px', borderRadius: '20px', border: '1px solid rgba(255,255,255,0.08)' }}>
          <h3 style={{ margin: '0 0 16px', color: 'var(--accent-cyan)', fontSize: '1.2rem' }}>
            🏆 Personal Bests & All 9 Drill High Scores
          </h3>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px', marginBottom: '24px' }}>
            <div className="glass" style={{ padding: '16px', borderRadius: '14px' }}>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 700 }}>121 CHECKOUT BEST</div>
              <div style={{ fontSize: '1.5rem', fontWeight: 900, color: '#38bdf8' }}>Target {careerState.drillStats.checkout121Best || 121}</div>
            </div>
            <div className="glass" style={{ padding: '16px', borderRadius: '14px' }}>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 700 }}>BOB'S 27 HIGH SCORE</div>
              <div style={{ fontSize: '1.5rem', fontWeight: 900, color: '#e879f9' }}>{careerState.drillStats.bobs27Best || 27} PTS</div>
            </div>
            <div className="glass" style={{ padding: '16px', borderRadius: '14px' }}>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 700 }}>HALVE IT BEST SCORE</div>
              <div style={{ fontSize: '1.5rem', fontWeight: 900, color: '#fbbf24' }}>{careerState.drillStats.halveItBest || 0} PTS</div>
            </div>
            <div className="glass" style={{ padding: '16px', borderRadius: '14px' }}>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 700 }}>SCORE TRAINING BEST AVG</div>
              <div style={{ fontSize: '1.5rem', fontWeight: 900, color: '#10b981' }}>{careerState.drillStats.scoreTrainingBestAvg || 0}</div>
            </div>
            <div className="glass" style={{ padding: '16px', borderRadius: '14px' }}>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 700 }}>SINGLES ACCURACY BEST</div>
              <div style={{ fontSize: '1.5rem', fontWeight: 900, color: '#a78bfa' }}>{careerState.drillStats.singlesTrainingBestPct || 0}%</div>
            </div>
            <div className="glass" style={{ padding: '16px', borderRadius: '14px' }}>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 700 }}>AROUND CLOCK FEWEST DARTS</div>
              <div style={{ fontSize: '1.5rem', fontWeight: 900, color: '#38bdf8' }}>
                {careerState.drillStats.aroundClockBestDarts < 999 ? `${careerState.drillStats.aroundClockBestDarts} Darts` : 'None'}
              </div>
            </div>
            <div className="glass" style={{ padding: '16px', borderRadius: '14px' }}>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 700 }}>DOUBLES ACCURACY BEST</div>
              <div style={{ fontSize: '1.5rem', fontWeight: 900, color: '#f43f5e' }}>{careerState.drillStats.doublesTrainingBestPct || 0}%</div>
            </div>
            <div className="glass" style={{ padding: '16px', borderRadius: '14px' }}>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 700 }}>RANDOM CHECKOUTS MOST</div>
              <div style={{ fontSize: '1.5rem', fontWeight: 900, color: '#34d399' }}>{careerState.drillStats.randomCheckoutBestCount || 0} Hit</div>
            </div>
            <div className="glass" style={{ padding: '16px', borderRadius: '14px' }}>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 700 }}>SHANGHAI BEST SCORE</div>
              <div style={{ fontSize: '1.5rem', fontWeight: 900, color: '#fbbf24' }}>{careerState.drillStats.shanghaiBestScore || 0} PTS</div>
            </div>
          </div>

          <h4 style={{ color: '#fff', fontSize: '1rem', marginBottom: '12px' }}>Recent Drill Practice Sessions</h4>
          {careerState.drillStats.history.length === 0 ? (
            <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>No drill sessions logged yet.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {careerState.drillStats.history.map(h => (
                <div key={h.id} className="glass" style={{ padding: '10px 14px', borderRadius: '10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.85rem' }}>
                  <div>
                    <span><strong>{h.drillName}</strong> — Score: <span style={{ color: 'var(--accent-cyan)', fontWeight: 800 }}>{h.score}</span></span>
                    {h.isNewBest && <span style={{ color: '#fbbf24', fontWeight: 800, fontSize: '0.75rem', marginLeft: '8px' }}>⭐ Personal Best</span>}
                  </div>
                  {isAdmin && (
                    <button
                      className="btn btn-danger btn-sm"
                      style={{ padding: '4px 8px', fontSize: '0.7rem' }}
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
