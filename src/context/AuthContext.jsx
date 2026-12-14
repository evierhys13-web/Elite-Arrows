import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
  useMemo,
} from "react";
import {
  db,
  auth,
  usersCollection,
  adminDataCollection,
  fcmTokensCollection,
  liveGamesCollection,
  gameInvitesCollection,
  doc,
  setDoc,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  query,
  where,
  collection,
  orderBy,
  onSnapshot,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  signInAnonymously,
  setPersistence,
  browserSessionPersistence,
  browserLocalPersistence,
  updateDoc,
  deleteDoc,
  runTransaction,
  writeBatch,
  FieldValue,
  limit,
} from "../firebase";
import { ADMIN_EMAILS } from "../config";
import SeasonOneWelcomeModal from "../components/SeasonOneWelcomeModal";
import {
  getResultIdentityKey,
  getResultOverrideKeys,
} from "../utils/resultIdentity";
import { logSubscriptionActivated, logUserLogin, startTrace } from "../utils/analytics";
import { scheduleLeagueDigestWrite } from "../utils/leaguePageDigest";
import { useToast } from "./ToastContext";

import { DIVISIONS, EMPTY_ARRAY } from "./constants";
import { AuthContext } from "./AuthContextInternal";
import {
  RESULT_CACHE_KEY,
  SENSITIVE_FIELDS,
  saveUsersCache,
  getCachedResults,
  saveResultsCache,
  stripResultProofForCache,
  getPermanentRoles,
  getLostPermanentRoles,
} from "./AuthHelpers";

const SEASON_ONE_WELCOME_START = new Date(
  "2026-05-01T00:00:00+01:00",
).getTime();

export const isTimedBanned = (user) => {
  if (!user || typeof user.bannedUntil !== "string") return false;
  const until = new Date(user.bannedUntil);
  return Number.isFinite(until.getTime()) && until.getTime() > Date.now();
};

// Quota-friendly read cache: Firestore free tier allows ~50k reads/day across the
// whole project, so repeat navigation should reuse freshly-loaded data instead of
// re-reading the same docs. Writes (triggerDataRefresh) bypass it temporarily so
// your own changes show immediately.
const NETWORK_FORCE_GLOBAL = { until: 0 };
const forceNetworkFor = (ms = 15000) => {
  NETWORK_FORCE_GLOBAL.until = Date.now() + ms;
};
const readTtlCache = (key) => {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.ts !== "number") return null;
    return parsed;
  } catch (e) {
    return null;
  }
};
const writeTtlCache = (key, payload) => {
  try {
    localStorage.setItem(key, JSON.stringify({ ts: Date.now(), ...payload }));
  } catch (e) {}
};
const ttlCacheValid = (parsed, ttlMs) =>
  Boolean(parsed) &&
  typeof parsed.ts === "number" &&
  Date.now() - parsed.ts < ttlMs &&
  Date.now() >= NETWORK_FORCE_GLOBAL.until;

// Longer TTLs reduce Firestore reads dramatically. Live data still arrives
// instantly through the realtime onSnapshot listeners, so these only govern
// how often the explicit fetch helpers re-hit the network.
const TTL_RESULTS = 300000;
const TTL_FIXTURES = 300000;
const TTL_USERS = 900000;
const TTL_CUPS = 600000;

// Only surface a sync failure toast once per session so a failing query can't
// spam the user every time a page mounts.
let resultsFetchErrorNotified = false;

export const DEFAULT_WHATSAPP_LINK =
  "https://chat.whatsapp.com/LsH5bhL3NJ7IrfZNgEnEBW?s=cl&p=a&mlu=4&ilr=4";

export const ONBOARDING_CONTENT_VERSION = 3;

const ONBOARDING_CONTENT_DEFAULTS = {
  howLeagueWorks: {
    title: "How The League Works",
    body:
      "You're placed in a division that matches your 3-dart average, and your full schedule is visible in the app. Each season you play one league match against every other player in your division. Fixtures are arranged through the WhatsApp group for your division - not in the app - so message your opponent, agree a date that suits you both and show up. League match formats follow your division: Elite is Best of 12 (first to 7 or 6-6 draw), Emerald is Best of 10 (first to 6 or 5-5 draw), Diamond and Platinum are Best of 8 (first to 5 or 4-4 draw), and Pro League is Best of 15 (first to 8, no draws). All played on DartCounter at 501, Straight In / Double Out. Every leg you win earns 1 point, plus match points for the result: 3 for a win, 1 for a draw, 0 for a loss. Results are submitted in the app with a proof screenshot and approved by an admin before they count.",
  },
  responsibilities: {
    title: "Your Responsibilities",
    body:
      "Arrange your fixtures through the WhatsApp division group chat (your schedule is visible in the app, but games are organised via WhatsApp), respond to fixture proposals quickly, and show up for your matches. During league games your camera must stay on with the board clearly visible. The winner submits the result within 4 hours of the match finishing, and you keep your match cards / scorecards until the result has been approved.",
  },
  leagueRules: {
    title: "League Rules",
    body:
      "All league fixtures must be played by the end of the season - unplayable fixtures are noted as a forfeit and use the forfeit rule, so the winner is awarded the maximum draw points for their division (Elite 7, Emerald 6, Diamond 5, Platinum 5) with no legs awarded. Points are 1 point per leg won, plus match points: 3 for a win, 1 for a draw, and 0 for a loss. You must play at least 3 fixtures every week - these can be played any day of the week (weekday or weekend). If you have a valid reason for playing fewer than 3 games in a week, notify your Division Captain and address it to all players in your division. Playing fewer than 3 games in a week without a valid reason earns a warning; 3 warnings = 1 strike; 2 strikes results in immediate removal from the league and an official season ban, and serious offences result in an instant ban. Play fewer than the required number of matches and you can be relegated or banned. Effective 1st October, forfeiting a season without a valid reason pre-approved by an admin means automatic relegation plus a one month ban. New members must play at least 75% of their fixtures in their first season to be eligible for cups and tournaments. The winner submits the result within 4 hours, and disputes must be raised with an admin within 48 hours. Re-scheduling is allowed when both players agree and an admin is notified.",
  },
  generalRules: {
    title: "Rules In General",
    body:
      "Elite Arrows has a zero tolerance policy for cheating, score manipulation, toxic behaviour and rage-quitting. 1 Strike Policy in effect (1 strike ONLY – NOT 3 strikes): First offence is a one-time final warning (2 warnings = 1 strike); 1 strike results in an immediate season ban. Let us know if anything is unfair or unclear - that's what the admins are here for.",
  },
  whatHappensNext: {
    title: "What Happens Next",
    body:
      "To complete your signup, introduce yourself in the WhatsApp group and address an admin - Rhys Howe, David Duncan, Lyndsey Letheren, Simon Diplexcito, Brent Edwards or Jay Chadwick. The admins will then place you into your division and invite you to your division group. Payment details are on the website and will also be posted in the announcements 1 week before the next season begins. An Elite Arrows Pass unlocks results, league play, cups and tournaments - browse the app and subscribe when you're ready.",
  },
};

const ONBOARDING_DEFAULTS = {
  onboardingEnabled: true,
  welcomeHeader: "Welcome to Elite Arrows",
  welcomeMessage:
    "You've officially joined the Elite Arrows darts league. Before you can start playing, read through everything below, join the official WhatsApp group and accept the league rules.",
  companyName: "Elite Arrows",
  brandingText:
    "Elite Arrows is a competitive online darts league played through DartCounter. Season after season players battle across divisions for points, promotions, cup glory and a place in the Hall of Fame.",
  finalMessage:
    "That's everything you need to know. If you have any questions, reach out in the WhatsApp group or contact an admin directly. Good luck at the oche!",
  whatsappText:
    "All games are arranged in the official WhatsApp community. Join now so you can find opponents, arrange fixtures and stay up to date.",
  whatsappGroupLink: DEFAULT_WHATSAPP_LINK,
  seasonStartDate: "",
  seasonEndDate: "",
  welcomeBorderEnabled: false,
  welcomeBorderColor: "#00d4ff",
  onboardingContent: ONBOARDING_CONTENT_DEFAULTS,
};

function normalizeAdminData(data) {
  if (!data) data = {};
  const content = data.onboardingContent || {};
  const deepContent = {};
  const storedVersion = data.onboardingContentVersion || 0;
  const migrate = storedVersion < ONBOARDING_CONTENT_VERSION;
  Object.keys(ONBOARDING_CONTENT_DEFAULTS).forEach((key) => {
    const def = ONBOARDING_CONTENT_DEFAULTS[key];
    const supplied = migrate ? {} : content[key] || {};
    deepContent[key] = {
      title: supplied.title || def.title,
      body: supplied.body || def.body,
    };
  });
  const whatsappGroupLink = migrate
    ? ONBOARDING_DEFAULTS.whatsappGroupLink
    : data.whatsappGroupLink || ONBOARDING_DEFAULTS.whatsappGroupLink;
  return {
    subscriptionPot: data.subscriptionPot || 0,
    subscriptionPot10: data.subscriptionPot10 || 0,
    moneyHistory: data.moneyHistory || [],
    resultStatusOverrides: data.resultStatusOverrides || {},
    leagueTableResetAt: data.leagueTableResetAt || null,
    isMaintenanceMode: data.isMaintenanceMode || false,
    maintenanceMessage: data.maintenanceMessage || "",
    registrationsEnabled:
      data.registrationsEnabled !== undefined ? data.registrationsEnabled : true,
    currentSeason: data.currentSeason || "Elite Arrows Season 6",
    onboardingEnabled: data.onboardingEnabled !== false,
    welcomeHeader: data.welcomeHeader || ONBOARDING_DEFAULTS.welcomeHeader,
    welcomeMessage:
      data.welcomeMessage || ONBOARDING_DEFAULTS.welcomeMessage,
    companyName: data.companyName || ONBOARDING_DEFAULTS.companyName,
    brandingText: data.brandingText || ONBOARDING_DEFAULTS.brandingText,
    finalMessage: data.finalMessage || ONBOARDING_DEFAULTS.finalMessage,
    whatsappText: data.whatsappText || ONBOARDING_DEFAULTS.whatsappText,
    whatsappGroupLink,
    seasonStartDate: data.seasonStartDate || "",
    seasonEndDate: data.seasonEndDate || "",
    welcomeBorderEnabled: data.welcomeBorderEnabled === true,
    welcomeBorderColor: data.welcomeBorderColor || ONBOARDING_DEFAULTS.welcomeBorderColor,
    onboardingContentVersion: Math.max(storedVersion, ONBOARDING_CONTENT_VERSION),
    onboardingContent: deepContent,
    divisionCaptains: data.divisionCaptains || {},
    divisionFormats: data.divisionFormats || {},
  };
}

