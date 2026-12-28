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
        <p style={{ color: 'var(--text-muted)', fontSize: '1.05rem' }}>Your members-only central for official league rules, handbook guidelines, news, hall of fame, support, and Elite Pass benefits.</p>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', marginBottom: '30px', flexWrap: 'wrap' }}>
        {[
          { id: 'handbook', label: '📖 League Rules & Handbook' },
          { id: 'news', label: '📰 League News' },
          { id: 'hof', label: '⭐ Hall of Fame & POTM' },
          { id: 'support', label: '🛟 Support & Contact' },
          { id: 'membership', label: '👑 Elite Pass (£10/season)' },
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
      <div className="glass-card" style={{ padding: '35px', borderRadius: '20px', border: '1px solid rgba(139, 92, 246, 0.2)', background: 'rgba(15, 15, 25, 0.88)' }}>
        {activeTab === 'handbook' && (
          <div style={{ display: 'grid', gap: '30px', color: '#e2e8f0', lineHeight: '1.7' }}>
            <div style={{ borderBottom: '1px solid rgba(255,255,255,0.1)', paddingBottom: '15px' }}>
              <h2 style={{ color: 'var(--accent-purple)', fontWeight: 900, fontSize: '1.8rem', marginBottom: '8px' }}>Official Match Guidelines, Division Formats, & League Regulations</h2>
              <p style={{ color: 'var(--text-muted)' }}>Complete rulebook for Elite Arrows competitors.</p>
            </div>

            {/* 1. Division Match Formats & Settings */}
            <div style={{ background: 'rgba(255,255,255,0.03)', padding: '24px', borderRadius: '16px', borderLeft: '4px solid var(--accent-purple)' }}>
              <h3 style={{ fontWeight: 900, marginBottom: '14px', color: '#fff', fontSize: '1.25rem' }}>🎯 Division Match Formats & Settings</h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '16px', marginBottom: '20px' }}>
                <div className="glass" style={{ padding: '16px', borderRadius: '12px' }}>
                  <div style={{ fontWeight: 800, color: '#ec4899', marginBottom: '4px' }}>⚡ Pro League Division</div>
                  <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>Best of 12 Legs</div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>First to 7 wins, or 6–6 Draw. Filled by top finishers each season.</div>
                </div>
                <div className="glass" style={{ padding: '16px', borderRadius: '12px' }}>
                  <div style={{ fontWeight: 800, color: '#fbbf24', marginBottom: '4px' }}>👑 Elite Division</div>
                  <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>Best of 12 Legs</div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>First to 7 wins, or 6–6 Draw.</div>
                </div>
                <div className="glass" style={{ padding: '16px', borderRadius: '12px' }}>
                  <div style={{ fontWeight: 800, color: '#10b981', marginBottom: '4px' }}>❇️ Emerald Division</div>
                  <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>Best of 10 Legs</div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>First to 6 wins, or 5–5 Draw.</div>
                </div>
                <div className="glass" style={{ padding: '16px', borderRadius: '12px' }}>
                  <div style={{ fontWeight: 800, color: '#38bdf8', marginBottom: '4px' }}>💎 Diamond Division</div>
                  <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>Best of 8 Legs</div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>First to 5 wins, or 4–4 Draw.</div>
                </div>
                <div className="glass" style={{ padding: '16px', borderRadius: '12px' }}>
                  <div style={{ fontWeight: 800, color: '#818cf8', marginBottom: '4px' }}>💿 Platinum Division</div>
                  <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>Best of 8 Legs</div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>First to 5 wins, or 4–4 Draw.</div>
                </div>
              </div>

              <h4 style={{ color: '#fff', fontWeight: 800, marginTop: '16px', marginBottom: '8px' }}>⚙️ Universal Game Rules</h4>
              <ul style={{ paddingLeft: '20px', lineHeight: '1.8', color: 'var(--text-muted)' }}>
                <li><strong>Start Score:</strong> 501 SIDO (Straight In, Double Out).</li>
                <li><strong>First Throw:</strong> Players must Bull Up every time to decide who throws first in all league fixtures.</li>
                <li><strong>Game Timer:</strong> Match scorer/timer must be set to a minimum of 60 seconds.</li>
                <li><strong>Platform:</strong> Primary league platform is DartCounter. When creating games on DartCounter, you must select <strong>'Allow Spectators'</strong> so community members can watch your match if they wish to do so.</li>
              </ul>
            </div>

            {/* 2. Fixture Planning & Division Captains */}
            <div style={{ background: 'rgba(255,255,255,0.03)', padding: '24px', borderRadius: '16px', borderLeft: '4px solid var(--accent-purple)' }}>
              <h3 style={{ fontWeight: 900, marginBottom: '14px', color: '#fff', fontSize: '1.25rem' }}>💬 Fixture Planning & Division Captains</h3>
              <ul style={{ paddingLeft: '20px', lineHeight: '1.8', color: 'var(--text-muted)' }}>
                <li><strong>Division Captains:</strong> Assigned Admins responsible for scheduling overwatch and dispute handling. Captains are prominently displayed at the top banner of each division's Standings Table.</li>
                <li><strong>Match Planning:</strong> Arrange matches through WhatsApp division chats or dedicated planning channels by tagging your opponent (@theirname).</li>
                <li><strong>Non-Responsive Opponents:</strong> If an opponent is tagged on 3 separate days without reply, inform your Division Captain for an official warning.</li>
                <li><strong>Late Arrivals & No-Shows:</strong> Give at least 1 hour notice if running late or unable to play. Unnotified no-shows result in disputes resolved by Division Captains.</li>
              </ul>
            </div>

            {/* 3. Weekly Fixture Requirement */}
            <div style={{ background: 'rgba(255,255,255,0.03)', padding: '24px', borderRadius: '16px', borderLeft: '4px solid var(--accent-purple)' }}>
              <h3 style={{ fontWeight: 900, marginBottom: '14px', color: '#fff', fontSize: '1.25rem' }}>🗓️ Weekly Fixture Requirement</h3>
              <ul style={{ paddingLeft: '20px', lineHeight: '1.8', color: 'var(--text-muted)' }}>
                <li>Every player must play at least <strong>2 fixtures per week</strong> (weekday or weekend).</li>
                <li>Playing fewer than 2 games in a week without a valid reason results in a warning.</li>
                <li><strong>3 warnings = 1 Strike.</strong> 1 strike puts you on a final warning; 2 strikes results in immediate removal from the league and an official season ban. Serious offences result in an instant ban.</li>
              </ul>
            </div>

            {/* 4. Camera Setup & In-Game Etiquette */}
            <div style={{ background: 'rgba(255,255,255,0.03)', padding: '24px', borderRadius: '16px', borderLeft: '4px solid var(--accent-purple)' }}>
              <h3 style={{ fontWeight: 900, marginBottom: '14px', color: '#fff', fontSize: '1.25rem' }}>📷 Camera Setup & In-Game Etiquette</h3>
              <ul style={{ paddingLeft: '20px', lineHeight: '1.8', color: 'var(--text-muted)' }}>
                <li><strong>No Camera = No Game:</strong> Cameras must remain ON at all times during matches.</li>
                <li><strong>Camera Setup:</strong> Place camera at bullseye height approximately 1 meter away from the dartboard. Board and darts must be clearly visible.</li>
                <li><strong>High Scores & Checkouts:</strong> Darts over 100 and all double finishes must be shown clearly on camera.</li>
                <li><strong>No Practice Throwing:</strong> Throwing practice darts during your opponent's turn is strictly prohibited.</li>
              </ul>
            </div>

            {/* 5. Evaluated Forfeit Policy & Points System */}
            <div style={{ background: 'rgba(255,255,255,0.03)', padding: '24px', borderRadius: '16px', borderLeft: '4px solid var(--accent-purple)' }}>
              <h3 style={{ fontWeight: 900, marginBottom: '14px', color: '#fff', fontSize: '1.25rem' }}>📊 Scoring, Points, & Forfeit Policy</h3>
              <ul style={{ paddingLeft: '20px', lineHeight: '1.8', color: 'var(--text-muted)', marginBottom: '16px' }}>
                <li><strong>Leg Won:</strong> 1 Point | <strong>Match Win:</strong> 3 Points | <strong>Match Draw:</strong> 1 Point | <strong>Match Loss:</strong> 0 Points.</li>
                <li><strong>Example:</strong> Diamond Division BO8 5–3 win awards 5 (legs) + 3 (win) = 8 total points.</li>
                <li><strong>Forfeits:</strong> Unplayed fixtures from a dropout award max draw points for the winner's division (Elite 7 • Emerald 6 • Diamond 5 • Platinum 5 points), with 0 legs to the offender. Personal stats (180s, averages) are preserved.</li>
              </ul>
            </div>

            {/* 6. Player of the Month & Code of Conduct */}
            <div style={{ background: 'rgba(255,255,255,0.03)', padding: '24px', borderRadius: '16px', borderLeft: '4px solid var(--accent-purple)' }}>
              <h3 style={{ fontWeight: 900, marginBottom: '14px', color: '#fff', fontSize: '1.25rem' }}>🏆 Player of the Month & Code of Conduct</h3>
              <ul style={{ paddingLeft: '20px', lineHeight: '1.8', color: 'var(--text-muted)' }}>
                <li><strong>Voting Rules:</strong> Members vote for POTM in their own division. Zero tolerance for asking, begging, or campaigning for votes (results in disqualification or strike).</li>
                <li><strong>Zero Tolerance Policy:</strong> Absolute zero tolerance for racism, discrimination, bullying, harassment, cheating, score manipulation, or intentional rage-quitting. Serious offences result in an instant permanent ban.</li>
                <li><strong>Prize Eligibility:</strong> Players must complete at least 75% of division fixtures to be eligible for end-of-season prize pots.</li>
              </ul>
            </div>

            {/* 7. Privacy Policy & Terms */}
            <div style={{ background: 'rgba(255,255,255,0.03)', padding: '24px', borderRadius: '16px', borderLeft: '4px solid var(--accent-purple)' }}>
              <h3 style={{ fontWeight: 900, marginBottom: '14px', color: '#fff', fontSize: '1.25rem' }}>🔒 Privacy Policy & Terms of Participation</h3>
              <p style={{ color: 'var(--text-muted)', lineHeight: '1.7', marginBottom: '10px' }}>
                Elite Arrows ("we", "our") protects your personal and match data securely via Firebase with industry-standard encryption in compliance with GDPR rights (Access, Rectification, Erasure, Data Portability).
              </p>
              <p style={{ color: 'var(--text-muted)', lineHeight: '1.7', margin: 0 }}>
                <strong>Refund Policy:</strong> Elite Pass subscriptions are eligible for a full refund within 14 days of purchase, provided the user has not won tournament prizes. Contact: <strong>Rhyshowe2023@outlook.com</strong>.
              </p>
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

            <div style={{ maxWidth: '600px', margin: '0 auto', background: 'linear-gradient(135deg, rgba(139, 92, 246, 0.25), rgba(76, 29, 149, 0.35))', padding: '35px', borderRadius: '24px', border: '2px solid var(--accent-purple)', boxShadow: '0 15px 40px rgba(139, 92, 246, 0.3)' }}>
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
