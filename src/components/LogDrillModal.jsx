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
    <div style={{ position: 'fixed', inset: 0, zIndex: 99999, background: 'rgba(0,0,0,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
      <div className="card animate-fade-in" style={{ maxWidth: '480px', width: '100%', padding: '24px', borderRadius: '20px', background: 'linear-gradient(135deg, rgba(17, 24, 39, 0.95), rgba(30, 20, 50, 0.95))', border: '1px solid rgba(139, 92, 246, 0.4)', boxShadow: '0 20px 60px rgba(0,0,0,0.7)', color: '#fff' }}>

        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '1.4rem' }}>{drill.icon}</span>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.15rem', color: 'var(--accent-cyan)' }}>Log Training Drill Result</h3>
              <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>From DartCounter Practice</span>
            </div>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '1.2rem', cursor: 'pointer' }}>✕</button>
        </div>

        <form onSubmit={handleLogDrill} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div className="form-group" style={{ margin: 0 }}>
            <label style={{ fontSize: '0.8rem', fontWeight: 700, marginBottom: '6px', display: 'block' }}>Select Training Drill</label>
            <select
              className="glass"
              value={selectedDrillId}
              onChange={e => { setSelectedDrillId(e.target.value); setScoreInput(''); }}
              style={{ width: '100%', padding: '12px', fontWeight: 700 }}
            >
              {DRILLS_INFO.map(d => (
                <option key={d.id} value={d.id} style={{ background: '#111827', color: '#fff' }}>
                  {d.icon} {d.name} ({d.category})
                </option>
              ))}
            </select>
          </div>

          <div style={{ background: 'rgba(255,255,255,0.03)', padding: '12px 14px', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.06)', fontSize: '0.82rem', color: 'var(--text-muted)', lineHeight: '1.5' }}>
            {drill.description}
          </div>

          <div className="form-group" style={{ margin: 0 }}>
            <label style={{ fontSize: '0.8rem', fontWeight: 700, marginBottom: '6px', display: 'block' }}>
              {getDrillUnitLabel(selectedDrillId)} *
            </label>
            <input
              type="number"
              step="any"
              className="glass"
              placeholder="Enter score achieved..."
              value={scoreInput}
              onChange={e => setScoreInput(e.target.value)}
              style={{ width: '100%', padding: '12px', fontSize: '1.1rem', color: '#fff' }}
              required
            />
          </div>

          <div className="form-group" style={{ margin: 0 }}>
            <label style={{ fontSize: '0.8rem', fontWeight: 700, marginBottom: '6px', display: 'block' }}>Optional Notes</label>
            <input
              type="text"
              className="glass"
              placeholder="e.g. 180 hit in round 3..."
              value={notes}
              onChange={e => setNotes(e.target.value)}
              style={{ width: '100%', padding: '12px' }}
            />
          </div>

          <div style={{ fontSize: '0.78rem', color: '#34d399', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span>⚡</span> Results are automatically approved and update your Personal Best statistics.
          </div>

          <button type="submit" className="btn btn-primary" style={{ padding: '14px', fontWeight: 900 }}>
            Submit & Approve Drill Result
          </button>
        </form>
      </div>
    </div>
  )
}
