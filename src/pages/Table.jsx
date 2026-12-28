import { useState, useMemo, useEffect, useCallback } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContextInternal";
import { derivePlayerStatsFromResults } from "../utils/playerStats";
import { getPlayersWithEffectiveDivisions, getDivisionFilteredResults, LEAGUE_DIVISION_NAMES, HIDDEN_LEAGUE_DIVISIONS } from "../utils/leagueStandings";
import { getDivisionFormat, getDivisionFormatLabel } from "../context/constants";
import Breadcrumbs from "../components/Breadcrumbs";
import { useToast } from "../context/ToastContext";
import { useSponsorship } from "../context/SponsorshipContext";
import { usePageBackgrounds } from "../context/BackgroundContext";
import { db, doc, setDoc } from "../firebase";

const DIVISION_COLORS = {
  "Pro League": "#ec4899",
  Elite: "#fbbf24",
  Emerald: "#10b981",
  Diamond: "#38bdf8",
  Platinum: "#818cf8",
  Overall: "#818cf8",
};

export default function Table() {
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

  const [loadingSeason, setLoadingSeason] = useState(
    () => allUsers.length > 0 || results.length > 0 ? false : true,
  );
  const [hasInitializedSeason, setHasInitializedSeason] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const loadSeasonData = async () => {
      // If we already have data in memory, don't block the table — render it
      // instantly and refresh from the network in the background.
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
        // Specifically remove Tom Beaumont from Season 4 standings as requested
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

        // Pro League is a separate tier and is not part of the Overall table
        if (HIDDEN_LEAGUE_DIVISIONS.includes(p.division)) return false;

        // Show all players for Season 4 Overall who are in a division (excluding Unassigned and Admin)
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

  const archive = useMemo(() => Array.isArray(sponsorConfig?.seasonsArchive) ? sponsorConfig.seasonsArchive : [], [sponsorConfig]);
  const latestWinner = useMemo(() => archive[archive.length - 1], [archive]);
  const nameOf = useCallback((entry, id) => (entry?.names && entry.names[String(id)]) || (playersInDivision.find((p) => String(p.id) === String(id))?.username) || id, [playersInDivision]);
  const accentColor = DIVISION_COLORS[activeDivision] || '#38bdf8';


  const handleRefresh = async () => {
    setLoadingSeason(true);
    showToast("Performing Deep Sync with server...", "info");
    try {
      // 1. Force clear result cache to eliminate 'ghost' results
      localStorage.removeItem("eliteArrowsResults");
      localStorage.removeItem("eliteArrowsFixtures");

      // 2. Fresh download
      const ok = await forceFetchResults();

      triggerDataRefresh("all");
      setRefreshKey((prev) => prev + 1);
      showToast(
        ok ? "Table data synced!" : "Sync failed â€” check connection",
        ok ? "success" : "warning",
      );
    } catch (e) {
      console.error("Table Sync Error:", e);
      showToast("Sync Error", "error");
    }
    setLoadingSeason(false);
  };

  const openManualEditor = (player) => {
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

      // 1. Handle Division Change
      const newDiv = manualForm.division;
      if (newDiv !== editingManual.division) {
        if (selectedSeason === (adminData?.currentSeason || "Elite Arrows Season 6")) {
          // Update live division
          await setDoc(
            doc(db, "users", targetId),
            { division: newDiv },
            { merge: true },
          );
        } else {
          // Update staged division for selected season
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

      // 2. Handle Manual Stats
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

  const handleRemoveFromDivision = async (player, e) => {
    e.stopPropagation();
    if (!isAdmin) return;
    if (!window.confirm(`Remove ${player.username} from ${activeDivision} Division? This will set them to Unassigned.`)) return;

    try {
      const targetId = player.id;
      if (selectedSeason === (adminData?.currentSeason || "Elite Arrows Season 6")) {
        await setDoc(doc(db, "users", String(targetId)), { division: "Unassigned" }, { merge: true });
      } else if (activeSeasonDoc) {
        const stagedDivisions = { ...(activeSeasonDoc?.stagedDivisions || {}) };
        delete stagedDivisions[targetId];
        await setDoc(doc(db, "seasons", activeSeasonDoc.id), { stagedDivisions }, { merge: true });
      }
      showToast?.(`Removed ${player.username} from division`, 'success');
      triggerDataRefresh('all');
      setRefreshKey((prev) => prev + 1);
    } catch (err) {
      showToast?.('Error removing player: ' + err.message, 'error');
    }
  };

  const handleNavigate = (e, path) => {
    if (!document.startViewTransition) {
      navigate(path);
      return;
    }
    e.preventDefault();
    document.startViewTransition(() => {
      navigate(path);
    });
  };

  return (
    <div
      className="page animate-fade-in"
      style={{ maxWidth: "1200px", margin: "0 auto" }}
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

      <div className="page-header" style={{ marginBottom: "24px" }}>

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
              style={{ fontSize: "2.2rem", marginBottom: "4px" }}
            >
              League Standings
            </h1>
            <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
              <span style={{ fontSize: "0.85rem", color: "var(--text-muted)" }}>
                {selectedSeason}
              </span>
              {isAdmin && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginLeft: '10px' }}>
                  <span style={{ fontSize: '0.72rem', color: 'var(--accent-cyan)', fontWeight: 700 }}>🔍 Admin View:</span>
                  <select
                    className="glass"
                    value={selectedSeason}
                    onChange={(e) => setSelectedSeason(e.target.value)}
                    style={{ padding: '4px 10px', borderRadius: '8px', fontSize: '0.78rem', color: 'white', background: 'rgba(0,0,0,0.5)', border: '1px solid var(--accent-cyan)', cursor: 'pointer' }}
                  >
                    {Array.from(new Set([
                      adminData?.currentSeason || 'Elite Arrows Season 7',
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
            style={{ padding: "8px 12px" }}
          >
            Sync Data
          </button>
        </div>
      </div>

      <div
        className="division-tabs"
        style={{
          display: "flex",
          overflowX: "auto",
          gap: "12px",
          marginBottom: "20px",
          paddingBottom: "8px",
          scrollbarWidth: "none",
          msOverflowStyle: "none",
        }}
      >
        {divisions.map((div, index) => {
          const divisionBulbColors = {
            'Overall': '#ef4444',
            'Premier': '#1d4ed8',
            'Elite': '#fbbf24',
            'Emerald 1': '#047857',
            'Emerald 2': '#34d399',
            'Diamond': '#38bdf8',
            'Platinum': '#f8fafc'
          };
          const myBulbColor = divisionBulbColors[div] || '#38bdf8';
          return (
            <button
              key={div}
              className={`division-tab ${activeDivision === div ? "active" : ""}`}
              onClick={() => setActiveDivision(div)}
              style={{
                position: "relative",
                whiteSpace: "nowrap",
                padding: "12px 26px",
                fontFamily: "'Orbitron', 'Inter', sans-serif",
                fontSize: "0.85rem",
                fontWeight: "700",
                letterSpacing: "0.15em",
                borderRadius: "999px",
                border: "2px solid",
                borderColor: isFestiveSeason8 ? myBulbColor : (activeDivision === div ? DIVISION_COLORS[div] : "rgba(255,255,255,0.12)"),
                color: activeDivision === div ? "#ffffff" : "rgba(255,255,255,0.55)",
                background:
                  activeDivision === div
                    ? `linear-gradient(135deg, ${DIVISION_COLORS[div]}55 0%, ${DIVISION_COLORS[div]}22 50%, rgba(168, 85, 247, 0.2) 100%)`
                    : (isFestiveSeason8 ? "rgba(15, 30, 20, 0.75)" : "rgba(0, 0, 0, 0.25)"),
                textTransform: "uppercase",
                textShadow: activeDivision === div ? `0 0 14px ${DIVISION_COLORS[div]}` : "none",
                transition: "all 0.3s cubic-bezier(0.4, 0, 0.2, 1)",
                boxShadow: isFestiveSeason8
                  ? `0 0 16px ${myBulbColor}66, inset 0 0 10px ${myBulbColor}33`
                  : (activeDivision === div ? `0 0 22px ${DIVISION_COLORS[div]}88, inset 0 0 14px ${DIVISION_COLORS[div]}44` : "inset 0 0 8px rgba(0,0,0,0.3)"),
                backdropFilter: "blur(12px)",
                WebkitBackdropFilter: "blur(12px)",
                cursor: "pointer",
                ['--div-color']: DIVISION_COLORS[div]
              }}
              onMouseEnter={e => { e.currentTarget.style.boxShadow = `0 0 22px ${DIVISION_COLORS[div]}66, inset 0 0 14px ${DIVISION_COLORS[div]}33`; e.currentTarget.style.color = '#ffffff' }}
              onMouseLeave={e => {
                if (activeDivision !== div) { e.currentTarget.style.boxShadow = isFestiveSeason8 ? `0 0 16px ${myBulbColor}66, inset 0 0 10px ${myBulbColor}33` : 'inset 0 0 8px rgba(0,0,0,0.3)'; e.currentTarget.style.color = 'rgba(255,255,255,0.55)' }
              }}
            >
              {/* 3 Glowing Christmas Bulbs on each division box */}
              {isFestiveSeason8 && (
                <div style={{ position: 'absolute', top: '-6px', left: '10px', right: '10px', display: 'flex', justifyContent: 'space-between', pointerEvents: 'none' }}>
                  {['#ef4444', '#10b981', myBulbColor].map((bColor, bIdx) => (
                    <span key={bIdx} style={{
                      width: '7px',
                      height: '10px',
                      borderRadius: '50% 50% 45% 45%',
                      backgroundColor: bColor,
                      boxShadow: `0 0 6px ${bColor}, 0 0 12px ${bColor}`,
                      animation: 'twinkleBulb 1.2s ease-in-out infinite',
                      animationDelay: `${(index * 0.25) + (bIdx * 0.15)}s`
                    }} />
                  ))}
                </div>
              )}
              {div}
            </button>
          )
        })}
      </div>

      {/* Division Captain & Format Banner */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "12px",
          background: "rgba(10, 6, 40, 0.4)",
          padding: "12px 20px",
          borderRadius: "14px",
          border: `1px solid ${DIVISION_COLORS[activeDivision] || 'rgba(168, 85, 247, 0.4)'}`,
          marginBottom: "16px",
          backdropFilter: "blur(10px)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <span style={{ fontSize: "1.1rem" }}>🛡️</span>
          <span style={{ fontSize: "0.85rem", fontWeight: 800, color: "white" }}>
            {activeDivision === "Overall"
              ? `League Overseer: ${adminData?.divisionCaptains?.Overall || "Admin Team"}`
              : `Division Captain: ${adminData?.divisionCaptains?.[activeDivision] || "Admin Team"}`}
          </span>
        </div>
        <div
          style={{
            fontSize: "0.8rem",
            fontWeight: 700,
            color: DIVISION_COLORS[activeDivision] || "var(--accent-cyan)",
          }}
        >
          🎯 {getDivisionFormatLabel(getDivisionFormat(activeDivision, adminData), activeDivision) || "501 SIDO / Bull Up Every Time"}
        </div>
      </div>

      {isFestiveSeason8 && (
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
      )}

      {/* Summary Details & View Controls Bar */}
      <div className="card glass" style={{ padding: '16px 20px', borderRadius: '14px', marginBottom: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px', border: '1px solid rgba(139, 92, 246, 0.3)' }}>
        <div style={{ display: 'flex', gap: '20px', flexWrap: 'wrap', alignItems: 'center' }}>
          <div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 700 }}>Min Fixtures / Week</div>
            <div style={{ fontWeight: 800, color: '#fff', fontSize: '0.9rem' }}>2 Matches / Week</div>
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 700 }}>Match Rules</div>
            <Link to="/rules" style={{ color: 'var(--accent-cyan)', fontWeight: 800, fontSize: '0.9rem', textDecoration: 'none' }}>View DartCounter Rules ➔</Link>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', background: 'rgba(0,0,0,0.4)', borderRadius: '10px', padding: '3px' }}>
            <button
              onClick={() => setTableMode('compact')}
              className={`btn btn-sm ${tableMode === 'compact' ? 'btn-primary' : 'btn-secondary'}`}
              style={{ fontWeight: 800, fontSize: '0.75rem', border: 'none' }}
            >
              Compact
            </button>
            <button
              onClick={() => setTableMode('detailed')}
              className={`btn btn-sm ${tableMode === 'detailed' ? 'btn-primary' : 'btn-secondary'}`}
              style={{ fontWeight: 800, fontSize: '0.75rem', border: 'none' }}
            >
              Detailed (180s & Checkouts)
            </button>
          </div>

          <button
            onClick={() => window.print()}
            className="btn btn-secondary btn-sm"
            style={{ fontWeight: 800, fontSize: '0.75rem' }}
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
            style={{ fontWeight: 800, fontSize: '0.75rem', background: 'rgba(139,92,246,0.2)', color: '#d8b4fe' }}
          >
            📸 Share Table
          </button>
        </div>
      </div>

      <div
        className="card glass animate-fade-in"
        style={{
          padding: "0",
          borderRadius: "16px",
          overflow: "hidden",
          position: "relative",
          background: isFestiveSeason8 ? 'linear-gradient(135deg, rgba(26, 11, 11, 0.95), rgba(11, 41, 28, 0.95), rgba(26, 11, 11, 0.95))' : 'rgba(10, 6, 40, 0.4)',
          border: isFestiveSeason8 ? '6px solid' : `2px solid ${DIVISION_COLORS[activeDivision] || 'rgba(168, 85, 247, 0.55)'}`,
          borderImage: isFestiveSeason8 ? 'linear-gradient(90deg, #ef4444, #34d399, #fbbf24, #38bdf8, #ec4899, #ef4444) 1' : 'none',
          animation: isFestiveSeason8 ? 'tinselShimmer 3s ease-in-out infinite' : 'none',
          boxShadow: isFestiveSeason8
            ? '0 25px 90px rgba(0, 0, 0, 0.9), 0 0 70px rgba(239, 68, 68, 0.7), 0 0 110px rgba(16, 185, 129, 0.6), inset 0 0 50px rgba(251, 191, 36, 0.4)'
            : `0 20px 80px rgba(0, 0, 0, 0.6), 0 0 45px ${(DIVISION_COLORS[activeDivision] || '#a855f7')}44, 0 0 90px rgba(56, 189, 248, 0.1), inset 0 0 30px ${(DIVISION_COLORS[activeDivision] || '#a855f7')}11, inset 0 0 0 1px rgba(255,255,255,0.06)`
        }}
      >
        {/* Snowfall Effect */}
        {isFestiveSeason8 && (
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
        )}

        {/* Realistic Glowing Christmas Lights Wire & Bulbs */}
        {isFestiveSeason8 && (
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
        )}
        {/* Snow Accumulation / Drifts at Top & Bottom */}
        {isFestiveSeason8 && (
          <>
            <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '18px', background: 'linear-gradient(180deg, rgba(255,255,255,0.3) 0%, rgba(255,255,255,0.08) 60%, transparent 100%)', pointerEvents: 'none', zIndex: 12 }} />
            <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: '18px', background: 'linear-gradient(0deg, rgba(255,255,255,0.25) 0%, rgba(255,255,255,0.06) 60%, transparent 100%)', pointerEvents: 'none', zIndex: 12 }} />
          </>
        )}

        {/* Christmas Watermark Background (Tree & Snowman) */}
        {isFestiveSeason8 && (
          <>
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
          </>
        )}

        <div style={{ overflowX: "auto", WebkitOverflowScrolling: "touch" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr
                style={{
                  background: "rgba(0, 0, 0, 0.35)",
                  color: "white",
                  fontSize: "0.62rem",
                  fontWeight: "900",
                  textTransform: "uppercase",
                  letterSpacing: "0.06em",
                  borderBottom: `2px solid ${DIVISION_COLORS[activeDivision] || 'rgba(168, 85, 247, 0.35)'}`,
                  textShadow: "0 0 8px rgba(255, 255, 255, 0.3), 0 1px 2px rgba(0, 0, 0, 0.6)"
                }}
              >

                <th
                  style={{
                    width: isMobile ? "22px" : "28px",
                    padding: isMobile ? "6px 1px" : "8px 2px",
                    textAlign: "center",
                  }}
                >
                  #
                </th>
                <th style={{ textAlign: "left", padding: isMobile ? "6px 2px" : "8px 4px" }}>
                  Player
                </th>
                <th
                  style={{
                    width: isMobile ? "16px" : "22px",
                    padding: isMobile ? "6px 1px" : "8px 2px",
                    textAlign: "center",
                  }}
                >
                  P
                </th>
                <th
                  style={{
                    width: isMobile ? "16px" : "22px",
                    padding: isMobile ? "6px 1px" : "8px 2px",
                    textAlign: "center",
                  }}
                >
                  W
                </th>
                <th
                  style={{
                    width: isMobile ? "16px" : "22px",
                    padding: isMobile ? "6px 1px" : "8px 2px",
                    textAlign: "center",
                  }}
                >
                  D
                </th>
                <th
                  style={{
                    width: isMobile ? "16px" : "22px",
                    padding: isMobile ? "6px 1px" : "8px 2px",
                    textAlign: "center",
                  }}
                >
                  L
                </th>
                <th
                  style={{
                    width: isMobile ? "24px" : "30px",
                    padding: isMobile ? "6px 1px" : "8px 2px",
                    textAlign: "center",
                  }}
                >
                  +/-
                </th>
                {!isMobile && (
                  <th style={{ padding: "8px 4px", textAlign: "center", width: "80px" }}>
                    Form
                  </th>
                )}
                <th
                  style={{
                    width: isMobile ? "30px" : "35px",
                    padding: isMobile ? "6px 1px" : "8px 2px",
                    textAlign: "center",
                    color: "#e879f9",
                    textShadow: "0 0 10px rgba(232, 121, 249, 0.9)",
                  }}
                >
                  Avg
                </th>
                <th
                  style={{
                    width: isMobile ? "30px" : "35px",
                    padding: isMobile ? "6px 1px" : "8px 2px",
                    textAlign: "center",
                    color: "#7dd3fc",
                    textShadow: "0 0 10px rgba(56, 189, 248, 0.9)",
                  }}
                >
                  Pts
                </th>
                {tableMode === 'detailed' && (
                  <>
                    <th style={{ textAlign: "center", padding: "8px 2px", color: "#fbbf24" }}>180s</th>
                    <th style={{ textAlign: "center", padding: "8px 2px", color: "#34d399" }}>Checkout</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {loadingSeason ? (
                <tr>
                  <td
                    colSpan={isMobile ? (tableMode === 'detailed' ? 11 : 9) : (tableMode === 'detailed' ? 12 : 10)}
                    style={{ textAlign: "center", padding: "40px" }}
                  >
                    <div
                      className="spinner"
                      style={{
                        margin: "0 auto 10px",
                        width: "30px",
                        height: "30px",
                      }}
                    ></div>
                    <span style={{ color: "var(--text-muted)" }}>
                      Loading {selectedSeason} data...
                    </span>
                  </td>
                </tr>
              ) : playersInDivision.length === 0 ? (
                <tr>
                  <td
                    colSpan={isMobile ? (tableMode === 'detailed' ? 11 : 9) : (tableMode === 'detailed' ? 12 : 10)}
                    style={{
                      textAlign: "center",
                      padding: "40px",
                      color: "var(--text-muted)",
                    }}
                  >
                    No data
                  </td>
                </tr>
              ) : (
                playersInDivision.map((player, index) => {
                  const legDiff = player.stats.legsWon - player.stats.legsLost;

                  // Division-specific prize and promotion rules (Season 8 rules: top 2 promote, bottom 2 relegate, no promotion for Premier, no relegation for Diamond)
                  let isPrizeWinner = index < 2 && activeDivision !== "Overall";
                  let isPromotion = false;
                  let isRelegation = false;

                  if (activeDivision === "Premier") {
                    isPrizeWinner = index < 2; // Top 2 prize
                    isPromotion = false;     // No promotion for Premier
                  } else if (activeDivision !== "Overall") {
                    isPrizeWinner = index < 2;
                    isPromotion = index < 2;   // Top 2 promote
                  }

                  if (activeDivision !== "Overall") {
                    if (activeDivision === "Diamond") {
                      isRelegation = false; // No relegation for Diamond
                    } else {
                      isRelegation = index >= playersInDivision.length - 2 && playersInDivision.length > 2; // Bottom 2 relegate
                    }
                  }
                  const isMe = player.id === user?.id;

                  const isFirst = index === 0 && isFestiveSeason8;
                  const isSecond = index === 1 && isFestiveSeason8;
                  const isThird = index === 2 && isFestiveSeason8;

                  const handleNavigate = (e, path) => {
    if (!document.startViewTransition) {
      navigate(path);
      return;
    }
    e.preventDefault();
    document.startViewTransition(() => {
      navigate(path);
    });
  };

  return (
                    <tr
                      key={player.id}
                      style={{
                        background: isFirst
                          ? "linear-gradient(90deg, rgba(251, 191, 36, 0.3) 0%, rgba(251, 191, 36, 0.08) 100%)"
                          : isPromotion
                            ? "linear-gradient(90deg, rgba(16, 185, 129, 0.28) 0%, rgba(16, 185, 129, 0.07) 100%)"
                            : isRelegation
                              ? "linear-gradient(90deg, rgba(239, 68, 68, 0.28) 0%, rgba(239, 68, 68, 0.07) 100%)"
                              : isSecond
                                ? "linear-gradient(90deg, rgba(203, 213, 225, 0.25) 0%, rgba(203, 213, 225, 0.06) 100%)"
                                : isThird
                                  ? "linear-gradient(90deg, rgba(217, 119, 6, 0.25) 0%, rgba(217, 119, 6, 0.06) 100%)"
                                  : (isMe
                                      ? "linear-gradient(90deg, rgba(217, 70, 239, 0.22) 0%, rgba(217, 70, 239, 0.08) 100%)"
                                      : "transparent"),
                        boxShadow: isFirst
                          ? "inset 4px 0 0 0 #fbbf24, inset 0 0 25px rgba(251, 191, 36, 0.3)"
                          : isPromotion
                            ? "inset 4px 0 0 0 #10b981, inset 0 0 25px rgba(16, 185, 129, 0.35)"
                            : isRelegation
                              ? "inset 4px 0 0 0 #ef4444, inset 0 0 25px rgba(239, 68, 68, 0.35)"
                              : isSecond
                                ? "inset 4px 0 0 0 #cbd5e1, inset 0 0 20px rgba(203, 213, 225, 0.25)"
                                : isThird
                                  ? "inset 4px 0 0 0 #d97706, inset 0 0 20px rgba(217, 119, 6, 0.25)"
                                  : (isMe ? "inset 4px 0 0 0 var(--accent-primary), inset 0 0 25px rgba(217, 70, 239, 0.15)" : "none"),
                        borderBottom: isRelegation ? "1px dashed rgba(239, 68, 68, 0.5)" : "1px solid rgba(255,255,255,0.08)",
                        fontSize: "0.78rem",
                        transition: "background 0.2s ease"
                      }}
                    >
                      <td
                        style={{
                          textAlign: "center",
                          fontWeight: "900",
                          color:
                            isFirst ? "#fbbf24" : isSecond ? "#cbd5e1" : isThird ? "#d97706" : "rgba(255,255,255,0.7)",
                          textShadow: (isFirst || isSecond || isThird) ? `0 0 14px ${isFirst ? '#fbbf24' : isSecond ? '#cbd5e1' : '#d97706'}` : "none",
                        }}
                      >
                        {isFirst ? '👑 1' : isSecond ? '🥈 2' : isThird ? '🥉 3' : index + 1}
                      </td>
                      <td
                        style={{
                          padding: isMobile ? "5px 6px" : "7px 8px",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        <Link
                          to={`/match-log?playerId=${player.id}`}
                          style={{
                            textDecoration: "none",
                            display: "flex",
                            flexDirection: "column",
                          }}
                        >
                          <span
                            className="vt-player-name"
                            style={{
                              fontWeight: isMe ? "800" : "600",
                              fontSize: isMobile ? "0.72rem" : "0.8rem",
                              color: isMe ? "white" : "rgba(255,255,255,0.95)",
                              textShadow: isMe ? "0 0 12px rgba(217, 70, 239, 0.6)" : "0 0 8px rgba(255,255,255,0.15)",
                            }}
                          >
                            {player.username}
                            {Number(player.strikeCount) > 0 && (
                              <span style={{ color: 'var(--error)', fontSize: '0.65rem', fontWeight: 800, marginLeft: '6px' }} title={`${player.strikeCount} Strike(s)`}>
                                🚨 {player.strikeCount}
                              </span>
                            )}
                            {Number(player.warningCount) > 0 && (
                              <span style={{ color: 'var(--warning)', fontSize: '0.65rem', fontWeight: 700, marginLeft: '6px' }} title={`${player.warningCount} Warning(s)`}>
                                ⚠️ {player.warningCount}
                              </span>
                            )}
                            {player.stats.average > 0 && (
                              <span
                                style={{
                                  fontWeight: 400,
                                  color: "rgba(255,255,255,0.4)",
                                  fontSize: "0.62rem",
                                  marginLeft: "6px",
                                }}
                              >
                                ({player.stats.average.toFixed(2)})
                              </span>
                            )}
                          </span>
                          {(isPromotion || isRelegation || isPrizeWinner) && (
                            <span
                              style={{
                                fontSize: "0.5rem",
                                fontWeight: "900",
                                color: isRelegation ? "#ef4444" : (isPrizeWinner ? "#fbbf24" : "#10b981"),
                                letterSpacing: "0.05em",
                              }}
                            >
                              {isRelegation
                                ? "RELEGATION"
                                : (isPrizeWinner
                                    ? (isPromotion ? "PRIZE + PROMOTION" : "PRIZE")
                                    : "PROMOTION")}
                            </span>
                          )}
                        </Link>
                      </td>
                      <td style={{ textAlign: "center", padding: isMobile ? "4px 1px" : "7px 2px" }}>
                        {player.stats.played}
                      </td>
                      <td
                        style={{
                          textAlign: "center",
                          padding: isMobile ? "4px 1px" : "7px 2px",
                          color: "rgba(255,255,255,0.6)",
                        }}
                      >
                        {player.stats.wins}
                      </td>
                      <td
                        style={{
                          textAlign: "center",
                          padding: isMobile ? "4px 1px" : "7px 2px",
                          color: "rgba(255,255,255,0.6)",
                        }}
                      >
                        {player.stats.draws}
                      </td>
                      <td
                        style={{
                          textAlign: "center",
                          padding: isMobile ? "4px 1px" : "7px 2px",
                          color: "rgba(255,255,255,0.6)",
                        }}
                      >
                        {player.stats.losses}
                      </td>
                      <td
                        style={{
                          textAlign: "center",
                          padding: isMobile ? "4px 1px" : "7px 2px",
                          fontWeight: "700",
                          color:
                            legDiff > 0
                              ? "#10b981"
                              : legDiff < 0
                                ? "#ef4444"
                                : "rgba(255,255,255,0.4)",
                        }}
                      >
                        {legDiff > 0 ? `+${legDiff}` : legDiff}
                      </td>
                      {!isMobile && (
                        <td style={{ padding: "7px 2px", textAlign: "center" }}>
                          <div style={{ display: "flex", gap: "3px", justifyContent: "center" }}>
                            {(player.stats.form || []).slice(-5).map((f, i) => (
                              <div
                                key={i}
                                style={{
                                  width: "7px",
                                  height: "7px",
                                  borderRadius: "50%",
                                  background: f === 'W' ? 'var(--success)' : f === 'L' ? 'var(--error)' : 'var(--text-muted)',
                                  boxShadow: f === 'W' ? '0 0 5px var(--success)' : 'none'
                                }}
                                title={f === 'W' ? 'Win' : f === 'L' ? 'Loss' : 'Draw'}
                              />
                            ))}
                            {(!player.stats.form || player.stats.form.length === 0) && (
                              <span style={{ fontSize: '0.6rem', color: 'var(--text-muted)' }}>-</span>
                            )}
                          </div>
                        </td>
                      )}
                      <td
                        style={{
                          textAlign: "center",
                          padding: isMobile ? "4px 1px" : "7px 2px",
                          fontWeight: "800",
                          color: "#e879f9",
                          fontSize: "0.75rem",
                          textShadow: "0 0 10px rgba(232, 121, 249, 0.8)",
                        }}
                      >
                        {player.stats.average > 0 ? player.stats.average.toFixed(2) : '-'}
                      </td>
                      <td
                        style={{
                          textAlign: "center",
                          padding: isMobile ? "4px 1px" : "7px 2px",
                          fontWeight: "900",
                          color: "#7dd3fc",
                          fontSize: "0.85rem",
                          textShadow: "0 0 12px rgba(56, 189, 248, 0.8)",
                        }}
                      >
                        {player.stats.points}
                      </td>
                      {tableMode === 'detailed' && (
                        <>
                          <td style={{ textAlign: "center", fontWeight: 700, color: "#fbbf24", padding: isMobile ? "4px 1px" : "7px 2px" }}>
                            {player.stats['180s'] || 0}
                          </td>
                          <td style={{ textAlign: "center", fontWeight: 700, color: "#34d399", padding: isMobile ? "4px 1px" : "7px 2px" }}>
                            {player.stats.highestCheckout || 0}
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        {isFestiveSeason8 && (
          <div style={{ textAlign: 'center', padding: '14px', background: 'rgba(0,0,0,0.6)', borderTop: '1px solid rgba(255,255,255,0.15)', fontSize: '0.8rem', color: '#fca5a5', fontWeight: 800, letterSpacing: '0.5px', position: 'relative', zIndex: 11 }}>
            🎄 May your trebles land true and your checkouts be high! Happy Holidays from Elite Arrows 🎯🎁
          </div>
        )}
      </div>

      <div
        style={{
          marginTop: "20px",
          display: "flex",
          gap: "15px",
          flexWrap: "wrap",
          padding: "0 5px",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "6px",
            fontSize: "0.7rem",
            color: "var(--text-muted)",
          }}
        >
          <div
            style={{
              width: "8px",
              height: "8px",
              borderRadius: "2px",
              background: "#10b981",
            }}
          />
          <span>Automatic Promotion</span>
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "6px",
            fontSize: "0.7rem",
            color: "var(--text-muted)",
          }}
        >
          <div
            style={{
              width: "8px",
              height: "8px",
              borderRadius: "2px",
              background: "#ef4444",
            }}
          />
          <span>Relegation Zone</span>
        </div>
      </div>

      {/* Admin Adjustment Modal (stats & division) */}
      {isAdmin && editingManual && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.6)",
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
              maxWidth: "420px",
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
                fontSize: "0.75rem",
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