export function AuthProvider({ children }) {
  const { showToast } = useToast();
  // Initialize state from local cache to prevent data flickering on refresh
  const [user, setUser] = useState(() => {
    try {
      const isGuest = localStorage.getItem("eliteArrowsIsGuestSession") === "true";
      if (isGuest) {
        return { id: "guest_player", username: "Guest Player", isGuest: true, division: "Unassigned", isSubscribed: true, isAdmin: false };
      }
      const saved = localStorage.getItem("eliteArrowsCurrentUser");
      return saved && saved !== "undefined" ? JSON.parse(saved) : null;
    } catch (e) {
      return null;
    }
  });
  const [loading, setLoading] = useState(() => {
    try {
      if (localStorage.getItem("eliteArrowsCurrentUser")) return false;
    } catch (e) {}
    return true;
  });
  const [allUsers, setAllUsers] = useState(() => {
    try {
      const saved = localStorage.getItem("eliteArrowsUsers");
      if (saved && saved !== "undefined") {
        const parsed = JSON.parse(saved);
        return Array.isArray(parsed) ? parsed : [];
      }
    } catch (e) {}
    return [];
  });
  const [auditLogs, setAuditLogs] = useState([]);

  useEffect(() => {
    let cancelled = false;
    const fetchAuditLogs = async () => {
      try {
        const snap = await getDocs(query(collection(db, "auditLogs"), orderBy("timestamp", "desc"), limit(500)));
        if (cancelled) return;
        setAuditLogs(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      } catch (e) {
        console.warn("Could not fetch audit logs:", e);
      }
    };
    fetchAuditLogs();
    return () => { cancelled = true; };
  }, []);

  const getAuditLogs = useCallback(() => auditLogs, [auditLogs]);
  const [notifications, setNotifications] = useState(() => {
    try {
      const saved = localStorage.getItem("eliteArrowsNotifications");
      return saved && saved !== "undefined" ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });
  const [results, setResults] = useState(() => {
    try {
      const saved = localStorage.getItem(RESULT_CACHE_KEY);
      return saved && saved !== "undefined" ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });
  const [fixtures, setFixtures] = useState(() => {
    try {
      const saved = localStorage.getItem("eliteArrowsFixtures");
      return saved && saved !== "undefined" ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });
  const [cups, setCups] = useState(() => {
    try {
      const saved = localStorage.getItem("eliteArrowsCups");
      return saved && saved !== "undefined" ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });
  const [supportRequests, setSupportRequests] = useState([]);
  const [seasons, setSeasons] = useState(() => {
    try {
      const saved = localStorage.getItem("eliteArrowsSeasons");
      return saved && saved !== "undefined" ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });
  const [dataRefreshTrigger, setDataRefreshTrigger] = useState(0);
  const [cupsRefreshTrigger, setCupsRefreshTrigger] = useState(0);
  const [usersRefreshTrigger, setUsersRefreshTrigger] = useState(0);
  const [adminData, setAdminData] = useState(() => {
    try {
      const saved = localStorage.getItem("eliteArrowsAdminData");
      if (saved && saved !== "undefined") {
        const parsed = JSON.parse(saved);
        return normalizeAdminData(parsed);
      }
    } catch (e) {}
    return normalizeAdminData(null);
  });
  const [notificationPermission, setNotificationPermission] =
    useState("default");
  const [fcmToken, setFcmToken] = useState(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [news, setNews] = useState([]);
  // Flips true the moment the news snapshot arrives, even if the collection is
  // empty. Length alone can't signal readiness - an account with no posts
  // would never look "loaded" and hold the splash open until the timeout.
  const [newsLoaded, setNewsLoaded] = useState(() => Boolean(localStorage.getItem("eliteArrowsNews")));
  // One flag per shared collection so the startup splash can wait for real
  // snapshot arrivals (even for empty collections) instead of guessing from
  // array lengths or only waiting for "some" data.
  const [usersLoaded, setUsersLoaded] = useState(() => Boolean(localStorage.getItem("eliteArrowsUsers")));
  const [resultsLoaded, setResultsLoaded] = useState(() => Boolean(localStorage.getItem("eliteArrowsResults")));
  const [fixturesLoaded, setFixturesLoaded] = useState(() => Boolean(localStorage.getItem("eliteArrowsFixtures")));
  const [seasonsLoaded, setSeasonsLoaded] = useState(() => Boolean(localStorage.getItem("eliteArrowsSeasons")));
  const [cupsLoaded, setCupsLoaded] = useState(() => Boolean(localStorage.getItem("eliteArrowsCups")));
  const [adminDataLoaded, setAdminDataLoaded] = useState(() => Boolean(localStorage.getItem("eliteArrowsAdminData")));
  const [showSeasonOneWelcome, setShowSeasonOneWelcome] = useState(false);
  const [pendingGameInvite, setPendingGameInvite] = useState(null);
  const unsubscribeRef = useRef(null);
  const seenNotificationIdsRef = useRef(new Set());
  const resultRowsRef = useRef([]);
  const resultsHydratedRef = useRef(false);
  const allUsersRef = useRef(allUsers);
  const publishDebounceRef = useRef(null);
  const saveResultsCacheThrottleRef = useRef(null);
  const resultStatusOverridesRef = useRef(
    (() => {
      try {
        return JSON.parse(
          localStorage.getItem("eliteArrowsResultStatusOverrides") || "{}",
        );
      } catch (e) {
        return {};
      }
    })(),
  );

  // Keep a ref mirror of allUsers so fetch helpers can serve from memory
  // (populated by the realtime users listener) instead of re-reading Firestore.
  useEffect(() => {
    allUsersRef.current = allUsers;
  }, [allUsers]);

  const requestNotificationPermission = useCallback(async () => {
    if (!("Notification" in window)) {
      console.log("This browser does not support notifications");
      return false;
    }

    if (Notification.permission === "granted") {
      setNotificationPermission("granted");
      return true;
    }

    if (Notification.permission !== "denied") {
      const permission = await Notification.requestPermission();
      setNotificationPermission(permission);

      if (permission === "granted") {
        await registerFCMToken();
        return true;
      }
      return false;
    }

    setNotificationPermission("denied");
    return false;
  }, [user?.id]);

  const registerFCMToken = useCallback(async () => {
    if (!user?.id) return null;

    try {
      const { isSupported, getMessagingInstance, getToken } = await import("../firebaseMessaging");
      const supported = await isSupported();
      if (!supported) {
        return null;
      }

      const messaging = await getMessagingInstance();
      if (!messaging) return null;

      if ("serviceWorker" in navigator) {
        const registration = await navigator.serviceWorker.register(
          "/firebase-messaging-sw.js",
        );
      }

      const token = await getToken(messaging, {
        vapidKey:
          "BCeZoSxuL3tWAkXFIGr1x8-Ns4YwOm2iffUVL2yUDK02QhEfMPpJ61CH349hX7cXjBAjSF92_EsZKzmyJXynnxg",
        serviceWorkerRegistration:
          await navigator.serviceWorker.getRegistration(),
      });

      if (token) {
        setFcmToken(token);
        localStorage.setItem("eliteArrowsFcmToken", token);

        await setDoc(
          doc(db, "fcmTokens", user.id),
          {
            userId: user.id,
            username: user.username,
            token: token,
            updatedAt: new Date().toISOString(),
          },
          { merge: true },
        );

        console.log("FCM Token registered:", token.substring(0, 20) + "...");
        return token;
      }
    } catch (error) {
      console.error("Error registering FCM token:", error);
    }
    return null;
  }, [user?.id, user?.username]);

  const showLocalNotification = useCallback((title, options = {}) => {
    if (Notification.permission === "granted") {
      const notification = new Notification(title, {
        icon: "/elite arrows.jpg",
        badge: "/elite arrows.jpg",
        ...options,
      });

      notification.onclick = () => {
        window.focus();
        notification.close();
        if (options.data?.url) {
          window.location.href = options.data.url;
        }
      };
    }
  }, []);

  const updateBadgeCount = useCallback((count) => {
    setUnreadCount(count);
    localStorage.setItem("eliteArrowsUnreadCount", String(count));

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.ready.then((registration) => {
        registration.active?.postMessage({
          type: "SET_BADGE",
          count: count,
        });
      });
    }

    if (count > 0 && navigator.setAppBadge) {
      navigator.setAppBadge(count).catch(() => {});
    } else if (count === 0 && navigator.clearAppBadge) {
      navigator.clearAppBadge().catch(() => {});
    }
  }, []);

  const sendNotification = useCallback(
    async (toUserId, notification) => {
      const newNotification = {
        id: `notif_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        ...notification,
        toUserId,
        isRead: false,
        createdAt: new Date().toISOString(),
      };

      try {
        // 1. Save to Firestore for the internal inbox
        await setDoc(
          doc(db, "notifications", newNotification.id),
          newNotification,
        );

        // 2. Trigger Device Push Notification via Vercel Proxy
        // We only trigger if it's for another user (the current user gets local notification below)
        // Actually, we trigger for everyone to ensure it hits their other devices if logged in.
        fetch("/api/notify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            toUserId,
            title: notification.title,
            body: notification.message,
            data: notification.data || {}
          })
        }).catch(err => console.error("Push trigger error:", err));

      } catch (e) {
        console.log("Error saving notification to Firebase:", e);
      }

      if (user?.id === toUserId) {
        setNotifications((prev) => [newNotification, ...prev]);
        setUnreadCount((prev) => prev + 1);
        updateBadgeCount(unreadCount + 1);
        const existingNotifications = JSON.parse(
          localStorage.getItem("eliteArrowsNotifications") || "[]",
        );
        existingNotifications.unshift(newNotification);
        localStorage.setItem(
          "eliteArrowsNotifications",
          JSON.stringify(existingNotifications),
        );
        showLocalNotification(notification.title || "Elite Arrows", {
          body: notification.message || "New notification",
          data: notification.data,
        });
      }

      return newNotification;
    },
    [user?.id, unreadCount, updateBadgeCount, showLocalNotification],
  );

  const notifyAllSubscribers = useCallback(
    async (title, body, data = {}) => {
      const subscribers = allUsers.filter((u) => u.isSubscribed || u.isAdmin);

      for (const subscriber of subscribers) {
        await sendNotification(subscriber.id, {
          type: data.type || "table_updated",
          title,
          message: body,
          data,
        });
      }

      if (subscribers.some((s) => s.id === user?.id)) {
        setUnreadCount((prev) => prev + subscribers.length);
        updateBadgeCount(unreadCount + subscribers.length);
      }
    },
    [allUsers, user?.id, unreadCount, updateBadgeCount, sendNotification],
  );

  const notifyAdmins = useCallback(
    async (title, body, data = {}) => {
      const admins = allUsers.filter(
        (u) =>
          u.isAdmin ||
          u.isTournamentAdmin ||
          u.isCupAdmin ||
          ADMIN_EMAILS.includes(u.email?.toLowerCase()),
      );

      for (const admin of admins) {
        await sendNotification(admin.id, {
          type: data.type || "admin_alert",
          title,
          message: body,
          data,
        });
      }
    },
    [allUsers, sendNotification],
  );

  const notifyUser = useCallback(
    async (toUserId, title, body, type, data = {}) => {
      await sendNotification(toUserId, {
        type,
        title,
        message: body,
        data,
      });
    },
    [sendNotification],
  );

  const triggerDataRefresh = useCallback((dataType = "all") => {
    forceNetworkFor();
    setDataRefreshTrigger((prev) => prev + 1);
    if (dataType === "all" || dataType === "cups") {
      setCupsRefreshTrigger((prev) => prev + 1);
    }
    if (dataType === "all" || dataType === "users") {
      setUsersRefreshTrigger((prev) => prev + 1);
    }
  }, []);

  const triggerCupsRefresh = useCallback(() => {
    forceNetworkFor();
    setCupsRefreshTrigger((prev) => prev + 1);
  }, []);

  const publishResults = useCallback(
    (options = {}) => {
      const { announce = true } = options;

      // Debounce: collapse rapid successive calls (e.g. 4 listeners firing on login) into one
      if (publishDebounceRef.current) clearTimeout(publishDebounceRef.current);
      publishDebounceRef.current = setTimeout(() => {
        publishDebounceRef.current = null;
        const { announce: _announce = true } = options;
        const statusRank = { approved: 3, rejected: 3, pending: 2 };
        let storedOverrides = {};
        try {
          storedOverrides = JSON.parse(
            localStorage.getItem("eliteArrowsResultStatusOverrides") || "{}",
          );
        } catch (error) {
          storedOverrides = {};
        }
        const overrides = {
          ...(resultStatusOverridesRef.current || {}),
          ...storedOverrides,
        };
        resultStatusOverridesRef.current = overrides;

        // 1. Apply status overrides
        const resultRows = (resultRowsRef.current || [])
          .map((row) => {
            if (!row) return null;
            const override = getResultOverrideKeys(row)
              .map((key) => overrides[key])
              .find(Boolean);
            return override ? { ...row, status: override.status } : row;
          })
          .filter(Boolean);

        // 2. Merge duplicates based on Logical ID (Fixture > signature > ID)
        const byLogicalId = new Map();
        resultRows.forEach((row) => {
          const logicalId = getResultIdentityKey(row);
          if (!logicalId) return;

          const existing = byLogicalId.get(logicalId);
          if (!existing) {
            byLogicalId.set(logicalId, row);
            return;
          }

          // Merge logic: prefer version with players, then prefer higher status rank
          const existingHasPlayers = existing.player1 || existing.player2;
          const rowHasPlayers = row.player1 || row.player2;

          // Determine which one is the "better" base
          const useRowAsBase = rowHasPlayers && !existingHasPlayers;
          const base = useRowAsBase ? row : existing;
          const overlay = useRowAsBase ? existing : row;

          const preferredStatus =
            (statusRank[overlay.status] || 0) > (statusRank[base.status] || 0)
              ? overlay.status
              : base.status;

          byLogicalId.set(logicalId, {
            ...overlay,
            ...base,
            id: base.id || overlay.id,
            status: preferredStatus,
            firestoreId: base.firestoreId || overlay.firestoreId,
          });
        });

        const resultsData = Array.from(byLogicalId.values());
        setResults(resultsData);
        // Only report ready once the snapshot has actually been published,
        // not when the debounce is queued. Admin-data snapshots can call this
        // before results hydrate, so require the results listener first.
        if (resultsHydratedRef.current) setResultsLoaded(true);

        // Throttle localStorage write: at most once every 2.5 seconds
        if (!saveResultsCacheThrottleRef.current) {
          saveResultsCache(resultsData);
          saveResultsCacheThrottleRef.current = setTimeout(() => {
            saveResultsCacheThrottleRef.current = null;
          }, 2500);
        }

        if (_announce) {
          triggerDataRefresh("results");
        }
      }, 150);
    },
    [triggerDataRefresh],
  );

  useEffect(() => {
    const unsubscribeAdmin = onSnapshot(
      doc(db, "adminData", "main"),
      (docSnap) => {
        if (docSnap.exists()) {
          const data = docSnap.data();
          setAdminData(normalizeAdminData(data));
          resultStatusOverridesRef.current = data.resultStatusOverrides || {};

          try {
            localStorage.setItem(
              "eliteArrowsAdminData",
              JSON.stringify(data),
            );
            localStorage.setItem(
              "eliteArrowsResultStatusOverrides",
              JSON.stringify(data.resultStatusOverrides || {}),
            );
          } catch (e) {}

          publishResults({ announce: false });
        }
        setAdminDataLoaded(true);
      },
      (error) => {
        console.error("Admin data listener error:", error);
        // Never let a failed listener hold the splash open forever.
        setAdminDataLoaded(true);
      }
    );

    const unsubscribeNews = onSnapshot(
      query(collection(db, "news"), orderBy("createdAt", "desc"), limit(20)),
      (snapshot) => {
        const newsData = snapshot.docs
          .map((doc) => ({ id: doc.id, ...doc.data() }))
          .filter((item) => !item._deleted);
        setNews(newsData);
        setNewsLoaded(true);
        try {
          localStorage.setItem("eliteArrowsNews", JSON.stringify(newsData));
        } catch (e) {}
      },
      (error) => {
        console.error("News listener error:", error);
        // Still mark loaded so a permission error can't block the loading
        // screen forever; the content area renders empty instead.
        setNewsLoaded(true);
      }
    );

    return () => {
      unsubscribeAdmin();
      unsubscribeNews();
    };
  }, [publishResults]);

  // Write back any pinned admin role that has gone missing on a user doc.
  //
  // Roles were being lost with no recovery path: the only repair tool restored
  // flags for a hardcoded email list, so anyone granted staff outside it stayed
  // demoted. Pinned admins self-heal here instead, on every users snapshot.
  //
  // The attempt set stops a doc that rejects the write (rules, stale role) from
  // re-firing a snapshot loop, and a write that lands simply produces a snapshot
  // with nothing left to restore.
  //
  // Firestore only lets a user fix their own doc unless they are staff, so the
  // candidate list is filtered by what this session may actually write - no point
  // firing doomed writes (and warnings) from every signed-in member.
  const permanentHealAttemptsRef = useRef(new Set());
  const healAuthRef = useRef({ userId: null, canWriteOthers: false });
  useEffect(() => {
    healAuthRef.current = {
      userId: user?.id || null,
      canWriteOthers:
        Boolean(user?.isAdmin || user?.isTournamentAdmin || user?.isCupAdmin) ||
        ADMIN_EMAILS.includes(String(user?.email || "").toLowerCase()),
    };
  });
  const healLostPermanentRoles = useCallback((users) => {
    const { userId, canWriteOthers } = healAuthRef.current;
    if (!userId) return;

    const damaged = (users || []).filter(
      (u) =>
        u?.id &&
        !u.isGuest &&
        (canWriteOthers || String(u.id) === String(userId)) &&
        getPermanentRoles(u).length > 0 &&
        getLostPermanentRoles(u).length > 0,
    );
    if (damaged.length === 0) return;

    const batch = writeBatch(db);
    let ops = 0;
    damaged.forEach((u) => {
      const attemptKey = `${u.id}:${getLostPermanentRoles(u).join(",")}`;
      if (permanentHealAttemptsRef.current.has(attemptKey)) return;
      permanentHealAttemptsRef.current.add(attemptKey);
      const restore = {};
      getLostPermanentRoles(u).forEach((flag) => {
        restore[flag] = true;
      });
      batch.update(doc(db, "users", u.id), restore);
      ops += 1;
    });
    if (ops === 0) return;
    batch
      .commit()
      .then(() => {
        console.info(`Restored pinned admin roles on ${ops} user(s).`);
        triggerDataRefresh("users");
      })
      .catch((e) => {
        console.warn("Permanent admin role heal failed:", e?.message || e);
      });
  }, [triggerDataRefresh]);

  useEffect(() => {
    if (!user?.id) return;

    let unsubscribeInvites = null;
    // Listen for Game Invites
    const invitesQuery = query(
      collection(db, "gameInvites"),
      where("toUserId", "==", user.id),
      where("status", "==", "pending"),
    );
    unsubscribeInvites = onSnapshot(invitesQuery, (snapshot) => {
      snapshot.docChanges().forEach((change) => {
        if (change.type === "added") {
          const invite = change.doc.data();
          setPendingGameInvite(invite);
        }
      });
    });

    const hydratedCollections = new Set();
    const announceAfterHydration = (collectionName) => {
      if (!hydratedCollections.has(collectionName)) {
        hydratedCollections.add(collectionName);
        return false;
      }
      triggerDataRefresh(collectionName);
      return true;
    };

    const unsubscribeUsers = onSnapshot(
      collection(db, "users"),
      (snapshot) => {
        const allFetchedUsers = snapshot.docs.map((doc) => {
          const data = doc.data();
          SENSITIVE_FIELDS.forEach((field) => delete data[field]);
          return { id: doc.id, ...data };
        });

        setAllUsers(allFetchedUsers);
        saveUsersCache(allFetchedUsers);
        setUsersLoaded(true);

        healLostPermanentRoles(allFetchedUsers);

        const currentUserData = allFetchedUsers.find(
          (item) => String(item.id) === String(user?.id),
        );

        if (currentUserData) {
          setUser(prev => {
             if (JSON.stringify(prev) === JSON.stringify(currentUserData)) return prev;
             return currentUserData;
          });
          try {
            localStorage.setItem("eliteArrowsCurrentUser", JSON.stringify(currentUserData));
          } catch (e) {}

          if (currentUserData.isBanned || isTimedBanned(currentUserData)) {
            firebaseSignOut(auth);
            setUser(null);
            try {
              localStorage.removeItem("eliteArrowsCurrentUser");
            } catch (e) {}
            window.location.href = "/auth";
            return;
          }
        }
        announceAfterHydration("users");
      },
      (error) => {
        console.error("Users listener error:", error);
        setUsersLoaded(true);
      }
    );

    const resultsQuery = user?.isAdmin
      ? query(
          collection(db, "results"),
          orderBy("submittedAt", "desc"),
          limit(2000),
        )
      : query(
          collection(db, "results"),
          where("status", "==", "approved"),
          orderBy("submittedAt", "desc"),
          limit(500),
        );

    const userResultsQuery1 = (!user?.isAdmin && !user?.isGuest && user?.id)
      ? query(
          collection(db, "results"),
          where("player1Id", "==", user.id),
          orderBy("submittedAt", "desc"),
          limit(50),
        )
      : null;
    const userResultsQuery2 = (!user?.isAdmin && !user?.isGuest && user?.id)
      ? query(
          collection(db, "results"),
          where("player2Id", "==", user.id),
          orderBy("submittedAt", "desc"),
          limit(50),
        )
      : null;

    const unsubscribeResults = onSnapshot(
      resultsQuery,
      (snapshot) => {
        const newRows = snapshot.docs.map((docSnap) => {
          const data = docSnap.data();
          return {
            ...data,
            id: data.id || docSnap.id,
            firestoreId: docSnap.id,
          };
        });

        const removedIds = snapshot
          .docChanges()
          .filter((c) => c.type === "removed")
          .map((c) => c.doc.data()?.id || c.doc.id);

        const existing = resultRowsRef.current || [];
        const merged = [...existing].filter(
          (r) =>
            r &&
            !removedIds.includes(r.id) &&
            !removedIds.includes(r.firestoreId),
        );
        newRows.forEach((row) => {
          if (!row) return;
          const idx = merged.findIndex((r) => r && r.id === row.id);
          if (idx !== -1) merged[idx] = row;
          else merged.push(row);
        });
        resultRowsRef.current = merged;

        const shouldAnnounce = hydratedCollections.has("results");
        hydratedCollections.add("results");
        resultsHydratedRef.current = true;
        publishResults({ announce: shouldAnnounce });
      },
      (error) => {
        console.error("Results listener error:", error);
        setResultsLoaded(true);
      }
    );

    let unsubscribeUserResults1 = null;
    let unsubscribeUserResults2 = null;

    if (userResultsQuery1) {
      unsubscribeUserResults1 = onSnapshot(userResultsQuery1, (snapshot) => {
        const data = snapshot.docs.map((docSnap) => {
          const d = docSnap.data();
          return { ...d, id: d.id || docSnap.id, firestoreId: docSnap.id };
        });
        const removedIds = snapshot
          .docChanges()
          .filter((c) => c.type === "removed")
          .map((c) => c.doc.data()?.id || c.doc.id);
        const existing = resultRowsRef.current || [];
        const merged = [...existing].filter(
          (r) =>
            r &&
            !removedIds.includes(r.id) &&
            !removedIds.includes(r.firestoreId),
        );
        data.forEach((row) => {
          if (!row) return;
          const idx = merged.findIndex((r) => r && r.id === row.id);
          if (idx !== -1) merged[idx] = row;
          else merged.push(row);
        });
        resultRowsRef.current = merged;
        publishResults({ announce: true });
      }, (error) => {
        console.error("UserResults1 listener error:", error);
      });
    }
    if (userResultsQuery2) {
      unsubscribeUserResults2 = onSnapshot(userResultsQuery2, (snapshot) => {
        const data = snapshot.docs.map((docSnap) => {
          const d = docSnap.data();
          return { ...d, id: d.id || docSnap.id, firestoreId: docSnap.id };
        });
        const removedIds = snapshot
          .docChanges()
          .filter((c) => c.type === "removed")
          .map((c) => c.doc.data()?.id || c.doc.id);
        const existing = resultRowsRef.current || [];
        const merged = [...existing].filter(
          (r) =>
            r &&
            !removedIds.includes(r.id) &&
            !removedIds.includes(r.firestoreId),
        );
        data.forEach((row) => {
          if (!row) return;
          const idx = merged.findIndex((r) => r && r.id === row.id);
          if (idx !== -1) merged[idx] = row;
          else merged.push(row);
        });
        resultRowsRef.current = merged;
        publishResults({ announce: true });
      }, (error) => {
        console.error("UserResults2 listener error:", error);
      });
    }

    const fixturesQuery = (user?.isAdmin || user?.isGuest)
      ? query(
          collection(db, "fixtures"),
          orderBy("createdAt", "desc"),
          limit(200),
        )
      : query(
          collection(db, "fixtures"),
          where("player1Id", "==", user.id),
          limit(50),
        );

    const fixturesQuery2 = (!user?.isAdmin && !user?.isGuest && user?.id)
      ? query(
          collection(db, "fixtures"),
          where("player2Id", "==", user.id),
          limit(50),
        )
      : null;

    // If admin, we also want to explicitly query for their own fixtures
    // in case they are older than the last 200 globally.
    const fixturesQuery3 = user?.isAdmin
      ? query(
          collection(db, "fixtures"),
          where("player1Id", "==", user.id),
          limit(50),
        )
      : null;

    const unsubscribeFixtures = onSnapshot(
      fixturesQuery,
      (snapshot) => {
        const data = snapshot.docs
          .map((doc) => ({ id: doc.id, ...doc.data() }))
          .filter((item) => !item._deleted);

        setFixtures((prev) => {
          const existing = Array.isArray(prev) ? prev : [];
          const merged = [...existing];
          data.forEach((item) => {
            const idx = merged.findIndex((f) => f.id === item.id);
            if (idx !== -1) merged[idx] = item;
            else merged.push(item);
          });
          return merged;
        });
        setFixturesLoaded(true);
        announceAfterHydration("fixtures");
      },
      (error) => {
        console.error("Fixtures listener error:", error);
        setFixturesLoaded(true);
      }
    );

    let unsubscribeFixtures2 = null;
    if (fixturesQuery2) {
      unsubscribeFixtures2 = onSnapshot(fixturesQuery2, (snapshot) => {
        const data = snapshot.docs
          .map((doc) => ({ id: doc.id, ...doc.data() }))
          .filter((item) => !item._deleted);

        setFixtures((prev) => {
          const existing = Array.isArray(prev) ? prev : [];
          const merged = [...existing];
          data.forEach((item) => {
            const idx = merged.findIndex((f) => f.id === item.id);
            if (idx !== -1) merged[idx] = item;
            else merged.push(item);
          });
          return merged;
        });
      }, (error) => {
        console.error("Fixtures2 listener error:", error);
      });
    }

    let unsubscribeFixtures3 = null;
    if (fixturesQuery3) {
      unsubscribeFixtures3 = onSnapshot(fixturesQuery3, (snapshot) => {
        const data = snapshot.docs
          .map((doc) => ({ id: doc.id, ...doc.data() }))
          .filter((item) => !item._deleted);

        setFixtures((prev) => {
          const existing = Array.isArray(prev) ? prev : [];
          const merged = [...existing];
          data.forEach((item) => {
            const idx = merged.findIndex((f) => f.id === item.id);
            if (idx !== -1) merged[idx] = item;
            else merged.push(item);
          });
          return merged;
        });
      }, (error) => {
        console.error("Fixtures3 listener error:", error);
      });
    }

    const unsubscribeSeasons = onSnapshot(
      collection(db, "seasons"),
      (snapshot) => {
        const seasonsData = snapshot.docs
          .map((doc) => ({ id: doc.id, ...doc.data() }))
          .filter((item) => !item._deleted);
        setSeasons(seasonsData);
        setSeasonsLoaded(true);
        try {
          localStorage.setItem(
            "eliteArrowsSeasons",
            JSON.stringify(seasonsData),
          );
        } catch (e) {}

        if (seasonsData.length > 0) {
          const activeSeason = seasonsData.find((s) => s.isActive);
          if (activeSeason) {
            try {
              localStorage.setItem("eliteArrowsCurrentSeason", activeSeason.name);
            } catch (e) {}
          }
        }
        announceAfterHydration("seasons");
      },
      (error) => {
        console.error("Seasons listener error:", error);
        setSeasonsLoaded(true);
      }
    );

    const notificationsQuery = query(
      collection(db, "notifications"),
      where("toUserId", "==", user.id),
    );
    const unsubscribeNotifications = onSnapshot(
      notificationsQuery,
      (snapshot) => {
        const userNotifs = snapshot.docs
          .map((docSnap) => {
            const data = docSnap.data();
            return {
              ...data,
              id: data.id || docSnap.id,
              notificationDocId: docSnap.id,
            };
          })
          .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

        const previousIds = seenNotificationIdsRef.current;
        const nextIds = new Set(
          userNotifs.map((notification) => notification.id),
        );
        const shouldAnnounceNewNotifications = previousIds.size > 0;

        userNotifs.forEach((notification) => {
          if (
            shouldAnnounceNewNotifications &&
            !previousIds.has(notification.id) &&
            !notification.isRead
          ) {
            showLocalNotification(notification.title || "Elite Arrows", {
              body: notification.message || "New notification",
              data: notification.data,
            });
            showToast?.(
              notification.message || notification.title || "New notification",
              "info",
            );
          }
        });

        seenNotificationIdsRef.current = nextIds;
        setNotifications(userNotifs);
        localStorage.setItem(
          "eliteArrowsNotifications",
          JSON.stringify(userNotifs),
        );
        const unread = userNotifs.filter((n) => !n.isRead).length;
        setUnreadCount(unread);
        updateBadgeCount(unread);
      },
      (error) => {
        console.error("Notifications listener error:", error);
        // Attempt to load from cache on error
        try {
          const saved = localStorage.getItem("eliteArrowsNotifications");
          if (saved) {
            setNotifications(JSON.parse(saved));
          }
        } catch (e) {}
      }
    );

    return () => {
      if (unsubscribeInvites) unsubscribeInvites();
      unsubscribeUsers();
      unsubscribeResults();
      if (unsubscribeUserResults1) unsubscribeUserResults1();
      if (unsubscribeUserResults2) unsubscribeUserResults2();
      unsubscribeFixtures();
      if (unsubscribeFixtures2) unsubscribeFixtures2();
      if (unsubscribeFixtures3) unsubscribeFixtures3();
      unsubscribeSeasons();
      unsubscribeNotifications();
    };
  }, [user?.id, triggerDataRefresh, publishResults, showLocalNotification, updateBadgeCount, showToast, healLostPermanentRoles]);

  // Re-fetch cups from Firestore when cupsRefreshTrigger changes
  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;
    const fetchCups = async () => {
      try {
        if (cupsRefreshTrigger === 0) {
          const cachedBlob = readTtlCache("eliteArrowsCups_v1");
          if (ttlCacheValid(cachedBlob, TTL_CUPS) && Array.isArray(cachedBlob.cups)) {
            if (!cancelled) {
              setCups(cachedBlob.cups);
              setCupsLoaded(true);
              localStorage.setItem("eliteArrowsCups", JSON.stringify(cachedBlob.cups));
            }
            return;
          }
        }
        const snap = await getDocs(collection(db, "cups"));
        if (cancelled) return;
        const cupsData = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        setCups(cupsData);
        setCupsLoaded(true);
        localStorage.setItem("eliteArrowsCups", JSON.stringify(cupsData));
        writeTtlCache("eliteArrowsCups_v1", { cups: cupsData });
      } catch (e) {
        if (!cancelled) setCupsLoaded(true);
      }
    };
    fetchCups();
    return () => {
      cancelled = true;
    };
  }, [cupsRefreshTrigger, user?.id]);

  // Re-fetch users from Firestore when usersRefreshTrigger changes
  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;
const fetchUsers = async () => {
      try {
        const cachedBlob = readTtlCache("eliteArrowsUsers_v1");
        if (ttlCacheValid(cachedBlob, TTL_USERS) && Array.isArray(cachedBlob.users) && cachedBlob.users.length > 0) {
          if (!cancelled) {
            setAllUsers(cachedBlob.users);
            saveUsersCache(cachedBlob.users);
            setUsersLoaded(true);
          }
          return;
        }
        const snap = await getDocs(collection(db, "users"));
        if (cancelled) return;
        const usersData = snap.docs.map((d) => {
          const data = d.data();
          SENSITIVE_FIELDS.forEach((field) => delete data[field]);
          return { id: d.id, ...data };
        });
        setAllUsers(usersData);
        saveUsersCache(usersData);
        setUsersLoaded(true);
        writeTtlCache("eliteArrowsUsers_v1", { users: usersData });
      } catch (e) {
        if (!cancelled) setUsersLoaded(true);
      }
    };
    fetchUsers();
    return () => {
      cancelled = true;
    };
  }, [usersRefreshTrigger, user?.id]);

  // Auto-launch scheduled seasons
  useEffect(() => {
    if (!user?.isAdmin) return;

    const checkAutoLaunch = async () => {
      const now = new Date();
      const nowTime = now.getTime();

      // Legacy Season 4 auto-launch. This is historical one-off migration
      // logic and must never run again: it rewrote currentSeason to "Season 4"
      // and rewrote every user's isSubscribed/division. Guarded so it can only
      // ever fire for the exact original Season 1 state.
      const s1End = new Date("2026-08-01T00:00:00").getTime();
      const LEGACY_S4_MIGRATION_ALREADY_DONE = true;
      if (!LEGACY_S4_MIGRATION_ALREADY_DONE && nowTime >= s1End && adminData.currentSeason === "Season 1") {
        console.log("Season 1 finished. Triggering Season 4 launch...");

        // Find if Season 4 doc exists, otherwise create basic shell
        const s4Doc = seasons.find((s) => s.name === "Season 4");
        const s4Id = s4Doc?.id || "season4_auto";

        try {
          // 1. Set Active Season globally
          await updateAdminData({ currentSeason: "Season 4" });

          // 2. Mark as launched in seasons collection
          if (s4Doc) {
            await updateDoc(doc(db, "seasons", s4Id), {
              isLaunched: true,
              status: "active",
              startDate: new Date("2026-08-01T00:00:00").toISOString(),
              endDate: new Date("2026-09-01T00:00:00").toISOString(),
            });
          } else {
            await setDoc(doc(db, "seasons", s4Id), {
              id: s4Id,
              name: "Season 4",
              isLaunched: true,
              status: "active",
              startDate: new Date("2026-08-01T00:00:00").toISOString(),
              endDate: new Date("2026-09-01T00:00:00").toISOString(),
              createdAt: new Date().toISOString(),
            });
          }

          // 3. Process all users: Reset stats and Sync Season 4 subs
          const batch = writeBatch(db);
          const stagedDivisions = s4Doc?.stagedDivisions || {};
          const hasStagedData = Object.keys(stagedDivisions).length > 0;

          allUsers.forEach((u) => {
            const updates = {};
            // Preserve existing subscriptions. This previously overwrote
            // isSubscribed with false unless subscribedSeasons contained the
            // literal string "Season 4", which wiped Elite passes for anyone
            // whose seasons are stored under a different label.
            if (u.isSubscribed === false) {
              const isSubscribedForS4 = (u.subscribedSeasons || []).some(
                (s) => String(s).includes("Season 4"),
              );
              if (isSubscribedForS4) updates.isSubscribed = true;
            }

            // Apply staged divisions - ONLY if we actually have some staged
            // data, and never overwrite an existing division with
            // "Unassigned". Falling back to "Unassigned" here was wiping
            // divisions for every player missing from the staged map.
            if (hasStagedData && stagedDivisions[u.id]) {
              const nextDiv = stagedDivisions[u.id];
              if (u.division !== nextDiv) updates.division = nextDiv;
            }

            // Clear manual overrides
            if (u.manualStats) updates.manualStats = null;

            if (Object.keys(updates).length > 0) {
              batch.update(doc(db, "users", u.id), updates);
            }
          });
          await batch.commit();
          console.log("Season 4 auto-transition complete.");
          return;
        } catch (e) {
          console.error("Season 4 auto-launch failed:", e);
        }
      }

      // Existing dynamic logic for other seasons
      if (!seasons.length) return;
      const upcomingSeasons = seasons
        .filter(
          (s) =>
            !s.isArchived &&
            s.startDate &&
            new Date(s.startDate) <= now &&
            s.name !== adminData.currentSeason &&
            !s.isLaunched,
        )
        .sort((a, b) => new Date(b.startDate) - new Date(a.startDate));

      if (upcomingSeasons.length > 0) {
        const nextSeason = upcomingSeasons[0];
        console.log("Auto-launching season:", nextSeason.name);

        try {
          // 1. Update active season label
          await updateAdminData({ currentSeason: nextSeason.name });

          // 2. Mark season as launched
          await updateDoc(doc(db, "seasons", nextSeason.id), {
            isLaunched: true,
            status: "active",
          });

          // 3. Update all users' subscription status and apply staged divisions
          const batch = writeBatch(db);
          const stagedDivisions = nextSeason.stagedDivisions || {};

          allUsers.forEach((u) => {
            const updates = {};

            // Sync Subscriptions - preserve elite passes, never remove existing ones
            const isSubscribedForNext = (u.subscribedSeasons || []).includes(
              nextSeason.name,
            );
            const shouldBeSubscribed =
              u.isSubscribed ||
              isSubscribedForNext ||
              (nextSeason.name === "Season 1" &&
                (u.isSubscribed || u.subscribedSeasons?.length > 0));
            if (u.isSubscribed !== shouldBeSubscribed)
              updates.isSubscribed = shouldBeSubscribed;

            // Apply Staged Divisions - only override with a staged division value; never wipe an existing one
            const nextDiv = stagedDivisions[u.id] || u.division;
            if (u.division !== nextDiv) updates.division = nextDiv;

            // Clear manual stats for the fresh season start
            if (u.manualStats) updates.manualStats = null;

            if (Object.keys(updates).length > 0) {
              batch.update(doc(db, "users", u.id), updates);
            }
          });
          await batch.commit();
          console.log(
            `Auto-launched ${nextSeason.name}, synced subscriptions and applied divisions.`,
          );
          console.log(
            `Auto-launched ${nextSeason.name} and synced subscriptions.`,
          );
        } catch (err) {
          console.error("Error during auto-launch:", err);
        }
      }
    };

    checkAutoLaunch();
    const timer = setInterval(checkAutoLaunch, 600000); // Check every 10 minutes (read quota friendly)
    return () => clearInterval(timer);
  }, [user?.isAdmin, seasons, adminData.currentSeason, allUsers]);

  useEffect(() => {
    const unsubscribeAuth = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        if (firebaseUser.isAnonymous) {
          const guestUser = {
            id: "guest_player",
            username: "Guest Player",
            isGuest: true,
            division: "Unassigned",
            isSubscribed: true,
            isAdmin: false
          };
          setUser(guestUser);
          localStorage.setItem("eliteArrowsCurrentUser", JSON.stringify(guestUser));
        } else {
          try {
            const userDoc = await getDoc(doc(db, "users", firebaseUser.uid));
            if (userDoc.exists()) {
              let userData = userDoc.data();
              SENSITIVE_FIELDS.forEach((field) => delete userData[field]);
              const fullUser = { id: userDoc.id, ...userData };
              setUser(fullUser);

              localStorage.setItem(
                "eliteArrowsCurrentUser",
                JSON.stringify(fullUser),
              );
            } else {
              const newUserData = {
                username: firebaseUser.email?.split("@")[0] || "User",
                email: firebaseUser.email,
                threeDartAverage: 0,
                division: null,
                isAdmin: false,
                isTournamentAdmin: false,
                isSubscribed: false,
                freeAdminSubscription: false,
                adminRequestPending: false,
                friends: [],
                isOnline: true,
                showOnlineStatus: true,
                doNotDisturb: false,
                dndEndTime: null,
                lastSeen: new Date().toISOString(),
                createdAt: new Date().toISOString(),
                onboardingComplete: false,
              };
              await setDoc(doc(db, "users", firebaseUser.uid), newUserData);
              const fullUser = { id: firebaseUser.uid, ...newUserData };
              setUser(fullUser);
              localStorage.setItem(
                "eliteArrowsCurrentUser",
                JSON.stringify(fullUser),
              );
            }
          } catch (e) {
            const stored = localStorage.getItem("eliteArrowsCurrentUser");
            if (stored) setUser(JSON.parse(stored));
          }
        }
      } else {
        const isGuest = localStorage.getItem("eliteArrowsIsGuestSession") === "true";
        if (isGuest) {
          try {
            await signInAnonymously(auth);
          } catch (e) {
            console.warn("Anonymous auth error:", e);
          }
          setUser({ id: "guest_player", username: "Guest Player", isGuest: true, division: "Unassigned", isSubscribed: true, isAdmin: false });
        } else {
          setUser(null);
          localStorage.removeItem("eliteArrowsCurrentUser");
        }
      }
      setLoading(false);
    });
    return () => unsubscribeAuth();
  }, []);

  useEffect(() => {
    // Cleanup of any legacy field removal logic
  }, []);

  const signUp = useCallback(async (userData, rememberMe = false) => {
    const emailLower = userData.email.toLowerCase();
    const isAdmin = ADMIN_EMAILS.includes(emailLower);

    try {
      const { user: firebaseUser } = await createUserWithEmailAndPassword(
        auth,
        userData.email,
        userData.password,
      );

      const { password, threeDartAverage, ...userDataWithoutPassword } =
        userData;

      const newUser = {
        ...userDataWithoutPassword,
        threeDartAverage: threeDartAverage || 0,
        division: isAdmin ? "Admin" : null,
        isAdmin: isAdmin,
        isTournamentAdmin: false,
        isCupAdmin: false,
        isSubscribed: isAdmin || userData.isSubscribed || false,
        freeAdminSubscription: isAdmin || false,
        adminRequestPending: false,
        friends: [],
        isOnline: true,
        showOnlineStatus: true,
        doNotDisturb: false,
        dndEndTime: null,
        lastSeen: new Date().toISOString(),
        createdAt: new Date().toISOString(),
        onboardingComplete: false,
      };

      await setDoc(doc(db, "users", firebaseUser.uid), newUser);

      const cleanedUser = { ...newUser };
      const fullUser = { id: firebaseUser.uid, ...cleanedUser };
      setUser(fullUser);
      localStorage.setItem("eliteArrowsCurrentUser", JSON.stringify(fullUser));

      const updatedUsers = [...allUsers, fullUser];
      const cleanedUpdated = updatedUsers.map((u) => {
        const { password, ...rest } = u;
        return rest;
      });
      setAllUsers(cleanedUpdated);
      saveUsersCache(cleanedUpdated);

      return newUser;
    } catch (error) {
      throw new Error(error.message);
    }
  }, [allUsers]);

  const signIn = useCallback(async (email, password, rememberMe = false) => {
    const stopTrace = startTrace('user_sign_in');
    try {
      await setPersistence(
        auth,
        rememberMe ? browserLocalPersistence : browserSessionPersistence,
      );
      const result = await signInWithEmailAndPassword(auth, email, password);
      stopTrace({ success: 'true' });
      logUserLogin(result.user.uid);
      return;
    } catch (error) {
      stopTrace({ success: 'false', error: error.code || 'unknown' });
      throw new Error(error.message);
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    localStorage.removeItem("eliteArrowsIsGuestSession");
    if (user && !user.isGuest) {
      try {
        await setDoc(
          doc(db, "users", user.id),
          { isOnline: false, lastSeen: new Date().toISOString() },
          { merge: true },
        );
      } catch (e) {}
    }
    await firebaseSignOut(auth);
    setUser(null);
  }, [user]);

  const loginAsGuest = useCallback(async () => {
    localStorage.setItem("eliteArrowsIsGuestSession", "true");
    const guestUser = { id: "guest_player", username: "Guest Player", isGuest: true, division: "Unassigned", isSubscribed: true, isAdmin: false };
    setUser(guestUser);
    localStorage.setItem("eliteArrowsCurrentUser", JSON.stringify(guestUser));
    try {
      if (!auth.currentUser) {
        await signInAnonymously(auth);
      }
    } catch (e) {
      console.warn("loginAsGuest anonymous auth error:", e);
    }
  }, []);

  const updateUser = useCallback(async (updates, showAlert = true) => {
    if (!user?.id) return;

    const cleanUpdates = {};
    Object.keys(updates).forEach((key) => {
      if (updates[key] !== undefined && updates[key] !== null) {
        cleanUpdates[key] = updates[key];
      }
    });

    if (Object.keys(cleanUpdates).length === 0) return;

    try {
      const userRef = doc(db, "users", user.id);
      await setDoc(userRef, cleanUpdates, { merge: true });

      const updatedUser = { ...user, ...cleanUpdates };
      setUser(updatedUser);
      localStorage.setItem(
        "eliteArrowsCurrentUser",
        JSON.stringify(updatedUser),
      );

      setAllUsers((prev) => {
        const currentUsers = Array.isArray(prev) ? prev : [];
        const updated = currentUsers.map((u) =>
          u.id === user.id ? { ...u, ...cleanUpdates } : u,
        );
        saveUsersCache(updated);
        return updated;
      });

      if (cleanUpdates.isSubscribed) {
        logSubscriptionActivated(
          user.id,
          cleanUpdates.subscriptionTier || "standard",
        );
      }

      if (showAlert) alert("Profile updated!");
    } catch (error) {
      if (showAlert) alert("Error updating profile: " + error.message);
      console.error("updateUser error:", error);
    }
  }, [user]);

  const updateOtherUser = useCallback(async (userId, updates) => {
    const cleanUpdates = {};
    Object.keys(updates).forEach((key) => {
      if (updates[key] !== undefined) {
        cleanUpdates[key] = updates[key];
      }
    });

    if (Object.keys(cleanUpdates).length === 0) return;

    try {
      const userRef = doc(db, "users", userId);
      await setDoc(userRef, cleanUpdates, { merge: true });

      if (userId === user?.id) {
        const updatedUser = { ...user, ...cleanUpdates };
        setUser(updatedUser);
        localStorage.setItem(
          "eliteArrowsCurrentUser",
          JSON.stringify(updatedUser),
        );
      }

      setAllUsers((prev) => {
        const sourceUsers =
          prev.length > 0
            ? prev
            : JSON.parse(localStorage.getItem("eliteArrowsUsers") || "[]");
        const updated = sourceUsers.map((u) =>
          u.id === userId ? { ...u, ...cleanUpdates } : u,
        );
        saveUsersCache(updated);
        return updated;
      });
    } catch (error) {
      console.error("Error updating user:", error);
      throw error;
    }
  }, [user]);

  const addUserManually = useCallback(async (userData) => {
    const emailLower = userData.email.toLowerCase();
    const isAdmin = ADMIN_EMAILS.includes(emailLower);

    const newUser = {
      ...userData,
      threeDartAverage: userData.threeDartAverage || 0,
      division: null,
      isAdmin: isAdmin,
      isTournamentAdmin: false,
      isSubscribed: isAdmin || userData.isSubscribed || false,
      adminRequestPending: false,
      friends: [],
      isOnline: false,
      showOnlineStatus: true,
      doNotDisturb: false,
      dndEndTime: null,
      lastSeen: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    };

    const tempId = Date.now().toString();
    await setDoc(doc(db, "tempUsers", tempId), newUser);
    return { id: tempId, ...newUser };
  }, []);

  const getAllUsers = useCallback(() => {
    if (Array.isArray(allUsers) && allUsers.length > 0) return allUsers;
    try {
      const localUsers = JSON.parse(
        localStorage.getItem("eliteArrowsUsers") || "[]",
      );
      return Array.isArray(localUsers) && localUsers.length > 0 ? localUsers : EMPTY_ARRAY;
    } catch (e) {
      return EMPTY_ARRAY;
    }
  }, [allUsers]);

  const addFriend = useCallback(async (friendId) => {
    if (!user) return;
    if ((user.friends || []).includes(friendId)) {
      return;
    }

    const allUsersData = getAllUsers();
    const friendUser = allUsersData.find((u) => u.id === friendId);
    if (!friendUser) {
      return;
    }

    const userFriends = Array.from(
      new Set([...(user.friends || []), friendId]),
    );
    const friendFriends = Array.from(
      new Set([...(friendUser.friends || []), user.id]),
    );

    await updateUser(
      {
        friends: userFriends,
        sentFriendRequests: (user.sentFriendRequests || []).filter(
          (id) => id !== friendId,
        ),
        receivedFriendRequests: (user.receivedFriendRequests || []).filter(
          (id) => id !== friendId,
        ),
      },
      false,
    );
    try {
      await updateOtherUser(friendId, {
        friends: friendFriends,
        sentFriendRequests: (friendUser.sentFriendRequests || []).filter(
          (id) => id !== user.id,
        ),
        receivedFriendRequests: (
          friendUser.receivedFriendRequests || []
        ).filter((id) => id !== user.id),
      });
    } catch (error) {
      console.warn("Could not update friend record immediately:", error);
    }

    const notification = {
      id: `friend_added_${Date.now()}`,
      type: "friend_accepted",
      fromUserId: user.id,
      fromUsername: user.username,
      toUserId: friendId,
      toUsername: friendUser?.username || "Unknown",
      message: `${user.username} added you as a friend`,
      isRead: false,
      createdAt: new Date().toISOString(),
    };

    const existingNotifications = JSON.parse(
      localStorage.getItem("eliteArrowsNotifications") || "[]",
    );
    localStorage.setItem(
      "eliteArrowsNotifications",
      JSON.stringify([...existingNotifications, notification]),
    );

    try {
      await setDoc(doc(db, "notifications", notification.id), notification);
    } catch (e) {
      // console.log('Error saving to Firebase:', e)
    }
  }, [user, getAllUsers, updateUser, updateOtherUser]);

  const acceptFriendRequest = useCallback(async (userId) => {
    if (!user) return;
    const allUsersData = getAllUsers();
    const requestUser = allUsersData.find((u) => u.id === userId);
    if (!requestUser) return;

    const currentFriends = user.friends || [];
    const currentRequests = user.receivedFriendRequests || [];
    const newFriends = Array.from(new Set([...currentFriends, userId]));
    const newRequests = currentRequests.filter((id) => id !== userId);
    await updateUser(
      { friends: newFriends, receivedFriendRequests: newRequests },
      false,
    );
    await updateOtherUser(userId, {
      friends: Array.from(new Set([...(requestUser.friends || []), user.id])),
      sentFriendRequests: (requestUser.sentFriendRequests || []).filter(
        (id) => id !== user.id,
      ),
    });

    const notification = {
      id: `friend_accepted_${Date.now()}`,
      type: "friend_accepted",
      fromUserId: user.id,
      fromUsername: user.username,
      toUserId: userId,
      toUsername: requestUser?.username || "Unknown",
      message: `${user.username} accepted your friend request`,
      isRead: false,
      createdAt: new Date().toISOString(),
    };
    const existingNotifications = JSON.parse(
      localStorage.getItem("eliteArrowsNotifications") || "[]",
    );
    localStorage.setItem(
      "eliteArrowsNotifications",
      JSON.stringify([...existingNotifications, notification]),
    );

    try {
      await setDoc(doc(db, "notifications", notification.id), notification);
    } catch (e) {
      // console.log('Error saving to Firebase:', e)
    }
  }, [user, getAllUsers, updateUser, updateOtherUser]);

  const declineFriendRequest = useCallback(async (userId) => {
    if (!user) return;
    const requestUser = getAllUsers().find((u) => u.id === userId);
    const currentRequests = user.receivedFriendRequests || [];
    await updateUser(
      { receivedFriendRequests: currentRequests.filter((id) => id !== userId) },
      false,
    );
    if (requestUser) {
      await updateOtherUser(userId, {
        sentFriendRequests: (requestUser.sentFriendRequests || []).filter(
          (id) => id !== user.id,
        ),
      });
    }
  }, [user, getAllUsers, updateUser, updateOtherUser]);

  const cancelFriendRequest = useCallback(async (userId) => {
    if (!user) return;
    const requestUser = getAllUsers().find((u) => u.id === userId);
    const currentSent = user.sentFriendRequests || [];
    await updateUser(
      { sentFriendRequests: currentSent.filter((id) => id !== userId) },
      false,
    );
    if (requestUser) {
      await updateOtherUser(userId, {
        receivedFriendRequests: (
          requestUser.receivedFriendRequests || []
        ).filter((id) => id !== user.id),
      });
    }
  }, [user, getAllUsers, updateUser, updateOtherUser]);

  const removeFriend = useCallback(async (friendId) => {
    if (!user) return;
    const friendUser = getAllUsers().find((u) => u.id === friendId);
    const newFriends = (user.friends || []).filter((id) => id !== friendId);
    await updateUser({ friends: newFriends }, false);
    if (friendUser) {
      await updateOtherUser(friendId, {
        friends: (friendUser.friends || []).filter((id) => id !== user.id),
      });
    }
  }, [user, getAllUsers, updateUser, updateOtherUser]);

  const subscribe = useCallback(() => {
    updateUser({ isSubscribed: true, paymentDate: new Date().toISOString() });
  }, [updateUser]);

  const requestAdminRole = useCallback(() => {
    updateUser({ adminRequestPending: true });
  }, [updateUser]);

  const getFriends = useCallback(() => {
    return allUsers.filter((u) => (user?.friends || []).includes(u.id));
  }, [allUsers, user?.friends]);

  const getResults = useCallback(() => {
    if (Array.isArray(results) && results.length > 0) return results;
    const cached = getCachedResults();
    return Array.isArray(cached) && cached.length > 0 ? cached : EMPTY_ARRAY;
  }, [results]);

  const updateResults = useCallback((updatedResults, purgeScope = null) => {
    const nextResults = Array.isArray(updatedResults) ? updatedResults : []

    // If purgeScope is provided, remove any results that match the scope criteria
    // but are NOT in the fresh nextResults set.
    let existing = resultRowsRef.current || []

    if (purgeScope) {
      existing = existing.filter(r => {
        if (!r) return false

        // Scope logic: e.g., { season: 'Season 2', status: 'approved' }
        const matchesScope = Object.keys(purgeScope).every(key => {
          if (key === 'season') {
            const pSeason = String(purgeScope[key] || '')
            if (pSeason === 'Season 1') {
              // Season 1 has legacy results with missing/varied season fields — use broad match
              const rSeason = String(r.season || '').replace(/\s+/g, '').toLowerCase()
              return rSeason === 'season1' || rSeason === '' || rSeason === '2026' || rSeason === 'legacy'
            }
            // All other seasons: exact match only — must align with what the Firestore
            // query returns (case-sensitive). Avoid purging results that differ only in
            // case/whitespace since the query would not have returned them.
            return r.season === pSeason
          }
          return String(r[key]) === String(purgeScope[key])
        })

        if (matchesScope) {
          // Keep only if it's in the nextResults (fresh from server)
          // or if it's the user's own result (to preserve local pending/un-synced stuff)
          const isFresh = nextResults.some(nr => (nr.id === r.id || nr.firestoreId === r.firestoreId))
          const isMine = r.player1Id === user?.id || r.player2Id === user?.id || r.submittedBy === user?.id
          return isFresh || isMine
        }
        return true
      })
    }

    const merged = [...existing].filter(Boolean)
    nextResults.forEach(row => {
      if (!row) return
      const idx = merged.findIndex(r => r && (r.id === row.id))
      if (idx !== -1) merged[idx] = row
      else merged.push(row)
    })

    resultRowsRef.current = merged
    publishResults({ announce: true })
    saveResultsCache(merged)
  }, [publishResults, user?.id])

  const removeResult = useCallback((resultId) => {
    const existing = resultRowsRef.current || []
    const updated = existing.filter(r =>
      String(r.id) !== String(resultId) &&
      String(r.firestoreId) !== String(resultId)
    )
    resultRowsRef.current = updated
    publishResults({ announce: true })
    saveResultsCache(updated)
  }, [publishResults])

  const fetchMoreResults = useCallback(
    async (lastResult = null, limitCount = 50) => {
      try {
        let q = query(
          collection(db, "results"),
          where("status", "==", "approved"),
          orderBy("submittedAt", "desc"),
          limit(limitCount),
        );

        const snapshot = await getDocsFromServer(q);
        const data = snapshot.docs.map((docSnap) => {
          const d = docSnap.data();
          return { ...d, id: d.id || docSnap.id, firestoreId: docSnap.id };
        });

        const existing = resultRowsRef.current || [];
        const merged = [...existing];
        data.forEach((item) => {
          const idx = merged.findIndex((r) => r.id === item.id);
          if (idx === -1) merged.push(item);
        });
        resultRowsRef.current = merged;
        publishResults({ announce: true });

        return data;
      } catch (e) {
        console.error("fetchMoreResults error:", e);
        return [];
      }
    },
    [publishResults],
  );

  const fetchResultsBySeason = useCallback(
    async (seasonName, opts = {}) => {
      const stopTrace = startTrace('fetch_results_by_season');
      try {
        const cacheKey = "eliteArrowsResultsBySeason_v1";
        const cachedBlob = readTtlCache(cacheKey);
        const cached =
          cachedBlob?.seasons && cachedBlob.seasons[seasonName]
            ? cachedBlob.seasons[seasonName]
            : null;
        if (!opts.force && ttlCacheValid(cachedBlob, TTL_RESULTS) && Array.isArray(cached)) {
          if (cached.length > 0) {
            updateResults(cached, { season: seasonName, status: "approved" });
          } else {
            updateResults(cached);
          }
          stopTrace({ season: seasonName, result_count: String(cached.length), cached: 'true' });
          return cached;
        }

        // For Season 1, we fetch more broadly to catch legacy results that might not have the 'season' field set
        const q =
          seasonName === "Season 1"
            ? query(
                collection(db, "results"),
                where("status", "==", "approved"),
              )
            : query(
                collection(db, "results"),
                where("season", "==", seasonName),
                where("status", "==", "approved"),
              );

        const snapshot = await getDocsFromServer(q);
        const seasonResults = snapshot.docs.map((docSnap) => {
          const data = docSnap.data();
          return {
            ...data,
            id: data.id || docSnap.id,
            firestoreId: docSnap.id,
          };
        });

        const nextBlob = {
          ...(readTtlCache(cacheKey) || {}),
          seasons: {
            ...((readTtlCache(cacheKey) || {}).seasons || {}),
            [seasonName]: seasonResults.map(stripResultProofForCache),
          },
        };
        writeTtlCache(cacheKey, nextBlob);

      // Only run the purge if we actually got results back. An empty response likely
      // means a data/index issue — purging on empty would wipe everything from memory.
      if (seasonResults.length > 0) {
        updateResults(seasonResults, { season: seasonName, status: "approved" });
      } else {
        updateResults(seasonResults); // merge without purge
      }
      stopTrace({ season: seasonName, result_count: String(seasonResults.length) });

      return seasonResults;
    } catch (e) {
      console.error("fetchResultsBySeason error:", e);
      stopTrace({ season: seasonName, error: 'true' });
      if (!resultsFetchErrorNotified) {
        resultsFetchErrorNotified = true;
        const quotaHit =
          String(e?.code || "").includes("resource-exhausted") ||
          /quota/i.test(e?.message || "");
        showToast?.(
          quotaHit
            ? "Live standings unavailable — Firebase read quota exceeded. Results may be out of date."
            : "Could not load live standings. Results may be out of date.",
          "error",
        );
      }
      return [];
    }
  }, [updateResults, showToast]);

  const fetchFixturesBySeason = useCallback(async (seasonName) => {
    try {
      const cachedBlob = readTtlCache("eliteArrowsFixtures_v1");
      if (ttlCacheValid(cachedBlob, TTL_FIXTURES) && Array.isArray(cachedBlob.fixtures)) {
        const cached = cachedBlob.fixtures;
        setFixtures((prev) => {
          const merged = [...prev];
          cached.forEach((item) => {
            const idx = merged.findIndex((f) => f.id === item.id);
            if (idx !== -1) merged[idx] = item;
            else merged.push(item);
          });
          return merged;
        });
        return cached;
      }
      // For now, season logic in fixtures might be via division or cupId
      // If there's no season field in fixtures, we might just fetch all recent public ones
      const q = query(
        collection(db, "fixtures"),
        orderBy("createdAt", "desc"),
        limit(200),
      );
      const snapshot = await getDocsFromServer(q);
      const data = snapshot.docs
        .map((docSnap) => ({ id: docSnap.id, ...docSnap.data() }))
        .filter((item) => !item._deleted);

      writeTtlCache("eliteArrowsFixtures_v1", { fixtures: data });

      setFixtures((prev) => {
        const merged = [...prev];
        data.forEach((item) => {
          const idx = merged.findIndex((f) => f.id === item.id);
          if (idx !== -1) merged[idx] = item;
          else merged.push(item);
        });
        return merged;
      });
      return data;
    } catch (e) {
      console.error("fetchFixturesBySeason error:", e);
      return [];
    }
  }, []);

  const fetchUsersByDivision = useCallback(async (division) => {
    try {
      const isSuperDivision = ['Champions'].includes(division);

      // The realtime users listener already keeps every user in memory, so
      // serve the division from there instead of issuing another Firestore
      // read. Only fall through to the network when we have nothing yet.
      const inMemory = allUsersRef.current || [];
      if (inMemory.length > 0) {
        return division === "Overall"
          ? inMemory
          : isSuperDivision
            ? inMemory.filter((u) => u.superLeagueDivision === division)
            : inMemory.filter((u) => u.division === division);
      }

      const q =
        division === "Overall"
          ? query(collection(db, "users"), limit(500))
          : isSuperDivision
            ? query(collection(db, "users"), where("superLeagueDivision", "==", division))
            : query(collection(db, "users"), where("division", "==", division));

      const snapshot = await getDocsFromServer(q);
      const users = snapshot.docs.map((docSnap) => {
        const data = docSnap.data();
        SENSITIVE_FIELDS.forEach((f) => delete data[f]);
        return { id: docSnap.id, ...data };
      });

      setAllUsers((prev) => {
        const merged = [...prev];
        users.forEach((u) => {
          const idx = merged.findIndex((ex) => ex.id === u.id);
          if (idx === -1) merged.push(u);
          else merged[idx] = u;
        });
        return merged;
      });
      return users;
    } catch (e) {
      console.error("fetchUsersByDivision error:", e);
      return [];
    }
  }, []);

  const searchUsers = useCallback(async (searchTerm) => {
    if (!searchTerm || searchTerm.length < 2) return [];
    try {
      const term = searchTerm.toLowerCase();
      // Since we can't do true case-insensitive search easily in Firestore without extra fields,
      // we'll try to find users where username starts with the term or capitalized term.
      const capitalizedTerm = searchTerm.charAt(0).toUpperCase() + searchTerm.slice(1);

      const q1 = query(
        collection(db, "users"),
        where("username", ">=", searchTerm),
        where("username", "<=", searchTerm + "\uf8ff"),
        limit(20)
      );

      const q2 = query(
        collection(db, "users"),
        where("username", ">=", capitalizedTerm),
        where("username", "<=", capitalizedTerm + "\uf8ff"),
        limit(20)
      );

      const [snap1, snap2] = await Promise.all([
        getDocsFromServer(q1),
        getDocsFromServer(q2)
      ]);

      const usersMap = new Map();
      [...snap1.docs, ...snap2.docs].forEach(docSnap => {
        const data = docSnap.data();
        SENSITIVE_FIELDS.forEach(f => delete data[f]);
        usersMap.set(docSnap.id, { id: docSnap.id, ...data });
      });

      const users = Array.from(usersMap.values());

      // Merge into allUsers state to keep profile data available
      setAllUsers((prev) => {
        const merged = [...prev];
        users.forEach((u) => {
          const idx = merged.findIndex((ex) => ex.id === u.id);
          if (idx === -1) merged.push(u);
        });
        return merged;
      });
      return users;
    } catch (e) {
      console.error("searchUsers error:", e);
      return [];
    }
  }, []);

  const sendGameInvite = useCallback(async (toUserId, gameConfig) => {
    if (!user) return;
    const inviteId = `invite_${Date.now()}`;
    const invite = {
      id: inviteId,
      fromUserId: user.id,
      fromUsername: user.username,
      toUserId,
      status: "pending",
      config: gameConfig,
      createdAt: new Date().toISOString(),
    };
    await setDoc(doc(db, "gameInvites", inviteId), invite);

    await notifyUser(
      toUserId,
      "New Game Request",
      `${user.username} has invited you to a live match!`,
      "game_invite",
      { inviteId },
    );
    return inviteId;
  }, [user, notifyUser]);

  const acceptGameInvite = useCallback(async (invite) => {
    const gameId = `game_${Date.now()}`;
    const gameState = {
      id: gameId,
      players: [invite.fromUserId, invite.toUserId],
      playerNames: {
        [invite.fromUserId]: invite.fromUsername,
        [invite.toUserId]: user.username,
      },
      scores: {
        [invite.fromUserId]: invite.config.startScore || 501,
        [invite.toUserId]: invite.config.startScore || 501,
      },
      turn: invite.fromUserId,
      currentDarts: [],
      lastDarts: [],
      history: [],
      status: "active",
      config: invite.config,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    await setDoc(doc(db, "liveGames", gameId), gameState);
    await updateDoc(doc(db, "gameInvites", invite.id), {
      status: "accepted",
      gameId,
    });

    await notifyUser(
      invite.fromUserId,
      "Match Accepted",
      `${user.username} accepted your invite!`,
      "game_accepted",
      { gameId },
    );
    return gameId;
  }, [user, notifyUser]);

  const updateLiveGame = useCallback(async (gameId, updates) => {
    try {
      const gameRef = doc(db, "liveGames", gameId);
      await updateDoc(gameRef, {
        ...updates,
        updatedAt: new Date().toISOString(),
      });
    } catch (e) {
      console.error("Error updating live game:", e);
    }
  }, []);

  const forceFetchResults = useCallback(async () => {
    try {
      showToast?.("Performing deep sync with server...", "info");

      // 1. Fetch Results - Get approved results for current season
      const currentSeason = adminData?.currentSeason || "Elite Arrows Season 6";

      let resultsSnap;
      try {
        const q = query(collection(db, "results"), where("season", "==", currentSeason), where("status", "==", "approved"));
        resultsSnap = await getDocsFromServer(q);
      } catch (queryErr) {
        console.warn("Season-specific query failed, falling back to broad fetch:", queryErr);
        const fallbackQ = query(collection(db, "results"), where("status", "==", "approved"));
        try {
          resultsSnap = await getDocsFromServer(fallbackQ);
        } catch (e2) {
          resultsSnap = await getDocs(fallbackQ);
        }
      }

      const freshResults = resultsSnap.docs.map((docSnap) => {
        const data = docSnap.data();
        return { ...data, id: data.id || docSnap.id, firestoreId: docSnap.id };
      });

      // 2. Fetch Users
      let usersSnap;
      try {
        usersSnap = await getDocsFromServer(query(collection(db, "users"), limit(1000)));
      } catch (eUsers) {
        usersSnap = await getDocs(query(collection(db, "users"), limit(1000)));
      }

      const freshUsers = usersSnap.docs.map((docSnap) => {
        const data = docSnap.data();
        SENSITIVE_FIELDS.forEach((f) => delete data[f]);
        return { id: docSnap.id, ...data };
      });

      // 3. Update state and REPLACE local cache
      setAllUsers(freshUsers);
      saveUsersCache(freshUsers);

      // Replace resultRowsRef with fresh data only
      resultRowsRef.current = freshResults;

      publishResults({ announce: true });
      saveResultsCache(freshResults);

      const current = freshUsers.find((u) => u.id === user?.id);
      if (current) {
        setUser(current);
        localStorage.setItem("eliteArrowsCurrentUser", JSON.stringify(current));
      }

      triggerDataRefresh("all");
      return true;
    } catch (e) {
      console.error("forceFetchResults failed:", e);
      showToast?.("Sync failed: " + (e.message || "Network Error"), "error");
      return false;
    }
  }, [publishResults, user, triggerDataRefresh, showToast, adminData?.currentSeason]);

  // On app load, refresh the current season's results in the background.
  // This now respects the TTL cache (and the realtime results listener keeps
  // things live), so it no longer forces a full season re-read on every load —
  // which was the single biggest driver of Firestore read usage.
  useEffect(() => {
    if (!user?.id) return;
    const season = adminData?.currentSeason || "Elite Arrows Season 6";
    fetchResultsBySeason(season).catch(() => {});
  }, [user?.id, adminData?.currentSeason, fetchResultsBySeason]);

  const getFixtures = useCallback(() => {
    if (Array.isArray(fixtures) && fixtures.length > 0) return fixtures;
    try {
      const local = JSON.parse(
        localStorage.getItem("eliteArrowsFixtures") || "[]",
      );
      return Array.isArray(local) && local.length > 0 ? local : EMPTY_ARRAY;
    } catch (e) {
      return EMPTY_ARRAY;
    }
  }, [fixtures]);

  useEffect(() => {
    if (!user?.id) {
      setShowSeasonOneWelcome(false);
      return;
    }

    const updateSeasonOneWelcome = () => {
      const isSubscriberOrAdmin =
        user.isSubscribed || user.isAdmin || user.isTournamentAdmin;
      const seasonHasStarted = Date.now() >= SEASON_ONE_WELCOME_START;
      const localAcknowledged =
        localStorage.getItem(`eliteArrowsSeasonOneWelcome_${user.id}`) ===
        "acknowledged";
      setShowSeasonOneWelcome(
        Boolean(
          isSubscriberOrAdmin &&
          seasonHasStarted &&
          !user.seasonOneWelcomeAcknowledged &&
          !localAcknowledged,
        ),
      );
    };

    updateSeasonOneWelcome();

    const delayUntilSeasonStarts = SEASON_ONE_WELCOME_START - Date.now();
    if (delayUntilSeasonStarts <= 0) return;

    const timer = setTimeout(
      updateSeasonOneWelcome,
      Math.min(delayUntilSeasonStarts, 2147483647),
    );
    return () => clearTimeout(timer);
  }, [
    user?.id,
    user?.isSubscribed,
    user?.isAdmin,
    user?.isTournamentAdmin,
    user?.seasonOneWelcomeAcknowledged,
  ]);

  const acknowledgeSeasonOneWelcome = async () => {
    if (!user?.id) return;
    const acknowledgedAt = new Date().toISOString();
    localStorage.setItem(
      `eliteArrowsSeasonOneWelcome_${user.id}`,
      "acknowledged",
    );
    setShowSeasonOneWelcome(false);
    await updateUser(
      {
        seasonOneWelcomeAcknowledged: true,
        seasonOneWelcomeAcknowledgedAt: acknowledgedAt,
        refundPolicyAcknowledged: true,
        refundPolicyAcknowledgedAt: acknowledgedAt,
      },
      false,
    );
    window.location.reload();
  };

  const completeOnboarding = useCallback(async () => {
    if (!user?.id) return;
    const completedAt = new Date().toISOString();
    const updates = {
      onboardingComplete: true,
      onboardingCompletedAt: completedAt,
    };
    try {
      const userRef = doc(db, "users", user.id);
      await setDoc(userRef, updates, { merge: true });
      const updatedUser = { ...user, ...updates };
      setUser(updatedUser);
      try {
        localStorage.setItem(
          "eliteArrowsCurrentUser",
          JSON.stringify(updatedUser),
        );
        localStorage.setItem("eliteArrowsWelcomeComplete", "1");
      } catch (e) {}
      setAllUsers((prev) => {
        const currentUsers = Array.isArray(prev) ? prev : [];
        const updatedList = currentUsers.map((u) =>
          u.id === user.id ? { ...u, ...updates } : u,
        );
        saveUsersCache(updatedList);
        return updatedList;
      });
    } catch (error) {
      console.error("Error completing onboarding:", error);
      throw error;
    }
  }, [user]);

  const updateFixtures = useCallback((updatedFixtures) => {
    setFixtures(updatedFixtures);
    try {
      localStorage.setItem(
        "eliteArrowsFixtures",
        JSON.stringify(updatedFixtures),
      );
    } catch (e) {}
    triggerDataRefresh("fixtures");
  }, [triggerDataRefresh]);

  const advanceCupBracket = useCallback(async (result) => {
    if (!result.cupId || !result.matchId) {
      console.warn(
        "advanceCupBracket: result missing cupId or matchId",
        result.id,
      );
      return;
    }
    if (String(result.status).toLowerCase() !== "approved") {
      console.warn(
        "advanceCupBracket: result not approved yet",
        result.id,
        result.status,
      );
      return;
    }

    const cupId = String(result.cupId);
    const matchId = String(result.matchId);

    try {
      await runTransaction(db, async (transaction) => {
        const cupRef = doc(db, "cups", cupId);
        const cupSnap = await transaction.get(cupRef);
        if (!cupSnap.exists()) return;

        const cupData = cupSnap.data();
        if (!cupData.matches) return;

        const updatedMatches = [...cupData.matches];
        const matchIdx = updatedMatches.findIndex(
          (m) => String(m.id) === matchId,
        );
        if (matchIdx === -1) return;

        const match = updatedMatches[matchIdx];

        // 1. Validation: Ensure both players are present before advancing.
        // This prevents "ghost" wins where a player advances without an opponent.
        if (!match.player1 || !match.player2) {
           console.warn(`advanceCupBracket: Aborted advancement for match ${matchId}. Missing opponent: p1=${match.player1}, p2=${match.player2}`);
           return;
        }

        // Correct score mapping based on who is player1 in the bracket
        const s1 = String(result.player1Id) === String(match.player1) ? result.score1 : result.score2;
        const s2 = String(result.player1Id) === String(match.player1) ? result.score2 : result.score1;

        const winnerId =
          result.forfeitWinner || (s1 > s2 ? match.player1 : (s2 > s1 ? match.player2 : null));

        if (!winnerId) {
          console.warn(
            "advanceCupBracket: could not determine winner",
            result.id,
            result.score1,
            result.score2,
            result.player1Id,
            result.player2Id,
          );
          return;
        }

        // Check if anything changed to avoid unnecessary writes
        const matchUpdated =
          match.winner !== winnerId ||
          match.score1 !== s1 ||
          match.score2 !== s2 ||
          match.resultId !== result.id;

        if (matchUpdated) {
          updatedMatches[matchIdx] = {
            ...match,
            winner: winnerId,
            score1: s1,
            score2: s2,
            resultId: result.id,
          };
        }

        let needsCupUpdate = matchUpdated;

        if (match.nextMatchId) {
          const nextMatchIdx = updatedMatches.findIndex(
            (m) => String(m.id) === String(match.nextMatchId),
          );
          if (nextMatchIdx !== -1) {
            const siblings = updatedMatches
              .filter(
                (m) =>
                  Number(m.round) === Number(match.round) &&
                  String(m.nextMatchId) === String(match.nextMatchId),
              )
              .sort(
                (a, b) => {
                  const diff = (Number(a.matchNum) || 0) - (Number(b.matchNum) || 0);
                  if (diff !== 0) return diff;
                  return String(a.id).localeCompare(String(b.id));
                }
              );

            const siblingPos = siblings.findIndex(
              (m) => String(m.id) === matchId,
            );
            if (siblingPos !== -1) {
              const targetPlayer = siblingPos === 0 ? "player1" : "player2";
              if (updatedMatches[nextMatchIdx][targetPlayer] !== winnerId) {
                updatedMatches[nextMatchIdx] = {
                  ...updatedMatches[nextMatchIdx],
                  [targetPlayer]: winnerId,
                };
                needsCupUpdate = true;
              }

              // Create fixture inside transaction if next match is now ready
              const nextMatch = updatedMatches[nextMatchIdx];
              if (nextMatch.player1 && nextMatch.player2 && !nextMatch.winner) {
                const fixtureId = `cup_${cupId}_match_${nextMatch.id}`;
                const existingFixtures = getFixtures();
                const existsLocally = existingFixtures.some(
                  (f) => String(f.id) === fixtureId,
                );

                if (!existsLocally) {
                  const fixtureRef = doc(db, "fixtures", fixtureId);
                  const fixtureSnap = await transaction.get(fixtureRef);

                  if (!fixtureSnap.exists()) {
                    const format = cupData.roundFormats?.[nextMatch.round] || {
                      startScore: 501,
                      bestOf: 3,
                    };
                    transaction.set(fixtureRef, {
                      id: fixtureId,
                      cupId: isNaN(parseInt(cupId)) ? cupId : parseInt(cupId),
                      cupName: cupData.name,
                      startScore: format.startScore,
                      bestOf: format.bestOf,
                      firstTo: Math.ceil(format.bestOf / 2),
                      player1: nextMatch.player1,
                      player1Id: nextMatch.player1,
                      player2: nextMatch.player2,
                      player2Id: nextMatch.player2,
                      matchId: nextMatch.id,
                      round: nextMatch.round,
                      status: "accepted",
                      proposalStatus: "accepted",
                      createdAt: new Date().toISOString(),
                    });
                  }
                }
              }
            }
          }
        }

        const allComplete = updatedMatches.every((m) => {
          if (!m.player1 || !m.player2) return true;
          return m.winner !== null;
        });

        let currentRound = (cupData.currentRound !== undefined) ? cupData.currentRound : 1;

        // Don't auto-advance past round 0 (groups) - this must be done manually via handleAdvanceGroups
        if (currentRound === 0) {
          transaction.update(cupRef, {
            matches: updatedMatches,
            status: allComplete ? "completed" : "active",
          });
          triggerCupsRefresh();
          return;
        }

        const roundMatches = updatedMatches.filter(
          (m) => Number(m.round) === Number(currentRound),
        );
        const roundComplete = roundMatches.every((m) => m.winner);
        if (roundComplete) {
          const maxRound = Math.max(...updatedMatches.map((m) => m.round));
          if (currentRound < maxRound) {
            currentRound++;
            needsCupUpdate = true;
          }
        }

        if (cupData.status === "active" && allComplete) needsCupUpdate = true;

        if (needsCupUpdate) {
          transaction.update(cupRef, {
            matches: updatedMatches,
            status: allComplete ? "completed" : "active",
            currentRound,
          });
          // Trigger local state refresh
          triggerCupsRefresh();
        }
      });
    } catch (err) {
      if (err.code === "resource-exhausted") {
        console.error("Firestore Quota Exceeded. Reached free tier limit.");
      } else {
        console.error("Error advancing cup bracket", err);
      }
      throw err;
    }
  }, [getFixtures, triggerCupsRefresh]);

  const getCups = useCallback(() => {
    if (Array.isArray(cups) && cups.length > 0) return cups;
    try {
      const local = JSON.parse(localStorage.getItem("eliteArrowsCups") || "[]");
      return Array.isArray(local) && local.length > 0 ? local : EMPTY_ARRAY;
    } catch (e) {
      return EMPTY_ARRAY;
    }
  }, [cups]);

  const getSupportRequests = useCallback(() => {
    if (supportRequests.length > 0) return supportRequests;
    const local = JSON.parse(
      localStorage.getItem("eliteArrowsSupportRequests") || "[]",
    );
    return local;
  }, [supportRequests]);

  const getSeasons = useCallback(() => {
    const allSeasons =
      seasons.length > 0
        ? seasons
        : JSON.parse(localStorage.getItem("eliteArrowsSeasons") || "[]");

    // Admins see all seasons (including upcoming ones)
    if (user?.isAdmin || user?.isTournamentAdmin) return allSeasons;

    // Regular users only see seasons that have already started OR upcoming ones that are marked active/upcoming
    const now = new Date();
    return allSeasons.filter((s) => {
      if (s.isArchived) return true; // Keep archived seasons visible in history
      if (!s.startDate) return true; // Legacy seasons without start date

      const isUpcoming =
        s.status === "upcoming" || (s.startDate && new Date(s.startDate) > now);
      const isStarted = new Date(s.startDate) <= now;

      return isStarted || isUpcoming;
    });
  }, [seasons, user?.isAdmin, user?.isTournamentAdmin]);

  const getNews = useCallback(() => {
    if (news.length > 0) return news;
    const local = JSON.parse(localStorage.getItem("eliteArrowsNews") || "[]");
    return local;
  }, [news]);

  const postNews = useCallback(async (title, message, pinned = false) => {
    if (!user) return;
    const newPost = {
      id: `news_${Date.now()}`,
      title,
      message,
      authorId: user.id,
      authorName: user.username,
      createdAt: new Date().toISOString(),
      pinned,
    };
    try {
      await setDoc(doc(db, "news", newPost.id), newPost, { merge: true });
    } catch (e) {
      // console.log('Error posting news to Firebase:', e)
    }
    const local = JSON.parse(localStorage.getItem("eliteArrowsNews") || "[]");
    local.unshift(newPost);
    localStorage.setItem("eliteArrowsNews", JSON.stringify(local));
    setNews(local);
  }, [user]);

  const deleteNews = useCallback(async (newsId) => {
    try {
      await deleteDoc(doc(db, "news", newsId));
    } catch (e) {
      // console.log('Error deleting news from Firebase:', e)
    }
    const local = JSON.parse(localStorage.getItem("eliteArrowsNews") || "[]");
    const updated = local.filter((n) => n.id !== newsId);
    localStorage.setItem("eliteArrowsNews", JSON.stringify(updated));
    setNews(updated);
  }, []);

  const togglePinNews = useCallback(async (newsId, currentPinned) => {
    try {
      await setDoc(
        doc(db, "news", newsId),
        { pinned: !currentPinned },
        { merge: true },
      );
    } catch (e) {
      // console.log('Error pinning news:', e)
    }
    const local = JSON.parse(localStorage.getItem("eliteArrowsNews") || "[]");
    const updated = local.map((n) =>
      n.id === newsId ? { ...n, pinned: !currentPinned } : n,
    );
    localStorage.setItem("eliteArrowsNews", JSON.stringify(updated));
    setNews(updated);
  }, []);

  const updateAdminData = useCallback(async (newData) => {
    try {
      await setDoc(doc(db, "adminData", "main"), newData, { merge: true });
      setAdminData((prev) => {
        const next = { ...prev, ...newData };
        try {
          if (Object.prototype.hasOwnProperty.call(newData, "resultStatusOverrides")) {
            resultStatusOverridesRef.current = newData.resultStatusOverrides || {};
            localStorage.setItem("eliteArrowsResultStatusOverrides", JSON.stringify(newData.resultStatusOverrides || {}));
          }
          if (Object.prototype.hasOwnProperty.call(newData, "subscriptionPot")) {
            localStorage.setItem("eliteArrowsSubscriptionPot", String(newData.subscriptionPot || 0));
          }
          if (Object.prototype.hasOwnProperty.call(newData, "subscriptionPot10")) {
            localStorage.setItem("eliteArrowsSubscriptionPot10", String(newData.subscriptionPot10 || 0));
          }
          if (Object.prototype.hasOwnProperty.call(newData, "moneyHistory")) {
            localStorage.setItem("eliteArrowsMoneyHistory", JSON.stringify(newData.moneyHistory || []));
          }
        } catch (e) {
          if (e.name === "QuotaExceededError" || e.code === 22) {
            localStorage.removeItem("eliteArrowsResultStatusOverrides");
            localStorage.removeItem("eliteArrowsMoneyHistory");
          }
        }
        try {
          localStorage.setItem("eliteArrowsAdminData", JSON.stringify(next));
        } catch (e) {}
        return next;
      });
    } catch (e) {
      console.error("Error updating admin data:", e);
    }
  }, []);

  const addToMoneyHistory = useCallback(async (type, amount, description) => {
    try {
      const docRef = doc(db, "adminData", "main");
      const docSnap = await getDoc(docRef);
      const currentData = docSnap.exists() ? docSnap.data() : {};
      const currentHistory = currentData.moneyHistory || [];
      const newEntry = {
        id: Date.now(),
        type,
        amount,
        description,
        date: new Date().toISOString(),
      };
      await setDoc(
        docRef,
        { moneyHistory: [...currentHistory, newEntry] },
        { merge: true },
      );
    } catch (e) {
      console.error("Error adding to money history:", e);
    }
  }, []);

  useEffect(() => {
    const setupNotifications = async () => {
      if (!user?.id) return;

      try {
        const { getMessagingInstance, onMessage } = await import("../firebaseMessaging");
        const messaging = await getMessagingInstance();
        if (!messaging) return;

        // 1. If permission already granted, ensure token is registered
        if (Notification.permission === "granted") {
          const storedToken = localStorage.getItem("eliteArrowsFcmToken");
          // If no token stored or we want to ensure it's fresh in DB
          if (!storedToken) {
            await registerFCMToken();
          }
        }

        // 2. Setup foreground listener
        onMessage(messaging, (payload) => {
          console.log("Foreground message received:", payload);
          const { title, body, data } = payload;

          if (Notification.permission === "granted") {
            const notification = new Notification(title || "Elite Arrows", {
              body: body || "New notification",
              icon: "/elite arrows.jpg",
              badge: "/elite arrows.jpg",
              data: data,
            });

            notification.onclick = () => {
              window.focus();
              notification.close();
              if (data?.url) {
                window.location.href = data.url;
              }
            };
          }
        });
      } catch (error) {
        console.log("FCM setup error:", error);
      }
    };

    setupNotifications();
  }, [user?.id, registerFCMToken]);

  useEffect(() => {
    if (typeof window !== "undefined" && "Notification" in window) {
      setNotificationPermission(Notification.permission);
    }

    const storedToken = localStorage.getItem("eliteArrowsFcmToken");
    if (storedToken) {
      setFcmToken(storedToken);
    }

    const storedUnread = localStorage.getItem("eliteArrowsUnreadCount");
    if (storedUnread) {
      setUnreadCount(parseInt(storedUnread) || 0);
    }
  }, []);

  const dismissGameInvite = useCallback(() => setPendingGameInvite(null), []);

  const handleAcceptGameInvite = useCallback(async () => {
    if (!pendingGameInvite) return;
    const gameId = await acceptGameInvite(pendingGameInvite);
    setPendingGameInvite(null);
    if (gameId && typeof window !== "undefined") {
      window.location.href = `/live-match?gameId=${gameId}`;
    }
  }, [pendingGameInvite, acceptGameInvite]);

  const contextValue = useMemo(() => ({
    user,
    loading,
    allUsers,
    notifications,
    results,
    fixtures,
    cups,
    supportRequests,
    seasons,
    dataRefreshTrigger,
    adminData,
    notificationPermission,
    fcmToken,
    unreadCount,
    news,
    newsLoaded,
    usersLoaded,
    resultsLoaded,
    fixturesLoaded,
    seasonsLoaded,
    cupsLoaded,
    adminDataLoaded,
    triggerDataRefresh,
    triggerCupsRefresh,
    requestNotificationPermission,
    registerFCMToken,
    showLocalNotification,
    updateBadgeCount,
    sendNotification,
    notifyAllSubscribers,
    notifyAdmins,
    notifyUser,
    signUp,
    signIn,
    signOut: handleSignOut,
    loginAsGuest,
    updateUser,
    updateOtherUser,
    addUserManually,
    addFriend,
    acceptFriendRequest,
    declineFriendRequest,
    cancelFriendRequest,
    removeFriend,
    subscribe,
    requestAdminRole,
    getAllUsers,
    getFriends,
    getResults,
    fetchResultsBySeason,
    fetchUsersByDivision,
    fetchMoreResults,
    fetchFixturesBySeason,
    searchUsers,
    forceFetchResults,
    updateResults,
    removeResult,
    getFixtures,
    updateFixtures,
    getCups,
    getSupportRequests,
    getAuditLogs,
    advanceCupBracket,
    getSeasons,
    sendGameInvite,
    acceptGameInvite,
    updateLiveGame,
    getNews,
    postNews,
    deleteNews,
    togglePinNews,
    updateAdminData,
    addToMoneyHistory,
    completeOnboarding,
    isAuthenticated: !!user,
  }), [
    user,
    loading,
    allUsers,
    notifications,
    results,
    fixtures,
    cups,
    supportRequests,
    seasons,
    dataRefreshTrigger,
    adminData,
    notificationPermission,
    fcmToken,
    unreadCount,
    news,
    newsLoaded,
    usersLoaded,
    resultsLoaded,
    fixturesLoaded,
    seasonsLoaded,
    cupsLoaded,
    adminDataLoaded,
    triggerDataRefresh,
    triggerCupsRefresh,
    requestNotificationPermission,
    registerFCMToken,
    showLocalNotification,
    updateBadgeCount,
    sendNotification,
    notifyAllSubscribers,
    notifyAdmins,
    notifyUser,
    signUp,
    signIn,
    handleSignOut,
    loginAsGuest,
    updateUser,
    updateOtherUser,
    addUserManually,
    addFriend,
    acceptFriendRequest,
    declineFriendRequest,
    cancelFriendRequest,
    removeFriend,
    subscribe,
    requestAdminRole,
    getAllUsers,
    getFriends,
    getResults,
    fetchResultsBySeason,
    fetchUsersByDivision,
    fetchMoreResults,
    fetchFixturesBySeason,
    searchUsers,
    forceFetchResults,
    updateResults,
    removeResult,
    getFixtures,
    updateFixtures,
    getCups,
    getSupportRequests,
    advanceCupBracket,
    getSeasons,
    sendGameInvite,
    acceptGameInvite,
    updateLiveGame,
    getNews,
    postNews,
    deleteNews,
    togglePinNews,
    updateAdminData,
    addToMoneyHistory,
    completeOnboarding
  ]);

  useEffect(() => {
    if (!user?.id) return;
    scheduleLeagueDigestWrite({ allUsers, results, fixtures, adminData, seasons });
  }, [user?.id, allUsers, results, fixtures, adminData, seasons]);

  return (
    <AuthContext.Provider value={contextValue}>
      {showSeasonOneWelcome && user && (
        <SeasonOneWelcomeModal
          isOpen={showSeasonOneWelcome}
          userName={user.username}
          onAcknowledge={acknowledgeSeasonOneWelcome}
        />
      )}
      {pendingGameInvite && (
        <div
          className="modal-overlay"
          onClick={dismissGameInvite}
          style={{ zIndex: 20000 }}
        >
          <div
            className="modal-content"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: "360px", textAlign: "center" }}
          >
            <div style={{ fontSize: "2rem", marginBottom: "12px" }}>🎯</div>
            <h3 style={{ color: "var(--accent-cyan)", marginBottom: "12px" }}>
              Game Challenge!
            </h3>
            <p style={{ color: "var(--text-secondary)", marginBottom: "24px" }}>
              <strong>{pendingGameInvite.fromUsername}</strong> has challenged
              you to a <strong>{pendingGameInvite.config?.startScore}</strong>{" "}
              match!
            </p>
            <div style={{ display: "flex", gap: "12px", justifyContent: "center" }}>
              <button className="btn btn-primary" onClick={handleAcceptGameInvite}>
                Accept
              </button>
              <button className="btn btn-secondary" onClick={dismissGameInvite}>
                Decline
              </button>
            </div>
          </div>
        </div>
      )}
      {children}
    </AuthContext.Provider>
  );
}
