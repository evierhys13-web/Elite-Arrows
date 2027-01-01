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
          { id: 'handbook', label: '📖 League Rules' },
          { id: 'conduct', label: '🤝 Respect & Conduct' },
          { id: 'privacy', label: '🔒 Privacy Policy' },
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
              <h2 style={{ color: 'var(--accent-purple)', fontWeight: 900, fontSize: '1.8rem', marginBottom: '8px' }}>League Rules</h2>
              <p style={{ color: 'var(--text-muted)' }}>Official match guidelines, division formats, and league regulations for Elite Arrows</p>
            </div>

            {/* 1. Division Match Formats & Settings */}
            <div style={{ background: 'rgba(255,255,255,0.03)', padding: '24px', borderRadius: '16px', borderLeft: '4px solid var(--accent-purple)' }}>
              <h3 style={{ fontWeight: 900, marginBottom: '14px', color: '#fff', fontSize: '1.25rem' }}>🎯 Division Match Formats & Settings</h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '16px', marginBottom: '20px' }}>
                <div className="glass" style={{ padding: '16px', borderRadius: '12px' }}>
                  <div style={{ fontWeight: 800, color: '#ec4899', marginBottom: '4px' }}>👑 Premier Division</div>
                  <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>Best of 12 Legs</div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>First to 7 wins, or 6–6 Draw. Top tier division in Elite Arrows.</div>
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
                <li><strong>Platform:</strong> Primary league platform is DartCounter. When creating games on DartCounter, you must select <strong>'Allow Spectators'</strong> in order for anyone to be able to watch. Please ensure this is selected so other players within the community can watch your match if they wish to do so.</li>
              </ul>
            </div>

            {/* 2. Fixture Planning & Division Captains */}
            <div style={{ background: 'rgba(255,255,255,0.03)', padding: '24px', borderRadius: '16px', borderLeft: '4px solid var(--accent-purple)' }}>
              <h3 style={{ fontWeight: 900, marginBottom: '14px', color: '#fff', fontSize: '1.25rem' }}>💬 Fixture Planning & Division Captains</h3>
              <ul style={{ paddingLeft: '20px', lineHeight: '1.8', color: 'var(--text-muted)' }}>
                <li><strong>🛡️ Division Captains:</strong> Each division has assigned Division Captains (Admins) responsible for scheduling overwatch and dispute handling. Division Captains are prominently displayed at the top banner of each division's Standings Table.</li>
                <li><strong>📅 Match Planning & Non-Responsive Protocol:</strong> Arrange matches through WhatsApp division chats or dedicated planning channels by tagging your opponent (@theirname).</li>
                <li><strong>Non-Responsive Opponents:</strong> If an opponent is tagged on 3 separate days without reply, inform your Division Captain. The captain will issue them a warning.</li>
                <li><strong>Late Arrivals:</strong> Provide at least 1 hour notice if running late. Arriving late without notice results in a warning.</li>
                <li><strong>No-Show Rule:</strong> Give your opponent at least 1 hour notice if you cannot make your fixture. If no notice was given and the match cannot be played, the punctual player must dispute the no-show with their Division Captain.</li>
              </ul>
            </div>

            {/* 3. Weekly Fixture Requirement */}
            <div style={{ background: 'rgba(255,255,255,0.03)', padding: '24px', borderRadius: '16px', borderLeft: '4px solid var(--accent-purple)' }}>
              <h3 style={{ fontWeight: 900, marginBottom: '14px', color: '#fff', fontSize: '1.25rem' }}>🗓️ Weekly Fixture Requirement</h3>
              <ul style={{ paddingLeft: '20px', lineHeight: '1.8', color: 'var(--text-muted)' }}>
                <li>Every player must play at least <strong>2 fixtures per week</strong>.</li>
                <li>Fixtures can be played on <strong>any day of the week – weekday or weekend</strong>, as long as you complete at least 2 games every week.</li>
                <li>If you have a valid reason for playing fewer than 2 fixtures in a week, you must notify your <strong>Division Captain</strong> and it must be addressed to all players in your division.</li>
                <li>Playing fewer than 2 games in a week without a valid reason results in a warning. <strong>3 warnings = 1 Strike.</strong></li>
                <li><strong>1 strike</strong> puts you on a final official warning; <strong>2 strikes</strong> results in immediate removal from the league and an official season ban.</li>
                <li><strong>Serious (major) offences result in an instant ban</strong> (see the Warnings & Strike Policy below).</li>
              </ul>
            </div>

            {/* 4. Camera Setup & In-Game Etiquette */}
            <div style={{ background: 'rgba(255,255,255,0.03)', padding: '24px', borderRadius: '16px', borderLeft: '4px solid var(--accent-purple)' }}>
              <h3 style={{ fontWeight: 900, marginBottom: '14px', color: '#fff', fontSize: '1.25rem' }}>📷 Camera Setup & In-Game Etiquette</h3>
              <ul style={{ paddingLeft: '20px', lineHeight: '1.8', color: 'var(--text-muted)' }}>
                <li><strong>📹 Camera Requirements:</strong>
                  <ul style={{ paddingLeft: '20px', marginTop: '4px' }}>
                    <li><strong>No Camera = No Game:</strong> Cameras must remain ON at all times during matches. If a camera fails, pause immediately until resolved.</li>
                    <li><strong>Camera Setup:</strong> Place camera at bullseye height approximately 1 meter away from the dartboard. Board and darts must be clearly visible.</li>
                  </ul>
                </li>
                <li style={{ marginTop: '8px' }}><strong>🎯 Board & Darts Scoring Etiquette:</strong>
                  <ul style={{ paddingLeft: '20px', marginTop: '4px' }}>
                    <li><strong>High Scores (&gt;100):</strong> Darts scoring over 100 must be pointed out clearly on camera for your opponent.</li>
                    <li><strong>Obscured Darts:</strong> If a dart obscures another high-scoring dart, remove the obscuring dart so your opponent can verify the score.</li>
                    <li><strong>Checkouts & Doubles:</strong> ALL double finishes (and trebles forming checkouts) must be shown clearly on camera.</li>
                    <li><strong>Target Omni Scoring:</strong> Permitted. Any counting errors MUST be rectified BEFORE removing darts from the board. Opponents must have access to camera view.</li>
                    <li><strong>🚫 No Practice Throwing:</strong> Throwing practice darts during your opponent's turn is strictly prohibited. You must wait until your opponent enters their score and the camera switches.</li>
                  </ul>
                </li>
              </ul>
            </div>

            {/* 5. Evaluated Forfeit Policy */}
            <div style={{ background: 'rgba(255,255,255,0.03)', padding: '24px', borderRadius: '16px', borderLeft: '4px solid var(--accent-purple)' }}>
              <h3 style={{ fontWeight: 900, marginBottom: '14px', color: '#fff', fontSize: '1.25rem' }}>🏳️ Evaluated Forfeit Policy</h3>
              <ul style={{ paddingLeft: '20px', lineHeight: '1.8', color: 'var(--text-muted)' }}>
                <li><strong>📊 Forfeit Award Rules (Max Draw Points):</strong> When a player forfeits or drops out mid-season, remaining unplayed fixtures award the maximum points for a draw in the winner's division, with 0 legs awarded. Forfeit awards are per division: <strong>Elite 7 • Emerald 6 • Diamond 5 • Platinum 5</strong> points to the winner (non-offenders). The offending player receives 0 points and 0 legs.</li>
                <li><strong>Match Logs & Stats Preserved:</strong> All previously played matches remain logged in Match History/Logs and personal statistics (180s, high checkouts, 3-dart averages) are fully preserved for non-offending opponents.</li>
                <li><strong>Rescheduling Protection:</strong> If a player communicates around match time (±15 mins), the fixture MUST be rescheduled rather than declared an immediate forfeit.</li>
              </ul>
            </div>

            {/* 6. Warnings & Strike Policy */}
            <div style={{ background: 'rgba(255,255,255,0.03)', padding: '24px', borderRadius: '16px', borderLeft: '4px solid var(--accent-purple)' }}>
              <h3 style={{ fontWeight: 900, marginBottom: '14px', color: '#fff', fontSize: '1.25rem' }}>⚠️ Warnings & Strike Policy</h3>
              <ul style={{ paddingLeft: '20px', lineHeight: '1.8', color: 'var(--text-muted)' }}>
                <li><strong>3 Warnings = 1 Strike.</strong> Warnings are issued for playing fewer than 2 fixtures in a week without a valid reason (see Weekly Fixture Requirement) plus conduct offences.</li>
                <li><strong>Strike Policy:</strong> Receiving 1 strike results in immediate removal from the league and a 1-month ban. (1 strike puts you on a final official warning; 2 strikes results in immediate removal from the league and an official season ban).</li>
                <li><strong>Serious offences (cheating, score manipulation, abuse, harassment, rage-quitting) result in an instant ban.</strong></li>
              </ul>
            </div>

            {/* 7. In-Game Dispute Resolution & Recording */}
            <div style={{ background: 'rgba(255,255,255,0.03)', padding: '24px', borderRadius: '16px', borderLeft: '4px solid var(--accent-purple)' }}>
              <h3 style={{ fontWeight: 900, marginBottom: '14px', color: '#fff', fontSize: '1.25rem' }}>⚖️ In-Game Dispute Resolution & Recording</h3>
              <ul style={{ paddingLeft: '20px', lineHeight: '1.8', color: 'var(--text-muted)' }}>
                <li><strong>🚨 4-Step In-Game Dispute Sequence:</strong> If an issue occurs during a live match, follow this exact sequence:
                  <ol style={{ paddingLeft: '20px', marginTop: '6px' }}>
                    <li><strong>Screenshot:</strong> Take a screenshot of the issue immediately.</li>
                    <li><strong>Pause:</strong> Pause the game immediately.</li>
                    <li><strong>In-Game Message:</strong> Message your opponent in-game explaining the issue and screenshot the message.</li>
                    <li><strong>Exit & Report:</strong> If unresolved or if the opponent disagrees, exit the game immediately and report to your Division Captain. Do NOT complete the match or argue online.</li>
                  </ol>
                </li>
                <li style={{ marginTop: '10px' }}><strong>🎥 Game Recording Policy:</strong> Game recording is optional and not enforced for standard match play. However, video recording is required to support any formal dispute raised with a Division Captain or Admin. Result submissions must be submitted by the winner within 4 hours of match completion.</li>
              </ul>
            </div>

            {/* 8. Scoring & League Points System */}
            <div style={{ background: 'rgba(255,255,255,0.03)', padding: '24px', borderRadius: '16px', borderLeft: '4px solid var(--accent-purple)' }}>
              <h3 style={{ fontWeight: 900, marginBottom: '14px', color: '#fff', fontSize: '1.25rem' }}>📊 Scoring & League Points System</h3>
              <p style={{ color: 'var(--text-muted)', marginBottom: '10px' }}>
                League points are earned through legs won plus match outcome points:
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '12px', marginBottom: '12px' }}>
                <div className="glass" style={{ padding: '12px', textAlign: 'center' }}>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Leg Won</div>
                  <div style={{ fontWeight: 800 }}>1 Point</div>
                </div>
                <div className="glass" style={{ padding: '12px', textAlign: 'center' }}>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Match Win</div>
                  <div style={{ fontWeight: 800, color: 'var(--success)' }}>3 Points</div>
                </div>
                <div className="glass" style={{ padding: '12px', textAlign: 'center' }}>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Match Draw</div>
                  <div style={{ fontWeight: 800, color: '#fbbf24' }}>1 Point</div>
                </div>
                <div className="glass" style={{ padding: '12px', textAlign: 'center' }}>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Match Loss</div>
                  <div style={{ fontWeight: 800 }}>0 Points</div>
                </div>
              </div>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>
                So it is 1 point per leg won, plus 3 points for a win, 1 point for a draw, and 0 points for a loss. Example (Diamond Division BO8): a 5–3 win awards 5 (legs) + 3 (win) = 8 total points. Forfeit wins award the maximum draw points for your division (see the Evaluated Forfeit Policy).
              </p>
            </div>

            {/* 9. Player of the Month */}
            <div style={{ background: 'rgba(255,255,255,0.03)', padding: '24px', borderRadius: '16px', borderLeft: '4px solid var(--accent-purple)' }}>
              <h3 style={{ fontWeight: 900, marginBottom: '14px', color: '#fff', fontSize: '1.25rem' }}>🏆 Player of the Month</h3>
              <ul style={{ paddingLeft: '20px', lineHeight: '1.8', color: 'var(--text-muted)' }}>
                <li><strong>🗳️ Voting Rules:</strong> Members vote for the Player of the Month in each division — the standings leader isn't automatically the winner. Every member casts one vote per division.
                  <ul style={{ paddingLeft: '20px', marginTop: '4px' }}>
                    <li><strong>Vote in Your Own Division Only:</strong> You can only vote for players in your own division — you cannot vote for someone in a different division.</li>
                    <li>Votes are cast privately through the Player of the Month page in the app.</li>
                    <li><strong>No Asking, No Begging:</strong> Players must not ask, beg, or campaign for votes — this includes tagging members, posting in division WhatsApp groups, or sending private messages asking to be voted for.</li>
                  </ul>
                </li>
                <li style={{ marginTop: '8px' }}><strong>🚫 Vote Solicitation Consequences:</strong> Vote solicitation is treated as a conduct offence and falls under the Warnings & Strike Policy. Votes may be disregarded — any votes gathered through asking or begging can be removed, and the player can be made ineligible for that month's award. Repeated offences can result in a strike; 2 strikes leads to dismissal from the league, and serious offences result in an instant ban.</li>
              </ul>
            </div>

            {/* 10. Code of Conduct & Prize Eligibility */}
            <div style={{ background: 'rgba(255,255,255,0.03)', padding: '24px', borderRadius: '16px', borderLeft: '4px solid var(--accent-purple)' }}>
              <h3 style={{ fontWeight: 900, marginBottom: '14px', color: '#fff', fontSize: '1.25rem' }}>🛡️ Code of Conduct & Prize Eligibility</h3>
              <p style={{ color: 'var(--text-muted)', marginBottom: '8px' }}>Elite Arrows maintains a <strong>Zero Tolerance Policy</strong> for the following:</p>
              <ul style={{ paddingLeft: '20px', color: 'var(--text-muted)', lineHeight: '1.8', marginBottom: '12px' }}>
                <li>Cheating, score manipulation, or intentionally obscuring darts.</li>
                <li>Toxic behavior, bullying, or harassment in public or private channels.</li>
                <li>Intentional disconnection or rage-quitting during live matches.</li>
              </ul>
              <p style={{ color: 'var(--text-muted)', lineHeight: '1.8' }}>
                <strong>Consequences:</strong> Breaking these rules results in an official warning; 3 warnings = 1 strike, and 2 strikes results in dismissal from the league. Serious offences result in an instant ban. No second chances — seriously abusive behaviour results in a permanent community ban until you prove you can behave.<br />
                <strong>Respect & Conduct:</strong> See the full guidelines on <button onClick={() => setActiveTab('conduct')} style={{ background: 'none', border: 'none', color: 'var(--accent-purple)', textDecoration: 'underline', cursor: 'pointer', padding: 0, fontWeight: 700 }}>Respect & Conduct</button> — how we treat each other, how banter should be used, and our zero tolerance on racism and discrimination.<br />
                <strong>Division Titles & Prizes:</strong> The <strong>top 3 finishers</strong> in each division earn prize money rewards (TBD), and the <strong>top 2 players</strong> earn automatic promotion to the higher division. The Premier Division is filled by top Elite Division players each season and assigned by the admins.<br />
                <strong>Prize Eligibility:</strong> To be eligible for season prizes, players must have completed at least 75% of their division fixtures.
              </p>
            </div>
          </div>
        )}

        {activeTab === 'conduct' && (
          <div style={{ display: 'grid', gap: '30px', color: '#e2e8f0', lineHeight: '1.7' }}>
            <div style={{ borderBottom: '1px solid rgba(255,255,255,0.1)', paddingBottom: '15px' }}>
              <h2 style={{ color: 'var(--accent-purple)', fontWeight: 900, fontSize: '1.8rem', marginBottom: '8px' }}>Respect and Conduct</h2>
              <p style={{ color: 'var(--text-muted)' }}>How we treat each other — members and admins alike — so our community stays friendly for everyone</p>
            </div>

            {/* 1. Respect Everyone, Always */}
            <div style={{ background: 'rgba(255,255,255,0.03)', padding: '24px', borderRadius: '16px', borderLeft: '4px solid var(--accent-purple)' }}>
              <h3 style={{ fontWeight: 900, marginBottom: '14px', color: '#fff', fontSize: '1.25rem' }}>🤝 Respect Everyone, Always</h3>
              <p style={{ color: 'var(--text-muted)', lineHeight: '1.8' }}>
                Elite Arrows is built on one simple rule: <strong>treat every member exactly how you want to be treated</strong> — whether that's on the oche, in the WhatsApp groups, or in the app. Every player, every admin, every level. Competition is the point, disrespect never is.
              </p>
              <ul style={{ paddingLeft: '20px', color: 'var(--text-muted)', lineHeight: '1.8', marginTop: '10px' }}>
                <li>Celebrate your wins, cheer people on, and shake the loss off — win or lose, the respect stays the same.</li>
                <li>Newer players deserve the same courtesy as league champions. Every darter started somewhere.</li>
                <li>If you have a problem with someone, keep it private and calm — take it to the admins, not into the group chats.</li>
              </ul>
            </div>

            {/* 2. Banter Guidelines */}
            <div style={{ background: 'rgba(255,255,255,0.03)', padding: '24px', borderRadius: '16px', borderLeft: '4px solid var(--accent-purple)' }}>
              <h3 style={{ fontWeight: 900, marginBottom: '14px', color: '#fff', fontSize: '1.25rem' }}>😄 Banter: Have It, Keep It Friendly</h3>
              <p style={{ color: 'var(--text-muted)', lineHeight: '1.8', marginBottom: '12px' }}>
                A good wind-up before a match is part of the fun — as long as it's clearly banter. The rule of thumb: if the boot were on the other foot, would you be laughing too?
              </p>
              <h4 style={{ color: '#fff', fontWeight: 800, marginBottom: '6px' }}>✅ Good Banter</h4>
              <ul style={{ paddingLeft: '20px', color: 'var(--text-muted)', lineHeight: '1.8', marginBottom: '12px' }}>
                <li>Playful digs about choke-outs, lost checkouts, or that one 26 in a worldie of a leg.</li>
                <li>Funny post-match messages in good spirits — and only when both sides can smile about it.</li>
                <li>Friendly rivalry between divisions and clubs. Bring it on.</li>
              </ul>
              <h4 style={{ color: '#fff', fontWeight: 800, marginBottom: '6px' }}>❌ Not Banter (Never Acceptable)</h4>
              <ul style={{ paddingLeft: '20px', color: 'var(--text-muted)', lineHeight: '1.8', marginBottom: '12px' }}>
                <li>Insults aimed at a person rather than their darts.</li>
                <li>Targeting the same player again and again until it stops being funny.</li>
                <li>Banter that carries on after someone says "that's enough" — a no always means no.</li>
                <li>Winding a player up mid-match in a way that tilts or upsets them.</li>
              </ul>
              <h4 style={{ color: '#fff', fontWeight: 800, marginBottom: '6px' }}>🛑 Know When The Joke Stops</h4>
              <p style={{ color: 'var(--text-muted)', lineHeight: '1.8', margin: 0 }}>
                Banter is only banter while both players are enjoying it. The moment someone says they're not comfortable, you drop it immediately — no "it was just a joke", no excuses. Continuing after being asked to stop turns banter into bullying, and that is a conduct offence.
              </p>
            </div>

            {/* 3. Zero Tolerance */}
            <div style={{ background: 'rgba(239, 68, 68, 0.08)', padding: '24px', borderRadius: '16px', borderLeft: '4px solid #ef4444' }}>
              <h3 style={{ fontWeight: 900, marginBottom: '14px', color: '#fff', fontSize: '1.25rem' }}>🚫 Zero Tolerance: Racism, Discrimination & Abuse</h3>
              <p style={{ color: 'var(--text-muted)', lineHeight: '1.8', marginBottom: '12px' }}>
                Elite Arrows has a zero tolerance policy on any form of discrimination or abuse. There is no "level" to it, no "it was only a joke", and no second chances on this list:
              </p>
              <ul style={{ paddingLeft: '20px', color: 'var(--text-muted)', lineHeight: '1.8', marginBottom: '16px' }}>
                <li><strong>Racism</strong> — any racial slur, stereotype, or racial "joke", in any form and in any channel.</li>
                <li><strong>Discrimination</strong> — on the basis of race, religion, nationality, gender, sexuality, age, or disability.</li>
                <li><strong>Harassment & bullying</strong> — targeting, mocking, threatening, or ganging up on any member.</li>
                <li><strong>Abusive or threatening language</strong> — directed at players, admins, or anyone in the community.</li>
                <li><strong>Sharing offensive or inappropriate content</strong> — in chats, the app, or in game messages.</li>
              </ul>
              <h4 style={{ color: '#fff', fontWeight: 800, marginBottom: '6px' }}>⚖️ Consequences</h4>
              <ul style={{ paddingLeft: '20px', color: 'var(--text-muted)', lineHeight: '1.8', margin: 0 }}>
                <li>Racist, discriminatory, or seriously abusive behaviour results in instant removal from the league and an official season ban — no warning, no strike required.</li>
                <li>Other conduct offences (bullying, harassment, toxic behaviour) follow the Warnings & 1-Strike policy: 2 warnings = 1 strike, and 1 strike = immediate removal from the league + season ban.</li>
                <li>Repeat offenders are removed at the admins' discretion.</li>
                <li><strong>No second chances:</strong> If any of the above happens, the offender is permanently banned from the community until they prove they can behave. Returning is only possible after demonstrating good behaviour to the admins — and any repeat offence during that period ends it for good.</li>
              </ul>
            </div>

            {/* 4. Respect Towards Admins & Captains */}
            <div style={{ background: 'rgba(255,255,255,0.03)', padding: '24px', borderRadius: '16px', borderLeft: '4px solid var(--accent-purple)' }}>
              <h3 style={{ fontWeight: 900, marginBottom: '14px', color: '#fff', fontSize: '1.25rem' }}>🛡️ Respect Towards Admins & Division Captains</h3>
              <p style={{ color: 'var(--text-muted)', lineHeight: '1.8', marginBottom: '12px' }}>
                Admins and Division Captains volunteer their time so the league runs smoothly. They aren't your enemy — they're the ones sorting fixtures, disputes, and keeping things fair. Treat them with the same respect you want back.
              </p>
              <ul style={{ paddingLeft: '20px', color: 'var(--text-muted)', lineHeight: '1.8', margin: 0 }}>
                <li><strong>Be patient:</strong> Decision-makers are often juggling dozens of players. Allow reasonable time for a response — chasing is fine, hounding is not.</li>
                <li><strong>Disagree respectfully:</strong> You can question a decision, but do it calmly and privately. Yelling, cussing out, or bad-mouthing admins in group chats is a conduct offence.</li>
                <li><strong>No abuse, ever:</strong> Insulting, threatening, or harassing an admin or captain is treated as seriously as abusing a fellow player.</li>
              </ul>
            </div>

            {/* 5. How to Report & Sportsmanship */}
            <div style={{ background: 'rgba(255,255,255,0.03)', padding: '24px', borderRadius: '16px', borderLeft: '4px solid var(--accent-purple)' }}>
              <h3 style={{ fontWeight: 900, marginBottom: '14px', color: '#fff', fontSize: '1.25rem' }}>🚨 How To Report A Problem & 🎯 Sportsmanship</h3>
              <p style={{ color: '#fff', fontWeight: 800, marginBottom: '6px' }}>🚨 How To Report A Problem</p>
              <p style={{ color: 'var(--text-muted)', lineHeight: '1.8', marginBottom: '14px' }}>
                Experiencing or witnessing abuse? Report it to a Division Captain or an Admin in private. Include screenshot evidence where possible — it makes action much faster. You can also raise it via the Suggestion Box in the app. Reports are handled privately and thoroughly. Nobody should feel silenced for speaking up.
              </p>
              <p style={{ color: '#fff', fontWeight: 800, marginBottom: '6px' }}>🎯 Match-Day Sportsmanship</p>
              <ul style={{ paddingLeft: '20px', color: 'var(--text-muted)', lineHeight: '1.8', margin: 0 }}>
                <li><strong>Shake it off:</strong> A lost match is a lost match — congratulate your opponent, learn, and come back stronger.</li>
                <li><strong>No gloating:</strong> Rubbing a win in someone's face repeatedly is poor sportsmanship, even after close games.</li>
                <li><strong>No rage:</strong> Rage-quitting, slamming the board, or abusing opponents over a defeat is a conduct offence.</li>
                <li><strong>Be on time:</strong> Respect your opponent's schedule — show up, communicate early if you're late, and honour agreed times.</li>
                <li><strong>Fair over winning:</strong> Playing fairly and honestly beats winning by bending the rules. Cheating, score manipulation, or hiding darts from camera is an instant offence.</li>
              </ul>
            </div>
          </div>
        )}

        {activeTab === 'privacy' && (
          <div style={{ display: 'grid', gap: '24px', color: '#e2e8f0', lineHeight: '1.8' }}>
            <div style={{ borderBottom: '1px solid rgba(255,255,255,0.1)', paddingBottom: '15px' }}>
              <h2 style={{ color: 'var(--accent-purple)', fontWeight: 900, fontSize: '1.8rem', marginBottom: '8px' }}>Privacy Policy</h2>
              <p style={{ color: 'var(--text-muted)' }}>Effective Date: April 2026</p>
            </div>

            <div style={{ background: 'rgba(255,255,255,0.03)', padding: '24px', borderRadius: '16px' }}>
              <h3 style={{ color: 'var(--accent-purple)', fontWeight: 800, marginBottom: '8px' }}>1. Introduction</h3>
              <p style={{ color: 'var(--text-muted)', margin: 0 }}>
                Elite Arrows ("we", "our", or "us") operates the Elite Arrows darts league management application. This Privacy Policy explains how we collect, use, disclose, and safeguard your information when you use our app.
              </p>
            </div>

            <div style={{ background: 'rgba(255,255,255,0.03)', padding: '24px', borderRadius: '16px' }}>
              <h3 style={{ color: 'var(--accent-purple)', fontWeight: 800, marginBottom: '8px' }}>2. Data We Collect</h3>
              <p style={{ color: 'var(--text-muted)', marginBottom: '6px' }}><strong>Personal Information:</strong> When you create an account, we collect:</p>
              <ul style={{ paddingLeft: '20px', color: 'var(--text-muted)', marginBottom: '10px' }}>
                <li>Your name</li>
                <li>Email address</li>
                <li>Profile information (division, statistics)</li>
              </ul>
              <p style={{ color: 'var(--text-muted)', margin: 0 }}><strong>Match Data:</strong> We collect match results, scores, win/loss records, and league standings.</p>
            </div>

            <div style={{ background: 'rgba(255,255,255,0.03)', padding: '24px', borderRadius: '16px' }}>
              <h3 style={{ color: 'var(--accent-purple)', fontWeight: 800, marginBottom: '8px' }}>3. How We Use Your Data</h3>
              <p style={{ color: 'var(--text-muted)', marginBottom: '6px' }}>We use your information to:</p>
              <ul style={{ paddingLeft: '20px', color: 'var(--text-muted)', margin: 0 }}>
                <li>Manage your user account and league participation</li>
                <li>Track and display match results and league standings</li>
                <li>Calculate statistics and rankings</li>
                <li>Facilitate league administration</li>
              </ul>
            </div>

            <div style={{ background: 'rgba(255,255,255,0.03)', padding: '24px', borderRadius: '16px' }}>
              <h3 style={{ color: 'var(--accent-purple)', fontWeight: 800, marginBottom: '8px' }}>4. Data Sharing</h3>
              <p style={{ color: 'var(--text-muted)', margin: 0 }}>
                We do not sell, trade, or otherwise transfer your personal information to outside parties. We use Firebase (Google) for authentication services - their servers store your credentials securely.
              </p>
            </div>

            <div style={{ background: 'rgba(255,255,255,0.03)', padding: '24px', borderRadius: '16px' }}>
              <h3 style={{ color: 'var(--accent-purple)', fontWeight: 800, marginBottom: '8px' }}>5. Data Security</h3>
              <p style={{ color: 'var(--text-muted)', margin: 0 }}>
                We implement appropriate technical and organizational measures to protect your personal information. Data is stored securely through Firebase with industry-standard encryption.
              </p>
            </div>

            <div style={{ background: 'rgba(255,255,255,0.03)', padding: '24px', borderRadius: '16px' }}>
              <h3 style={{ color: 'var(--accent-purple)', fontWeight: 800, marginBottom: '8px' }}>5b. Cookies & Analytics</h3>
              <p style={{ color: 'var(--text-muted)', margin: 0 }}>
                Our site uses Google Analytics to understand how the site is used (for example, how much traffic each league page receives) so we can improve it. Analytics storage cookies are only used after you give consent via the cookie banner — switching the choices to "Decline" or rejecting the banner means no analytics data is collected on your device. You can read more about how Google processes this data at Google's privacy policy.
              </p>
            </div>

            <div style={{ background: 'rgba(255,255,255,0.03)', padding: '24px', borderRadius: '16px' }}>
              <h3 style={{ color: 'var(--accent-purple)', fontWeight: 800, marginBottom: '8px' }}>6. Your Rights (GDPR)</h3>
              <p style={{ color: 'var(--text-muted)', marginBottom: '6px' }}>Under the General Data Protection Regulation (GDPR), you have the right to:</p>
              <ul style={{ paddingLeft: '20px', color: 'var(--text-muted)', margin: 0 }}>
                <li><strong>Access:</strong> Request a copy of your personal data</li>
                <li><strong>Rectification:</strong> Request correction of inaccurate data</li>
                <li><strong>Erasure:</strong> Request deletion of your personal data ("right to be forgotten")</li>
                <li><strong>Data Portability:</strong> Request your data in a portable format</li>
              </ul>
            </div>

            <div style={{ background: 'rgba(255,255,255,0.03)', padding: '24px', borderRadius: '16px' }}>
              <h3 style={{ color: 'var(--accent-purple)', fontWeight: 800, marginBottom: '8px' }}>7. Children's Privacy</h3>
              <p style={{ color: 'var(--text-muted)', margin: 0 }}>
                Our service is not intended for children under 13 years of age. We do not knowingly collect personal information from children under 13.
              </p>
            </div>

            <div style={{ background: 'rgba(255,255,255,0.03)', padding: '24px', borderRadius: '16px' }}>
              <h3 style={{ color: 'var(--accent-purple)', fontWeight: 800, marginBottom: '8px' }}>8. Terms of Participation & Refunds</h3>
              <p style={{ color: 'var(--text-muted)', marginBottom: '8px' }}>
                <strong>Code of Conduct:</strong> Elite Arrows maintains a zero-tolerance policy for cheating, harassment, or toxic behavior. Breaking league rules or engaging in unsportsmanlike conduct results in a one-time final warning, followed by an immediate season ban for any subsequent offense. No second chances — serious or discriminatory abuse results in a permanent community ban until the offender proves they can behave.
              </p>
              <p style={{ color: 'var(--text-muted)', margin: 0 }}>
                <strong>Refund Policy:</strong> Elite Pass subscriptions are eligible for a full refund within 14 days of purchase, provided that the user has not won any tournament prizes or financial rewards during that period. Refunds are processed manually via contact with the league administrator.
              </p>
            </div>

            <div style={{ background: 'rgba(255,255,255,0.03)', padding: '24px', borderRadius: '16px' }}>
              <h3 style={{ color: 'var(--accent-purple)', fontWeight: 800, marginBottom: '8px' }}>9. Changes to This Policy</h3>
              <p style={{ color: 'var(--text-muted)', margin: 0 }}>
                We may update this Privacy Policy from time to time. We will notify you of any changes by posting the new policy on this page. You are advised to review this Privacy Policy periodically.
              </p>
            </div>

            <div style={{ background: 'rgba(255,255,255,0.03)', padding: '24px', borderRadius: '16px' }}>
              <h3 style={{ color: 'var(--accent-purple)', fontWeight: 800, marginBottom: '8px' }}>10. Contact Us</h3>
              <p style={{ color: 'var(--text-muted)', marginBottom: '4px' }}>If you have any questions about this Privacy Policy, please contact us:</p>
              <p style={{ color: 'var(--text-muted)', margin: 0 }}>
                <strong>Email:</strong> Rhyshowe2023@outlook.com<br />
                <strong>Data Controller:</strong> Rhys Howe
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
