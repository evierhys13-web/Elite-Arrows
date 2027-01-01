import React, { useState, useEffect } from 'react'
import { useAuth } from '../context/AuthContextInternal'
import { db, collection, getDocs } from '../firebase'
import { Link, useNavigate } from 'react-router-dom'
import Breadcrumbs from '../components/Breadcrumbs'
import NewsFeed from '../components/NewsFeed'
import GlobalHighlightReel from '../components/GlobalHighlightReel'

export default function Community() {
  const [activeTab, setActiveTab] = useState('hub') // 'hub' | 'handbook' | 'conduct' | 'news' | 'privacy'
  const { user, adminData } = useAuth()
  const navigate = useNavigate()

  const [hallOfFame, setHallOfFame] = useState([])
  const [loadingData, setLoadingData] = useState(false)

  useEffect(() => {
    const fetchCommunityData = async () => {
      setLoadingData(true)
      try {
        const hofSnap = await getDocs(collection(db, 'hallOfFame'))
        setHallOfFame(hofSnap.docs.map(d => ({ id: d.id, ...d.data() })).filter(e => e.visible !== false))
      } catch (e) {
        console.error('Error fetching community data:', e)
      } finally {
        setLoadingData(false)
      }
    }
    fetchCommunityData()
  }, [])

  return (
    <div className="page animate-fade-in" style={{ maxWidth: '1280px', margin: '0 auto', padding: '24px 16px' }}>
      <Breadcrumbs items={[{ label: 'Home', path: '/home' }, { label: 'Community Hub' }]} />

      {/* HUB HERO HEADER */}
      <div className="card animate-fade-in-up" style={{
        background: 'linear-gradient(135deg, rgba(30, 20, 60, 0.95), rgba(15, 23, 42, 0.98), rgba(46, 16, 101, 0.9))',
        border: '1px solid rgba(192, 132, 252, 0.45)',
        borderRadius: '24px',
        padding: '32px 24px',
        marginBottom: '28px',
        textAlign: 'center',
        boxShadow: '0 20px 50px rgba(0, 0, 0, 0.6), 0 0 45px rgba(147, 51, 234, 0.25)',
        position: 'relative',
        overflow: 'hidden'
      }}>
        <div style={{ position: 'absolute', right: '-10px', top: '-10px', fontSize: '10rem', opacity: 0.04, pointerEvents: 'none', userSelect: 'none' }}>🌐</div>

        <div style={{ position: 'relative', zIndex: 2 }}>
          <div style={{ fontSize: '3rem', marginBottom: '8px' }}>🌐</div>
          <h1 style={{ fontSize: '2.5rem', fontWeight: 900, color: '#fff', margin: '0 0 8px', letterSpacing: '-0.5px' }}>
            Elite Arrows Community Hub
          </h1>
          <p style={{ color: '#cbd5e1', fontSize: '1rem', maxWidth: '700px', margin: '0 auto 24px', lineHeight: '1.6' }}>
            Your central portal for official league announcements, community chat, Hall of Fame champions, player suggestions, and official rules.
          </p>

          {/* Quick Action Hub Shortcuts */}
          <div style={{ display: 'flex', justifyContent: 'center', gap: '12px', flexWrap: 'wrap' }}>
            <Link to="/chat" className="btn btn-primary" style={{ padding: '10px 20px', borderRadius: '12px', fontWeight: 800 }}>
              💬 Global Chat
            </Link>
            <Link to="/hall-of-fame" className="btn btn-secondary" style={{ padding: '10px 20px', borderRadius: '12px', fontWeight: 800, background: 'rgba(251, 191, 36, 0.2)', color: '#fbbf24', borderColor: 'rgba(251, 191, 36, 0.4)' }}>
              🏆 Wall of Champions
            </Link>
            <Link to="/suggestions" className="btn btn-secondary" style={{ padding: '10px 20px', borderRadius: '12px', fontWeight: 800 }}>
              💡 Suggestions Board
            </Link>
            <a
              href={adminData?.whatsappGroupLink || 'https://chat.whatsapp.com/LsH5bhL3NJ7IrfZNgEnEBW?s=cl&p=a&mlu=us'}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-secondary"
              style={{ padding: '10px 20px', borderRadius: '12px', fontWeight: 800, background: 'rgba(37, 211, 102, 0.18)', color: '#25D366', borderColor: 'rgba(37, 211, 102, 0.4)' }}
            >
              💬 WhatsApp Group
            </a>
          </div>
        </div>
      </div>

      {/* HUB TAB NAVIGATION */}
      <div className="division-tabs" style={{ marginBottom: '28px', display: 'flex', gap: '10px', overflowX: 'auto', paddingBottom: '4px' }}>
        <button className={`division-tab ${activeTab === 'hub' ? 'active' : ''}`} onClick={() => setActiveTab('hub')} style={{ padding: '10px 22px', fontWeight: 800, borderRadius: '999px' }}>
          🌐 Hub Portal
        </button>
        <button className={`division-tab ${activeTab === 'handbook' ? 'active' : ''}`} onClick={() => setActiveTab('handbook')} style={{ padding: '10px 22px', fontWeight: 800, borderRadius: '999px' }}>
          📖 League Rules
        </button>
        <button className={`division-tab ${activeTab === 'conduct' ? 'active' : ''}`} onClick={() => setActiveTab('conduct')} style={{ padding: '10px 22px', fontWeight: 800, borderRadius: '999px' }}>
          🤝 Respect & Conduct
        </button>
        <button className={`division-tab ${activeTab === 'news' ? 'active' : ''}`} onClick={() => setActiveTab('news')} style={{ padding: '10px 22px', fontWeight: 800, borderRadius: '999px' }}>
          📰 League News
        </button>
        <button className={`division-tab ${activeTab === 'privacy' ? 'active' : ''}`} onClick={() => setActiveTab('privacy')} style={{ padding: '10px 22px', fontWeight: 800, borderRadius: '999px' }}>
          🔒 Privacy Policy
        </button>
      </div>

      {/* TAB 1: HUB PORTAL HOME */}
      {activeTab === 'hub' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '28px' }}>
          {/* Top Feature Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '24px' }}>

            {/* Announcements Feature Card */}
            <div className="card glass animate-fade-in-up" style={{ padding: '24px', borderRadius: '20px', border: '1px solid rgba(139, 92, 246, 0.35)', background: 'linear-gradient(135deg, rgba(24, 15, 45, 0.8), rgba(15, 23, 42, 0.85))' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ fontSize: '1.3rem' }}>📢</span>
                  <h3 style={{ color: '#fff', fontSize: '1.2rem', fontWeight: 900, margin: 0 }}>Latest Announcements</h3>
                </div>
                <button className="btn btn-secondary btn-sm" onClick={() => setActiveTab('news')} style={{ fontWeight: 800 }}>View All</button>
              </div>

              <NewsFeed limit={3} />
            </div>

            {/* Quick Community Channels */}
            <div className="card glass animate-fade-in-up" style={{ padding: '24px', borderRadius: '20px', border: '1px solid rgba(139, 92, 246, 0.35)', background: 'linear-gradient(135deg, rgba(24, 15, 45, 0.8), rgba(15, 23, 42, 0.85))', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
                  <span style={{ fontSize: '1.3rem' }}>💬</span>
                  <h3 style={{ color: '#fff', fontSize: '1.2rem', fontWeight: 900, margin: 0 }}>Community Channels</h3>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '20px' }}>
                  <Link to="/chat" className="glass" style={{ padding: '14px 18px', borderRadius: '14px', textDecoration: 'none', color: '#fff', display: 'flex', justifyContent: 'space-between', alignItems: 'center', border: '1px solid rgba(255,255,255,0.08)' }}>
                    <div>
                      <div style={{ fontWeight: 800, fontSize: '0.95rem' }}>💬 App Global Chat & Division Rooms</div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '2px' }}>Chat live with members & opponents</div>
                    </div>
                    <span style={{ color: 'var(--accent-cyan)', fontWeight: 800 }}>Open Chat →</span>
                  </Link>

                  <Link to="/suggestions" className="glass" style={{ padding: '14px 18px', borderRadius: '14px', textDecoration: 'none', color: '#fff', display: 'flex', justifyContent: 'space-between', alignItems: 'center', border: '1px solid rgba(255,255,255,0.08)' }}>
                    <div>
                      <div style={{ fontWeight: 800, fontSize: '0.95rem' }}>💡 Player Suggestions & Feedback</div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '2px' }}>Submit and vote on feature ideas</div>
                    </div>
                    <span style={{ color: '#fbbf24', fontWeight: 800 }}>Vote Ideas →</span>
                  </Link>

                  <a href={adminData?.whatsappGroupLink || 'https://chat.whatsapp.com/LsH5bhL3NJ7IrfZNgEnEBW?s=cl&p=a&mlu=us'} target="_blank" rel="noopener noreferrer" className="glass" style={{ padding: '14px 18px', borderRadius: '14px', textDecoration: 'none', color: '#fff', display: 'flex', justifyContent: 'space-between', alignItems: 'center', border: '1px solid rgba(37, 211, 102, 0.3)', background: 'rgba(37, 211, 102, 0.08)' }}>
                    <div>
                      <div style={{ fontWeight: 800, fontSize: '0.95rem', color: '#25D366' }}>💬 Official WhatsApp Community</div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '2px' }}>Join the main league WhatsApp group</div>
                    </div>
                    <span style={{ color: '#25D366', fontWeight: 800 }}>Join Group ↗</span>
                  </a>
                </div>
              </div>

              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', textAlign: 'center', borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: '12px' }}>
                Have a question? Tag a <strong>Division Captain</strong> in chat for fast help!
              </div>
            </div>
          </div>

          {/* Hall of Fame Champions Spotlight Banner */}
          <div className="card glass animate-fade-in-up" style={{ padding: '28px', borderRadius: '22px', border: '1px solid rgba(251, 191, 36, 0.4)', background: 'linear-gradient(135deg, rgba(35, 24, 6, 0.9) 0%, rgba(15, 10, 35, 0.95) 100%)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '12px' }}>
              <div>
                <h3 style={{ color: '#fbbf24', fontSize: '1.3rem', fontWeight: 900, margin: 0, textShadow: '0 0 12px rgba(251, 191, 36, 0.4)' }}>
                  👑 Wall of Champions Spotlight
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', margin: '4px 0 0' }}>
                  Honouring the greatest champions and cup winners in Elite Arrows history.
                </p>
              </div>
              <Link to="/hall-of-fame" className="btn btn-secondary btn-sm" style={{ background: 'rgba(251, 191, 36, 0.2)', color: '#fbbf24', borderColor: 'rgba(251, 191, 36, 0.4)', fontWeight: 800 }}>
                Explore Wall of Champions 🏆 →
              </Link>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px' }}>
              {hallOfFame.slice(0, 4).map(h => (
                <Link key={h.id} to={`/profile/${h.userId}`} style={{ textDecoration: 'none' }}>
                  <div className="glass" style={{ padding: '16px', borderRadius: '16px', border: '1px solid rgba(251, 191, 36, 0.3)', display: 'flex', alignItems: 'center', gap: '12px', background: 'rgba(255,255,255,0.02)' }}>
                    <div style={{ fontSize: '2rem' }}>{h.icon || '🏆'}</div>
                    <div style={{ overflow: 'hidden' }}>
                      <div style={{ fontWeight: 800, color: '#fff', fontSize: '0.95rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{h.username}</div>
                      <div style={{ fontSize: '0.78rem', color: '#fbbf24', fontWeight: 700 }}>{h.name}</div>
                      {h.season && <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{h.season}</div>}
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: LEAGUE RULES */}
      {activeTab === 'handbook' && (
        <div className="card glass animate-fade-in" style={{ padding: '32px', borderRadius: '24px', border: '1px solid rgba(139, 92, 246, 0.3)', background: 'rgba(15, 15, 25, 0.9)' }}>
          <div style={{ borderBottom: '1px solid rgba(255,255,255,0.1)', paddingBottom: '16px', marginBottom: '24px' }}>
            <h2 style={{ color: 'var(--accent-cyan)', fontWeight: 900, fontSize: '1.8rem', margin: '0 0 6px' }}>Official League Rules</h2>
            <p style={{ color: 'var(--text-muted)', margin: 0 }}>Match guidelines, division formats, and regulations for Elite Arrows</p>
          </div>

          <div style={{ display: 'grid', gap: '24px', color: '#e2e8f0', lineHeight: '1.7' }}>
            {/* Division Formats */}
            <div style={{ background: 'rgba(255,255,255,0.03)', padding: '24px', borderRadius: '16px', borderLeft: '4px solid var(--accent-cyan)' }}>
              <h3 style={{ fontWeight: 900, marginBottom: '14px', color: '#fff', fontSize: '1.25rem' }}>🎯 Division Match Formats & Settings</h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px', marginBottom: '20px' }}>
                <div className="glass" style={{ padding: '16px', borderRadius: '12px' }}>
                  <div style={{ fontWeight: 800, color: '#ec4899', marginBottom: '4px' }}>👑 Premier Division</div>
                  <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>Best of 12 Legs</div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>First to 7 wins, or 6–6 Draw. Top tier division.</div>
                </div>
                <div className="glass" style={{ padding: '16px', borderRadius: '12px' }}>
                  <div style={{ fontWeight: 800, color: '#fbbf24', marginBottom: '4px' }}>⭐ Elite Division</div>
                  <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>Best of 12 Legs</div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>First to 7 wins, or 6–6 Draw.</div>
                </div>
                <div className="glass" style={{ padding: '16px', borderRadius: '12px' }}>
                  <div style={{ fontWeight: 800, color: '#10b981', marginBottom: '4px' }}>❇️ Emerald 1 & 2 Divisions</div>
                  <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>Best of 10 Legs</div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>First to 6 wins, or 5–5 Draw.</div>
                </div>
                <div className="glass" style={{ padding: '16px', borderRadius: '12px' }}>
                  <div style={{ fontWeight: 800, color: '#38bdf8', marginBottom: '4px' }}>💎 Diamond Division</div>
                  <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>Best of 8 Legs</div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>First to 5 wins, or 4–4 Draw.</div>
                </div>
              </div>

              <h4 style={{ color: '#fff', fontWeight: 800, marginTop: '16px', marginBottom: '8px' }}>⚙️ Universal Game Rules</h4>
              <ul style={{ paddingLeft: '20px', lineHeight: '1.8', color: 'var(--text-muted)' }}>
                <li><strong>Start Score:</strong> 501 SIDO (Straight In, Double Out).</li>
                <li><strong>First Throw:</strong> Players must Bull Up every time to decide who throws first in all league fixtures.</li>
                <li><strong>Game Timer:</strong> Match scorer/timer must be set to a minimum of 60 seconds.</li>
                <li><strong>Platform:</strong> Primary league platform is DartCounter. When creating games on DartCounter, select <strong>'Allow Spectators'</strong> so community members can watch.</li>
              </ul>
            </div>

            {/* Captains & Protocols */}
            <div style={{ background: 'rgba(255,255,255,0.03)', padding: '24px', borderRadius: '16px', borderLeft: '4px solid var(--accent-cyan)' }}>
              <h3 style={{ fontWeight: 900, marginBottom: '14px', color: '#fff', fontSize: '1.25rem' }}>🛡️ Division Captains & Admin Escalation</h3>
              <ul style={{ paddingLeft: '20px', lineHeight: '1.8', color: 'var(--text-muted)' }}>
                <li>Each division has an assigned <strong>Division Captain</strong> displayed at the top of each division's Standings Table.</li>
                <li><strong>Exclusive Communication Protocol:</strong> All match scheduling issues, non-responsive player reports, queries, and disputes must be directed to your <strong>Division Captain ONLY</strong>.</li>
                <li><strong>Admin Escalation Protocol:</strong> Division Captains handle all initial queries and disputes. If a problem cannot be resolved by the Division Captain, the captain will forward the issue directly to League Owner (Rhys Howe).</li>
              </ul>
            </div>

            {/* Weekly Requirements */}
            <div style={{ background: 'rgba(251, 191, 36, 0.08)', padding: '24px', borderRadius: '16px', borderLeft: '4px solid #fbbf24' }}>
              <h3 style={{ fontWeight: 900, marginBottom: '14px', color: '#fff', fontSize: '1.25rem' }}>🗓️ Weekly Fixture Requirement</h3>
              <ul style={{ paddingLeft: '20px', lineHeight: '1.8', color: 'var(--text-muted)' }}>
                <li>Every player must play at least <strong>2 fixtures per week</strong>.</li>
                <li>Fixtures can be played on <strong>any day of the week – weekday or weekend</strong>.</li>
                <li>If you have a valid reason for playing fewer than 2 fixtures in a week, you must notify your <strong>Division Captain</strong>.</li>
                <li>Playing fewer than 2 games in a week without a valid reason results in a <strong>warning</strong>.</li>
                <li><strong>2 Warnings = 1 Strike.</strong></li>
                <li><strong>1 Strike = 1 Month Ban</strong> (receiving 1 strike results in immediate removal from active fixtures and an official 1-month season ban).</li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: CONDUCT */}
      {activeTab === 'conduct' && (
        <div className="card glass animate-fade-in" style={{ padding: '32px', borderRadius: '24px', border: '1px solid rgba(139, 92, 246, 0.3)', background: 'rgba(15, 15, 25, 0.9)' }}>
          <h2 style={{ color: 'var(--accent-purple)', fontWeight: 900, fontSize: '1.8rem', marginBottom: '8px' }}>Respect and Conduct</h2>
          <p style={{ color: 'var(--text-muted)', marginBottom: '24px' }}>How we treat each other — members and admins alike — so our community stays friendly for everyone</p>

          <div style={{ display: 'grid', gap: '20px', color: '#e2e8f0', lineHeight: '1.7' }}>
            <div style={{ background: 'rgba(255,255,255,0.03)', padding: '24px', borderRadius: '16px', borderLeft: '4px solid var(--accent-purple)' }}>
              <h3 style={{ fontWeight: 900, marginBottom: '14px', color: '#fff', fontSize: '1.25rem' }}>🤝 Respect Everyone, Always</h3>
              <p style={{ color: 'var(--text-muted)', lineHeight: '1.8' }}>
                Elite Arrows is built on one simple rule: <strong>treat every member exactly how you want to be treated</strong> — whether on the oche, in WhatsApp groups, or in the app.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: NEWS */}
      {activeTab === 'news' && (
        <div className="card glass animate-fade-in" style={{ padding: '32px', borderRadius: '24px', border: '1px solid rgba(139, 92, 246, 0.3)', background: 'rgba(15, 15, 25, 0.9)' }}>
          <NewsFeed />
        </div>
      )}

      {/* TAB 5: PRIVACY */}
      {activeTab === 'privacy' && (
        <div className="card glass animate-fade-in" style={{ padding: '32px', borderRadius: '24px', border: '1px solid rgba(139, 92, 246, 0.3)', background: 'rgba(15, 15, 25, 0.9)' }}>
          <h2 style={{ color: '#fff', fontWeight: 900, marginBottom: '16px' }}>🔒 Privacy Policy</h2>
          <p style={{ color: 'var(--text-muted)', lineHeight: '1.8' }}>
            Elite Arrows values player privacy. We only store match statistics, tournament data, and profile information required for league operations.
          </p>
        </div>
      )}
    </div>
  )
}
