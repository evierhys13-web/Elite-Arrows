import { useState, useEffect } from 'react'
import { useAuth } from '../context/AuthContextInternal'
import { db, collection, getDocs } from '../firebase'
import { useNavigate } from 'react-router-dom'

export default function Community() {
  const [activeTab, setActiveTab] = useState('handbook')
  const { user } = useAuth()
  const navigate = useNavigate()

  const [news, setNews] = useState([])
  const [hallOfFame, setHallOfFame] = useState([])
  const [loadingNews, setLoadingNews] = useState(false)

  useEffect(() => {
    const fetchCommunityData = async () => {
      setLoadingNews(true)
      try {
        const [newsSnap, hofSnap] = await Promise.all([
          getDocs(collection(db, 'news')),
          getDocs(collection(db, 'hallOfFame'))
        ])
        setNews(newsSnap.docs.map(d => ({ id: d.id, ...d.data() })))
        setHallOfFame(hofSnap.docs.map(d => ({ id: d.id, ...d.data() })).filter(e => e.visible !== false))
      } catch (e) {
        console.error('Error fetching community data:', e)
      } finally {
        setLoadingNews(false)
      }
    }
    fetchCommunityData()
  }, [])

  return (
    <div className="container" style={{ padding: '30px 20px', maxWidth: '1200px', margin: '0 auto' }}>
      <div style={{ marginBottom: '30px', textAlign: 'center' }}>
        <h1 className="text-gradient" style={{ fontSize: '2.5rem', fontWeight: 900, marginBottom: '10px' }}>Elite Arrows Community Hub</h1>
        <p style={{ color: 'var(--text-muted)', fontSize: '1.05rem' }}>Your members-only central for league rules, news, hall of fame, support, and Elite Pass benefits.</p>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', marginBottom: '30px', flexWrap: 'wrap' }}>
        {[
          { id: 'handbook', label: 'League Handbook & Rules' },
          { id: 'news', label: 'League News' },
          { id: 'hof', label: 'Hall of Fame & POTM' },
          { id: 'support', label: 'Support & Contact' },
          { id: 'membership', label: 'Elite Pass & Membership' },
        ].map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`btn ${activeTab === tab.id ? 'btn-primary' : 'btn-secondary'}`}
            style={{ fontWeight: 800, padding: '10px 20px', borderRadius: '12px' }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div className="glass-card" style={{ padding: '30px', borderRadius: '20px', border: '1px solid rgba(139, 92, 246, 0.2)', background: 'rgba(15, 15, 25, 0.85)' }}>
        {activeTab === 'handbook' && (
          <div>
            <h2 style={{ color: 'var(--accent-purple)', fontWeight: 900, marginBottom: '20px', fontSize: '1.8rem' }}>📖 League Handbook & Guidelines</h2>

            <div style={{ display: 'grid', gap: '20px' }}>
              <div style={{ background: 'rgba(255,255,255,0.03)', padding: '20px', borderRadius: '14px', borderLeft: '4px solid var(--accent-purple)' }}>
                <h3 style={{ fontWeight: 800, marginBottom: '8px', color: '#fff' }}>1. Divisions & Match Formats</h3>
                <p style={{ color: 'var(--text-muted)', lineHeight: '1.6' }}>Players compete in structured divisions (Elite, Premier, Championship, etc.). Each season consists of home/away matches or round-robin fixtures as outlined per season structure. Game format is best of legs / sets on DartCounter.</p>
              </div>

              <div style={{ background: 'rgba(255,255,255,0.03)', padding: '20px', borderRadius: '14px', borderLeft: '4px solid var(--accent-purple)' }}>
                <h3 style={{ fontWeight: 800, marginBottom: '8px', color: '#fff' }}>2. Match Rules on DartCounter</h3>
                <p style={{ color: 'var(--text-muted)', lineHeight: '1.6' }}>All league matches must be played online via DartCounter with video/cam verification recommended. Match timer must be set to minimum 60 seconds per throw.</p>
              </div>

              <div style={{ background: 'rgba(255,255,255,0.03)', padding: '20px', borderRadius: '14px', borderLeft: '4px solid var(--accent-purple)' }}>
                <h3 style={{ fontWeight: 800, marginBottom: '8px', color: '#fff' }}>3. Arranging Fixtures & Deadlines</h3>
                <p style={{ color: 'var(--text-muted)', lineHeight: '1.6' }}>Players are responsible for scheduling weekly fixtures with their division opponents via WhatsApp or Discord. All league fixtures must be played and submitted by the official season end date.</p>
              </div>

              <div style={{ background: 'rgba(255,255,255,0.03)', padding: '20px', borderRadius: '14px', borderLeft: '4px solid var(--accent-purple)' }}>
                <h3 style={{ fontWeight: 800, marginBottom: '8px', color: '#fff' }}>4. Points, Promotions & Relegations</h3>
                <p style={{ color: 'var(--text-muted)', lineHeight: '1.6' }}>Win = 3 points, Draw = 1 point, Loss = 0 points. At the conclusion of each season, top 2 players promote and bottom 2 players relegate (subject to division sizing rules).</p>
              </div>

              <div style={{ background: 'rgba(255,255,255,0.03)', padding: '20px', borderRadius: '14px', borderLeft: '4px solid var(--accent-purple)' }}>
                <h3 style={{ fontWeight: 800, marginBottom: '8px', color: '#fff' }}>5. Code of Conduct & Fair Play</h3>
                <p style={{ color: 'var(--text-muted)', lineHeight: '1.6' }}>Respect among all competitors is paramount. Abusive language, unsportsmanlike conduct, or deliberate score manipulation will result in warnings, strikes, or immediate bans.</p>
              </div>

              <div style={{ background: 'rgba(255,255,255,0.03)', padding: '20px', borderRadius: '14px', borderLeft: '4px solid var(--accent-purple)' }}>
                <h3 style={{ fontWeight: 800, marginBottom: '8px', color: '#fff' }}>6. Result Proof & Verification</h3>
                <p style={{ color: 'var(--text-muted)', lineHeight: '1.6' }}>Submit scores immediately after match completion using the Submit Score portal. Attach DartCounter screenshots as proof. Admins review and approve results daily.</p>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'news' && (
          <div>
            <h2 style={{ color: 'var(--accent-purple)', fontWeight: 900, marginBottom: '20px', fontSize: '1.8rem' }}>📰 League News & Announcements</h2>
            {news.length === 0 ? (
              <p style={{ color: 'var(--text-muted)' }}>No announcements posted yet.</p>
            ) : (
              <div style={{ display: 'grid', gap: '20px' }}>
                {news.map(item => (
                  <div key={item.id} style={{ background: 'rgba(255,255,255,0.04)', padding: '20px', borderRadius: '16px', border: '1px solid rgba(255,255,255,0.08)' }}>
                    <h3 style={{ color: '#fff', fontWeight: 800, marginBottom: '8px' }}>{item.title}</h3>
                    <p style={{ color: 'var(--text-muted)', lineHeight: '1.6' }}>{item.content || item.description}</p>
                    <span style={{ fontSize: '0.8rem', color: 'var(--accent-purple)', fontWeight: 700, marginTop: '12px', display: 'inline-block' }}>{item.date || 'Recent'}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'hof' && (
          <div>
            <h2 style={{ color: 'var(--accent-purple)', fontWeight: 900, marginBottom: '20px', fontSize: '1.8rem' }}>⭐ Hall of Fame & Player of the Month</h2>
            <p style={{ color: 'var(--text-muted)', marginBottom: '20px' }}>Celebrating legendary champions, cup winners, and standout performers across Elite Arrows seasons.</p>
            {hallOfFame.length === 0 ? (
              <p style={{ color: 'var(--text-muted)' }}>Hall of fame records are being updated for the current season.</p>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '20px' }}>
                {hallOfFame.map(entry => (
                  <div key={entry.id} style={{ background: 'rgba(255,255,255,0.04)', padding: '20px', borderRadius: '16px', textAlign: 'center', border: '1px solid rgba(139, 92, 246, 0.3)' }}>
                    <h3 style={{ color: '#fbbf24', fontWeight: 900, marginBottom: '6px' }}>{entry.title || entry.seasonName}</h3>
                    <p style={{ color: '#fff', fontWeight: 800, fontSize: '1.1rem', marginBottom: '8px' }}>{entry.playerName || entry.winner}</p>
                    <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>{entry.description || entry.category}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'support' && (
          <div>
            <h2 style={{ color: 'var(--accent-purple)', fontWeight: 900, marginBottom: '20px', fontSize: '1.8rem' }}>🛟 Support & Contact</h2>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '20px' }}>
              <div style={{ background: 'rgba(255,255,255,0.04)', padding: '25px', borderRadius: '16px' }}>
                <h3 style={{ color: '#fff', fontWeight: 800, marginBottom: '12px' }}>Community Channels</h3>
                <p style={{ color: 'var(--text-muted)', lineHeight: '1.6', marginBottom: '16px' }}>Join our active WhatsApp and Discord communities to chat with players, arrange matches, and get instant updates.</p>
                <button onClick={() => navigate('/contact')} className="btn btn-secondary" style={{ fontWeight: 800 }}>Contact League Team</button>
              </div>
              <div style={{ background: 'rgba(255,255,255,0.04)', padding: '25px', borderRadius: '16px' }}>
                <h3 style={{ color: '#fff', fontWeight: 800, marginBottom: '12px' }}>Accessibility & Donations</h3>
                <p style={{ color: 'var(--text-muted)', lineHeight: '1.6', marginBottom: '16px' }}>Support server hosting and prize pools. Contributions help keep Elite Arrows running smoothly for everyone.</p>
                <button onClick={() => navigate('/donations')} className="btn btn-secondary" style={{ fontWeight: 800 }}>Support & Donate</button>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'membership' && (
          <div>
            <h2 style={{ color: 'var(--accent-purple)', fontWeight: 900, marginBottom: '20px', fontSize: '1.8rem' }}>👑 Elite Pass & Membership</h2>
            <p style={{ color: 'var(--text-muted)', marginBottom: '30px' }}>Unlock the ultimate competitive darts experience with Elite Pass privileges.</p>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '25px' }}>
              <div style={{ background: 'rgba(255,255,255,0.03)', padding: '30px', borderRadius: '20px', border: '1px solid rgba(255,255,255,0.1)' }}>
                <h3 style={{ color: '#94a3b8', fontWeight: 900, fontSize: '1.5rem', marginBottom: '10px' }}>Free Member</h3>
                <div style={{ fontSize: '2rem', fontWeight: 900, color: '#fff', marginBottom: '20px' }}>£0 <span style={{ fontSize: '1rem', color: 'var(--text-muted)' }}>/ season</span></div>
                <ul style={{ color: 'var(--text-muted)', lineHeight: '2', listStyleType: 'disc', paddingLeft: '20px', marginBottom: '30px' }}>
                  <li>Standard League Access</li>
                  <li>Basic Match Submission</li>
                  <li>Leaderboard Viewing</li>
                  <li>Public Community Chat</li>
                </ul>
                <button disabled className="btn btn-secondary" style={{ width: '100%', fontWeight: 800, opacity: 0.6 }}>Current Plan</button>
              </div>

              <div style={{ background: 'linear-gradient(135deg, rgba(139, 92, 246, 0.25), rgba(76, 29, 149, 0.35))', padding: '30px', borderRadius: '20px', border: '2px solid var(--accent-purple)', boxShadow: '0 10px 30px rgba(139, 92, 246, 0.3)' }}>
                <h3 style={{ color: '#fbbf24', fontWeight: 900, fontSize: '1.5rem', marginBottom: '10px' }}>Elite Pass</h3>
                <div style={{ fontSize: '2rem', fontWeight: 900, color: '#fff', marginBottom: '20px' }}>£4.99 <span style={{ fontSize: '1rem', color: 'var(--text-muted)' }}>/ season</span></div>
                <ul style={{ color: '#fff', lineHeight: '2', listStyleType: 'disc', paddingLeft: '20px', marginBottom: '30px' }}>
                  <li>Priority Division Seeding</li>
                  <li>Exclusive Elite Pass Badge & Crown</li>
                  <li>Advanced Statistics & Heatmaps</li>
                  <li>VIP Support & Tournament Entry</li>
                </ul>
                <button onClick={() => navigate('/subscription')} className="btn btn-primary" style={{ width: '100%', fontWeight: 900, background: 'var(--accent-purple)' }}>Get Elite Pass</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
