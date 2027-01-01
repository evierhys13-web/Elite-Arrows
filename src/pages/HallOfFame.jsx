import { useState, useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContextInternal'
import { db, doc, getDocs, collection, deleteDoc, updateDoc, addDoc } from '../firebase'
import { ADMIN_EMAILS } from '../config'
import UserSearchSelect from '../components/UserSearchSelect'
import Breadcrumbs from '../components/Breadcrumbs'
import { SkeletonList } from '../components/Skeleton'
import { useToast } from '../context/ToastContext'
import { compressImageToDataUrl } from '../utils/imageUtils'

export default function HallOfFame() {
  const { user, getAllUsers, getSeasons, adminData, searchUsers } = useAuth()
  const { showToast } = useToast()

  const allUsers = getAllUsers() || []

  const [entries, setEntries] = useState([])
  const [loading, setLoading] = useState(true)
  const [seasonReports, setSeasonReports] = useState([])
  const [selectedSeasonFilter, setSelectedSeasonFilter] = useState('All')
  const [searchQuery, setSearchQuery] = useState('')
  const [form, setForm] = useState({ player: '', name: '', icon: '🏆', season: '', visible: true, image: '' })
  const [saving, setSaving] = useState(false)
  const [imageError, setImageError] = useState('')

  const isAdmin = Boolean(
    user && (
      ADMIN_EMAILS.includes(user?.email?.toLowerCase()) ||
      user.isAdmin || user.isTournamentAdmin || user.isCupAdmin
    )
  )

  useEffect(() => {
    const fetchEntries = async () => {
      try {
        const snap = await getDocs(collection(db, 'hallOfFame'))
        setEntries(snap.docs.map(d => ({ id: d.id, ...d.data() })))
      } catch (e) {
        console.error('Failed to fetch Hall of Fame', e)
        showToast('Failed to load Hall of Fame', 'error')
      } finally {
        setLoading(false)
      }
    }
    const fetchSeasonReports = async () => {
      try {
        const snap = await getDocs(collection(db, 'seasonReports'))
        setSeasonReports(snap.docs.map(d => ({ id: d.id, ...d.data() })))
      } catch (e) {
        console.error('Failed to fetch season reports', e)
      }
    }
    fetchEntries()
    fetchSeasonReports()
  }, [])

  const logAudit = async (action, details) => {
    try {
      await addDoc(collection(db, 'auditLogs'), {
        adminId: user.id,
        adminName: user.username,
        action,
        details,
        timestamp: new Date().toISOString()
      })
    } catch (e) { console.error('Audit log failed', e) }
  }

  const curated = useMemo(() =>
    entries
      .filter(e => isAdmin || e.visible !== false)
      .sort((a, b) => new Date(b.awardedAt || 0) - new Date(a.awardedAt || 0))
      .map(h => {
        const u = allUsers.find(u => u.id === h.userId)
        return { ...h, profilePicture: h.profilePicture ?? u?.profilePicture }
      }),
  [entries, isAdmin, allUsers])

  const fallbackChampions = useMemo(() => {
    if (curated.length > 0 || loading) return []
    const list = []
    if (!Array.isArray(allUsers)) return list
    allUsers.forEach(u => {
      if (u.trophies && Array.isArray(u.trophies)) {
        u.trophies.forEach(t => {
          list.push({
            id: `${u.id}_${t.awardedAt || t.name}`,
            userId: u.id,
            username: u.username,
            name: t.name,
            icon: t.icon,
            season: t.season,
            awardedAt: t.awardedAt,
            profilePicture: u.profilePicture
          })
        })
      }
    })
    return list.sort((a, b) => new Date(b.awardedAt || 0) - new Date(a.awardedAt || 0))
  }, [curated.length, loading, allUsers])

  const displayList = curated.length > 0 ? curated : fallbackChampions

  const extractSeasonNum = (seasonStr) => {
    if (!seasonStr) return 0
    const match = String(seasonStr).match(/\d+/)
    return match ? parseInt(match[0], 10) : 0
  }

  const availableSeasons = useMemo(() => {
    const set = new Set(displayList.map(e => e.season).filter(Boolean))
    const sorted = Array.from(set).sort((a, b) => {
      const numA = extractSeasonNum(a)
      const numB = extractSeasonNum(b)
      if (numA !== numB) return numB - numA
      return b.localeCompare(a)
    })
    return ['All', ...sorted]
  }, [displayList])

  const filteredList = useMemo(() => {
    let list = displayList
    if (selectedSeasonFilter !== 'All') {
      list = list.filter(e => e.season === selectedSeasonFilter)
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim()
      list = list.filter(e =>
        (e.username || '').toLowerCase().includes(q) ||
        (e.name || '').toLowerCase().includes(q)
      )
    }
    return list
  }, [displayList, selectedSeasonFilter, searchQuery])

  const groupedBySeason = useMemo(() => {
    const groups = {}
    filteredList.forEach(entry => {
      const key = entry.season || 'Other'
      if (!groups[key]) groups[key] = []
      groups[key].push(entry)
    })
    return Object.entries(groups).sort((a, b) => {
      if (a[0] === 'Other') return 1
      if (b[0] === 'Other') return -1
      const numA = extractSeasonNum(a[0])
      const numB = extractSeasonNum(b[0])
      if (numA !== numB) return numB - numA
      return b[0].localeCompare(a[0])
    })
  }, [filteredList])

  const handleAdd = async () => {
    if (!form.player || !form.name.trim()) return showToast('Player and Achievement title are required', 'error')
    const target = allUsers.find(p => p.id === form.player)
    if (!target) return showToast('Selected player not found', 'error')

    setSaving(true)
    try {
      const entry = {
        userId: target.id,
        username: target.username,
        name: form.name.trim(),
        icon: form.icon || '🏆',
        season: form.season || adminData?.currentSeason || 'Season 1',
        visible: form.visible,
        awardedAt: new Date().toISOString()
      }
      if (form.image) entry.imageUrl = form.image
      const docRef = await addDoc(collection(db, 'hallOfFame'), entry)
      setEntries(prev => [...prev, { id: docRef.id, ...entry }])
      await logAudit('ADD_HALL_OF_FAME', `Added ${target.username} to Hall of Fame: ${entry.name}`)
      showToast('Added to Hall of Fame!', 'success')
      setForm({ player: '', name: '', icon: '🏆', season: '', visible: true, image: '' })
    } catch (e) {
      showToast(e.message, 'error')
    } finally {
      setSaving(false)
    }
  }

  const handleImagePick = async (e) => {
    const file = e.target.files[0]
    if (!file) return
    setImageError('')
    try {
      const dataUrl = await compressImageToDataUrl(file)
      setForm({ ...form, image: dataUrl })
      showToast('Image ready!', 'success')
    } catch (err) {
      setImageError(err.message)
      showToast(err.message, 'error')
    } finally {
      e.target.value = ''
    }
  }

  const handleToggleVisibility = async (entry) => {
    try {
      await updateDoc(doc(db, 'hallOfFame', entry.id), { visible: !entry.visible })
      setEntries(prev => prev.map(h => h.id === entry.id ? { ...h, visible: !entry.visible } : h))
      showToast(`Entry ${entry.visible ? 'hidden' : 'visible'}`, 'success')
    } catch (e) {
      showToast(e.message, 'error')
    }
  }

  const handleRemove = async (entry) => {
    if (!window.confirm(`Remove "${entry.name}" for ${entry.username} from the Hall of Fame?`)) return
    try {
      await deleteDoc(doc(db, 'hallOfFame', entry.id))
      setEntries(prev => prev.filter(h => h.id !== entry.id))
      await logAudit('REMOVE_HALL_OF_FAME', `Removed Hall of Fame entry: ${entry.username} - ${entry.name}`)
      showToast('Entry removed', 'info')
    } catch (e) {
      showToast(e.message, 'error')
    }
  }

  if (!user) {
    return (
      <div className="page glass">
        <div style={{ padding: '60px', textAlign: 'center' }}>Please sign in to view the Hall of Fame.</div>
      </div>
    )
  }

  return (
    <div className="page animate-fade-in" style={{ maxWidth: '1280px', margin: '0 auto', padding: '24px 16px' }}>
      <Breadcrumbs items={[{ label: 'Home', path: '/home' }, { label: 'Hall of Fame' }]} />

      {/* Header Banner */}
      <div className="card animate-fade-in-up" style={{
        background: 'linear-gradient(135deg, rgba(35, 24, 6, 0.95) 0%, rgba(15, 10, 35, 0.98) 50%, rgba(46, 26, 6, 0.95) 100%)',
        border: '1px solid rgba(251, 191, 36, 0.45)',
        borderRadius: '24px',
        padding: '32px 24px',
        marginBottom: '28px',
        textAlign: 'center',
        boxShadow: '0 20px 60px rgba(0, 0, 0, 0.7), 0 0 50px rgba(251, 191, 36, 0.2), inset 0 0 30px rgba(251, 191, 36, 0.1)',
        position: 'relative',
        overflow: 'hidden'
      }}>
        <div style={{ fontSize: '3.5rem', marginBottom: '8px' }}>🏆</div>
        <h1 style={{ fontSize: '2.5rem', fontWeight: 900, color: '#fbbf24', margin: 0, textShadow: '0 0 20px rgba(251, 191, 36, 0.5)' }}>
          Wall of Champions & Hall of Fame
        </h1>
        <p style={{ color: '#e2e8f0', fontSize: '1rem', marginTop: '8px', maxWidth: '650px', margin: '8px auto 0', lineHeight: '1.6' }}>
          Celebrating the greatest division champions, cup winners, and legendary achievements in Elite Arrows history.
        </p>
      </div>

      {/* Admin Add Panel */}
      {isAdmin && (
        <div className="card glass animate-fade-in" style={{ marginBottom: '28px', padding: '24px', borderRadius: '20px', border: '1px solid rgba(251, 191, 36, 0.5)', background: 'linear-gradient(135deg, rgba(30, 20, 50, 0.9), rgba(15, 23, 42, 0.95))' }}>
          <h3 className="card-title" style={{ color: '#fbbf24', margin: '0 0 16px' }}>👑 Admin: Add Official Hall of Fame Honour</h3>
          <UserSearchSelect
            users={allUsers}
            selectedId={form.player}
            onSelect={id => setForm({ ...form, player: id })}
            label="Select Champion Player"
            onQueryChange={searchUsers}
          />
          <input
            className="glass"
            placeholder="Achievement Title (e.g. Premier Division Champion, Cup Winner...)"
            value={form.name}
            onChange={e => setForm({ ...form, name: e.target.value })}
            style={{ marginTop: '14px', width: '100%', padding: '12px 14px', borderRadius: '12px' }}
          />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', marginTop: '14px' }}>
            <input
              className="glass"
              placeholder="Icon Emoji (e.g. 🏆, 👑, 🎯)"
              value={form.icon}
              onChange={e => setForm({ ...form, icon: e.target.value })}
              style={{ width: '100%', padding: '12px' }}
            />
            <select
              className="glass"
              value={form.season}
              onChange={e => setForm({ ...form, season: e.target.value })}
              style={{ width: '100%', padding: '12px', fontWeight: 700 }}
            >
              <option value="">Select Season...</option>
              {(typeof getSeasons === 'function' ? getSeasons() : []).map(s => (
                <option key={s.id} value={s.name} style={{ background: '#0f172a', color: '#fff' }}>{s.name}</option>
              ))}
            </select>
          </div>

          <div style={{ marginTop: '14px' }}>
            <label style={{ display: 'block', marginBottom: '8px', fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 700 }}>
              Player / Trophy Image (optional)
            </label>
            <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
              <input
                type="file"
                accept="image/*"
                onChange={handleImagePick}
                className="glass"
                style={{ padding: '10px' }}
              />
              {form.image && (
                <img src={form.image} alt="Preview" style={{ width: '48px', height: '48px', borderRadius: '10px', objectFit: 'cover', border: '1px solid rgba(251,191,36,0.5)' }} />
              )}
            </div>
            {imageError && <div style={{ color: 'var(--error)', fontSize: '0.75rem', marginTop: '6px' }}>{imageError}</div>}
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '16px', fontSize: '0.88rem', cursor: 'pointer', color: '#fff', fontWeight: 700 }}>
            <input
              type="checkbox"
              checked={form.visible}
              onChange={e => setForm({ ...form, visible: e.target.checked })}
              style={{ width: '18px', height: '18px' }}
            />
            Visible on Wall of Champions
          </label>
          <button
            className="btn btn-primary btn-block"
            style={{ marginTop: '16px', fontWeight: 900, padding: '14px', borderRadius: '12px' }}
            disabled={saving}
            onClick={handleAdd}
          >
            {saving ? 'Adding Honour...' : '⭐ Publish Honour to Hall of Fame'}
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <div className="card glass" style={{ padding: '18px 22px', borderRadius: '18px', marginBottom: '24px', border: '1px solid rgba(251, 191, 36, 0.3)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', overflowX: 'auto', paddingBottom: '4px' }}>
            <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase' }}>Filter Season:</span>
            {availableSeasons.map(s => (
              <button
                key={s}
                className={`btn btn-sm ${selectedSeasonFilter === s ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setSelectedSeasonFilter(s)}
                style={{
                  fontWeight: 800,
                  fontSize: '0.8rem',
                  borderRadius: '999px',
                  padding: '6px 16px',
                  background: selectedSeasonFilter === s ? 'linear-gradient(135deg, #fbbf24, #d97706)' : undefined,
                  color: selectedSeasonFilter === s ? '#000' : undefined
                }}
              >
                {s}
              </button>
            ))}
          </div>

          <div style={{ minWidth: '220px', flex: 1, maxWidth: '320px' }}>
            <input
              type="text"
              className="glass"
              placeholder="Search champion or title..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              style={{ width: '100%', padding: '10px 14px', borderRadius: '10px', fontSize: '0.88rem', color: '#fff' }}
            />
          </div>
        </div>
      </div>

      {loading ? (
        <SkeletonList items={4} />
      ) : displayList.length === 0 ? (
        <div className="card glass" style={{ textAlign: 'center', padding: '50px 20px', borderRadius: '20px' }}>
          <div style={{ fontSize: '3rem', marginBottom: '12px' }}>🎖️</div>
          <h3 style={{ color: '#fff', fontSize: '1.3rem', margin: '0 0 6px' }}>No Honours Found</h3>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
            Win your division league or official cup tournament to be etched into history!
          </p>
        </div>
      ) : (
        groupedBySeason.map(([season, seasonEntries]) => (
          <div key={season} style={{ marginBottom: '32px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
              <span style={{ fontSize: '1.4rem' }}>🏆</span>
              <h2 style={{ color: '#fbbf24', fontSize: '1.5rem', fontWeight: 900, margin: 0, textShadow: '0 0 12px rgba(251, 191, 36, 0.4)' }}>
                {season} Honours ({seasonEntries.length})
              </h2>
            </div>

            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
              gap: '20px'
            }}>
              {seasonEntries.map(entry => {
                const img = entry.imageUrl || entry.profilePicture
                const report = seasonReports.find(r => String(r.userId) === String(entry.userId) && r.season === entry.season)

                return (
                  <div key={entry.id} style={{ position: 'relative' }}>
                    <Link to={`/profile/${entry.userId}`} style={{ textDecoration: 'none' }}>
                      <div className="card animate-fade-in-up" style={{
                        borderRadius: '20px',
                        overflow: 'hidden',
                        border: '1px solid rgba(251, 191, 36, 0.45)',
                        background: 'linear-gradient(165deg, rgba(35, 24, 6, 0.95) 0%, rgba(15, 10, 35, 0.98) 100%)',
                        boxShadow: '0 12px 30px rgba(0, 0, 0, 0.6), 0 0 25px rgba(251, 191, 36, 0.15)',
                        height: '100%',
                        display: 'flex',
                        flexDirection: 'column',
                        opacity: entry.visible === false ? 0.55 : 1,
                        transition: 'transform 0.25 ease, boxShadow 0.25s ease'
                      }}>
                        <div style={{ position: 'relative', height: '170px', overflow: 'hidden', background: 'radial-gradient(circle at 50% 35%, rgba(251,191,36,0.2), rgba(10,6,40,0.6))' }}>
                          {img ? (
                            <img src={img} alt={entry.username} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                          ) : (
                            <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '3.5rem' }}>
                              {entry.icon || '🏆'}
                            </div>
                          )}

                          <span style={{ position: 'absolute', top: '10px', right: '10px', background: 'rgba(0,0,0,0.75)', border: '1px solid #fbbf24', color: '#fbbf24', fontSize: '0.75rem', fontWeight: 900, padding: '4px 10px', borderRadius: '999px', boxShadow: '0 0 10px rgba(251, 191, 36, 0.5)' }}>
                            👑 CHAMPION
                          </span>
                        </div>

                        <div style={{ padding: '18px 14px', textAlign: 'center', flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                          <div>
                            <div style={{ fontWeight: 900, fontSize: '1.15rem', color: '#fff', marginBottom: '2px' }}>
                              {entry.username}
                            </div>
                            <div style={{ fontSize: '0.85rem', color: '#fbbf24', fontWeight: 800, lineHeight: 1.4 }}>
                              {entry.name}
                            </div>
                          </div>

                          {report && (
                            <div style={{ width: '100%', background: 'rgba(255,255,255,0.03)', padding: '8px', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.06)', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                              <div>{report.played} Played • {report.wins}-{report.losses}-{report.draws} W-L-D</div>
                              {report.average && <div style={{ color: '#38bdf8', fontWeight: 800, marginTop: '2px' }}>{report.average.toFixed(1)} 3-Dart Avg</div>}
                            </div>
                          )}

                          {entry.visible === false && (
                            <span style={{ fontSize: '0.65rem', color: 'var(--warning)', fontWeight: 800, textTransform: 'uppercase' }}>[Hidden]</span>
                          )}
                        </div>
                      </div>
                    </Link>

                    {isAdmin && (
                      <div style={{ display: 'flex', gap: '8px', justifyContent: 'center', marginTop: '10px' }}>
                        <button
                          className={`btn btn-sm ${entry.visible === false ? 'btn-secondary' : 'btn-success'}`}
                          style={{ fontSize: '0.7rem', padding: '4px 12px', borderRadius: '8px' }}
                          onClick={() => handleToggleVisibility(entry)}
                        >
                          {entry.visible === false ? 'Show' : 'Hide'}
                        </button>
                        <button
                          className="btn btn-danger btn-sm"
                          style={{ fontSize: '0.7rem', padding: '4px 12px', borderRadius: '8px' }}
                          onClick={() => handleRemove(entry)}
                        >
                          🗑️ Remove
                        </button>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        ))
      )}
    </div>
  )
}
