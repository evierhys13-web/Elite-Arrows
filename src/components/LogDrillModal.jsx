import React, { useState } from 'react'
import { DRILLS_INFO } from '../utils/careerDrills'
import { recordDrillResult } from '../utils/playerCareer'
import { useToast } from '../context/ToastContext'

export default function LogDrillModal({ initialDrillId, user, onClose, onComplete }) {
  const [selectedDrillId, setSelectedDrillId] = useState(initialDrillId || DRILLS_INFO[0].id)
  const [scoreInput, setScoreInput] = useState('')
  const [notes, setNotes] = useState('')

  const { showToast } = useToast()
  const drill = DRILLS_INFO.find(d => d.id === selectedDrillId) || DRILLS_INFO[0]

  const getDrillUnitLabel = (id) => {
    switch (id) {
      case '121_checkout': return 'Highest Target Reached (e.g. 128)'
      case 'bobs_27': return 'Final Score Points (e.g. 64)'
      case 'halve_it': return 'Final Score Points (e.g. 420)'
      case 'score_training': return '3-Dart Average (e.g. 68.50)'
      case 'singles_training': return 'Singles Hit Percentage % (e.g. 75)'
      case 'around_the_clock': return 'Total Darts Thrown (e.g. 42)'
      case 'doubles_training': return 'Doubles Hit Percentage % (e.g. 45)'
      case 'random_checkout': return 'Checkouts Completed (e.g. 8)'
      case 'shanghai': return 'Final Score Points (e.g. 160)'
      default: return 'Result Score'
    }
  }

  const handleLogDrill = (e) => {
    e.preventDefault()
    const val = parseFloat(scoreInput)
    if (isNaN(val)) return showToast('Please enter a valid result score', 'error')

    const result = recordDrillResult(user, selectedDrillId, val, {
      drillName: drill.name,
      notes: notes.trim()
    })

    const isBest = result.state.drillStats.history[0]?.isNewBest
    showToast(`Drill Result Logged & Approved! +${result.xpGained} XP ${isBest ? '⭐ New Personal Best!' : '🎯'}`, 'success')

    if (onComplete) onComplete()
    onClose()
  }

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 99999, background: 'rgba(5, 7, 13, 0.88)', backdropFilter: 'blur(10px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
      <div className="card animate-fade-in" style={{
        maxWidth: '500px',
        width: '100%',
        padding: '28px',
        borderRadius: '24px',
        background: 'linear-gradient(145deg, rgba(17, 24, 39, 0.95), rgba(24, 15, 45, 0.98))',
        border: '1px solid rgba(192, 132, 252, 0.4)',
        boxShadow: '0 25px 80px rgba(0, 0, 0, 0.85), 0 0 50px rgba(147, 51, 234, 0.25)',
        color: '#fff'
      }}>

        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', borderBottom: '1px solid rgba(255,255,255,0.1)', paddingBottom: '14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{ width: '44px', height: '44px', borderRadius: '12px', background: 'rgba(139, 92, 246, 0.25)', border: '1px solid rgba(139, 92, 246, 0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.5rem' }}>
              {drill.icon}
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 900, color: '#fff' }}>Log Training Result</h3>
              <span style={{ fontSize: '0.75rem', color: '#c084fc', fontWeight: 700 }}>DartCounter Practice Session</span>
            </div>
          </div>
          <button
            onClick={onClose}
            style={{
              background: 'rgba(255,255,255,0.05)',
              border: '1px solid rgba(255,255,255,0.1)',
              color: 'var(--text-muted)',
              width: '32px',
              height: '32px',
              borderRadius: '50%',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '1rem',
              fontWeight: 800
            }}
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleLogDrill} style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
          <div className="form-group" style={{ margin: 0 }}>
            <label style={{ fontSize: '0.8rem', fontWeight: 800, marginBottom: '6px', display: 'block', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
              Select Training Drill
            </label>
            <select
              className="glass"
              value={selectedDrillId}
              onChange={e => { setSelectedDrillId(e.target.value); setScoreInput(''); }}
              style={{ width: '100%', padding: '12px 14px', fontWeight: 800, borderRadius: '12px', background: 'rgba(15, 23, 42, 0.9)', color: '#fff', border: '1px solid rgba(139, 92, 246, 0.4)', outline: 'none' }}
            >
              {DRILLS_INFO.map(d => (
                <option key={d.id} value={d.id} style={{ background: '#0f172a', color: '#fff' }}>
                  {d.icon} {d.name} ({d.category})
                </option>
              ))}
            </select>
          </div>

          <div style={{ background: 'linear-gradient(135deg, rgba(139, 92, 246, 0.12), rgba(30, 20, 50, 0.3))', padding: '14px 16px', borderRadius: '14px', border: '1px solid rgba(139, 92, 246, 0.25)', fontSize: '0.84rem', color: '#e2e8f0', lineHeight: '1.5' }}>
            {drill.description}
          </div>

          <div className="form-group" style={{ margin: 0 }}>
            <label style={{ fontSize: '0.8rem', fontWeight: 800, marginBottom: '6px', display: 'block', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
              {getDrillUnitLabel(selectedDrillId)} *
            </label>
            <input
              type="number"
              step="any"
              className="glass"
              placeholder="Enter score achieved..."
              value={scoreInput}
              onChange={e => setScoreInput(e.target.value)}
              style={{ width: '100%', padding: '14px', fontSize: '1.15rem', fontWeight: 800, color: '#fff', borderRadius: '12px', background: 'rgba(15, 23, 42, 0.8)', border: '1px solid rgba(139, 92, 246, 0.4)' }}
              required
            />
          </div>

          <div className="form-group" style={{ margin: 0 }}>
            <label style={{ fontSize: '0.8rem', fontWeight: 800, marginBottom: '6px', display: 'block', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
              Optional Notes
            </label>
            <input
              type="text"
              className="glass"
              placeholder="e.g. 180 hit in round 3..."
              value={notes}
              onChange={e => setNotes(e.target.value)}
              style={{ width: '100%', padding: '12px 14px', borderRadius: '12px', background: 'rgba(15, 23, 42, 0.8)' }}
            />
          </div>

          <div style={{ fontSize: '0.78rem', color: '#34d399', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '6px', background: 'rgba(52, 211, 153, 0.1)', padding: '10px 12px', borderRadius: '10px', border: '1px solid rgba(52, 211, 153, 0.25)' }}>
            <span>⚡</span> Auto-approved & updates your Personal Best high scores immediately.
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
              border: '1px solid rgba(192, 132, 252, 0.5)',
              boxShadow: '0 8px 25px rgba(168, 85, 247, 0.35)',
              cursor: 'pointer'
            }}
          >
            Submit & Approve Drill Result
          </button>
        </form>
      </div>
    </div>
  )
}
