/* One-off admin script: remove duplicate/second-round unplayed group-stage
 * matches (and their unplayed fixtures) in active Jedi/Padawan cups so each
 * player only plays everyone in their group once (1x).
 *
 * New cups already generate a single round-robin (1x). This cleans up active
 * cups that were created when Jedi/Padawan generated 2x group matches.
 *
 * Run with:
 *   node scripts/fix-jedi-padawan-groups.js your.admin.email@example.com
 *
 * You will be prompted for your admin account password (used to sign in to
 * Firebase so the update is performed with your admin permissions).
 */

import { initializeApp } from "firebase/app";
import { getAuth, signInWithEmailAndPassword } from "firebase/auth";
import {
  getFirestore,
  collection,
  getDocs,
  query,
  where,
  writeBatch,
  doc,
} from "firebase/firestore";
import readline from "node:readline";

const firebaseConfig = {
  apiKey: "AIzaSyBRAM_91550mH8OUGiVlaL1ewWjrCWhgkY",
  authDomain: "elitearrowsapp.firebaseapp.com",
  projectId: "elitearrowsapp",
  storageBucket: "elitearrowsapp.firebasestorage.app",
  messagingSenderId: "848326452210",
  appId: "1:848326452210:web:3626c7f4214167d51ec16b",
  measurementId: "G-6BPQKR71P5",
};

const readPassword = (promptText) => {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  return new Promise((resolve) => {
    rl.question(promptText, (answer) => {
      rl.close();
      resolve(answer);
    });
  });
};

const isJediOrPadawan = (name) =>
  String(name || "").toLowerCase().includes("jedi") ||
  String(name || "").toLowerCase().includes("padawan");

const getPairKey = (group, p1, p2) =>
  `${String(group || "")}|${[String(p1), String(p2)].sort().join("|")}`;

const isMatchPlayed = (m, fixturesByMatchId) => {
  if (!m) return false;
  if (m.winner) return true;
  if (
    m.score1 !== null &&
    m.score1 !== undefined &&
    m.score1 !== "" &&
    m.score2 !== null &&
    m.score2 !== undefined &&
    m.score2 !== ""
  ) {
    return true;
  }
  const f = fixturesByMatchId.get(String(m.id));
  if (
    f &&
    ["approved", "result_submitted", "completed"].includes(
      String(f.data.status || "").toLowerCase(),
    )
  ) {
    return true;
  }
  return false;
};

async function main() {
  const email = process.argv[2];
  if (!email) {
    console.error("Usage: node scripts/fix-jedi-padawan-groups.js <admin-email>");
    process.exit(1);
  }

  const password = await readPassword("Admin password: ");
  const app = initializeApp(firebaseConfig, "group-fix");
  const auth = getAuth(app);
  try {
    await signInWithEmailAndPassword(auth, email, password);
  } catch (e) {
    console.error("Sign-in failed:", e.message);
    process.exit(1);
  }

  const db = getFirestore(app);
  const cupsSnap = await getDocs(collection(db, "cups"));
  const cups = cupsSnap.docs.map((d) => ({ ref: d.ref, ...d.data() }));

  const targets = cups.filter(
    (c) => isJediOrPadawan(c.name) && c.status !== "completed",
  );
  console.log(`Found ${targets.length} active Jedi/Padawan cup(s):`);
  targets.forEach((c) => console.log(`  - ${c.name}`));

  let totalRemoved = 0;

  for (const cup of targets) {
    const matches = Array.isArray(cup.matches) ? cup.matches : [];

    let cupFixtures = [];
    try {
      const cupIdCandidates = [String(cup.id)];
      if (!isNaN(parseInt(cup.id))) cupIdCandidates.push(parseInt(cup.id));
      const fixturesSnap = await getDocs(
        query(collection(db, "fixtures"), where("cupId", "in", cupIdCandidates)),
      );
      cupFixtures = fixturesSnap.docs.map((d) => ({
        id: d.id,
        ref: d.ref,
        data: d.data(),
      }));
    } catch (e) {
      console.warn("Could not load fixtures for cup:", e.message);
    }

    const fixturesByMatchId = new Map();
    cupFixtures.forEach((f) => {
      if (f.data.matchId !== undefined && f.data.matchId !== null) {
        fixturesByMatchId.set(String(f.data.matchId), f);
      }
    });

    const pairBuckets = new Map();
    matches.forEach((m, idx) => {
      if (!m || m.stage !== "groups" || !m.player1 || !m.player2) return;
      const key = getPairKey(m.group, m.player1, m.player2);
      if (!pairBuckets.has(key)) pairBuckets.set(key, []);
      pairBuckets.get(key).push({
        match: m,
        idx,
        played: isMatchPlayed(m, fixturesByMatchId),
      });
    });

    const keptIndices = new Set();
    pairBuckets.forEach((entries) => {
      const playedEntries = entries.filter((e) => e.played);
      if (playedEntries.length > 0) {
        playedEntries.forEach((e) => keptIndices.add(e.idx));
      } else {
        const sorted = [...entries].sort(
          (a, b) => (Number(a.match.iteration) || 1) - (Number(b.match.iteration) || 1),
        );
        keptIndices.add(sorted[0].idx);
      }
    });

    const removedMatches = [];
    const newMatches = matches.filter((m, idx) => {
      if (!m || m.stage !== "groups" || !m.player1 || !m.player2) return true;
      if (keptIndices.has(idx)) return true;
      removedMatches.push(m);
      return false;
    });

    const removedIds = new Set(removedMatches.map((m) => String(m.id)));
    const fixturesToDelete = cupFixtures.filter(
      (f) =>
        removedIds.has(String(f.data.matchId)) &&
        !["approved", "result_submitted", "completed"].includes(
          String(f.data.status || "").toLowerCase(),
        ),
    );

    if (removedMatches.length > 0 || fixturesToDelete.length > 0) {
      const batch = writeBatch(db);
      if (removedMatches.length > 0) {
        batch.update(cup.ref, { matches: newMatches });
      }
      fixturesToDelete.forEach((f) => batch.delete(f.ref));
      await batch.commit();
      totalRemoved += removedMatches.length;
      console.log(
        `\nUpdated "${cup.name}" - removed ${removedMatches.length} duplicate group match(es) and ${fixturesToDelete.length} unplayed fixture(s):`,
      );
      removedMatches.forEach((m) =>
        console.log(`   - ${m.group}: ${m.player1} vs ${m.player2} (${m.id})`),
      );
    } else {
      console.log(
        `\n"${cup.name}" already has 1 match per group pairing. No changes.`,
      );
    }
  }

  console.log(`\nDone. Removed ${totalRemoved} duplicate group match(es).`);
  await auth.signOut();
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
