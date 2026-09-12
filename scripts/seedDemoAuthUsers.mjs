/**
 * Provisions the four seeded demo members (Alex/Sam/Jordan/Taylor) as real
 * Firebase Auth Emulator users with fixed uids ("demo-alex", etc.) matching
 * `trip.members` in the seeded NYC Weekend trip (see
 * functions/src/seed/seedNycWeekend.ts and src/data/mockTripData.ts).
 *
 * This must run against the Auth *emulator* only — it uses
 * admin.auth().createUser({ uid, ... }), and the Auth Emulator is the only
 * place a caller-supplied uid is honored (a real Firebase project always
 * assigns its own random uid). Firestore's security rules require
 * request.auth.uid to be one of trip.members, so the login screen's demo
 * member picker needs these exact-uid accounts to exist before a demo
 * member can sign in and read/write the trip.
 *
 * Idempotent: safe to re-run (skips users that already exist).
 *
 * Usage (see SEED.md):
 *   firebase emulators:start --only firestore,auth &
 *   npm run seed:auth
 */
import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

process.env.FIREBASE_AUTH_EMULATOR_HOST ??= "127.0.0.1:9099";

const DEMO_PASSWORD = "tether-demo-local-pass";

const DEMO_MEMBERS = [
  { uid: "demo-alex", name: "Alex" },
  { uid: "demo-sam", name: "Sam" },
  { uid: "demo-jordan", name: "Jordan" },
  { uid: "demo-taylor", name: "Taylor" },
];

function demoEmail(uid) {
  return `${uid}@demo.tether.local`;
}

async function main() {
  initializeApp({ projectId: "tether-demo" });
  const auth = getAuth();

  for (const member of DEMO_MEMBERS) {
    try {
      await auth.createUser({
        uid: member.uid,
        email: demoEmail(member.uid),
        password: DEMO_PASSWORD,
        displayName: member.name,
        emailVerified: true,
      });
      console.log(`[seed-auth] created ${member.uid}`);
    } catch (err) {
      if (err && err.code === "auth/uid-already-exists") {
        console.log(`[seed-auth] ${member.uid} already exists — skipping`);
        continue;
      }
      throw err;
    }
  }

  console.log("[seed-auth] Done.");
}

main().catch((err) => {
  console.error("[seed-auth] Failed:", err);
  process.exit(1);
});
