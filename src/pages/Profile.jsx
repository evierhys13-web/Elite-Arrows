import { useState, useEffect, useMemo } from 'react'
import { useNavigate, useParams, useSearchParams, Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContextInternal'
import { useToast } from '../context/ToastContext'
import Tooltip from '../components/Tooltip'
import { compressImage } from '../components/ImageUtils'
import { derivePlayerStatsFromResults } from '../utils/playerStats'
import Breadcrumbs from '../components/Breadcrumbs'
import { XAxis, YAxis, CartesianGrid, Tooltip as ChartTooltip, ResponsiveContainer, AreaChart, Area } from 'recharts'
import { getResultPlayerId, isLeagueResult, isPlayoffResult } from '../utils/leagueResults'
import { getCupEligibility } from '../utils/seasonEligibility'
import { db, collection, getDocs } from '../firebase'
import HighlightReel from '../components/HighlightReel'

const AVAILABLE_BADGES = [
  { id: 'competitive', label: 'Competitive', icon: '🏆', color: '#FFD700' },
  { id: 'friendly', label: 'Friendly', icon: '🤝', color: '#10B981' },
  { id: 'practice', label: 'Practice', icon: '🎯', color: '#7C5CFC' },
  { id: 'tournament', label: 'Tournament Pro', icon: '🥇', color: '#F59E0B' },
  { id: 'social', label: 'Social Player', icon: '💬', color: '#00D4FF' },
  { id: 'improver', label: 'Always Improving', icon: '📈', color: '#EC4899' },
  { id: 'veteran', label: 'League Veteran', icon: '⭐', color: '#6366F1' },
  { id: 'newcomer', label: 'Newcomer', icon: '🌟', color: '#10B981' },
]

export default function Profile() {
  const { user, updateUser, getAllUsers, getResults, getFixtures, adminData, addFriend } = useAuth()
  const { showToast } = useToast()
  const params = useParams()
  const [searchParams] = useSearchParams()
  const id = params.id || searchParams.get('id')
  
  const allUsers = getAllUsers()
  const allResults = getResults()
  const fixtures = getFixtures()

  const isViewingOther = id && id !== user.id
  const viewedUser = isViewingOther ? allUsers.find(u => u.id === id) : null
  const displayUser = isViewingOther ? viewedUser : user
  const isAdminViewer = user?.isAdmin || user?.isTournamentAdmin || user?.isCupAdmin

  const currentSeason = adminData?.currentSeason || 'Season 1'
  const eligibility = displayUser?.id ? getCupEligibility(displayUser, allResults, fixtures, currentSeason) : null
  const [seasonReports, setSeasonReports] = useState([])

  useEffect(() => {
    let active = true
    if (!displayUser?.id) { setSeasonReports([]); return }
    getDocs(collection(db, 'seasonReports'))
      .then((snap) => {
        if (!active) return
        const reports = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .filter((r) => String(r.userId) === String(displayUser.id))
          .sort((a, b) => String(a.season).localeCompare(String(b.season)))
        setSeasonReports(reports)
      })
      .catch(() => { if (active) setSeasonReports([]) })
    return () => { active = false }
  }, [displayUser?.id])
  
  const [formData, setFormData] = useState({
    username: '',
    nickname: '',
    bio: '',
    country: '',
    dartCounterUsername: '',
    walkOnSong: '',
    threeDartAverage: ''
  })
  
  const [profilePicture, setProfilePicture] = useState('')
  const [gearPhoto, setGearPhoto] = useState('')
  const [saving, setSaving] = useState(false)
  const [tags, setTags] = useState([])
  const [newTag, setNewTag] = useState('')
  const [selectedBadges, setSelectedBadges] = useState([])
  const [showBadgeSelector, setShowBadgeSelector] = useState(false)
  const [activeTab, setActiveTab] = useState('stats')

  useEffect(() => {
    if (displayUser) {
      setFormData({
        username: displayUser.username || '',
        nickname: displayUser.nickname || '',
        bio: displayUser.bio || '',
        country: displayUser.country || '',
        dartCounterUsername: displayUser.dartCounterUsername || '',
        walkOnSong: displayUser.walkOnSong || '',
        threeDartAverage: displayUser.threeDartAverage || ''
      })
      setProfilePicture(displayUser.profilePicture || '')
      setGearPhoto(displayUser.gearPhoto || '')
      setTags(displayUser.tags || [])
      setSelectedBadges(displayUser.badges || [])
    }
  }, [displayUser])

  const handleAddTag = () => {
    if (newTag.trim() && !tags.includes(newTag.trim()) && tags.length < 10) {
      setTags([...tags, newTag.trim()])
      setNewTag('')
    }
  }

  const handleRemoveTag = (tagToRemove) => {
    setTags(tags.filter(tag => tag !== tagToRemove))
  }

  const handleToggleBadge = (badgeId) => {
    if (selectedBadges.includes(badgeId)) {
      setSelectedBadges(selectedBadges.filter(b => b !== badgeId))
    } else if (selectedBadges.length < 4) {
      setSelectedBadges([...selectedBadges, badgeId])
    }
  }

  const statsByUserId = derivePlayerStatsFromResults(allUsers, allResults, {
    fixtures,
    adminData,
    leagueOnly: false
  })
  const displayStats = displayUser?.id ? statsByUserId[String(displayUser.id)] : null
  const displayAverage = displayUser?.threeDartAverage || displayStats?.average || 0

  const chartData = useMemo(() => {
    if (!displayStats?.history) return []
    return displayStats.history.slice(-10).map((h, i) => ({
      name: `M${i + 1}`,
      legs: h.score,
      co: h.highestCheckout
    }))
  }, [displayStats])

  const formGuide = useMemo(() => {
    if (!displayStats?.form) return []
    return displayStats.form.slice(-5)
  }, [displayStats])

  const matchLog = useMemo(() => {
    if (!displayUser?.id) return []
    const fixturesById = Object.fromEntries(fixtures.map(f => [String(f.id), f]))

    return allResults
      .filter(r => {
        const p1Id = getResultPlayerId(r, 1, allUsers)
        const p2Id = getResultPlayerId(r, 2, allUsers)
        return (
          String(r.status || '').toLowerCase() === 'approved' &&
          (isLeagueResult(r, fixturesById) || isPlayoffResult(r, fixturesById)) &&
          (String(p1Id) === String(displayUser.id) || String(p2Id) === String(displayUser.id))
        )
      })
      .map(r => {
        const p1Id = getResultPlayerId(r, 1, allUsers)
        const p2Id = getResultPlayerId(r, 2, allUsers)
        const isPlayer1 = String(p1Id) === String(displayUser.id)
        const opponentId = isPlayer1 ? p2Id : p1Id
        const opponentUser = allUsers.find(u => String(u.id) === String(opponentId))
        const win = isPlayer1 ? r.score1 > r.score2 : r.score2 > r.score1
        return {
          id: r.id,
          opponentId,
          opponent: opponentUser?.username || 'Unknown',
          result: win ? 'Win' : (r.score1 === r.score2 ? 'Draw' : 'Loss'),
          score: r.forfeit ? '🏳️ Forfeit' : (isPlayer1 ? `${r.score1}-${r.score2}` : `${r.score2}-${r.score1}`),
          date: r.date,
          season: r.season
        }
      })
      .sort((a, b) => new Date(b.date) - new Date(a.date))
  }, [displayUser, allResults, allUsers, fixtures])

  const handlePictureChange = async (e) => {
    const file = e.target.files[0]
    if (file) {
      const dataUrl = await compressImage(file, 240, 240, 0.65)
      setProfilePicture(dataUrl)
    }
  }

  const handleGearPhotoChange = async (e) => {
    const file = e.target.files[0]
    if (file) {
      const dataUrl = await compressImage(file, 800, 600, 0.7)
      setGearPhoto(dataUrl)
    }
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      const updates = {
        username: formData.username?.trim(),
        nickname: formData.nickname?.trim(),
        bio: formData.bio?.trim(),
        country: formData.country?.trim(),
        dartCounterUsername: formData.dartCounterUsername?.trim(),
        walkOnSong: formData.walkOnSong?.trim(),
        threeDartAverage: parseFloat(formData.threeDartAverage) || 0,
        averageLastUpdated: new Date().toISOString(),
        profilePicture: profilePicture,
        gearPhoto: gearPhoto,
        tags,
        badges: selectedBadges
      }

      await updateUser(updates, false)
      alert('Profile successfully updated!')
    } catch (e) {
      alert('Error: ' + e.message)
    }
    setSaving(false)
  }

  if (!displayUser) return <div className="page"><div className="card glass">User not found</div></div>

  return (
    <div className="page animate-fade-in">
      <Breadcrumbs items={[{ label: 'Home', path: '/home' }, { label: 'Profile', path: `/profile/${displayUser.id}` }]} />

      {/* Hero Header Section */}
      <div className="card glass" style={{
        padding: 0,
        overflow: 'hidden',
        marginBottom: '32px',
        border: 'none',
        background: 'linear-gradient(to bottom, rgba(124, 92, 252, 0.15), rgba(5, 8, 22, 0.5))'
      }}>
        <div style={{ height: '140px', background: 'linear-gradient(135deg, #1e1b4b 0%, #312e81 100%)', opacity: 0.8 }} />

        <div style={{ padding: '0 24px 40px', marginTop: '-70px', textAlign: 'center' }}>
          <div style={{ position: 'relative', display: 'inline-block', marginBottom: '20px' }}>
            <div className="avatar-ring vt-player-avatar" style={{ width: '140px', height: '140px', padding: '4px', background: 'linear-gradient(135deg, var(--accent-primary), var(--accent-cyan))', boxShadow: '0 12px 40px rgba(0,0,0,0.6)' }}>
              <div className="avatar-inner" style={{ background: '#050816' }}>
                {profilePicture ? (
                  <img src={profilePicture} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                ) : (
                  <span style={{ fontSize: '3.5rem', fontWeight: 900, color: 'white' }}>{(displayUser.username || '?').charAt(0).toUpperCase()}</span>
                )}
              </div>
            </div>
            {!isViewingOther && (
              <label style={{ position: 'absolute', bottom: '8px', right: '8px', background: 'var(--accent-primary)', width: '42px', height: '42px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', border: '4px solid #050816', boxShadow: '0 4px 12px rgba(0,0,0,0.4)' }}>
                <input type="file" accept="image/*" onChange={handlePictureChange} style={{ display: 'none' }} />
                <span style={{ fontSize: '1.2rem' }}>📸</span>
              </label>
            )}
          </div>

          <h1 className="text-gradient vt-player-name" style={{ fontSize: '2.5rem', fontWeight: 900, marginBottom: '6px' }}>{displayUser.username}</h1>
          {displayUser.nickname && <p style={{ color: 'var(--accent-cyan)', fontWeight: 800, fontSize: '1.2rem', marginBottom: '20px', letterSpacing: '0.02em' }}>"{displayUser.nickname}"</p>}

          <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap' }}>
            <span className="admin-badge" style={{ padding: '8px 20px', background: 'rgba(0, 212, 255, 0.1)', border: '1px solid rgba(0, 212, 255, 0.3)', color: 'var(--accent-cyan)', fontSize: '0.8rem', borderRadius: '99px' }}>
              {displayUser.division || 'League Member'}
            </span>
            {displayUser.isAdmin && <span className="admin-badge" style={{ padding: '8px 20px', borderRadius: '99px' }}>Official Admin</span>}
            {isAdminViewer && displayUser.phoneNumber && (
              <span className="admin-badge" style={{ padding: '8px 20px', background: 'rgba(56, 189, 248, 0.15)', border: '1px solid rgba(56, 189, 248, 0.4)', color: 'var(--accent-cyan)', fontSize: '0.8rem', borderRadius: '99px', fontWeight: 800 }}>
                📱 {displayUser.phoneNumber}
              </span>
            )}
            {isAdminViewer && (Number(displayUser.warningCount) > 0 || Number(displayUser.strikeCount) > 0) && (
              <span className="admin-badge" style={{ padding: '8px 20px', borderRadius: '99px', background: Number(displayUser.strikeCount) > 0 ? 'rgba(239,68,68,0.12)' : 'rgba(251,191,36,0.12)', border: `1px solid ${Number(displayUser.strikeCount) > 0 ? 'var(--error)' : 'var(--warning)'}`, color: Number(displayUser.strikeCount) > 0 ? 'var(--error)' : 'var(--warning)', fontWeight: 800 }}>
                {Number(displayUser.strikeCount) > 0
                  ? `🚨 ${displayUser.strikeCount} Strike`
                  : `⚠️ ${displayUser.warningCount} Warning`}
              </span>
            )}
          </div>

          <div style={{ display: 'flex', gap: '12px', justifyContent: 'center', marginTop: '32px', flexWrap: 'wrap' }}>
            {selectedBadges.map(badgeId => {
              const badge = AVAILABLE_BADGES.find(b => b.id === badgeId)
              return badge ? (
                <Tooltip key={badgeId} content={badge.label}>
                  <div style={{ width: '54px', height: '54px', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(255,255,255,0.05)', borderRadius: '16px', border: `1px solid ${badge.color}`, fontSize: '1.8rem', boxShadow: `0 8px 20px ${badge.color}22`, transition: 'transform 0.2s' }}>
                    {badge.icon}
                  </div>
                </Tooltip>
              ) : null
            })}
          </div>

          {/* Achievement Badges Section */}
          {displayUser.achievements?.length > 0 && (
            <div style={{ marginTop: '24px', display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap' }}>
                {displayUser.achievements.map((ach, i) => (
                    <Tooltip key={i} content={`${ach.label}: ${ach.desc}`}>
                        <div style={{
                            width: '40px',
                            height: '40px',
                            borderRadius: '50%',
                            background: 'rgba(56, 189, 248, 0.1)',
                            border: '1px solid var(--accent-cyan)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: '1.2rem',
                            cursor: 'help'
                        }}>
                            {ach.icon}
                        </div>
                    </Tooltip>
                ))}
            </div>
          )}

          {/* Head-to-Head Section */}
          {isViewingOther && (
            <div className="card glass animate-fade-in" style={{ marginTop: '40px', padding: '24px', border: '1px solid var(--accent-cyan)' }}>
                <h3 className="card-title" style={{ fontSize: '1rem', marginBottom: '20px', color: 'var(--accent-cyan)' }}>⚔️ Head-to-Head: You vs {displayUser.username}</h3>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', gap: '20px', alignItems: 'center', textAlign: 'center' }}>
                    <div>
                        <div style={{ fontSize: '1.5rem', fontWeight: 900 }}>{matchLog.filter(m => m.result === 'Win').length}</div>
                        <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>YOUR WINS</div>
                    </div>
                    <div style={{ fontSize: '1.2rem', opacity: 0.3 }}>VS</div>
                    <div>
                        <div style={{ fontSize: '1.5rem', fontWeight: 900 }}>{matchLog.filter(m => m.result === 'Loss').length}</div>
                        <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>THEIR WINS</div>
                    </div>
                </div>
            </div>
          )}
        </div>
      </div>

      {/* Christmas Gift Surprise Card */}
      <div className="card glass animate-fade-in" style={{
        marginBottom: '28px',
        padding: '24px',
        borderRadius: '20px',
        background: 'linear-gradient(135deg, rgba(26, 11, 11, 0.95), rgba(11, 41, 28, 0.95), rgba(26, 11, 11, 0.95))',
        border: '3px solid #ef4444',
        boxShadow: '0 15px 50px rgba(0,0,0,0.6), 0 0 35px rgba(239, 68, 68, 0.4), inset 0 0 30px rgba(16, 185, 129, 0.2)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '20px',
        position: 'relative',
        overflow: 'hidden'
      }}>
        <div style={{ position: 'absolute', right: '20px', bottom: '10px', fontSize: '7rem', opacity: 0.05, pointerEvents: 'none' }}>🎁</div>
        <div style={{ position: 'absolute', left: '20px', top: '10px', fontSize: '6rem', opacity: 0.05, pointerEvents: 'none' }}>🎄</div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', position: 'relative', zIndex: 1 }}>
          <span style={{ fontSize: '3rem' }}>🎁</span>
          <div>
            <h4 style={{ color: '#fbbf24', margin: '0 0 4px', fontSize: '1.2rem', fontWeight: 900 }}>🎄 Secret Season 8 Holiday Gift Box</h4>
            <p style={{ color: 'var(--text-muted)', margin: 0, fontSize: '0.88rem' }}>Tap to unwrap your festive profile reward, golden crown flair, and holiday bonus!</p>
          </div>
        </div>
        <button
          className="btn btn-primary"
          onClick={() => {
            showToast?.('🎉 SURPRISE! You unlocked the Festive Season 8 Gold Crown & Snow Globe Avatar Frame!', 'success')
          }}
          style={{ fontWeight: 900, background: 'linear-gradient(135deg, #10b981, #047857)', padding: '12px 24px', position: 'relative', zIndex: 1 }}
        >
          Unwrap Gift 🎄
        </button>
      </div>

      {/* Profile Tabs */}
      <div className="division-tabs" style={{ marginBottom: '32px' }}>
        <button className={`division-tab ${activeTab === 'stats' ? 'active' : ''}`} onClick={() => setActiveTab('stats')}>
          📊 Stats & Bio
        </button>
        <button className={`division-tab ${activeTab === 'reel' ? 'active' : ''}`} onClick={() => setActiveTab('reel')}>
          🎬 High Finish Videos
        </button>
      </div>

      {activeTab === 'stats' ? (
        <>
          {/* Integrated Stats Grid */}
          <div className="home-stats-grid" style={{ marginBottom: '32px' }}>
            {[
              { label: 'Played', value: displayStats?.played || 0 },
              { label: 'Wins', value: displayStats?.wins || 0, color: 'var(--success)' },
              { label: 'Avg Legs', value: displayStats?.played > 0 ? displayStats.average?.toFixed(2) : '-', color: 'var(--accent-cyan)' },
              { label: 'Total 180s', value: displayStats?.['180s'] || 0, color: 'var(--warning)' },
              { label: 'Best CO', value: displayStats?.highestCheckout || 0, color: 'var(--accent-cyan)' },
              { label: 'Doubles %', value: displayStats?.doubleSuccess ? (displayStats.doubleSuccess).toFixed(2) + '%' : '-', color: '#10b981' },
              { label: '3-Dart Avg', value: typeof displayAverage === 'number' ? displayAverage.toFixed(2) : displayAverage, color: 'var(--accent-primary)' }
            ].map(stat => (
              <div key={stat.label} className="stat-card glass" style={{ background: 'rgba(15, 23, 42, 0.3)', border: '1px solid rgba(255,255,255,0.05)' }}>
                <div className="stat-value" style={{ color: stat.color }}>{stat.value}</div>
                <div className="stat-label" style={{ opacity: 0.8 }}>{stat.label}</div>
              </div>
            ))}
          </div>

          {/* Form & Trend Section */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '32px', marginBottom: '32px' }}>
            <div className="card glass" style={{ padding: '24px' }}>
              <h3 className="card-title" style={{ fontSize: '1.1rem', marginBottom: '20px' }}>📉 Performance Trend</h3>
              <div style={{ height: '200px', width: '100%' }}>
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData}>
                    <defs>
                      <linearGradient id="colorAvg" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="var(--accent-cyan)" stopOpacity={0.3}/>
                        <stop offset="95%" stopColor="var(--accent-cyan)" stopOpacity={0}/>
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
                    <XAxis dataKey="name" stroke="var(--text-muted)" fontSize={10} tickLine={false} axisLine={false} />
                    <YAxis hide />
                    <ChartTooltip
                      contentStyle={{ background: 'var(--bg-secondary)', border: '1px solid var(--border)', borderRadius: '8px' }}
                      itemStyle={{ color: 'var(--accent-cyan)' }}
                    />
                    <Area type="monotone" dataKey="legs" stroke="var(--accent-cyan)" fillOpacity={1} fill="url(#colorAvg)" strokeWidth={2} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="card glass" style={{ padding: '24px', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
              <h3 className="card-title" style={{ fontSize: '1.1rem', marginBottom: '16px' }}>🏃 Recent Form</h3>
              <div style={{ display: 'flex', gap: '12px', alignItems: 'center', justifyContent: 'center', marginBottom: '20px' }}>
                {formGuide.length > 0 ? formGuide.map((res, i) => (
                  <div key={i} style={{
                    width: '42px',
                    height: '42px',
                    borderRadius: '10px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 900,
                    fontSize: '1.1rem',
                    background: res === 'W' ? 'var(--success-bg)' : res === 'L' ? 'var(--error-bg)' : 'rgba(255,255,255,0.05)',
                    color: res === 'W' ? 'var(--success)' : res === 'L' ? 'var(--error)' : 'var(--text-muted)',
                    border: `1px solid ${res === 'W' ? 'var(--success)' : res === 'L' ? 'var(--error)' : 'var(--border)'}`,
                    boxShadow: res === 'W' ? '0 0 15px rgba(16, 185, 129, 0.2)' : 'none'
                  }}>
                    {res}
                  </div>
                )) : <p style={{ color: 'var(--text-muted)' }}>No matches played yet.</p>}
              </div>
              <p style={{ textAlign: 'center', fontSize: '0.85rem', color: 'var(--text-muted)' }}>Last {formGuide.length} matches</p>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '32px', marginBottom: '40px' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '32px' }}>
              {/* Bio Section */}
              <div className="card glass">
                <h3 className="card-title">📖 Player Bio</h3>
                {!isViewingOther ? (
                  <div className="profile-form">
                    <div className="form-group">
                      <label>Display Name</label>
                      <input name="username" value={formData.username} onChange={e => setFormData({...formData, username: e.target.value})} />
                    </div>
                    <div className="form-group">
                      <label>Nickname</label>
                      <input name="nickname" value={formData.nickname} onChange={e => setFormData({...formData, nickname: e.target.value})} placeholder="Optional" />
                    </div>
                    <div className="form-group">
                      <label>About You</label>
                      <textarea name="bio" value={formData.bio} onChange={e => setFormData({...formData, bio: e.target.value})} rows={5} placeholder="Tell us about your setup..." />
                    </div>

                    <div className="form-group">
                      <label>Walk-on Song (Link)</label>
                      <input name="walkOnSong" value={formData.walkOnSong} onChange={e => setFormData({...formData, walkOnSong: e.target.value})} placeholder="Spotify or YouTube URL" />
                    </div>

                    <div className="form-group">
                      <label>3-Dart Average</label>
                      <input
                        type="number"
                        step="0.01"
                        name="threeDartAverage"
                        value={formData.threeDartAverage}
                        onChange={e => setFormData({...formData, threeDartAverage: e.target.value})}
                        placeholder="e.g. 45.5"
                      />
                    </div>

                    <div className="form-group">
                      <label>Gear Setup Photo</label>
                      <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
                        {gearPhoto && <img src={gearPhoto} alt="Gear" style={{ width: '80px', height: '60px', borderRadius: '8px', objectFit: 'cover' }} />}
                        <label className="btn btn-secondary btn-sm" style={{ flex: 1 }}>
                          {gearPhoto ? 'Change Photo' : 'Upload Setup Photo'}
                          <input type="file" accept="image/*" onChange={handleGearPhotoChange} style={{ display: 'none' }} />
                        </label>
                      </div>
                    </div>

                    <button className="btn btn-primary btn-block" onClick={handleSave} disabled={saving}>
                      {saving ? 'Syncing...' : 'Save Profile Details'}
                    </button>
                  </div>
                ) : (
                  <div style={{ color: 'var(--text-secondary)' }}>
                    <p style={{ marginBottom: '24px', lineHeight: '1.8', fontSize: '1.05rem', opacity: 0.9 }}>
                      {displayUser.bio || "No biography provided."}
                    </p>

                    {displayUser.walkOnSong && (
                      <div style={{ marginBottom: '24px' }}>
                        <h4 style={{ fontSize: '0.8rem', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '8px' }}>Walk-on Song</h4>
                        <a href={displayUser.walkOnSong} target="_blank" rel="noreferrer" style={{ color: 'var(--accent-cyan)', textDecoration: 'none', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '8px' }}>
                          🎵 Listen to Theme
                        </a>
                      </div>
                    )}

                    {displayUser.gearPhoto && (
                      <div style={{ marginBottom: '24px' }}>
                        <h4 style={{ fontSize: '0.8rem', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '12px' }}>Darts Setup</h4>
                        <img src={displayUser.gearPhoto} alt="Darts Gear" style={{ width: '100%', borderRadius: '16px', border: '1px solid var(--border)' }} />
                      </div>
                    )}

                    <div style={{ padding: '24px', background: 'rgba(0,0,0,0.2)', borderRadius: '20px', display: 'grid', gap: '16px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: 'var(--text-muted)' }}>Location</span>
                        <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{displayUser.country || 'Unknown'}</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: 'var(--text-muted)' }}>Joined</span>
                        <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{displayUser.createdAt ? new Date(displayUser.createdAt).toLocaleDateString() : 'N/A'}</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '32px' }}>
              {/* Tags & Reputation Section */}
              <div className="card glass">
                <h3 className="card-title">✨ Tags & Reputation</h3>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginBottom: '24px' }}>
                  {tags.map((tag, i) => (
                    <span key={i} style={{ padding: '8px 18px', background: 'var(--accent-primary)', borderRadius: '99px', fontSize: '0.85rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '8px' }}>
                      {tag}
                      {!isViewingOther && (
                        <button onClick={() => handleRemoveTag(tag)} style={{ background: 'none', border: 'none', color: 'white', cursor: 'pointer', fontSize: '1.2rem', padding: 0, lineScale: 1 }}>×</button>
                      )}
                    </span>
                  ))}
                </div>
                {!isViewingOther && tags.length < 10 && (
                  <div style={{ display: 'flex', gap: '10px' }}>
                    <input placeholder="Add skill/style tag..." value={newTag} onChange={e => setNewTag(e.target.value)} onKeyPress={e => e.key === 'Enter' && handleAddTag()} />
                    <button className="btn btn-secondary btn-sm" onClick={handleAddTag}>Add</button>
                  </div>
                )}
              </div>

              {/* Connectivity Section */}
              <div className="card glass" style={{ borderLeft: '4px solid var(--accent-cyan)' }}>
                <h3 className="card-title">🚀 Connectivity</h3>
                <div style={{ display: 'grid', gap: '16px' }}>
                  {(displayUser.dartCounterUsername || displayUser.dartCounterLink) ? (
                    <a
                      href={displayUser.dartCounterLink || `https://dartcounter.app/profile/${displayUser.dartCounterUsername}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-secondary btn-block"
                      style={{ background: 'rgba(0, 212, 255, 0.05)', borderColor: 'var(--accent-cyan)', color: 'var(--accent-cyan)' }}
                    >
                      🎯 DartCounter Statistics
                    </a>
                  ) : (
                    <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', textAlign: 'center' }}>No external apps connected.</p>
                  )}

                  {!isViewingOther && (
                    <div style={{ marginTop: '8px' }}>
                      <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '8px', display: 'block' }}>DartCounter Username</label>
                      <input
                        placeholder="Enter username"
                        value={formData.dartCounterUsername}
                        onChange={e => setFormData({...formData, dartCounterUsername: e.target.value})}
                      />
                    </div>
                  )}

                  {isViewingOther && (
                    <button className="btn btn-primary btn-block" onClick={() => addFriend(displayUser.id)}>
                      ➕ Add to Friends
                    </button>
                  )}
                </div>
              </div>

              {/* Cup Eligibility */}
              {eligibility && (
                <div className="card glass" style={{ borderLeft: `4px solid ${eligibility.eligible ? 'var(--success)' : 'var(--error)'}` }}>
                  <h3 className="card-title">🏆 Cup Eligibility</h3>
                  <div style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', lineHeight: 1.7 }}>
                    {eligibility.eligible ? (
                      <p><span style={{ color: 'var(--success)', fontWeight: 700 }}>✅ Eligible</span> for cups and tournament entry.</p>
                    ) : (
                      <p><span style={{ color: 'var(--error)', fontWeight: 700 }}>⛔ New-member probation</span> — new members must play at least 75% of league fixtures before entering cups or tournaments.</p>
                    )}
                    <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                      Fixtures played: <strong>{eligibility.played}</strong> / <strong>{eligibility.total}</strong> ({Math.round(eligibility.ratio * 100)}%) this season.
                    </p>
                  </div>
                </div>
              )}

              {/* Badge Selector */}
              {!isViewingOther && (
                <div className="card glass">
                  <h3 className="card-title">🎖️ My Badges</h3>
                  <button className="btn btn-secondary btn-block" onClick={() => setShowBadgeSelector(!showBadgeSelector)}>
                    {showBadgeSelector ? 'Close Badge Shop' : 'Select Profile Badges'}
                  </button>

                  {showBadgeSelector && (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '12px', marginTop: '24px' }}>
                      {AVAILABLE_BADGES.map(badge => (
                        <button
                          key={badge.id}
                          onClick={() => handleToggleBadge(badge.id)}
                          style={{
                            padding: '16px 12px',
                            background: selectedBadges.includes(badge.id) ? badge.color + '20' : 'rgba(255,255,255,0.02)',
                            border: `1px solid ${selectedBadges.includes(badge.id) ? badge.color : 'rgba(255,255,255,0.1)'}`,
                            borderRadius: '16px',
                            color: 'white',
                            cursor: 'pointer',
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            gap: '8px',
                            fontSize: '0.8rem'
                          }}
                        >
                          <span style={{ fontSize: '1.6rem' }}>{badge.icon}</span>
                          <span style={{ fontWeight: 600 }}>{badge.label}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Season Report Cards */}
          {seasonReports.length > 0 && (
            <div className="card glass" style={{ marginBottom: '32px' }}>
              <h3 className="card-title">📋 Season Report Cards</h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '16px' }}>
                {seasonReports.map((report) => (
                  <div key={report.id} style={{ padding: '20px', background: 'rgba(0,0,0,0.2)', borderRadius: '16px', border: '1px solid var(--border)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
                      <span style={{ fontWeight: 800, color: 'var(--accent-cyan)' }}>{report.season}</span>
                      <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{report.division}</span>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '10px', fontSize: '0.9rem' }}>
                      <div><span style={{ color: 'var(--text-muted)' }}>Played</span><br /><strong>{report.played}</strong></div>
                      <div><span style={{ color: 'var(--text-muted)' }}>W-L-D</span><br /><strong>{report.wins}-{report.losses}-{report.draws}</strong></div>
                      <div><span style={{ color: 'var(--text-muted)' }}>3-Dart Avg</span><br /><strong>{report.average ? report.average.toFixed(2) : '-'}</strong></div>
                      <div><span style={{ color: 'var(--text-muted)' }}>Best Checkout</span><br /><strong>{report.highestCheckout || '-'}</strong></div>
                      <div><span style={{ color: 'var(--text-muted)' }}>180s</span><br /><strong>{report['180s'] || 0}</strong></div>
                      <div><span style={{ color: 'var(--text-muted)' }}>Cups ({report.cupWins}/{report.cupsEntered})</span><br /><strong>{report.cupsEntered} entered</strong></div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Match Log Section */}
          <div className="card glass" style={{ marginBottom: '32px' }}>
            <h3 className="card-title">🎯 League Match Log</h3>
            {matchLog.length === 0 ? (
              <p style={{ textAlign: 'center', padding: '20px', color: 'var(--text-muted)' }}>No league matches recorded.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {matchLog.map(match => (
                  <div key={match.id} style={{
                    padding: '16px',
                    background: 'rgba(255,255,255,0.03)',
                    borderRadius: '12px',
                    border: '1px solid var(--border)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center'
                  }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontWeight: 600 }}>vs {match.opponent}</span>
                        <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{match.season}</span>
                      </div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{match.date}</div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{
                        fontWeight: 900,
                        color: match.result === 'Win' ? 'var(--success)' : match.result === 'Draw' ? 'var(--warning)' : 'var(--error)'
                      }}>
                        {match.result}
                      </div>
                      <div style={{ fontSize: '0.9rem', fontWeight: 700 }}>{match.score}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Trophy Cabinet Section */}
          <div className="card glass" style={{ marginBottom: '60px' }}>
            <h3 className="card-title">🏆 Trophy Cabinet</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: '20px' }}>
              {(displayUser.trophies || []).length > 0 ? displayUser.trophies.map((trophy, i) => (
                <div key={i} style={{
                  textAlign: 'center',
                  padding: '20px',
                  background: 'rgba(255,255,255,0.03)',
                  borderRadius: '16px',
                  border: '1px solid var(--border)'
                }}>
                  <div style={{ fontSize: '2.5rem', marginBottom: '12px' }}>{trophy.icon || '🏆'}</div>
                  <div style={{ fontSize: '0.8rem', fontWeight: 800, color: 'var(--text-primary)' }}>{trophy.name}</div>
                  <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', marginTop: '4px' }}>{trophy.season || 'Season 1'}</div>
                </div>
              )) : (
                <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '40px', color: 'var(--text-muted)', border: '2px dashed var(--border)', borderRadius: '20px' }}>
                  <p>No trophies in the cabinet yet. Start winning to earn them!</p>
                </div>
              )}
            </div>
          </div>
        </>
      ) : (
        <HighlightReel userId={displayUser.id} isAdmin={user.isAdmin} />
      )}
    </div>
  )
}
