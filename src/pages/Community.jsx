import { useState, useEffect } from 'react'
import { useAuth } from '../context/AuthContextInternal'
import { db, collection, getDocs } from '../firebase'
import { useNavigate } from 'react-router-dom'

export default function Community() {
  const [activeTab, setActiveTab] = useState('handbook')
  const { user, adminData } = useAuth()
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
          { id: 'membership', label: 'Elite Pass' },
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
            <h2 style={{ color: 'var(--accent-purple)', fontWeight: 900, marginBottom: '20px', fontSize: '1.8rem' }}>📖 Official League Handbook</h2>

            <div style={{ display: 'grid', gap: '24px' }}>
              <div style={{ background: 'rgba(255,255,255,0.03)', padding: '22px', borderRadius: '16px', borderLeft: '4px solid var(--accent-purple)' }}>
                <h3 style={{ fontWeight: 900, marginBottom: '10px', color: '#fff', fontSize: '1.2rem' }}>🎯 1. The Basics</h3>
                <p style={{ color: 'var(--text-muted)', lineHeight: '1.7' }}>
                  Elite Arrows is a full darts league in your pocket. You play real matches against real people, results are checked by admins, and everything feeds into your stats, division and league table — season after season.
                </p>
              </div>

              <div style={{ background: 'rgba(255,255,255,0.03)', padding: '22px', borderRadius: '16px', borderLeft: '4px solid var(--accent-purple)' }}>
                <h3 style={{ fontWeight: 900, marginBottom: '10px', color: '#fff', fontSize: '1.2rem' }}>🗓️ 2. A Season in 5 Steps</h3>
                <ol style={{ color: 'var(--text-muted)', lineHeight: '1.8', paddingLeft: '20px', margin: 0 }}>
                  <li><strong>Join & get placed:</strong> Create your account and enter your 3-dart average to be placed in a fair division.</li>
                  <li><strong>Meet your division:</strong> Play one league match against every other player in your division each season.</li>
                  <li><strong>Arrange & play:</strong> Use the schedule or chat to agree a time, step up to the oche, and play out the legs.</li>
                  <li><strong>Submit the result:</strong> Add legs won for both players, attach your proof screenshot, and hit submit.</li>
                  <li><strong>Watch the table move:</strong> Win your division or an official cup and your name goes into the Hall of Fame and prize pool.</li>
                </ol>
              </div>

              <div style={{ background: 'rgba(255,255,255,0.03)', padding: '22px', borderRadius: '16px', borderLeft: '4px solid var(--accent-purple)' }}>
                <h3 style={{ fontWeight: 900, marginBottom: '10px', color: '#fff', fontSize: '1.2rem' }}>⚖️ 3. Fair Play, DartCounter & Rules</h3>
                <ul style={{ color: 'var(--text-muted)', lineHeight: '1.8', paddingLeft: '20px', margin: 0 }}>
                  <li><strong>Cameras ON at all times:</strong> Bullseye height, ~1m away, clearly showing board and player.</li>
                  <li><strong>Allow Spectators:</strong> When creating games on DartCounter, you must select <strong>'Allow Spectators'</strong> so community members can watch matches.</li>
                  <li><strong>Strict Prohibition:</strong> No practice throws during your opponent's turn.</li>
                  <li><strong>Result Proof:</strong> Every league result requires a screenshot proof attachment.</li>
                </ul>
              </div>

              <div style={{ background: 'rgba(255,255,255,0.03)', padding: '22px', borderRadius: '16px', borderLeft: '4px solid var(--accent-purple)' }}>
                <h3 style={{ fontWeight: 900, marginBottom: '10px', color: '#fff', fontSize: '1.2rem' }}>🏆 4. Cups & Tournaments</h3>
                <p style={{ color: 'var(--text-muted)', lineHeight: '1.7', margin: 0 }}>
                  Cups are knockout tournaments. You pay an entry fee which goes directly into the prize pot, win your tie to advance through the rounds, and the last player standing takes the pot.
                </p>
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
            <h2 style={{ color: 'var(--accent-purple)', fontWeight: 900, marginBottom: '20px', fontSize: '1.8rem' }}>👑 Elite Pass Membership</h2>
            <p style={{ color: 'var(--text-muted)', marginBottom: '30px' }}>Unlock the ultimate competitive darts experience with full Elite Pass privileges.</p>

            <div style={{ maxW: '600px', margin: '0 auto', background: 'linear-gradient(135deg, rgba(139, 92, 246, 0.25), rgba(76, 29, 149, 0.35))', padding: '35px', borderRadius: '24px', border: '2px solid var(--accent-purple)', boxShadow: '0 15px 40px rgba(139, 92, 246, 0.3)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', flexWrap: 'wrap', gap: '10px' }}>
                <h3 style={{ color: '#fbbf24', fontWeight: 900, fontSize: '1.8rem', margin: 0 }}>Elite Pass</h3>
                <div style={{ fontSize: '2.2rem', fontWeight: 900, color: '#fff' }}>£10 <span style={{ fontSize: '1rem', color: 'var(--text-muted)' }}>/ season</span></div>
              </div>

              <p style={{ color: '#e2e8f0', lineHeight: '1.7', marginBottom: '20px' }}>
                The Elite Pass is your all-access key to competitive league matches, official cups, and advanced player analytics.
              </p>

              <h4 style={{ color: '#fff', fontWeight: 800, marginBottom: '12px' }}>What You Get:</h4>
              <ul style={{ color: '#e2e8f0', lineHeight: '2', listStyleType: 'disc', paddingLeft: '20px', marginBottom: '30px' }}>
                <li><strong>Priority Division Seeding:</strong> Guaranteed placement in competitive skill-matched tiers.</li>
                <li><strong>Exclusive Elite Pass Badge & Crown:</strong> Stand out on leaderboards and profile cards with golden crown styling.</li>
                <li><strong>Advanced Statistics & Heatmaps:</strong> Deep dive into your scoring trends, leg conversion rates, and match stats.</li>
                <li><strong>VIP Support & Tournament Entry:</strong> Direct support line and priority access to all prize-pot cup tournaments.</li>
              </ul>

              <button onClick={() => navigate('/subscription')} className="btn btn-primary" style={{ width: '100%', fontWeight: 900, background: 'var(--accent-purple)', padding: '14px', borderRadius: '14px', fontSize: '1.1rem' }}>Get Elite Pass (£10 / season)</button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
