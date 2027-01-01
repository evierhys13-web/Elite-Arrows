import { useState, useMemo, useEffect, useCallback } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContextInternal";
import { derivePlayerStatsFromResults } from "../utils/playerStats";
import { getPlayersWithEffectiveDivisions, getDivisionFilteredResults, LEAGUE_DIVISION_NAMES, HIDDEN_LEAGUE_DIVISIONS } from "../utils/leagueStandings";
import { getDivisionFormat, getDivisionFormatLabel, DIVISION_CAPTAINS } from "../context/constants";
import Breadcrumbs from "../components/Breadcrumbs";
import { useToast } from "../context/ToastContext";
import { useSponsorship } from "../context/SponsorshipContext";
import { usePageBackgrounds } from "../context/BackgroundContext";
import { db, doc, setDoc } from "../firebase";

const DIVISION_COLORS = {
  "Pro League": "#ec4899",
  Premier: "#ec4899",
  Elite: "#fbbf24",
  Emerald: "#10b981",
  "Emerald 1": "#047857",
  "Emerald 2": "#10b981",
  Diamond: "#38bdf8",
  Platinum: "#818cf8",
  Overall: "#818cf8",
};

export default function Table() {
  const navigate = useNavigate();
  const {
    user,
    getAllUsers,
    getFixtures,
    getResults,
    triggerDataRefresh,
    adminData,
    getSeasons,
    forceFetchResults,
    fetchResultsBySeason,
    fetchUsersByDivision,
  } = useAuth();

  const { setActiveDivision: setContextDivision } = usePageBackgrounds();
  const { configs, assets } = useSponsorship();

  const allUsers = getAllUsers();
  const fixtures = getFixtures();
  const results = getResults();

  const [activeDivision, setActiveDivision] = useState("Overall");

  const activeLeagueId = useMemo(() => {
    return Object.keys(LEAGUE_DIVISION_NAMES).find(k => LEAGUE_DIVISION_NAMES[k] === activeDivision);
  }, [activeDivision]);

  const sponsorConfig = activeLeagueId ? configs[activeLeagueId] : null;
  const sponsorAssets = activeLeagueId ? assets[activeLeagueId] : null;
  const isSponsored = sponsorConfig?.enabled;

  useEffect(() => {
    setContextDivision(activeDivision);
    return () => setContextDivision(null);
  }, [activeDivision, setContextDivision]);

  const { showToast } = useToast();

  const [refreshKey, setRefreshKey] = useState(0);
  const [selectedSeason, setSelectedSeason] = useState(adminData?.currentSeason || "Elite Arrows Season 6");

  const isFestiveSeason8 = selectedSeason.toLowerCase().includes('season 8') || selectedSeason.toLowerCase().includes('festive');
  const [tableMode, setTableMode] = useState('detailed');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortField, setSortField] = useState('pos');
  const [sortOrder, setSortOrder] = useState('asc');
  const [showInfoAccordion, setShowInfoAccordion] = useState(false);

  const [loadingSeason, setLoadingSeason] = useState(
    () => allUsers.length > 0 || results.length > 0 ? false : true,
  );
  const [hasInitializedSeason, setHasInitializedSeason] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const loadSeasonData = async () => {
      if (allUsers.length > 0 || results.length > 0) {
        setLoadingSeason(false);
      } else {
        setLoadingSeason(true);
      }
      await Promise.all([
        fetchResultsBySeason(selectedSeason),
        fetchUsersByDivision(activeDivision),
      ]);
      if (!cancelled) setLoadingSeason(false);
    };
    loadSeasonData();
    return () => { cancelled = true; };
  }, [
    selectedSeason,
    activeDivision,
    fetchResultsBySeason,
    fetchUsersByDivision,
  ]);

  const [editingManual, setEditingManual] = useState(null);
  const [manualForm, setManualForm] = useState({
    played: 0,
    wins: 0,
    draws: 0,
    losses: 0,
    points: 0,
    legsWon: 0,
    legsLost: 0,
    division: "",
  });

  const isAdmin = user?.isAdmin === true;

  const [isMobile, setIsMobile] = useState(window.innerWidth < 768);
  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  const getDivisionsForSeason = useCallback(() => {
    return ["Overall", "Premier", "Elite", "Emerald 1", "Emerald 2", "Diamond"];
  }, []);

  const divisions = getDivisionsForSeason();
  const seasons = useMemo(() => getSeasons().filter(s => !s.isArchived), [getSeasons]);

  useEffect(() => {
    if (!hasInitializedSeason) {
      setSelectedSeason(adminData?.currentSeason || "Elite Arrows Season 6");
      setHasInitializedSeason(true);
    }
  }, [hasInitializedSeason]);

  const activeSeasonDoc = useMemo(
    () => seasons.find((s) => s.name === selectedSeason),
    [seasons, selectedSeason],
  );

  const usersWithCorrectDivisions = useMemo(
    () => getPlayersWithEffectiveDivisions(allUsers, activeSeasonDoc, selectedSeason, adminData),
    [allUsers, activeSeasonDoc, selectedSeason, adminData],
  );

  const divisionFilteredResults = useMemo(
    () => getDivisionFilteredResults(results, usersWithCorrectDivisions),
    [results, usersWithCorrectDivisions],
  );

  const playerStats = useMemo(() => {
    return derivePlayerStatsFromResults(usersWithCorrectDivisions, divisionFilteredResults, {
      fixtures,
      adminData,
      leagueOnly: true,
      currentSeason: selectedSeason,
      includePlayoffs: false,
    });
  }, [usersWithCorrectDivisions, divisionFilteredResults, fixtures, adminData, selectedSeason]);

  const playersInDivision = useMemo(() => {
    const source =
      activeDivision === "Overall"
        ? usersWithCorrectDivisions
        : usersWithCorrectDivisions.filter(
            (u) => u.division === activeDivision,
          );

    return source
      .filter(p => {
        const uname = String(p.username || p.name || '').trim();
        if (!uname || uname.toLowerCase() === 'player 8' || uname.toLowerCase() === 'blank') return false;
        if (selectedSeason === "Season 4" && uname === "Tom Beaumont") {
          return false;
        }
        return true;
      })
      .map((p) => ({
        ...p,
        displayDivision: p.division || "Unassigned",
        stats: playerStats[String(p.id)] || {
          played: 0,
          wins: 0,
          draws: 0,
          losses: 0,
          legsWon: 0,
          legsLost: 0,
          points: 0,
          average: p.threeDartAverage || 0,
        },
      }))
      .filter((p) => {
        if (activeDivision !== "Overall") return true;

        if (p.division === "Platinum" || HIDDEN_LEAGUE_DIVISIONS.includes(p.division)) return false;

        if (selectedSeason === "Season 4") {
          return p.division && p.division !== "Unassigned" && p.division !== "Admin";
        }

        const hasValidDivision =
          p.division && p.division !== "Unassigned" && p.division !== "Admin";
        return p.stats.played > 0 || hasValidDivision;
      })
      .sort((a, b) => {
        if (b.stats.points !== a.stats.points)
          return b.stats.points - a.stats.points;
        const aLegDiff = a.stats.legsWon - a.stats.legsLost;
        const bLegDiff = b.stats.legsWon - b.stats.legsLost;
        if (bLegDiff !== aLegDiff) return bLegDiff - aLegDiff;
        if (b.stats.legsWon !== a.stats.legsWon)
          return b.stats.legsWon - a.stats.legsWon;
        return (b.stats.average || 0) - (a.stats.average || 0);
      });
  }, [activeDivision, usersWithCorrectDivisions, playerStats, selectedSeason]);

  // Original Ranks map for accurate POS display even when searched/sorted
  const originalRanks = useMemo(() => {
    const map = new Map();
    playersInDivision.forEach((p, idx) => {
      map.set(String(p.id), idx + 1);
    });
    return map;
  }, [playersInDivision]);

  // Filter and Sort players for display
  const filteredAndSortedPlayers = useMemo(() => {
    let list = playersInDivision;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter((p) => {
        const name = (p.username || p.name || "").toLowerCase();
        return name.includes(q);
      });
    }

    if (sortField === "pos") {
      return sortOrder === "asc" ? list : [...list].reverse();
    }

    return [...list].sort((a, b) => {
      let valA, valB;
      switch (sortField) {
        case "player":
          valA = (a.username || a.name || "").toLowerCase();
          valB = (b.username || b.name || "").toLowerCase();
          break;
        case "played":
          valA = a.stats.played;
          valB = b.stats.played;
          break;
        case "wins":
          valA = a.stats.wins;
          valB = b.stats.wins;
          break;
        case "draws":
          valA = a.stats.draws;
          valB = b.stats.draws;
          break;
        case "losses":
          valA = a.stats.losses;
          valB = b.stats.losses;
          break;
        case "legDiff":
          valA = a.stats.legsWon - a.stats.legsLost;
          valB = b.stats.legsWon - b.stats.legsLost;
          break;
        case "average":
          valA = a.stats.average || 0;
          valB = b.stats.average || 0;
          break;
        case "180s":
          valA = a.stats["180s"] || 0;
          valB = b.stats["180s"] || 0;
          break;
        case "highestCheckout":
          valA = a.stats.highestCheckout || 0;
          valB = b.stats.highestCheckout || 0;
          break;
        case "points":
          valA = a.stats.points;
          valB = b.stats.points;
          break;
        default:
          return 0;
      }
      if (valA < valB) return sortOrder === "asc" ? -1 : 1;
      if (valA > valB) return sortOrder === "asc" ? 1 : -1;
      return 0;
    });
  }, [playersInDivision, searchQuery, sortField, sortOrder]);

  const handleSort = (field) => {
    if (sortField === field) {
      setSortOrder(sortOrder === "asc" ? "desc" : "asc");
    } else {
      setSortField(field);
      setSortOrder(field === "player" || field === "pos" ? "asc" : "desc");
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

  const getInitials = (name) => {
    if (!name) return "?";
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  };

  const getAvatarColor = (name) => {
    const colors = ["#8b5cf6", "#ec4899", "#3b82f6", "#10b981", "#f59e0b", "#06b6d4", "#6366f1", "#ef4444"];
    let hash = 0;
    for (let i = 0; i < (name || "").length; i++) {
      hash = name.charCodeAt(i) + ((hash << 5) - hash);
    }
    return colors[Math.abs(hash) % colors.length];
  };

  const archive = useMemo(() => Array.isArray(sponsorConfig?.seasonsArchive) ? sponsorConfig.seasonsArchive : [], [sponsorConfig]);
  const latestWinner = useMemo(() => archive[archive.length - 1], [archive]);
  const nameOf = useCallback((entry, id) => (entry?.names && entry.names[String(id)]) || (playersInDivision.find((p) => String(p.id) === String(id))?.username) || id, [playersInDivision]);
  const accentColor = DIVISION_COLORS[activeDivision] || '#38bdf8';

  const handleRefresh = async () => {
    setLoadingSeason(true);
    showToast("Performing Deep Sync with server...", "info");
    try {
      localStorage.removeItem("eliteArrowsResults");
      localStorage.removeItem("eliteArrowsFixtures");
      const ok = await forceFetchResults();
      triggerDataRefresh("all");
      setRefreshKey((prev) => prev + 1);
      showToast(
        ok ? "Table data synced!" : "Sync failed — check connection",
        ok ? "success" : "warning",
      );
    } catch (e) {
      console.error("Table Sync Error:", e);
      showToast("Sync Error", "error");
    }
    setLoadingSeason(false);
  };

  const openManualEditor = (player, e) => {
    if (e) e.stopPropagation();
    const ms = player.manualStats || {};
    setManualForm({
      played: ms.played ?? player.stats.played,
      wins: ms.wins ?? player.stats.wins,
      draws: ms.draws ?? player.stats.draws,
      losses: ms.losses ?? player.stats.losses,
      points: ms.points ?? player.stats.points,
      legsWon: ms.legsWon ?? player.stats.legsWon,
      legsLost: ms.legsLost ?? player.stats.legsLost,
      division: player.division || "Unassigned",
    });
    setEditingManual(player);
  };

  const saveAdminAdjustments = async () => {
    if (!editingManual) return;
    try {
      const targetId = editingManual.id;
      const newDiv = manualForm.division;
      if (newDiv !== editingManual.division) {
        if (selectedSeason === (adminData?.currentSeason || "Elite Arrows Season 6")) {
          await setDoc(
            doc(db, "users", targetId),
            { division: newDiv },
            { merge: true },
          );
        } else {
          const seasonDoc = seasons.find((s) => s.name === selectedSeason);
          if (seasonDoc) {
            const stagedDivisions = { ...(seasonDoc.stagedDivisions || {}) };
            if (newDiv === "Unassigned") {
              delete stagedDivisions[targetId];
            } else {
              stagedDivisions[targetId] = newDiv;
            }
            await setDoc(
              doc(db, "seasons", seasonDoc.id),
              { stagedDivisions },
              { merge: true },
            );
          }
        }
      }

      const defaultStats = {
        played: 0,
        wins: 0,
        draws: 0,
        losses: 0,
        points: 0,
        legsWon: 0,
        legsLost: 0,
      };
      const hasChanges = Object.keys(defaultStats).some((k) => {
        const v = Number(manualForm[k]) || 0;
        const existing = (editingManual.manualStats || {})[k];
        return v !== (existing ?? editingManual.stats[k]);
      });

      if (!hasChanges) {
        await setDoc(
          doc(db, "users", targetId),
          { manualStats: null },
          { merge: true },
        );
      } else {
        const payload = {};
        Object.keys(defaultStats).forEach((k) => {
          payload[k] = Number(manualForm[k]) || 0;
        });
        await setDoc(
          doc(db, "users", targetId),
          { manualStats: payload },
          { merge: true },
        );
      }

      showToast("Adjustments saved successfully", "success");
      setEditingManual(null);
      triggerDataRefresh("all");
      setRefreshKey((prev) => prev + 1);
    } catch (err) {
      console.error("Save manual entry error:", err);
      showToast("Error saving manual entry: " + err.message, "error");
    }
  };

  return (
    <div
      className="page animate-fade-in"
      style={{ maxWidth: "1400px", margin: "0 auto", padding: "20px 16px" }}
    >
      <Breadcrumbs
        items={[
          { label: "Home", path: "/home" },
          { label: "League Table", path: "/table" },
        ]}
      />

      {isSponsored && (
        <div className="card glass animate-fade-in" style={{
          padding: '16px 20px',
          marginBottom: '20px',
          display: 'flex',
          alignItems: 'center',
          gap: '16px',
          border: `1px solid ${DIVISION_COLORS[activeDivision] || 'var(--border)'}44`,
          background: `linear-gradient(90deg, ${DIVISION_COLORS[activeDivision] || 'var(--accent-cyan)'}11, transparent)`
        }}>
          {sponsorAssets?.sponsorLogo && (
            <img src={sponsorAssets.sponsorLogo} alt="Sponsor" style={{ height: '44px', maxWidth: '120px', objectFit: 'contain', borderRadius: '6px' }} />
          )}
          <div>
            <div style={{ fontSize: '0.65rem', textTransform: 'uppercase', letterSpacing: '1px', color: 'var(--text-muted)', marginBottom: '2px' }}>
              Official Partner of {activeDivision} Division
            </div>
            <div style={{ fontWeight: 800, fontSize: '1.1rem', color: '#fff' }}>
              {sponsorConfig.namingTitle || `${sponsorConfig.sponsorName} ${activeDivision} League`}
            </div>
          </div>
          {sponsorConfig.sponsorUrl && (
            <a href={sponsorConfig.sponsorUrl} target="_blank" rel="noopener noreferrer" className="btn btn-sm" style={{ marginLeft: 'auto', background: 'rgba(255,255,255,0.05)', fontSize: '0.75rem' }}>
              Visit Sponsor
            </a>
          )}
        </div>
      )}

      {isSponsored && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '16px', marginBottom: '20px' }}>
          {sponsorConfig.prizes?.pots?.length > 0 && (
            <div className="card glass" style={{ borderRadius: '16px', padding: '18px', border: `1px solid ${accentColor}33` }}>
              <h3 style={{ margin: '0 0 12px', fontSize: '1rem', color: '#fff' }}>🏆 {sponsorConfig.prizes.title || 'Prize Fund'}</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {sponsorConfig.prizes.pots.map((pot, index) => (
                  <div key={index} style={{
                    position: 'relative',
                    borderRadius: '12px',
                    overflow: 'hidden',
                    padding: '14px',
                    background: sponsorAssets?.prizeImages?.[String(index)]
                      ? `linear-gradient(rgba(11,5,29,0.55), rgba(11,5,29,0.75)), url(${sponsorAssets.prizeImages[String(index)]}) center/cover no-repeat`
                      : 'rgba(255,255,255,0.05)',
                    border: `1px solid ${accentColor}33`,
                    color: '#fff',
                  }}>
                    <div style={{ fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.5px', color: '#cbd5e1' }}>{pot.label || `Prize ${index + 1}`}</div>
                    <div style={{ fontSize: '1.2rem', fontWeight: 800, color: accentColor }}>{pot.amount || '—'}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {(latestWinner || sponsorAssets?.championImage) && (
            <div className="card glass" style={{ borderRadius: '16px', padding: '18px', border: `1px solid ${accentColor}33`, position: 'relative', overflow: 'hidden' }}>
              {sponsorAssets?.championImage && (
                <img src={sponsorAssets.championImage} alt="champion" style={{ width: '100%', height: '180px', objectFit: 'cover', borderRadius: '12px', display: 'block' }} />
              )}
              <div style={{ position: 'relative', marginTop: sponsorAssets?.championImage ? 12 : 0, textAlign: 'center' }}>
                <div style={{ fontSize: '2rem' }}>👑</div>
                <div style={{ fontSize: '1.1rem', fontWeight: 800, color: accentColor }}>{latestWinner ? (nameOf(latestWinner, latestWinner.champUserId) || 'Champion') : (sponsorConfig.champion?.caption || `${activeDivision} Champion`)}</div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{latestWinner?.season || ''}</div>
                {sponsorConfig.champion?.caption && <div style={{ fontSize: '0.8rem', color: '#cbd5e1', marginTop: '4px' }}>{sponsorConfig.champion.caption}</div>}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Header */}
      <div className="page-header" style={{ marginBottom: "20px" }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "16px",
          }}
        >
          <div>
            <h1
              className="page-title text-gradient"
              style={{ fontSize: "2.4rem", marginBottom: "4px", fontWeight: 900 }}
            >
              League Standings
            </h1>
            <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
              <span style={{ fontSize: "0.9rem", color: "var(--text-muted)", fontWeight: 700 }}>
                {selectedSeason}
              </span>
              {isAdmin && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginLeft: '10px' }}>
                  <span style={{ fontSize: '0.75rem', color: 'var(--accent-cyan)', fontWeight: 700 }}>🔍 Admin View:</span>
                  <select
                    className="glass"
                    value={selectedSeason}
                    onChange={(e) => setSelectedSeason(e.target.value)}
                    style={{ padding: '6px 12px', borderRadius: '8px', fontSize: '0.82rem', color: 'white', background: 'rgba(0,0,0,0.5)', border: '1px solid var(--accent-cyan)', cursor: 'pointer' }}
                  >
                    {Array.from(new Set([
                      adminData?.currentSeason || 'Elite Arrows Season 9',
                      'Elite Arrows Season 9',
                      'Elite Arrows Festive Season 8',
                      'Elite Arrows Season 7',
                      'Elite Arrows Season 6',
                      ...seasons.map(s => s.name)
                    ])).map(sName => (
                      <option key={sName} value={sName} style={{ background: '#0f172a', color: 'white' }}>
                        {sName} {sName === adminData?.currentSeason ? '(Live)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </div>
          <button
            className="btn btn-secondary btn-sm glass"
            onClick={handleRefresh}
            style={{ padding: "10px 16px", borderRadius: "10px", fontWeight: 800 }}
          >
            🔄 Sync Data
          </button>
        </div>
      </div>

      {/* Division Tabs */}
      <div
        className="division-tabs"
        style={{
          display: "flex",
          overflowX: "auto",
          gap: "10px",
          marginBottom: "18px",
          paddingBottom: "8px",
          scrollbarWidth: "none",
          msOverflowStyle: "none",
        }}
      >
        {divisions.map((div, index) => {
          const isSelected = activeDivision === div;
          const color = DIVISION_COLORS[div] || '#38bdf8';
          return (
            <button
              key={div}
              className={`division-tab ${isSelected ? "active" : ""}`}
              onClick={() => setActiveDivision(div)}
              style={{
                position: "relative",
                whiteSpace: "nowrap",
                padding: "10px 22px",
                fontFamily: "'Orbitron', 'Inter', sans-serif",
                fontSize: "0.85rem",
                fontWeight: "800",
                letterSpacing: "0.12em",
                borderRadius: "999px",
                border: "2px solid",
                borderColor: isSelected ? color : "rgba(255,255,255,0.12)",
                color: isSelected ? "#ffffff" : "rgba(255,255,255,0.65)",
                background: isSelected
                  ? `linear-gradient(135deg, ${color}66 0%, ${color}22 50%, rgba(139, 92, 246, 0.25) 100%)`
                  : "rgba(15, 23, 42, 0.6)",
                textTransform: "uppercase",
                textShadow: isSelected ? `0 0 12px ${color}` : "none",
                transition: "all 0.25s ease",
                boxShadow: isSelected ? `0 0 20px ${color}66, inset 0 0 12px ${color}33` : "none",
                backdropFilter: "blur(10px)",
                cursor: "pointer",
              }}
            >
              {div}
            </button>
          )
        })}
      </div>

      {/* Match Format Summary Banner */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "12px",
          background: `linear-gradient(90deg, ${DIVISION_COLORS[activeDivision] || 'rgba(139, 92, 246, 0.4)'}22, rgba(15, 23, 42, 0.8))`,
          padding: "14px 22px",
          borderRadius: "14px",
          border: `1px solid ${DIVISION_COLORS[activeDivision] || 'rgba(139, 92, 246, 0.4)'}55`,
          marginBottom: "16px",
          backdropFilter: "blur(10px)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "14px", flexWrap: "wrap" }}>
          <span
            style={{
              padding: "4px 12px",
              borderRadius: "20px",
              background: DIVISION_COLORS[activeDivision] || 'var(--accent-cyan)',
              color: "#000",
              fontWeight: 900,
              fontSize: "0.8rem",
              textTransform: "uppercase"
            }}
          >
            {activeDivision}
          </span>
          {DIVISION_CAPTAINS[activeDivision] && (
            <span
              style={{
                fontSize: "0.82rem",
                fontWeight: 900,
                color: "#fbbf24",
                background: "rgba(251, 191, 36, 0.18)",
                border: "1px solid rgba(251, 191, 36, 0.4)",
                padding: "4px 14px",
                borderRadius: "999px",
                display: "inline-flex",
                alignItems: "center",
                gap: "4px"
              }}
            >
              👑 Captain: {DIVISION_CAPTAINS[activeDivision]}
            </span>
          )}
          <span style={{ fontSize: "0.9rem", fontWeight: 800, color: "white" }}>
            🎯 {getDivisionFormatLabel(getDivisionFormat(activeDivision, adminData), activeDivision) || "501 SIDO / Bull Up Every Time"}
          </span>
          <span style={{ fontSize: "0.82rem", color: "var(--text-muted)", fontWeight: 700 }}>
            ⚡ Min 2 fixtures/week
          </span>
        </div>
        <Link
          to="/rules"
          style={{
            color: "var(--accent-cyan)",
            fontWeight: 800,
            fontSize: "0.88rem",
            textDecoration: "none",
            display: "inline-flex",
            alignItems: "center",
            gap: "4px"
          }}
        >
          Match rules →
        </Link>
      </div>

      {/* Promotion, Relegation & Rules Accordion */}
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
          <span>Promotion, relegation & points penalties — how to read this table</span>
          <span style={{ fontSize: "1.2rem", color: "var(--accent-cyan)", fontWeight: 900 }}>{showInfoAccordion ? "−" : "+"}</span>
        </button>
        {showInfoAccordion && (
          <div style={{ padding: "0 20px 18px", color: "var(--text-muted)", fontSize: "0.88rem", lineHeight: "1.7", borderTop: "1px solid rgba(255,255,255,0.05)" }}>
            <p style={{ margin: "10px 0 6px", color: "#fff", fontWeight: 700 }}>📊 Table Structure & Rankings</p>
            <ul style={{ margin: 0, paddingLeft: "20px" }}>
              <li><strong>Points System:</strong> 1 point per leg won + 3 points for a match win (+1 for draw, +0 for loss).</li>
              <li><strong>Tie-Breakers:</strong> Standings are ranked by Total Points &rarr; Leg Difference (+/-) &rarr; Legs Won &rarr; 3-Dart Average.</li>
              <li><strong>Promotion (Top 2):</strong> Top 2 players at season end earn automatic promotion to the higher division (Except Premier Division).</li>
              <li><strong>Prize Money (Top 3):</strong> Top 3 finishers in each division earn prize money rewards (TBD).</li>
              <li><strong>Relegation (Bottom 2):</strong> Bottom 2 players move down to the lower division at season end (Except Diamond Division which has no relegation).</li>
              <li><strong>Weekly Target:</strong> Every player must complete at least 2 fixtures per week to remain active and avoid warnings.</li>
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
                Detailed (180s & HC)
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: 1, maxWidth: '420px' }}>
            <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 700 }}>Filter by player name</label>
            <div style={{ position: 'relative' }}>
              <input
                type="text"
                className="glass"
                placeholder="Type a name, e.g. Hooper..."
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
                const textSummary = `Elite Arrows - ${selectedSeason} (${activeDivision} Division)\nCheck out standings on Elite Arrows!`;
                navigator.clipboard?.writeText(textSummary);
                showToast('Table summary copied to clipboard for sharing!', 'success');
              }}
              className="btn btn-secondary btn-sm"
              style={{ fontWeight: 800, fontSize: '0.82rem', padding: '10px 16px', borderRadius: '10px', background: 'rgba(139,92,246,0.2)', color: '#d8b4fe' }}
            >
              📸 Share view
            </button>
          </div>
        </div>

        <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
          Showing <strong>{filteredAndSortedPlayers.length}</strong> {filteredAndSortedPlayers.length === 1 ? 'player' : 'players'} in <strong>{activeDivision}</strong>, <strong>{selectedSeason}</strong>.
        </div>
      </div>

      {/* Promotion / Relegation Zone Legend Bar */}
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
          {activeDivision !== "Premier" && activeDivision !== "Pro League" && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#34d399', fontWeight: 800 }}>
              <span>🟢 ▲</span> Promotion places (top 2)
            </div>
          )}
          {activeDivision === "Premier" && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#fbbf24', fontWeight: 800 }}>
              <span>👑 ▲</span> Premier Title contenders (top 2)
            </div>
          )}
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#fbbf24', fontWeight: 800 }}>
            <span>💰</span> Prize money places (top 3)
          </div>
          {activeDivision !== "Diamond" && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#ef4444', fontWeight: 800 }}>
              <span>🔻 ▼</span> Relegation places (bottom 2)
            </div>
          )}
        </div>

        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
          Form pills: <span style={{ color: '#34d399', fontWeight: 800 }}>W</span> = Win, <span style={{ color: '#fbbf24', fontWeight: 800 }}>D</span> = Draw, <span style={{ color: '#ef4444', fontWeight: 800 }}>L</span> = Loss (most recent first)
        </div>
      </div>

      {/* Main Table Card */}
      <div
        className="card glass animate-fade-in"
        style={{
          padding: "0",
          borderRadius: "16px",
          overflow: "hidden",
          position: "relative",
          background: isFestiveSeason8 ? 'linear-gradient(135deg, rgba(26, 11, 11, 0.95), rgba(11, 41, 28, 0.95), rgba(26, 11, 11, 0.95))' : 'rgba(15, 23, 42, 0.75)',
          border: `2px solid ${DIVISION_COLORS[activeDivision] || 'rgba(139, 92, 246, 0.55)'}`,
          boxShadow: `0 20px 80px rgba(0, 0, 0, 0.6), 0 0 45px ${(DIVISION_COLORS[activeDivision] || '#a855f7')}33, inset 0 0 30px ${(DIVISION_COLORS[activeDivision] || '#a855f7')}11`
        }}
      >
        <div style={{ overflowX: "auto", WebkitOverflowScrolling: "touch" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr
                style={{
                  background: "rgba(0, 0, 0, 0.45)",
                  color: "white",
                  fontSize: "0.72rem",
                  fontWeight: "900",
                  textTransform: "uppercase",
                  letterSpacing: "0.06em",
                  borderBottom: `2px solid ${DIVISION_COLORS[activeDivision] || 'rgba(139, 92, 246, 0.35)'}`,
                  height: "44px"
                }}
              >
                {renderSortHeader("POS", "pos", { width: "75px", textAlign: "center", paddingLeft: "8px" })}
                {renderSortHeader("PLAYER", "player", { textAlign: "left", paddingLeft: "16px" })}
                {renderSortHeader("P", "played", { width: "55px", textAlign: "center" })}
                {renderSortHeader("W", "wins", { width: "55px", textAlign: "center" })}
                {renderSortHeader("D", "draws", { width: "55px", textAlign: "center" })}
                {renderSortHeader("L", "losses", { width: "55px", textAlign: "center" })}
                {renderSortHeader("+/-", "legDiff", { width: "65px", textAlign: "center" })}
                {!isMobile && (
                  <th style={{ padding: "10px 8px", textAlign: "center", width: "140px" }}>
                    FORM
                  </th>
                )}
                {renderSortHeader("AVG", "average", { width: "80px", textAlign: "center", color: "#e879f9" })}
                {renderSortHeader("PTS", "points", { width: "75px", textAlign: "center", color: "#7dd3fc" })}
                {tableMode === 'detailed' && (
                  <>
                    {renderSortHeader("180S", "180s", { width: "70px", textAlign: "center", color: "#fbbf24" })}
                    {renderSortHeader("HC", "highestCheckout", { width: "70px", textAlign: "center", color: "#34d399" })}
                  </>
                )}
                {isAdmin && <th style={{ width: "45px", textAlign: "center" }}>⚙️</th>}
              </tr>
            </thead>
            <tbody>
              {loadingSeason ? (
                <tr>
                  <td
                    colSpan={isMobile ? (tableMode === 'detailed' ? 11 : 9) : (tableMode === 'detailed' ? (isAdmin ? 12 : 11) : (isAdmin ? 10 : 9))}
                    style={{ textAlign: "center", padding: "50px" }}
                  >
                    <div
                      className="spinner"
                      style={{
                        margin: "0 auto 10px",
                        width: "32px",
                        height: "32px",
                      }}
                    ></div>
                    <span style={{ color: "var(--text-muted)", fontSize: "0.9rem" }}>
                      Loading {selectedSeason} data...
                    </span>
                  </td>
                </tr>
              ) : filteredAndSortedPlayers.length === 0 ? (
                <tr>
                  <td
                    colSpan={isMobile ? (tableMode === 'detailed' ? 11 : 9) : (tableMode === 'detailed' ? (isAdmin ? 12 : 11) : (isAdmin ? 10 : 9))}
                    style={{
                      textAlign: "center",
                      padding: "50px",
                      color: "var(--text-muted)",
                      fontSize: "0.95rem"
                    }}
                  >
                    {searchQuery ? `No players match "${searchQuery}" in ${activeDivision} Division.` : "No players found in this division."}
                  </td>
                </tr>
              ) : (
                filteredAndSortedPlayers.map((player) => {
                  const originalRank = originalRanks.get(String(player.id)) || 1;
                  const rankIdx = originalRank - 1;
                  const legDiff = player.stats.legsWon - player.stats.legsLost;

                  const isPremierContender = rankIdx < 2 && activeDivision === "Premier";
                  const isAutoPromotion = rankIdx < 2 && activeDivision !== "Premier" && activeDivision !== "Overall";
                  const isPrizeSpot = rankIdx < 3 && activeDivision !== "Overall";
                  let isRelegation = false;

                  if (activeDivision !== "Overall" && activeDivision !== "Diamond") {
                    isRelegation = rankIdx >= playersInDivision.length - 2 && playersInDivision.length > 2;
                  }

                  const isMe = player.id === user?.id;

                  const rowBg = isPremierContender
                    ? "linear-gradient(90deg, rgba(251, 191, 36, 0.22) 0%, rgba(251, 191, 36, 0.05) 100%)"
                    : isAutoPromotion
                      ? "linear-gradient(90deg, rgba(16, 185, 129, 0.22) 0%, rgba(16, 185, 129, 0.05) 100%)"
                      : (rankIdx === 2 && activeDivision !== "Overall")
                        ? "linear-gradient(90deg, rgba(251, 191, 36, 0.15) 0%, rgba(251, 191, 36, 0.03) 100%)"
                        : isRelegation
                          ? "linear-gradient(90deg, rgba(239, 68, 68, 0.22) 0%, rgba(239, 68, 68, 0.05) 100%)"
                          : (isMe
                              ? "linear-gradient(90deg, rgba(217, 70, 239, 0.2) 0%, rgba(217, 70, 239, 0.06) 100%)"
                              : "transparent");

                  const rowBoxShadow = isPremierContender
                    ? "inset 4px 0 0 0 #fbbf24"
                    : isAutoPromotion
                      ? "inset 4px 0 0 0 #34d399"
                      : (rankIdx === 2 && activeDivision !== "Overall")
                        ? "inset 4px 0 0 0 #fbbf24"
                        : isRelegation
                          ? "inset 4px 0 0 0 #ef4444"
                          : (isMe ? "inset 4px 0 0 0 var(--accent-primary)" : "none");

                  return (
                    <tr
                      key={player.id}
                      style={{
                        background: rowBg,
                        boxShadow: rowBoxShadow,
                        borderBottom: "1px solid rgba(255,255,255,0.06)",
                        fontSize: "0.88rem",
                        transition: "background 0.2s ease"
                      }}
                    >
                      {/* Clickable Position Cell */}
                      <td
                        style={{
                          textAlign: "center",
                          fontWeight: "900",
                          padding: "12px 6px"
                        }}
                      >
                        <Link
                          to={`/profile?id=${player.id}`}
                          style={{ textDecoration: "none", color: "inherit", display: "inline-block" }}
                          title={`View ${player.username}'s profile`}
                        >
                          {isPremierContender ? (
                            <span style={{ color: "#fbbf24", fontWeight: 900 }}>👑 {originalRank}</span>
                          ) : isAutoPromotion ? (
                            <span style={{ color: "#34d399", fontWeight: 900 }}>▲ {originalRank}</span>
                          ) : isRelegation ? (
                            <span style={{ color: "#ef4444", fontWeight: 900 }}>▼ {originalRank}</span>
                          ) : (
                            <span style={{ color: "rgba(255,255,255,0.8)" }}>{originalRank}</span>
                          )}
                        </Link>
                      </td>

                      {/* Clickable Player Cell */}
                      <td
                        style={{
                          padding: isMobile ? "8px 6px" : "12px 14px",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        <Link
                          to={`/profile?id=${player.id}`}
                          style={{
                            textDecoration: "none",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "12px",
                            color: "inherit"
                          }}
                          title={`View ${player.username}'s profile`}
                        >
                          <div style={{
                            width: "34px",
                            height: "34px",
                            borderRadius: "50%",
                            background: getAvatarColor(player.username || player.name),
                            color: "#ffffff",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            fontWeight: 800,
                            fontSize: "0.8rem",
                            flexShrink: 0,
                            boxShadow: "0 2px 8px rgba(0,0,0,0.4)"
                          }}>
                            {getInitials(player.username || player.name)}
                          </div>
                          <div style={{ display: "flex", flexDirection: "column" }}>
                            <span
                              style={{
                                fontWeight: isMe ? "800" : "700",
                                fontSize: isMobile ? "0.82rem" : "0.92rem",
                                color: isMe ? "white" : "#f8fafc",
                                textShadow: isMe ? "0 0 12px rgba(217, 70, 239, 0.6)" : "none",
                              }}
                            >
                              {player.username}
                              {String(DIVISION_CAPTAINS[player.division || activeDivision] || '').toLowerCase() === String(player.username || player.name || '').toLowerCase() && (
                                <span style={{ color: '#fbbf24', fontSize: '0.7rem', fontWeight: 900, marginLeft: '6px', background: 'rgba(251, 191, 36, 0.18)', padding: '2px 8px', borderRadius: '6px', border: '1px solid rgba(251, 191, 36, 0.4)' }} title="Division Captain">
                                  👑 Captain
                                </span>
                              )}
                              {Number(player.strikeCount) > 0 && (
                                <span style={{ color: 'var(--error)', fontSize: '0.68rem', fontWeight: 800, marginLeft: '6px' }} title={`${player.strikeCount} Strike(s)`}>
                                  🚨 {player.strikeCount}
                                </span>
                              )}
                              {Number(player.warningCount) > 0 && (
                                <span style={{ color: 'var(--warning)', fontSize: '0.68rem', fontWeight: 700, marginLeft: '6px' }} title={`${player.warningCount} Warning(s)`}>
                                  ⚠️ {player.warningCount}
                                </span>
                              )}
                            </span>
                            {(isAutoPromotion || isRelegation || isPremierContender || isPrizeSpot) && (
                              <span
                                style={{
                                  fontSize: "0.6rem",
                                  fontWeight: "900",
                                  color: isRelegation ? "#ef4444" : (isPremierContender ? "#fbbf24" : isAutoPromotion ? "#34d399" : "#fbbf24"),
                                  letterSpacing: "0.05em",
                                  marginTop: "1px"
                                }}
                              >
                                {isRelegation
                                  ? "RELEGATION ZONE"
                                  : (isPremierContender
                                      ? "PREMIER TITLE CONTENDER + PRIZE"
                                      : (isAutoPromotion ? "AUTO PROMOTION (TOP 2) + PRIZE" : "3RD PLACE (PRIZE MONEY)"))}
                              </span>
                            )}
                          </div>
                        </Link>
                      </td>

                      <td style={{ textAlign: "center", padding: "12px 6px", fontWeight: 700 }}>
                        {player.stats.played}
                      </td>
                      <td
                        style={{
                          textAlign: "center",
                          padding: "12px 6px",
                          color: "rgba(255,255,255,0.7)",
                        }}
                      >
                        {player.stats.wins}
                      </td>
                      <td
                        style={{
                          textAlign: "center",
                          padding: "12px 6px",
                          color: "rgba(255,255,255,0.7)",
                        }}
                      >
                        {player.stats.draws}
                      </td>
                      <td
                        style={{
                          textAlign: "center",
                          padding: "12px 6px",
                          color: "rgba(255,255,255,0.7)",
                        }}
                      >
                        {player.stats.losses}
                      </td>
                      <td
                        style={{
                          textAlign: "center",
                          padding: "12px 6px",
                          fontWeight: "800",
                          color:
                            legDiff > 0
                              ? "#34d399"
                              : legDiff < 0
                                ? "#ef4444"
                                : "rgba(255,255,255,0.4)",
                        }}
                      >
                        {legDiff > 0 ? `+${legDiff}` : legDiff}
                      </td>
                      {!isMobile && (
                        <td style={{ padding: "12px 6px", textAlign: "center" }}>
                          <div style={{ display: "flex", gap: "4px", justifyContent: "center", alignItems: "center" }}>
                            {(player.stats.form || []).slice(-5).map((f, i) => {
                              const isWin = f === 'W';
                              const isLoss = f === 'L';
                              const bg = isWin ? 'rgba(16, 185, 129, 0.85)' : isLoss ? 'rgba(239, 68, 68, 0.85)' : 'rgba(251, 191, 36, 0.85)';
                              const text = isWin ? 'W' : isLoss ? 'L' : 'D';
                              return (
                                <div
                                  key={i}
                                  style={{
                                    width: "22px",
                                    height: "22px",
                                    borderRadius: "6px",
                                    background: bg,
                                    color: "#ffffff",
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    fontWeight: 800,
                                    fontSize: "0.72rem",
                                    boxShadow: "0 2px 4px rgba(0,0,0,0.25)"
                                  }}
                                  title={isWin ? 'Win' : isLoss ? 'Loss' : 'Draw'}
                                >
                                  {text}
                                </div>
                              );
                            })}
                            {(!player.stats.form || player.stats.form.length === 0) && (
                              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>-</span>
                            )}
                          </div>
                        </td>
                      )}
                      <td
                        style={{
                          textAlign: "center",
                          padding: "12px 6px",
                          fontWeight: "800",
                          color: "#e879f9",
                          fontSize: "0.85rem",
                        }}
                      >
                        {player.stats.average > 0 ? player.stats.average.toFixed(2) : '-'}
                      </td>
                      <td
                        style={{
                          textAlign: "center",
                          padding: "12px 6px",
                          fontWeight: "900",
                          color: "#7dd3fc",
                          fontSize: "0.95rem",
                          textShadow: "0 0 12px rgba(56, 189, 248, 0.6)",
                        }}
                      >
                        {player.stats.points}
                      </td>
                      {tableMode === 'detailed' && (
                        <>
                          <td style={{ textAlign: "center", fontWeight: 700, color: "#fbbf24", padding: "12px 6px" }}>
                            {player.stats['180s'] || 0}
                          </td>
                          <td style={{ textAlign: "center", fontWeight: 700, color: "#34d399", padding: "12px 6px" }}>
                            {player.stats.highestCheckout || 0}
                          </td>
                        </>
                      )}
                      {isAdmin && (
                        <td style={{ textAlign: "center", padding: "12px 4px" }}>
                          <button
                            onClick={(e) => openManualEditor(player, e)}
                            className="btn btn-sm"
                            style={{ background: 'rgba(255,255,255,0.08)', padding: '4px 8px', fontSize: '0.75rem', border: 'none' }}
                            title="Edit manual stats or division"
                          >
                            ⚙️
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Admin Adjustment Modal (stats & division) */}
      {isAdmin && editingManual && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.7)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
          }}
          onClick={() => setEditingManual(null)}
        >
          <div
            className="card glass"
            style={{
              padding: "28px",
              maxWidth: "440px",
              width: "90%",
              border: "1px solid var(--accent-cyan)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ marginBottom: "4px" }}>
              Admin Adjustments: {editingManual.username}
            </h3>
            <p
              style={{
                fontSize: "0.8rem",
                color: "var(--text-muted)",
                marginBottom: "20px",
              }}
            >
              Updating division for:{" "}
              <strong style={{ color: "var(--accent-cyan)" }}>
                {selectedSeason}
              </strong>
            </p>

            <div className="form-group" style={{ marginBottom: "20px" }}>
              <label>Division</label>
              <select
                className="glass"
                value={manualForm.division}
                onChange={(e) =>
                  setManualForm({ ...manualForm, division: e.target.value })
                }
                style={{ width: "100%", padding: "10px" }}
              >
                {divisions.map((d) => (
                  <option key={d} value={d === "Overall" ? "Unassigned" : d}>
                    {d === "Overall" ? "Unassigned" : d}
                  </option>
                ))}
              </select>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: "12px",
              }}
            >
              {[
                "played",
                "wins",
                "draws",
                "losses",
                "points",
                "legsWon",
                "legsLost",
              ].map((field) => (
                <div
                  key={field}
                  className="form-group"
                  style={{ marginBottom: 0 }}
                >
                  <label>
                    {field.charAt(0).toUpperCase() + field.slice(1)}
                  </label>
                  <input
                    type="number"
                    value={manualForm[field]}
                    onChange={(e) =>
                      setManualForm({ ...manualForm, [field]: e.target.value })
                    }
                  />
                </div>
              ))}
            </div>

            <div style={{ display: "flex", gap: "10px", marginTop: "24px" }}>
              <button
                className="btn btn-primary"
                style={{ flex: 1 }}
                onClick={saveAdminAdjustments}
              >
                Save All Changes
              </button>
              <button
                className="btn btn-secondary"
                style={{ flex: 1 }}
                onClick={() => setEditingManual(null)}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
