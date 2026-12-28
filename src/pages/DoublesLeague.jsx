import { useState, useMemo, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContextInternal";
import Breadcrumbs from "../components/Breadcrumbs";
import { useToast } from "../context/ToastContext";
import UserSearchSelect from "../components/UserSearchSelect";
import { db, getDocs, collection, setDoc, deleteDoc, doc } from "../firebase";

const DOUBLES_LEAGUE_DEADLINE = new Date("2026-10-30T00:00:00");

export default function DoublesLeague() {
  const { user, getAllUsers, getResults, triggerDataRefresh, forceFetchResults, dataRefreshTrigger, searchUsers, adminData } = useAuth();
  const isFestiveSeason8 = true;
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState('table'); // 'table' | 'schedule'
  const [scheduleFilter, setScheduleFilter] = useState('all'); // 'all' | 'my' | 'pending' | 'completed'
  const [selectedTeam, setSelectedTeam] = useState(null);
  const [now, setNow] = useState(new Date());
  const [teams, setTeams] = useState(() => {
    try {
      const saved = localStorage.getItem('eliteArrowsDoublesTeams');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [showAdminPanel, setShowAdminPanel] = useState(false);
  const [duoForm, setDuoForm] = useState({ p1: '', p2: '', teamName: '', captainId: '' });

  const [tableMode, setTableMode] = useState('detailed');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortField, setSortField] = useState('pos');
  const [sortOrder, setSortOrder] = useState('asc');
  const [showInfoAccordion, setShowInfoAccordion] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const timeRemaining = DOUBLES_LEAGUE_DEADLINE - now;

  const formatCountdown = (ms) => {
    if (ms <= 0) return '🚀 Season Live!';
    const totalSecs = Math.floor(ms / 1000);
    const days = Math.floor(totalSecs / 86400);
    const hours = Math.floor((totalSecs % 86400) / 3600);
    const minutes = Math.floor((totalSecs % 3600) / 60);
    const seconds = totalSecs % 60;
    return `${days}d ${hours}h ${minutes}m ${seconds}s`;
  };

  useEffect(() => {
    fetchDoublesData();
  }, [dataRefreshTrigger]);

  const fetchDoublesData = async () => {
    try {
      const snap = await getDocs(collection(db, 'openLeagueDuos'));
      const fetched = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      if (fetched.length > 0) {
        setTeams(fetched);
        localStorage.setItem('eliteArrowsDoublesTeams', JSON.stringify(fetched));
      }
    } catch (e) {
      console.error("Error fetching Doubles League data:", e);
    }
  };

  const allUsers = getAllUsers();
  const results = getResults();
  const isAdmin = Boolean(user?.isAdmin || user?.isTournamentAdmin || user?.isCupAdmin);
  const isSubscribed = user?.isSubscribed === true || isAdmin;

  const handleAddTeam = async () => {
    if (!duoForm.p1 || !duoForm.p2) return showToast("Select two players", "error");
    if (duoForm.p1 === duoForm.p2) return showToast("Cannot pair a player with themselves", "error");
    const duoId = [duoForm.p1, duoForm.p2].sort().join('_');

    try {
      const newDuo = {
        id: duoId,
        p1Id: duoForm.p1,
        p2Id: duoForm.p2,
        teamName: (duoForm.teamName || '').trim(),
        captainId: duoForm.captainId || duoForm.p1,
        teamLogo: '',
        createdAt: new Date().toISOString()
      };
      await setDoc(doc(db, 'openLeagueDuos', duoId), newDuo, { merge: true });
      const updatedTeams = [...teams.filter(t => t.id !== duoId), newDuo];
      setTeams(updatedTeams);
      localStorage.setItem('eliteArrowsDoublesTeams', JSON.stringify(updatedTeams));
      setDuoForm({ p1: '', p2: '', teamName: '', captainId: '' });
      showToast("Doubles team created and saved permanently!", "success");
      triggerDataRefresh('all');
    } catch (e) {
      showToast("Error creating team: " + e.message, "error");
    }
  };

  const handleRemoveTeam = async (id) => {
    if (!window.confirm("Delete this team pairing?")) return;
    try {
      await deleteDoc(doc(db, 'openLeagueDuos', id));
      const updatedTeams = teams.filter(t => t.id !== id);
      setTeams(updatedTeams);
      localStorage.setItem('eliteArrowsDoublesTeams', JSON.stringify(updatedTeams));
      showToast("Team removed", "info");
      triggerDataRefresh('all');
    } catch (e) {
      showToast("Error removing team: " + e.message, "error");
    }
  };

  const handleTeamLogoUpload = (e, teamId) => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      return showToast("Image is too large (max 5MB)", "error");
    }

    const reader = new FileReader();
    reader.onloadend = () => {
      const img = new Image();
      img.onload = async () => {
        const canvas = document.createElement('canvas');
        const maxDim = 300;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const base64Data = canvas.toDataURL('image/jpeg', 0.85);

        try {
          const teamDocRef = doc(db, 'openLeagueDuos', String(teamId));
          await setDoc(teamDocRef, { teamLogo: base64Data }, { merge: true });

          const updatedTeams = teams.map(t =>
            String(t.id) === String(teamId) ? { ...t, teamLogo: base64Data } : t
          );
          setTeams(updatedTeams);
          localStorage.setItem('eliteArrowsDoublesTeams', JSON.stringify(updatedTeams));

          if (selectedTeam && String(selectedTeam.id) === String(teamId)) {
            setSelectedTeam(prev => ({ ...prev, teamLogo: base64Data }));
          }

          showToast("Team profile picture uploaded successfully!", "success");
          triggerDataRefresh('all');
        } catch (err) {
          showToast("Error uploading logo: " + err.message, "error");
        }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  };

  const doublesStats = useMemo(() => {
    const stats = {};

    teams.forEach(t => {
      if (!t || !t.id) return;
      const teamId = t.id;
      const p1 = allUsers.find(u => String(u.id) === String(t.p1Id));
      const p2 = allUsers.find(u => String(u.id) === String(t.p2Id));
      const captain = allUsers.find(u => String(u.id) === String(t.captainId || t.p1Id));
      const name = t.teamName || `${p1?.username || 'Player 1'} & ${p2?.username || 'Player 2'}`;

      stats[teamId] = {
        id: teamId,
        teamName: name,
        captainName: captain?.username ? `Captain: ${captain.username}` : '',
        teamLogo: t.teamLogo || '',
        played: 0,
        wins: 0,
        draws: 0,
        losses: 0,
        legsWon: 0,
        legsLost: 0,
        points: 0,
      };
    });

    const doublesResults = results.filter(r => (String(r.gameType || '').toLowerCase().includes('doubles') || r.team1Id || r.team2Id) && r.status === 'approved');

    doublesResults.forEach(r => {
      const t1Id = String(r.team1Id || r.player1Id);
      const t2Id = String(r.team2Id || r.player2Id);

      const s1 = Number(r.score1) || 0;
      const s2 = Number(r.score2) || 0;

      const updateTeam = (id, won, lost) => {
        if (!stats[id]) return;
        const s = stats[id];
        s.played += 1;
        s.legsWon += won;
        s.legsLost += lost;
        if (won > lost) { s.wins += 1; }
        else if (won < lost) { s.losses += 1; }
        else { s.draws += 1; }
      };

      updateTeam(t1Id, s1, s2);
      updateTeam(t2Id, s2, s1);
    });

    Object.values(stats).forEach(s => {
      s.points = s.legsWon;
    });

    return Object.values(stats).sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points;
      const aDiff = a.legsWon - a.legsLost;
      const bDiff = b.legsWon - b.legsLost;
      if (bDiff !== aDiff) return bDiff - aDiff;
      return b.legsWon - a.legsWon;
    });
  }, [results, teams, allUsers]);

  const originalRanks = useMemo(() => {
    const map = new Map();
    doublesStats.forEach((t, idx) => {
      map.set(String(t.id), idx + 1);
    });
    return map;
  }, [doublesStats]);

  const filteredAndSortedTeams = useMemo(() => {
    let list = doublesStats;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter((t) => {
        const name = (t.teamName || "").toLowerCase();
        const captain = (t.captainName || "").toLowerCase();
        return name.includes(q) || captain.includes(q);
      });
    }

    if (sortField === "pos") {
      return sortOrder === "asc" ? list : [...list].reverse();
    }

    return [...list].sort((a, b) => {
      let valA, valB;
      switch (sortField) {
        case "team":
          valA = (a.teamName || "").toLowerCase();
          valB = (b.teamName || "").toLowerCase();
          break;
        case "played":
          valA = a.played;
          valB = b.played;
          break;
        case "wins":
          valA = a.wins;
          valB = b.wins;
          break;
        case "draws":
          valA = a.draws;
          valB = b.draws;
          break;
        case "losses":
          valA = a.losses;
          valB = b.losses;
          break;
        case "legDiff":
          valA = a.legsWon - a.legsLost;
          valB = b.legsWon - b.legsLost;
          break;
        case "points":
          valA = a.points;
          valB = b.points;
          break;
        default:
          return 0;
      }
      if (valA < valB) return sortOrder === "asc" ? -1 : 1;
      if (valA > valB) return sortOrder === "asc" ? 1 : -1;
      return 0;
    });
  }, [doublesStats, searchQuery, sortField, sortOrder]);

  const handleSort = (field) => {
    if (sortField === field) {
      setSortOrder(sortOrder === "asc" ? "desc" : "asc");
    } else {
      setSortField(field);
      setSortOrder(field === "team" || field === "pos" ? "asc" : "desc");
    }
  };

  const renderSortHeader = (label, field, style = {}) => {
    const isActive = sortField === field;
    const arrow = isActive ? (sortOrder === "asc" ? " ↑" : " ↓") : " ↕";
    return (
      <th
        onClick={() => handleSort(field)}
        style={{
          cursor: "pointer",
          userSelect: "none",
          color: isActive ? "var(--accent-cyan)" : "white",
          transition: "color 0.2s ease",
          ...style,
        }}
        title={`Sort by ${label}`}
      >
        {label}
        <span style={{ fontSize: "0.7rem", opacity: isActive ? 1 : 0.4, marginLeft: "2px" }}>{arrow}</span>
      </th>
    );
  };

  const generatedSchedule = useMemo(() => {
    if (!teams || teams.length < 2) return [];

    const teamList = [...teams];
    const isOdd = teamList.length % 2 !== 0;
    if (isOdd) {
      teamList.push({ id: 'BYE', teamName: 'BYE' });
    }

    const n = teamList.length;
    const numRounds = n - 1;
    const matchesPerRound = n / 2;

    const leg1Rounds = [];

    for (let round = 0; round < numRounds; round++) {
      const roundMatches = [];
      for (let i = 0; i < matchesPerRound; i++) {
        let home = (round + i) % (n - 1);
        let away = (n - 1 - i + round) % (n - 1);

        if (i === 0) {
          away = n - 1;
        }

        if (i === 0 && round % 2 === 1) {
          const temp = home;
          home = away;
          away = temp;
        }

        const homeTeam = teamList[home];
        const awayTeam = teamList[away];

        if (homeTeam.id !== 'BYE' && awayTeam.id !== 'BYE') {
          roundMatches.push({ homeTeam, awayTeam });
        }
      }
      leg1Rounds.push(roundMatches);
    }

    const schedule = [];
    let matchIndex = 1;

    leg1Rounds.forEach((roundMatches, rIdx) => {
      roundMatches.forEach(({ homeTeam, awayTeam }) => {
        const p1A = allUsers.find(u => String(u.id) === String(homeTeam.p1Id));
        const p2A = allUsers.find(u => String(u.id) === String(homeTeam.p2Id));
        const homeName = homeTeam.teamName || `${p1A?.username || 'P1'} & ${p2A?.username || 'P2'}`;

        const p1B = allUsers.find(u => String(u.id) === String(awayTeam.p1Id));
        const p2B = allUsers.find(u => String(u.id) === String(awayTeam.p2Id));
        const awayName = awayTeam.teamName || `${p1B?.username || 'P1'} & ${p2B?.username || 'P2'}`;

        const playedMatch = results.find(r =>
          (String(r.gameType || '').toLowerCase().includes('doubles') || r.team1Id || r.team2Id) &&
          r.status === 'approved' &&
          String(r.team1Id || r.player1Id) === String(homeTeam.id) &&
          String(r.team2Id || r.player2Id) === String(awayTeam.id)
        );

        schedule.push({
          id: `doubles_${homeTeam.id}_${awayTeam.id}_leg1_r${rIdx + 1}`,
          round: rIdx + 1,
          matchNum: matchIndex++,
          leg: 1,
          homeTeam,
          homeName,
          awayTeam,
          awayName,
          playedMatch,
          isPlayed: Boolean(playedMatch),
          score: playedMatch ? `${playedMatch.score1} - ${playedMatch.score2}` : null
        });
      });
    });

    leg1Rounds.forEach((roundMatches, rIdx) => {
      roundMatches.forEach(({ homeTeam: originalHome, awayTeam: originalAway }) => {
        const homeTeam = originalAway;
        const awayTeam = originalHome;

        const p1A = allUsers.find(u => String(u.id) === String(homeTeam.p1Id));
        const p2A = allUsers.find(u => String(u.id) === String(homeTeam.p2Id));
        const homeName = homeTeam.teamName || `${p1A?.username || 'P1'} & ${p2A?.username || 'P2'}`;

        const p1B = allUsers.find(u => String(u.id) === String(awayTeam.p1Id));
        const p2B = allUsers.find(u => String(u.id) === String(awayTeam.p2Id));
        const awayName = awayTeam.teamName || `${p1B?.username || 'P1'} & ${p2B?.username || 'P2'}`;

        const playedMatch = results.find(r =>
          (String(r.gameType || '').toLowerCase().includes('doubles') || r.team1Id || r.team2Id) &&
          r.status === 'approved' &&
          String(r.team1Id || r.player1Id) === String(homeTeam.id) &&
          String(r.team2Id || r.player2Id) === String(awayTeam.id)
        );

        schedule.push({
          id: `doubles_${homeTeam.id}_${awayTeam.id}_leg2_r${rIdx + numRounds + 1}`,
          round: rIdx + numRounds + 1,
          matchNum: matchIndex++,
          leg: 2,
          homeTeam,
          homeName,
          awayTeam,
          awayName,
          playedMatch,
          isPlayed: Boolean(playedMatch),
          score: playedMatch ? `${playedMatch.score1} - ${playedMatch.score2}` : null
        });
      });
    });

    return schedule;
  }, [teams, results, allUsers]);

  const myTeam = useMemo(() => {
    if (!user) return null;
    return teams.find(t => String(t.p1Id) === String(user.id) || String(t.p2Id) === String(user.id));
  }, [teams, user]);

  const myTeamFixtures = useMemo(() => {
    if (!myTeam) return [];
    return generatedSchedule.filter(f => String(f.homeTeam.id) === String(myTeam.id) || String(f.awayTeam.id) === String(myTeam.id));
  }, [generatedSchedule, myTeam]);

  const selectedTeamMatches = useMemo(() => {
    if (!selectedTeam) return [];
    return results.filter(r =>
      (String(r.gameType || '').toLowerCase().includes('doubles') || r.team1Id || r.team2Id) &&
      r.status === 'approved' &&
      (String(r.team1Id || r.player1Id) === String(selectedTeam.id) || String(r.team2Id || r.player2Id) === String(selectedTeam.id))
    ).sort((a, b) => new Date(b.date || b.submittedAt || 0) - new Date(a.date || a.submittedAt || 0));
  }, [selectedTeam, results]);

  const selectedTeamSchedule = useMemo(() => {
    if (!selectedTeam) return [];
    return generatedSchedule.filter(f =>
      String(f.homeTeam.id) === String(selectedTeam.id) ||
      String(f.awayTeam.id) === String(selectedTeam.id)
    );
  }, [selectedTeam, generatedSchedule]);

  const handleRefresh = async () => {
    setLoading(true);
    try {
      await forceFetchResults();
      triggerDataRefresh("all");
      showToast("Data synced!", "success");
    } catch (e) {
      showToast("Sync failed", "error");
    }
    setLoading(false);
  };

  return (
    <div className="page animate-fade-in" style={{ maxWidth: "1200px", margin: "0 auto" }}>
      <Breadcrumbs items={[{ label: "Home", path: "/home" }, { label: "Doubles League" }]} />

      <div className="page-header" style={{ marginBottom: "24px", display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <div>
          <h1 className="page-title text-gradient" style={{ fontSize: "2.5rem" }}>Doubles League</h1>
          <p style={{ color: 'var(--text-muted)' }}>Format: Bo7 • Straight In, Double Out 501 • Home & Away (2x vs each team)</p>
        </div>
        <div style={{ display: 'flex', gap: '10px' }}>
          {isAdmin && (
            <button className="btn btn-primary btn-sm" onClick={() => setShowAdminPanel(!showAdminPanel)}>
              {showAdminPanel ? "Close Admin Panel" : "🛡️ Manage Teams & Captains"}
            </button>
          )}
          <button className="btn btn-secondary btn-sm" onClick={handleRefresh} disabled={loading}>
            {loading ? "Syncing..." : "🔄 Sync"}
          </button>
        </div>
      </div>

      {/* COUNTDOWN TIMER CARD */}
      <div className="card glass" style={{ padding: '20px 24px', borderRadius: '18px', marginBottom: '24px', border: '1px solid var(--accent-cyan)', background: 'rgba(56, 189, 248, 0.05)', textAlign: 'center' }}>
        <div style={{ fontSize: '0.8rem', color: 'var(--accent-cyan)', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '1px', marginBottom: '6px' }}>
          ⏳ Doubles League Registration & Launch Deadline — 00:00 Friday 30th October 2026
        </div>
        <div style={{ fontSize: '2.2rem', fontWeight: 900, color: 'white', letterSpacing: '2px', fontFamily: 'monospace' }}>
          {formatCountdown(timeRemaining)}
        </div>
        <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '6px', margin: 0 }}>
          Ensure team pairings and captains are created and saved before the deadline!
        </p>
      </div>

      {/* RULES CARD */}
      <div className="card glass" style={{ padding: '20px', borderRadius: '16px', marginBottom: '24px', border: '1px solid rgba(0, 212, 255, 0.2)' }}>
        <h4 style={{ color: 'var(--accent-cyan)', marginBottom: '8px' }}>📌 Doubles League Rules & Scoring</h4>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
          <div>🎯 <strong>Format:</strong> Best of 7 legs • Straight In, Double Out 501</div>
          <div>🏡 <strong>Fixtures:</strong> Double round-robin (Home & Away vs every team)</div>
          <div>📊 <strong>Scoring:</strong> Every leg won = 1 league point (no bonus win points)</div>
        </div>
      </div>

      {/* TABS */}
      <div className="division-tabs" style={{ marginBottom: '24px' }}>
        <button
          className={`division-tab ${activeTab === 'table' ? 'active' : ''}`}
          onClick={() => setActiveTab('table')}
        >
          🏆 League Standings
        </button>
        <button
          className={`division-tab ${activeTab === 'schedule' ? 'active' : ''}`}
          onClick={() => setActiveTab('schedule')}
        >
          🗓️ Schedule & Fixtures ({generatedSchedule.length})
        </button>
      </div>

      {isAdmin && showAdminPanel && (
        <div className="card glass animate-fade-in" style={{ padding: '24px', borderRadius: '20px', marginBottom: '28px', border: '1px solid var(--accent-cyan)' }}>
          <h3 className="card-title" style={{ marginBottom: '16px', color: 'var(--accent-cyan)' }}>🛡️ Admin: Create Doubles Team & Assign Captain</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '16px', marginBottom: '16px' }}>
            <div className="form-group" style={{ margin: 0 }}>
              <label style={{ fontSize: '0.8rem', fontWeight: 700, marginBottom: '6px', display: 'block' }}>Player 1</label>
              <UserSearchSelect users={allUsers} selectedId={duoForm.p1} onSelect={id => setDuoForm({ ...duoForm, p1: id })} label="" onQueryChange={searchUsers} />
            </div>
            <div className="form-group" style={{ margin: 0 }}>
              <label style={{ fontSize: '0.8rem', fontWeight: 700, marginBottom: '6px', display: 'block' }}>Player 2</label>
              <UserSearchSelect users={allUsers} selectedId={duoForm.p2} onSelect={id => setDuoForm({ ...duoForm, p2: id })} label="" onQueryChange={searchUsers} />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '16px', marginBottom: '20px' }}>
            <div className="form-group" style={{ margin: 0 }}>
              <label style={{ fontSize: '0.8rem', fontWeight: 700, marginBottom: '6px', display: 'block' }}>Team Name (Optional)</label>
              <input type="text" className="glass" placeholder="e.g. Bullseye Bandits" value={duoForm.teamName} onChange={e => setDuoForm({ ...duoForm, teamName: e.target.value })} style={{ width: '100%', padding: '12px' }} />
            </div>
            <div className="form-group" style={{ margin: 0 }}>
              <label style={{ fontSize: '0.8rem', fontWeight: 700, marginBottom: '6px', display: 'block' }}>Team Captain</label>
              <select className="glass" value={duoForm.captainId} onChange={e => setDuoForm({ ...duoForm, captainId: e.target.value })} style={{ width: '100%', padding: '12px' }}>
                <option value="">Select Captain...</option>
                {duoForm.p1 && <option value={duoForm.p1}>{allUsers.find(u => u.id === duoForm.p1)?.username || 'Player 1'}</option>}
                {duoForm.p2 && duoForm.p2 !== duoForm.p1 && <option value={duoForm.p2}>{allUsers.find(u => u.id === duoForm.p2)?.username || 'Player 2'}</option>}
              </select>
            </div>
          </div>

          <button className="btn btn-primary" onClick={handleAddTeam} disabled={!duoForm.p1 || !duoForm.p2}>
            Create Doubles Team
          </button>

          <div style={{ marginTop: '24px' }}>
            <h4 style={{ fontSize: '0.95rem', marginBottom: '12px' }}>Existing Teams ({teams.length})</h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '200px', overflowY: 'auto' }}>
              {teams.map(t => {
                const p1 = allUsers.find(u => String(u.id) === String(t.p1Id));
                const p2 = allUsers.find(u => String(u.id) === String(t.p2Id));
                const captain = allUsers.find(u => String(u.id) === String(t.captainId || t.p1Id));
                return (
                  <div key={t.id} className="glass" style={{ padding: '10px 14px', borderRadius: '10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <span style={{ fontWeight: 700 }}>{t.teamName || `${p1?.username || 'P1'} & ${p2?.username || 'P2'}`}</span>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginLeft: '10px' }}>(Captain: {captain?.username || 'None'})</span>
                    </div>
                    <button className="btn btn-danger btn-sm" style={{ padding: '4px 10px', fontSize: '0.75rem' }} onClick={() => handleRemoveTeam(t.id)}>Delete</button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB: STANDINGS */}
      {activeTab === 'table' && (
        <>
          <style>{`
            @keyframes snowFall {
              0% { top: -20px; opacity: 0; transform: translateX(0); }
              15% { opacity: 0.9; }
              85% { opacity: 0.9; }
              100% { top: 100%; opacity: 0.2; transform: translateX(35px); }
            }
            @keyframes twinkleBulb {
              0%, 100% { opacity: 0.35; transform: scale(0.9); box-shadow: 0 0 3px currentColor; }
              50% { opacity: 1; transform: scale(1.15); box-shadow: 0 0 12px currentColor, 0 0 24px currentColor; }
            }
            @keyframes tinselShimmer {
              0% { filter: hue-rotate(0deg) brightness(1) drop-shadow(0 0 15px rgba(239,68,68,0.7)); }
              50% { filter: hue-rotate(25deg) brightness(1.35) drop-shadow(0 0 28px rgba(16,185,129,0.9)); }
              100% { filter: hue-rotate(0deg) brightness(1) drop-shadow(0 0 15px rgba(239,68,68,0.7)); }
            }
          `}</style>

          {/* Rules Accordion */}
          <div
            className="card glass"
            style={{
              borderRadius: "14px",
              marginBottom: "16px",
              border: "1px solid rgba(255,255,255,0.08)",
              overflow: "hidden"
            }}
          >
            <button
              onClick={() => setShowInfoAccordion(!showInfoAccordion)}
              style={{
                width: "100%",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                padding: "14px 20px",
                background: "transparent",
                border: "none",
                color: "white",
                fontWeight: 800,
                fontSize: "0.92rem",
                cursor: "pointer",
                textAlign: "left"
              }}
            >
              <span>Doubles League rules, tie-breakers & scoring — how to read this table</span>
              <span style={{ fontSize: "1.2rem", color: "var(--accent-cyan)", fontWeight: 900 }}>{showInfoAccordion ? "−" : "+"}</span>
            </button>
            {showInfoAccordion && (
              <div style={{ padding: "0 20px 18px", color: "var(--text-muted)", fontSize: "0.88rem", lineHeight: "1.7", borderTop: "1px solid rgba(255,255,255,0.05)" }}>
                <p style={{ margin: "10px 0 6px", color: "#fff", fontWeight: 700 }}>📊 Table Structure & Rankings</p>
                <ul style={{ margin: 0, paddingLeft: "20px" }}>
                  <li><strong>Points System:</strong> Every leg won in a doubles fixture earns 1 Leg Point for your team.</li>
                  <li><strong>Tie-Breakers:</strong> Standings are ranked by Total Points (Leg Pts) &rarr; Leg Difference (+/-) &rarr; Legs Won.</li>
                  <li><strong>Title Contenders:</strong> Top 2 teams at the end of the double round-robin compete for the Doubles Championship.</li>
                </ul>
              </div>
            )}
          </div>

          {/* Controls & Search Bar */}
          <div className="card glass" style={{ padding: '18px 22px', borderRadius: '16px', marginBottom: '16px', border: '1px solid rgba(139, 92, 246, 0.3)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px', marginBottom: '14px' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 700 }}>Table detail</label>
                <div style={{ display: 'flex', background: 'rgba(0,0,0,0.4)', borderRadius: '10px', padding: '3px' }}>
                  <button
                    onClick={() => setTableMode('compact')}
                    className={`btn btn-sm ${tableMode === 'compact' ? 'btn-primary' : 'btn-secondary'}`}
                    style={{ fontWeight: 800, fontSize: '0.8rem', padding: '8px 16px', border: 'none', borderRadius: '8px' }}
                  >
                    Compact
                  </button>
                  <button
                    onClick={() => setTableMode('detailed')}
                    className={`btn btn-sm ${tableMode === 'detailed' ? 'btn-primary' : 'btn-secondary'}`}
                    style={{ fontWeight: 800, fontSize: '0.8rem', padding: '8px 16px', border: 'none', borderRadius: '8px' }}
                  >
                    Detailed
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: 1, maxWidth: '420px' }}>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 700 }}>Filter by team / player name</label>
                <div style={{ position: 'relative' }}>
                  <input
                    type="text"
                    className="glass"
                    placeholder="Type a team or player name..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '10px 36px 10px 14px',
                      borderRadius: '10px',
                      fontSize: '0.9rem',
                      color: 'white',
                      border: '1px solid rgba(255,255,255,0.18)',
                      background: 'rgba(0,0,0,0.3)'
                    }}
                  />
                  {searchQuery && (
                    <button
                      onClick={() => setSearchQuery('')}
                      style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: '0.9rem' }}
                    >
                      ✕
                    </button>
                  )}
                </div>
              </div>

              <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-end' }}>
                <button
                  onClick={() => window.print()}
                  className="btn btn-secondary btn-sm"
                  style={{ fontWeight: 800, fontSize: '0.82rem', padding: '10px 16px', borderRadius: '10px' }}
                >
                  🖨️ Print
                </button>

                <button
                  onClick={() => {
                    const textSummary = `Elite Arrows - Doubles League Standings\nCheck out standings on Elite Arrows!`;
                    navigator.clipboard?.writeText(textSummary);
                    showToast('Doubles table summary copied to clipboard!', 'success');
                  }}
                  className="btn btn-secondary btn-sm"
                  style={{ fontWeight: 800, fontSize: '0.82rem', padding: '10px 16px', borderRadius: '10px', background: 'rgba(139,92,246,0.2)', color: '#d8b4fe' }}
                >
                  📸 Share view
                </button>
              </div>
            </div>

            <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
              Showing <strong>{filteredAndSortedTeams.length}</strong> {filteredAndSortedTeams.length === 1 ? 'team' : 'teams'} in <strong>Doubles League</strong>.
            </div>
          </div>

          {/* Zone Legend Bar */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '12px',
              padding: '12px 18px',
              background: 'rgba(0,0,0,0.25)',
              borderRadius: '12px',
              marginBottom: '14px',
              border: '1px solid rgba(255,255,255,0.06)'
            }}
          >
            <div style={{ display: 'flex', gap: '18px', alignItems: 'center', flexWrap: 'wrap', fontSize: '0.85rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#fbbf24', fontWeight: 800 }}>
                <span>👑 ▲</span> Title Contenders (Top 2)
              </div>
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              Click any team row to inspect match history
            </div>
          </div>

          <div
            className="card glass animate-fade-in"
            style={{
              padding: 0,
              borderRadius: "16px",
              overflow: "hidden",
              position: "relative",
              background: 'linear-gradient(135deg, rgba(26, 11, 11, 0.95), rgba(11, 41, 28, 0.95), rgba(26, 11, 11, 0.95))',
              border: '6px solid',
              borderImage: 'linear-gradient(90deg, #ef4444, #34d399, #fbbf24, #38bdf8, #ec4899, #ef4444) 1',
              animation: 'tinselShimmer 3s ease-in-out infinite',
              boxShadow: '0 25px 90px rgba(0, 0, 0, 0.9), 0 0 70px rgba(239, 68, 68, 0.7), 0 0 110px rgba(16, 185, 129, 0.6), inset 0 0 50px rgba(251, 191, 36, 0.4)'
            }}
          >
            {/* Snowfall Effect */}
            <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden', zIndex: 10 }}>
              {['❄', '❅', '❆', '❄', '❅', '❆', '❄', '❅', '❄', '❅'].map((flake, i) => (
                <div key={i} style={{
                  position: 'absolute',
                  top: '-20px',
                  left: `${(i * 10) + 4}%`,
                  color: 'rgba(255,255,255,0.85)',
                  fontSize: `${Math.random() * 12 + 10}px`,
                  animation: `snowFall ${Math.random() * 3 + 4}s linear infinite`,
                  animationDelay: `${Math.random() * 3}s`
                }}>
                  {flake}
                </div>
              ))}
            </div>

            {/* Realistic Glowing Christmas Lights Wire & Bulbs */}
            <div style={{ position: 'relative', background: 'rgba(5, 10, 8, 0.85)', padding: '10px 16px', borderBottom: '1px solid rgba(255,255,255,0.15)', overflow: 'hidden', zIndex: 11 }}>
              <div style={{ position: 'absolute', top: '10px', left: 0, right: 0, height: '2px', background: 'rgba(255,255,255,0.25)' }} />
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', position: 'relative', zIndex: 2, padding: '0 8px' }}>
                {['#ef4444', '#10b981', '#38bdf8', '#fbbf24', '#ec4899', '#ef4444', '#10b981', '#38bdf8', '#fbbf24', '#ec4899', '#ef4444', '#10b981', '#38bdf8', '#fbbf24', '#ec4899'].map((color, idx) => (
                  <div key={idx} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                    <div style={{ width: '2px', height: '6px', background: 'rgba(255,255,255,0.4)' }} />
                    <div style={{
                      width: '12px',
                      height: '16px',
                      borderRadius: '50% 50% 45% 45%',
                      backgroundColor: color,
                      boxShadow: `0 0 8px ${color}, 0 0 16px ${color}`,
                      animation: `twinkleBulb 1.2s ease-in-out infinite`,
                      animationDelay: `${idx * 0.12}s`
                    }} />
                  </div>
                ))}
              </div>
            </div>

            {/* Snow Accumulation / Drifts at Top & Bottom */}
            <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '18px', background: 'linear-gradient(180deg, rgba(255,255,255,0.3) 0%, rgba(255,255,255,0.08) 60%, transparent 100%)', pointerEvents: 'none', zIndex: 12 }} />
            <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: '18px', background: 'linear-gradient(0deg, rgba(255,255,255,0.25) 0%, rgba(255,255,255,0.06) 60%, transparent 100%)', pointerEvents: 'none', zIndex: 12 }} />

            {/* Christmas Watermark Background (Tree & Snowman) */}
            <div style={{
              position: 'absolute',
              right: '25px',
              bottom: '40px',
              fontSize: '11rem',
              opacity: 0.045,
              pointerEvents: 'none',
              userSelect: 'none',
              zIndex: 2,
              filter: 'drop-shadow(0 0 20px rgba(255,255,255,0.2))'
            }}>
              🎄
            </div>
            <div style={{
              position: 'absolute',
              left: '30px',
              top: '90px',
              fontSize: '9rem',
              opacity: 0.04,
              pointerEvents: 'none',
              userSelect: 'none',
              zIndex: 2
            }}>
              ⛄
            </div>

            <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch', width: '100%' }}>
              <table style={{ width: "100%", minWidth: "600px", borderCollapse: "collapse" }}>
                <thead>
                  <tr style={{ background: "rgba(0,0,0,0.45)", color: "white", fontSize: "0.72rem", textTransform: "uppercase", fontWeight: 900, borderBottom: "2px solid rgba(139, 92, 246, 0.35)", height: "44px" }}>
                    {renderSortHeader("POS", "pos", { width: "70px", textAlign: "center", paddingLeft: "8px" })}
                    {renderSortHeader("TEAM & CAPTAIN", "team", { textAlign: "left", paddingLeft: "16px" })}
                    {renderSortHeader("P", "played", { width: "55px", textAlign: "center" })}
                    {renderSortHeader("W", "wins", { width: "55px", textAlign: "center" })}
                    {renderSortHeader("D", "draws", { width: "55px", textAlign: "center" })}
                    {renderSortHeader("L", "losses", { width: "55px", textAlign: "center" })}
                    {renderSortHeader("+/-", "legDiff", { width: "65px", textAlign: "center" })}
                    {renderSortHeader("PTS", "points", { width: "75px", textAlign: "center", color: "var(--accent-cyan)" })}
                  </tr>
                </thead>
                <tbody>
                  {filteredAndSortedTeams.length === 0 ? (
                    <tr>
                      <td colSpan={8} style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
                        {searchQuery ? `No teams match "${searchQuery}".` : 'No doubles teams registered yet.'}
                      </td>
                    </tr>
                  ) : (
                    filteredAndSortedTeams.map((row) => {
                      const origRank = originalRanks.get(String(row.id)) || 1;
                      const index = origRank - 1;
                      const legDiff = row.legsWon - row.legsLost;
                      const isFirst = index === 0;
                      const isSecond = index === 1;
                      const isBronze = index === 2;

                      const rowBg = isFirst
                        ? 'linear-gradient(90deg, rgba(251, 191, 36, 0.3) 0%, rgba(251, 191, 36, 0.08) 100%)'
                        : isSecond
                        ? 'linear-gradient(90deg, rgba(203, 213, 225, 0.25) 0%, rgba(203, 213, 225, 0.06) 100%)'
                        : isBronze
                        ? 'linear-gradient(90deg, rgba(217, 119, 6, 0.25) 0%, rgba(217, 119, 6, 0.06) 100%)'
                        : 'transparent';

                      const boxShadowStyle = isFirst
                        ? 'inset 4px 0 0 0 #fbbf24, inset 0 0 25px rgba(251, 191, 36, 0.3)'
                        : isSecond
                        ? 'inset 4px 0 0 0 #cbd5e1, inset 0 0 20px rgba(203, 213, 225, 0.25)'
                        : isBronze
                        ? 'inset 4px 0 0 0 #d97706, inset 0 0 20px rgba(217, 119, 6, 0.25)'
                        : 'none';

                      const borderLeftColor = isFirst ? '#fbbf24' : isSecond ? '#cbd5e1' : isBronze ? '#d97706' : 'transparent';
                      const medalBadge = isFirst ? '👑 1' : isSecond ? '🥈 2' : isBronze ? '🥉 3' : null;

                      const teamDoc = teams.find(t => String(t.id) === String(row.id));
                      const p1 = allUsers.find(u => String(u.id) === String(teamDoc?.p1Id));
                      const p2 = allUsers.find(u => String(u.id) === String(teamDoc?.p2Id));
                      const teamLogo = teamDoc?.teamLogo || row.teamLogo || null;
                      const p1Pic = p1?.profilePicture || p1?.photoURL || p1?.avatar || null;
                      const p2Pic = p2?.profilePicture || p2?.photoURL || p2?.avatar || null;
                      const p1Init = p1?.username ? p1.username.substring(0, 1).toUpperCase() : 'P1';
                      const p2Init = p2?.username ? p2.username.substring(0, 1).toUpperCase() : 'P2';

                      return (
                        <tr
                          key={row.id}
                          style={{
                            borderBottom: "1px solid rgba(255,255,255,0.08)",
                            fontSize: '0.9rem',
                            cursor: 'pointer',
                            background: rowBg,
                            boxShadow: boxShadowStyle,
                            borderLeft: `5px solid ${borderLeftColor}`
                          }}
                          className="table-row-hover"
                          onClick={() => setSelectedTeam(row)}
                        >
                          <td style={{ textAlign: 'center', fontWeight: 900, fontSize: '1rem', color: isFirst ? '#fbbf24' : isSecond ? '#cbd5e1' : isBronze ? '#d97706' : 'rgba(255,255,255,0.7)', textShadow: (isFirst || isSecond || isBronze) ? `0 0 14px ${isFirst ? '#fbbf24' : isSecond ? '#cbd5e1' : '#d97706'}` : 'none' }}>
                            {medalBadge || origRank}
                          </td>
                          <td style={{ padding: '12px 16px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                              {teamLogo ? (
                                <img src={teamLogo} alt={row.teamName} style={{ width: '38px', height: '38px', borderRadius: '50%', objectFit: 'cover', border: '2px solid var(--accent-cyan)', flexShrink: 0 }} />
                              ) : (
                                <div style={{ display: 'flex', alignItems: 'center', position: 'relative', width: '48px', height: '32px', flexShrink: 0 }}>
                                  {p1Pic ? (
                                    <img src={p1Pic} alt={p1?.username || 'P1'} style={{ width: '30px', height: '30px', borderRadius: '50%', objectFit: 'cover', border: '2px solid #0f172a', position: 'absolute', left: 0, zIndex: 2 }} />
                                  ) : (
                                    <div style={{ width: '30px', height: '30px', borderRadius: '50%', background: 'var(--accent-cyan)', color: '#0f172a', fontWeight: 900, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.75rem', border: '2px solid #0f172a', position: 'absolute', left: 0, zIndex: 2 }}>
                                      {p1Init}
                                    </div>
                                  )}
                                  {p2Pic ? (
                                    <img src={p2Pic} alt={p2?.username || 'P2'} style={{ width: '30px', height: '30px', borderRadius: '50%', objectFit: 'cover', border: '2px solid #0f172a', position: 'absolute', left: '16px', zIndex: 1 }} />
                                  ) : (
                                    <div style={{ width: '30px', height: '30px', borderRadius: '50%', background: '#a78bfa', color: '#0f172a', fontWeight: 900, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.75rem', border: '2px solid #0f172a', position: 'absolute', left: '16px', zIndex: 1 }}>
                                      {p2Init}
                                    </div>
                                  )}
                                </div>
                              )}
                              <div>
                                <div style={{ fontWeight: 800, color: isFirst ? '#fbbf24' : isSecond ? '#cbd5e1' : isBronze ? '#d97706' : 'var(--accent-cyan)' }}>
                                  {row.teamName} 🔍
                                </div>
                                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                                  {p1?.username || 'P1'} & {p2?.username || 'P2'} {row.captainName ? `• ${row.captainName}` : ''}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td style={{ textAlign: 'center', fontWeight: 700 }}>{row.played}</td>
                          <td style={{ textAlign: 'center', color: '#10b981', fontWeight: 700 }}>{row.wins}</td>
                          <td style={{ textAlign: 'center', color: '#fbbf24', fontWeight: 700 }}>{row.draws}</td>
                          <td style={{ textAlign: 'center', color: '#ef4444', fontWeight: 700 }}>{row.losses}</td>
                          <td style={{ textAlign: 'center', fontWeight: 800, color: legDiff > 0 ? '#34d399' : legDiff < 0 ? '#ef4444' : 'inherit' }}>
                            {legDiff > 0 ? `+${legDiff}` : legDiff}
                          </td>
                          <td style={{ textAlign: 'center', fontWeight: 900, color: isFirst ? '#fbbf24' : 'var(--accent-cyan)', fontSize: '1rem' }}>{row.points}</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div style={{ textAlign: 'center', padding: '14px', background: 'rgba(0,0,0,0.6)', borderTop: '1px solid rgba(255,255,255,0.15)', fontSize: '0.80rem', color: '#fca5a5', fontWeight: 800, letterSpacing: '0.5px', position: 'relative', zIndex: 11 }}>
              🎯 May your trebles land true and your checkouts be high! Best of luck in Doubles League! 🎯
            </div>
          </div>
        </>
      )}

      {/* TAB: SCHEDULE & FIXTURES */}
      {activeTab === 'schedule' && (
        <div>
          <div style={{ display: 'flex', gap: '8px', marginBottom: '20px', flexWrap: 'wrap' }}>
            <button className={`btn btn-sm ${scheduleFilter === 'all' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setScheduleFilter('all')}>All Fixtures ({generatedSchedule.length})</button>
            {myTeam && (
              <button className={`btn btn-sm ${scheduleFilter === 'my' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setScheduleFilter('my')}>⭐ My Team ({myTeamFixtures.length})</button>
            )}
            <button className={`btn btn-sm ${scheduleFilter === 'pending' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setScheduleFilter('pending')}>⏳ Pending ({generatedSchedule.filter(s => !s.isPlayed).length})</button>
            <button className={`btn btn-sm ${scheduleFilter === 'completed' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setScheduleFilter('completed')}>✅ Completed ({generatedSchedule.filter(s => s.isPlayed).length})</button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '16px' }}>
            {generatedSchedule.length === 0 ? (
              <div className="card glass" style={{ textAlign: 'center', padding: '40px', gridColumn: '1 / -1', color: 'var(--text-muted)' }}>
                No fixtures generated. At least 2 teams are required.
              </div>
            ) : (
              generatedSchedule
                .filter(s => scheduleFilter === 'my' ? (myTeam && (String(s.homeTeam.id) === String(myTeam.id) || String(s.awayTeam.id) === String(myTeam.id))) : scheduleFilter === 'pending' ? !s.isPlayed : scheduleFilter === 'completed' ? s.isPlayed : true)
                .map(f => (
                  <div key={f.id} className="card glass" style={{ padding: '20px', borderRadius: '18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', border: '1px solid rgba(255,255,255,0.08)' }}>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: '1rem', fontWeight: 800 }}>
                        <span style={{ color: 'var(--accent-cyan)' }}>🏠 {f.homeName}</span> <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600 }}>(Home)</span>
                      </div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: '4px 0' }}>vs</div>
                      <div style={{ fontSize: '1rem', fontWeight: 800 }}>
                        <span>✈️ {f.awayName}</span> <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600 }}>(Away)</span>
                      </div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      {f.isPlayed ? (
                        <div style={{ background: 'rgba(34, 197, 94, 0.15)', padding: '8px 16px', borderRadius: '10px', border: '1px solid var(--success)' }}>
                          <div style={{ fontSize: '1.2rem', fontWeight: 900, color: 'var(--success)' }}>{f.score}</div>
                          <div style={{ fontSize: '0.7rem', color: 'var(--success)', fontWeight: 800, textTransform: 'uppercase', marginTop: '2px' }}>Completed</div>
                        </div>
                      ) : (
                        <div style={{ background: 'rgba(251, 191, 36, 0.1)', padding: '8px 16px', borderRadius: '10px', border: '1px solid rgba(251,191,36,0.3)' }}>
                          <div style={{ fontSize: '0.8rem', fontWeight: 800, color: '#fbbf24' }}>Bo7 • 501</div>
                          <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '2px' }}>Pending</div>
                        </div>
                      )}
                    </div>
                  </div>
                ))
            )}
          </div>
        </div>
      )}

      {/* TEAM PROFILE MODAL */}
      {selectedTeam && (
        <div className="modal-overlay" onClick={() => setSelectedTeam(null)} style={{ padding: '20px', zIndex: 99999 }}>
          <div className="modal-content glass" onClick={e => e.stopPropagation()} style={{ maxWidth: '750px', width: '95vw', padding: '32px', borderRadius: '24px', border: '1px solid var(--accent-cyan)', maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '20px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                {(() => {
                  const teamDoc = teams.find(t => String(t.id) === String(selectedTeam.id));
                  const logo = teamDoc?.teamLogo || selectedTeam.teamLogo;
                  return logo ? (
                    <img src={logo} alt={selectedTeam.teamName} style={{ width: '64px', height: '64px', borderRadius: '50%', objectFit: 'cover', border: '3px solid var(--accent-cyan)' }} />
                  ) : null;
                })()}
                <div>
                  <h2 style={{ color: 'white', margin: 0, fontSize: '1.8rem' }}>👥 {selectedTeam.teamName}</h2>
                  {selectedTeam.captainName && <p style={{ color: 'var(--accent-cyan)', margin: '4px 0 0', fontWeight: 700, fontSize: '0.9rem' }}>{selectedTeam.captainName}</p>}
                </div>
              </div>
              <button className="btn btn-secondary btn-sm" onClick={() => setSelectedTeam(null)} style={{ fontSize: '1.2rem', padding: '4px 12px' }}>×</button>
            </div>

            {/* Team Logo Upload Action */}
            {(() => {
              const teamDoc = teams.find(t => String(t.id) === String(selectedTeam.id));
              const isMember = Boolean(user && (String(teamDoc?.p1Id) === String(user.id) || String(teamDoc?.p2Id) === String(user.id)));
              if (!isMember && !isAdmin) return null;

              return (
                <div style={{ marginBottom: '20px' }}>
                  <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px', background: 'rgba(0, 212, 255, 0.1)', borderColor: 'var(--accent-cyan)', color: 'white' }}>
                    📷 {teamDoc?.teamLogo ? 'Change Team Logo' : 'Upload Team Logo'}
                    <input type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => handleTeamLogoUpload(e, selectedTeam.id)} />
                  </label>
                </div>
              );
            })()}

            {/* Team Members */}
            {(() => {
              const teamDoc = teams.find(t => String(t.id) === String(selectedTeam.id));
              const p1 = allUsers.find(u => String(u.id) === String(teamDoc?.p1Id));
              const p2 = allUsers.find(u => String(u.id) === String(teamDoc?.p2Id));
              return (
                <div style={{ display: 'flex', gap: '12px', marginBottom: '24px', flexWrap: 'wrap' }}>
                  {p1 && (
                    <Link to={`/profile/${p1.id}`} className="glass" style={{ flex: 1, minWidth: '200px', padding: '14px', borderRadius: '14px', textDecoration: 'none', color: 'white', display: 'flex', alignItems: 'center', gap: '12px', border: '1px solid rgba(255,255,255,0.1)' }}>
                      <div style={{ fontSize: '1.8rem' }}>👤</div>
                      <div>
                        <div style={{ fontWeight: 800, fontSize: '1rem' }}>{p1.username}</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--accent-cyan)' }}>{p1.division || 'Player'}</div>
                      </div>
                    </Link>
                  )}
                  {p2 && (
                    <Link to={`/profile/${p2.id}`} className="glass" style={{ flex: 1, minWidth: '200px', padding: '14px', borderRadius: '14px', textDecoration: 'none', color: 'white', display: 'flex', alignItems: 'center', gap: '12px', border: '1px solid rgba(255,255,255,0.1)' }}>
                      <div style={{ fontSize: '1.8rem' }}>👤</div>
                      <div>
                        <div style={{ fontWeight: 800, fontSize: '1rem' }}>{p2.username}</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--accent-cyan)' }}>{p2.division || 'Player'}</div>
                      </div>
                    </Link>
                  )}
                </div>
              );
            })()}

            {/* Team Stats Summary */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: '12px', marginBottom: '28px' }}>
              <div className="glass" style={{ padding: '14px', borderRadius: '12px', textAlign: 'center' }}>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Played</div>
                <div style={{ fontSize: '1.4rem', fontWeight: 900, color: 'white' }}>{selectedTeam.played}</div>
              </div>
              <div className="glass" style={{ padding: '14px', borderRadius: '12px', textAlign: 'center' }}>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Wins</div>
                <div style={{ fontSize: '1.4rem', fontWeight: 900, color: 'var(--success)' }}>{selectedTeam.wins}</div>
              </div>
              <div className="glass" style={{ padding: '14px', borderRadius: '12px', textAlign: 'center' }}>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Losses</div>
                <div style={{ fontSize: '1.4rem', fontWeight: 900, color: 'var(--error)' }}>{selectedTeam.losses}</div>
              </div>
              <div className="glass" style={{ padding: '14px', borderRadius: '12px', textAlign: 'center' }}>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>+/- Diff</div>
                <div style={{ fontSize: '1.4rem', fontWeight: 900, color: 'var(--accent-cyan)' }}>
                  {selectedTeam.legsWon - selectedTeam.legsLost > 0 ? `+${selectedTeam.legsWon - selectedTeam.legsLost}` : selectedTeam.legsWon - selectedTeam.legsLost}
                </div>
              </div>
              <div className="glass" style={{ padding: '14px', borderRadius: '12px', textAlign: 'center' }}>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Total Pts</div>
                <div style={{ fontSize: '1.4rem', fontWeight: 900, color: '#fbbf24' }}>{selectedTeam.points}</div>
              </div>
            </div>

            {/* Team Schedule & Fixtures */}
            <h3 style={{ fontSize: '1.1rem', marginBottom: '14px', color: 'var(--accent-cyan)' }}>
              🗓️ Team Schedule & Fixtures ({selectedTeamSchedule.length})
            </h3>
            {selectedTeamSchedule.length === 0 ? (
              <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: '24px' }}>No fixtures scheduled for this team.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '28px' }}>
                {selectedTeamSchedule.map(f => {
                  const isHome = String(f.homeTeam.id) === String(selectedTeam.id);
                  const opponentName = isHome ? f.awayName : f.homeName;
                  const venueLabel = isHome ? '🏠 Home' : '✈️ Away';

                  return (
                    <div key={f.id} className="glass" style={{ padding: '12px 16px', borderRadius: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div>
                        <div style={{ fontWeight: 800, fontSize: '0.9rem' }}>
                          <span style={{ color: isHome ? 'var(--accent-cyan)' : 'white' }}>{venueLabel}:</span> vs {opponentName}
                        </div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Bo7 501 • Home & Away</div>
                      </div>
                      <div>
                        {f.isPlayed ? (
                          <span style={{ background: 'rgba(34, 197, 94, 0.2)', color: 'var(--success)', padding: '4px 10px', borderRadius: '6px', fontWeight: 900, fontSize: '0.85rem' }}>
                            {f.score} (Completed)
                          </span>
                        ) : (
                          <span style={{ background: 'rgba(251, 191, 36, 0.1)', color: '#fbbf24', padding: '4px 10px', borderRadius: '6px', fontWeight: 800, fontSize: '0.75rem' }}>
                            Pending
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Team Match History */}
            <h3 style={{ fontSize: '1.1rem', marginBottom: '14px', color: 'var(--accent-cyan)' }}>🎯 Team Match History ({selectedTeamMatches.length})</h3>
            {selectedTeamMatches.length === 0 ? (
              <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>No approved doubles matches recorded for this team yet.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {selectedTeamMatches.map(m => {
                  const isTeam1 = String(m.team1Id || m.player1Id) === String(selectedTeam.id);
                  const yourScore = isTeam1 ? m.score1 : m.score2;
                  const oppScore = isTeam1 ? m.score2 : m.score1;
                  const oppTeamId = isTeam1 ? (m.team2Id || m.player2Id) : (m.team1Id || m.player1Id);
                  const oppTeamDoc = teams.find(t => String(t.id) === String(oppTeamId));
                  const oppP1 = oppTeamDoc ? allUsers.find(u => String(u.id) === String(oppTeamDoc.p1Id)) : null;
                  const oppP2 = oppTeamDoc ? allUsers.find(u => String(u.id) === String(oppTeamDoc.p2Id)) : null;
                  const oppName = oppTeamDoc?.teamName || (oppP1 && oppP2 ? `${oppP1.username} & ${oppP2.username}` : (m.player2 || 'Opponent Team'));
                  const won = yourScore > oppScore;

                  return (
                    <div key={m.id} className="glass" style={{ padding: '14px 18px', borderRadius: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div>
                        <div style={{ fontWeight: 800, fontSize: '0.95rem' }}>vs {oppName}</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{m.date || 'Recent Match'}</div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                        <span style={{ fontSize: '1.1rem', fontWeight: 900, color: 'white' }}>{yourScore} - {oppScore}</span>
                        <span style={{ fontSize: '0.75rem', fontWeight: 900, padding: '4px 10px', borderRadius: '6px', background: won ? 'rgba(34,197,94,0.15)' : 'rgba(239,68,68,0.15)', color: won ? 'var(--success)' : 'var(--error)' }}>
                          {won ? 'WIN' : 'LOSS'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
