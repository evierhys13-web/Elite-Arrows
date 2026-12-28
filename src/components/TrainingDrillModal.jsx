import React, { useState, useEffect } from 'react'
import { DRILL_TYPES, DRILLS_INFO, HALVE_IT_ROUNDS, BOBS_27_TARGETS } from '../utils/careerDrills'
import { recordDrillResult } from '../utils/playerCareer'
import { useToast } from '../context/ToastContext'

export default function TrainingDrillModal({ drillId, user, onClose, onComplete }) {
  const drill = DRILLS_INFO.find(d => d.id === drillId) || DRILLS_INFO[0]
  const { showToast } = useToast()

  // Common drill states
  const [round, setRound] = useState(1)
  const [totalScore, setTotalScore] = useState(drillId === DRILL_TYPES.BOBS_27 ? 27 : 0)
  const [isFinished, setIsFinished] = useState(false)
  const [summaryData, setSummaryData] = useState(null)

  // 121 Checkout drill states
  const [current121Target, setCurrent121Target] = useState(121)
  const [dartsRemaining121, setDartsRemaining121] = useState(9)
  const [legsCompleted121, setLegsCompleted121] = useState(0)

  // Bob's 27 states
  const [bobsStep, setBobsStep] = useState(0) // index 0 to 20

  // Halve It states
  const [halveItStep, setHalveItStep] = useState(0) // index 0 to 6

  // Score Training states
  const [scoresList, setScoresList] = useState([])
  const [scoreInput, setScoreInput] = useState('')

  // Singles / Doubles Training states
  const [targetIndex, setTargetIndex] = useState(0) // 0 to 19 (for 1 to 20)
  const [totalHits, setTotalHits] = useState(0)
  const [totalDartsThrown, setTotalDartsThrown] = useState(0)

  // Shanghai states
  const [shanghaiStep, setShanghaiStep] = useState(0) // 0 to 6 (1 to 7)
  const [shanghaiCount, setShanghaiCount] = useState(0)

  // Random Checkout states
  const [randomTarget, setRandomTarget] = useState(0)
  const [checkoutsCompleted, setCheckoutsCompleted] = useState(0)

  useEffect(() => {
    if (drillId === DRILL_TYPES.RANDOM_CHECKOUT) {
      setRandomTarget(Math.floor(Math.random() * (170 - 41 + 1)) + 41)
    }
  }, [drillId])

  // Finish Handler
  const finishDrill = (finalScore, extra = {}) => {
    setIsFinished(true)
    const result = recordDrillResult(user, drillId, finalScore, {
      drillName: drill.name,
      ...extra
    })

    setSummaryData({
      finalScore,
      xpGained: result.xpGained,
      isNewBest: result.state.drillStats.history[0]?.isNewBest || false
    })

    if (onComplete) onComplete()
  }

  // --- 1. 121 CHECKOUT LOGIC ---
  const handle121Check = (success) => {
    if (success) {
      const nextTarget = current121Target + 1
      setCurrent121Target(nextTarget)
      setDartsRemaining121(9)
      setLegsCompleted121(prev => prev + 1)
      showToast(`Checked out ${current121Target}! Moving to ${nextTarget} 🎯`, 'success')
    } else {
      finishDrill(current121Target, { legsCompleted: legsCompleted121 })
    }
  }

  // --- 2. BOB'S 27 LOGIC ---
  const handleBobsTurn = (hits) => {
    const currentTarget = BOBS_27_TARGETS[bobsStep]
    let newScore = totalScore

    if (hits > 0) {
      newScore += currentTarget.val * hits
    } else {
      newScore -= currentTarget.val
    }

    if (newScore < 0) {
      setTotalScore(newScore)
      finishDrill(newScore, { stoppedAt: currentTarget.label })
      return
    }

    setTotalScore(newScore)

    if (bobsStep + 1 >= BOBS_27_TARGETS.length) {
      finishDrill(newScore, { completedFull: true })
    } else {
      setBobsStep(prev => prev + 1)
    }
  }

  // --- 3. HALVE IT LOGIC ---
  const handleHalveItTurn = (scoredPoints) => {
    let newScore = totalScore

    if (scoredPoints > 0) {
      newScore += scoredPoints
    } else {
      newScore = Math.ceil(newScore / 2)
    }

    setTotalScore(newScore)

    if (halveItStep + 1 >= HALVE_IT_ROUNDS.length) {
      finishDrill(newScore)
    } else {
      setHalveItStep(prev => prev + 1)
    }
  }

  // --- 4. SCORE TRAINING LOGIC ---
  const handleAddScoreTurn = (val) => {
    const s = Number(val)
    if (isNaN(s) || s < 0 || s > 180) return showToast('Enter a valid score (0-180)', 'error')
    const nextList = [...scoresList, s]
    setScoresList(nextList)
    setScoreInput('')

    if (nextList.length >= 10) {
      const totalSum = nextList.reduce((acc, curr) => acc + curr, 0)
      const avg = Math.round((totalSum / 10) * 100) / 100
      finishDrill(avg, { totalTurns: 10, totalScore: totalSum })
    }
  }

  // --- 5. SINGLES / DOUBLES TRAINING LOGIC ---
  const handleAccuracyTurn = (hits) => {
    const nextHits = totalHits + hits
    const nextDarts = totalDartsThrown + 3
    setTotalHits(nextHits)
    setTotalDartsThrown(nextDarts)

    if (targetIndex + 1 >= 20) {
      const accuracyPct = Math.round((nextHits / (20 * 3)) * 100)
      finishDrill(accuracyPct, { totalHits: nextHits, totalDarts: nextDarts })
    } else {
      setTargetIndex(prev => prev + 1)
    }
  }

  // --- 6. AROUND THE CLOCK LOGIC ---
  const handleAroundClockTurn = (dartsNeededForCurrentTarget) => {
    const nextDarts = totalDartsThrown + dartsNeededForCurrentTarget
    setTotalDartsThrown(nextDarts)

    if (targetIndex + 1 >= 20) {
      finishDrill(nextDarts, { targetsHit: 20 })
    } else {
      setTargetIndex(prev => prev + 1)
    }
  }

  // --- 7. SHANGHAI LOGIC ---
  const handleShanghaiTurn = (singles, doubles, triples) => {
    const roundNum = shanghaiStep + 1
    const roundScore = (singles * roundNum) + (doubles * roundNum * 2) + (triples * roundNum * 3)
    const newTotal = totalScore + roundScore
    setTotalScore(newTotal)

    const isShanghaiBonus = singles >= 1 && doubles >= 1 && triples >= 1
    if (isShanghaiBonus) {
      setShanghaiCount(prev => prev + 1)
      showToast('SHANGHAI BONUS HIT! 🌟', 'success')
    }

    if (shanghaiStep + 1 >= 7) {
      finishDrill(newTotal, { shanghais: shanghaiCount + (isShanghaiBonus ? 1 : 0) })
    } else {
      setShanghaiStep(prev => prev + 1)
    }
  }

  // --- 8. RANDOM CHECKOUT LOGIC ---
  const handleRandomCheckoutTurn = (success) => {
    if (success) {
      const nextCount = checkoutsCompleted + 1
      setCheckoutsCompleted(nextCount)
      const nextTarget = Math.floor(Math.random() * (170 - 41 + 1)) + 41
      setRandomTarget(nextTarget)
      showToast(`Checkout hit! Next target: ${nextTarget} 🎯`, 'success')
    } else {
      finishDrill(checkoutsCompleted, { totalAttempts: round })
    }
  }

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 99999, background: 'rgba(0,0,0,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
      <div className="card animate-fade-in" style={{ maxWidth: '540px', width: '100%', padding: '24px', borderRadius: '20px', background: 'linear-gradient(135deg, rgba(17, 24, 39, 0.95), rgba(30, 20, 50, 0.95))', border: '1px solid rgba(139, 92, 246, 0.4)', boxShadow: '0 20px 60px rgba(0,0,0,0.7)', color: '#fff' }}>

        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '1.4rem' }}>{drill.icon}</span>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.15rem', color: 'var(--accent-cyan)' }}>{drill.name}</h3>
              <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{drill.category} Drill</span>
            </div>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '1.2rem', cursor: 'pointer' }}>✕</button>
        </div>

        {/* Finished Screen */}
        {isFinished ? (
          <div style={{ textAlign: 'center', padding: '20px 10px' }}>
            <div style={{ fontSize: '3rem', marginBottom: '10px' }}>🏆</div>
            <h2 style={{ color: '#fff', fontSize: '1.5rem', marginBottom: '6px' }}>Drill Completed!</h2>

            <div style={{ background: 'rgba(139, 92, 246, 0.15)', border: '1px solid rgba(139, 92, 246, 0.4)', borderRadius: '16px', padding: '16px', margin: '20px 0' }}>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 700 }}>FINAL SCORE</div>
              <div style={{ fontSize: '2.2rem', fontWeight: 900, color: 'var(--accent-cyan)' }}>{summaryData?.finalScore}</div>
              {summaryData?.isNewBest && (
                <div style={{ color: '#fbbf24', fontWeight: 800, fontSize: '0.85rem', marginTop: '4px' }}>⭐ NEW PERSONAL BEST!</div>
              )}
            </div>

            <div style={{ color: '#10b981', fontWeight: 800, fontSize: '0.9rem', marginBottom: '20px' }}>
              + {summaryData?.xpGained} Career XP Gained!
            </div>

            <button className="btn btn-primary btn-block" onClick={onClose} style={{ fontWeight: 800 }}>
              Return to Career Hub
            </button>
          </div>
        ) : (
          <div>
            {/* DRILL 1: 121 CHECKOUT */}
            {drillId === DRILL_TYPES.CHECKOUT_121 && (
              <div style={{ textAlign: 'center' }}>
                <div style={{ background: 'rgba(255,255,255,0.03)', padding: '20px', borderRadius: '16px', marginBottom: '20px', border: '1px solid rgba(255,255,255,0.08)' }}>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 700 }}>CURRENT CHECKOUT TARGET</div>
                  <div style={{ fontSize: '3rem', fontWeight: 900, color: 'var(--accent-cyan)' }}>{current121Target}</div>
                  <div style={{ fontSize: '0.8rem', color: '#fbbf24', marginTop: '4px' }}>9 Darts Remaining</div>
                </div>

                <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '20px' }}>
                  Did you check out <strong>{current121Target}</strong> within 9 darts?
                </p>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <button className="btn btn-success" onClick={() => handle121Check(true)} style={{ padding: '16px', fontWeight: 800 }}>
                    ✅ Checked Out! (+1 Target)
                  </button>
                  <button className="btn btn-danger" onClick={() => handle121Check(false)} style={{ padding: '16px', fontWeight: 800 }}>
                    ❌ Failed / Out of Darts
                  </button>
                </div>
              </div>
            )}

            {/* DRILL 2: BOB'S 27 */}
            {drillId === DRILL_TYPES.BOBS_27 && (
              <div style={{ textAlign: 'center' }}>
                <div style={{ background: 'rgba(255,255,255,0.03)', padding: '16px', borderRadius: '16px', marginBottom: '20px', border: '1px solid rgba(255,255,255,0.08)' }}>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 700 }}>CURRENT SCORE</div>
                  <div style={{ fontSize: '2.5rem', fontWeight: 900, color: totalScore < 0 ? '#ef4444' : '#10b981' }}>{totalScore}</div>
                  <div style={{ fontSize: '0.9rem', color: '#fbbf24', fontWeight: 800, marginTop: '4px' }}>
                    Target: {BOBS_27_TARGETS[bobsStep]?.label} (Step {bobsStep + 1} of 21)
                  </div>
                </div>

                <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '16px' }}>
                  How many times did you hit <strong>{BOBS_27_TARGETS[bobsStep]?.label}</strong> in 3 darts?
                </p>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '10px' }}>
                  {[0, 1, 2, 3].map(h => (
                    <button key={h} className="btn btn-secondary" onClick={() => handleBobsTurn(h)} style={{ padding: '14px', fontWeight: 900, fontSize: '1.1rem' }}>
                      {h === 0 ? '0 Hits (Subtract)' : `${h} Hit${h > 1 ? 's' : ''}`}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* DRILL 3: HALVE IT */}
            {drillId === DRILL_TYPES.HALVE_IT && (
              <div style={{ textAlign: 'center' }}>
                <div style={{ background: 'rgba(255,255,255,0.03)', padding: '16px', borderRadius: '16px', marginBottom: '20px', border: '1px solid rgba(255,255,255,0.08)' }}>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 700 }}>TOTAL SCORE</div>
                  <div style={{ fontSize: '2.5rem', fontWeight: 900, color: '#38bdf8' }}>{totalScore}</div>
                  <div style={{ fontSize: '0.9rem', color: '#fbbf24', fontWeight: 800, marginTop: '4px' }}>
                    Round {halveItStep + 1} Target: {HALVE_IT_ROUNDS[halveItStep]?.label}
                  </div>
                </div>

                <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '12px' }}>
                  Enter points scored on target in 3 darts (Enter 0 if all 3 missed to halve score):
                </p>

                <div style={{ display: 'flex', gap: '10px', marginBottom: '12px' }}>
                  <input
                    type="number"
                    className="glass"
                    placeholder="Points scored..."
                    value={scoreInput}
                    onChange={e => setScoreInput(e.target.value)}
                    style={{ flex: 1, padding: '12px', fontSize: '1.1rem', color: '#fff', borderRadius: '10px' }}
                  />
                  <button className="btn btn-primary" onClick={() => { handleHalveItTurn(Number(scoreInput) || 0); setScoreInput(''); }} style={{ fontWeight: 800, padding: '0 20px' }}>
                    Submit Round
                  </button>
                </div>
              </div>
            )}

            {/* DRILL 4: SCORE TRAINING */}
            {drillId === DRILL_TYPES.SCORE_TRAINING && (
              <div>
                <div style={{ background: 'rgba(255,255,255,0.03)', padding: '14px', borderRadius: '14px', marginBottom: '16px', textAlign: 'center', border: '1px solid rgba(255,255,255,0.08)' }}>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 700 }}>ROUND {scoresList.length + 1} OF 10</div>
                  <div style={{ fontSize: '1.8rem', fontWeight: 900, color: '#e879f9' }}>
                    {scoresList.length > 0 ? (scoresList.reduce((a, b) => a + b, 0) / scoresList.length).toFixed(2) : '0.00'} <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Avg</span>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '10px', marginBottom: '16px' }}>
                  <input
                    type="number"
                    className="glass"
                    placeholder="Turn Score (0 - 180)..."
                    value={scoreInput}
                    onChange={e => setScoreInput(e.target.value)}
                    style={{ flex: 1, padding: '12px', fontSize: '1.1rem', color: '#fff', borderRadius: '10px' }}
                  />
                  <button className="btn btn-primary" onClick={() => handleAddScoreTurn(scoreInput)} style={{ fontWeight: 800, padding: '0 20px' }}>
                    Add Turn
                  </button>
                </div>

                {/* Score Buttons */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px' }}>
                  {[26, 41, 60, 80, 100, 140, 180].map(s => (
                    <button key={s} className="btn btn-secondary btn-sm" onClick={() => handleAddScoreTurn(s)} style={{ fontWeight: 800 }}>
                      +{s}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* DRILL 5 & 7: SINGLES & DOUBLES TRAINING */}
            {(drillId === DRILL_TYPES.SINGLES_TRAINING || drillId === DRILL_TYPES.DOUBLES_TRAINING) && (
              <div style={{ textAlign: 'center' }}>
                <div style={{ background: 'rgba(255,255,255,0.03)', padding: '16px', borderRadius: '16px', marginBottom: '20px', border: '1px solid rgba(255,255,255,0.08)' }}>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 700 }}>TARGET {targetIndex + 1} OF 20</div>
                  <div style={{ fontSize: '2.5rem', fontWeight: 900, color: 'var(--accent-cyan)' }}>
                    {drillId === DRILL_TYPES.DOUBLES_TRAINING ? `D${targetIndex + 1}` : `Single ${targetIndex + 1}`}
                  </div>
                </div>

                <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '16px' }}>
                  How many times did you hit the target in 3 darts?
                </p>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '10px' }}>
                  {[0, 1, 2, 3].map(h => (
                    <button key={h} className="btn btn-secondary" onClick={() => handleAccuracyTurn(h)} style={{ padding: '14px', fontWeight: 900, fontSize: '1.1rem' }}>
                      {h} Hit{h !== 1 ? 's' : ''}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* DRILL 6: AROUND THE CLOCK */}
            {drillId === DRILL_TYPES.AROUND_THE_CLOCK && (
              <div style={{ textAlign: 'center' }}>
                <div style={{ background: 'rgba(255,255,255,0.03)', padding: '16px', borderRadius: '16px', marginBottom: '20px', border: '1px solid rgba(255,255,255,0.08)' }}>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 700 }}>CURRENT TARGET</div>
                  <div style={{ fontSize: '2.8rem', fontWeight: 900, color: '#38bdf8' }}>Number {targetIndex + 1}</div>
                  <div style={{ fontSize: '0.8rem', color: '#fbbf24', marginTop: '4px' }}>Total Darts Thrown: {totalDartsThrown}</div>
                </div>

                <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '16px' }}>
                  How many darts did you need to hit number <strong>{targetIndex + 1}</strong>?
                </p>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px' }}>
                  {[1, 2, 3, 4, 5, 6].map(d => (
                    <button key={d} className="btn btn-secondary" onClick={() => handleAroundClockTurn(d)} style={{ padding: '14px', fontWeight: 900 }}>
                      {d} Dart{d > 1 ? 's' : ''}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* DRILL 8: RANDOM CHECKOUT */}
            {drillId === DRILL_TYPES.RANDOM_CHECKOUT && (
              <div style={{ textAlign: 'center' }}>
                <div style={{ background: 'rgba(255,255,255,0.03)', padding: '20px', borderRadius: '16px', marginBottom: '20px', border: '1px solid rgba(255,255,255,0.08)' }}>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 700 }}>RANDOM CHECKOUT TARGET</div>
                  <div style={{ fontSize: '3.2rem', fontWeight: 900, color: '#34d399' }}>{randomTarget}</div>
                  <div style={{ fontSize: '0.85rem', color: '#fbbf24', fontWeight: 800, marginTop: '4px' }}>Checkouts Hit: {checkoutsCompleted}</div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <button className="btn btn-success" onClick={() => handleRandomCheckoutTurn(true)} style={{ padding: '16px', fontWeight: 800 }}>
                    ✅ Checked Out!
                  </button>
                  <button className="btn btn-danger" onClick={() => handleRandomCheckoutTurn(false)} style={{ padding: '16px', fontWeight: 800 }}>
                    ❌ Missed / Finish Drill
                  </button>
                </div>
              </div>
            )}

            {/* DRILL 9: SHANGHAI */}
            {drillId === DRILL_TYPES.SHANGHAI && (
              <div style={{ textAlign: 'center' }}>
                <div style={{ background: 'rgba(255,255,255,0.03)', padding: '16px', borderRadius: '16px', marginBottom: '20px', border: '1px solid rgba(255,255,255,0.08)' }}>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 700 }}>ROUND {shanghaiStep + 1} OF 7</div>
                  <div style={{ fontSize: '2.5rem', fontWeight: 900, color: '#e879f9' }}>Target: {shanghaiStep + 1}</div>
                  <div style={{ fontSize: '0.85rem', color: '#fbbf24', marginTop: '4px' }}>Total Score: {totalScore}</div>
                </div>

                <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '16px' }}>
                  Select hits achieved on number <strong>{shanghaiStep + 1}</strong> in 3 darts:
                </p>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px', marginBottom: '16px' }}>
                  <button className="btn btn-secondary" onClick={() => handleShanghaiTurn(1, 0, 0)} style={{ fontWeight: 800 }}>1x Single</button>
                  <button className="btn btn-secondary" onClick={() => handleShanghaiTurn(0, 1, 0)} style={{ fontWeight: 800 }}>1x Double</button>
                  <button className="btn btn-secondary" onClick={() => handleShanghaiTurn(0, 0, 1)} style={{ fontWeight: 800 }}>1x Triple</button>
                </div>

                <button className="btn btn-primary btn-block" onClick={() => handleShanghaiTurn(1, 1, 1)} style={{ fontWeight: 900, padding: '14px', background: 'linear-gradient(90deg, #f59e0b, #ef4444)' }}>
                  🌟 SHANGHAI! (Hit Single + Double + Triple)
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
