/**
 * Firebase client SDK initialization.
 *
 * Reads only VITE_-prefixed env vars (safe for the browser bundle — see
 * docs/SPEC.md Section 30). Never import server-only secrets here.
 *
 * IMPORTANT (per SPEC.md Section 18 clarified): "demo mode" mocks the
 * external AI/Places/Routing/Sunset *providers* so the demo never depends
 * on a live third-party API succeeding. It does NOT mean skipping real
 * Firestore. Firestore itself — via a real Firebase project, or the
 * Firebase Local Emulator Suite for local dev — is required, real
 * infrastructure, and is what makes multi-window live sync (Section 4)
 * actually work. When VITE_USE_FIREBASE_EMULATOR=true, this file points
 * the Auth + Firestore clients at the local emulators
 * (`firebase emulators:start`) instead of a live project; every read/write
 * still goes through the same onSnapshot listeners and Firestore rules as
 * production.
 */
import { initializeApp, getApps, type FirebaseApp } from "firebase/app";
import {
  getAuth,
  connectAuthEmulator,
  GoogleAuthProvider,
  setPersistence,
  browserSessionPersistence,
  type Auth,
} from "firebase/auth";
import { getFirestore, connectFirestoreEmulator, type Firestore } from "firebase/firestore";
import { getFunctions, connectFunctionsEmulator, type Functions } from "firebase/functions";

const useEmulators = import.meta.env.VITE_USE_FIREBASE_EMULATOR === "true";

/** True when the client is pointed at the local Auth/Firestore emulators. */
export function isFirebaseEmulator(): boolean {
  return useEmulators;
}

/**
 * False on a plain static deploy with no Firebase project behind it. The
 * demo trip still works there; sign-in and shared trips are hidden rather
 * than shown broken.
 */
export function isFirebaseConfigured(): boolean {
  return useEmulators || Boolean(import.meta.env.VITE_FIREBASE_API_KEY);
}

// Firebase emulators only need a stable projectId to namespace data under —
// it does not need to correspond to a real, deployed project. Default to
// the project alias in .firebaserc ("tether-demo") so the client reads the
// same namespace the seed script writes into.
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "demo-api-key",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "tether-demo.firebaseapp.com",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "tether-demo",
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID || "demo-app-id",
};

export const firebaseApp: FirebaseApp = getApps().length
  ? getApps()[0]!
  : initializeApp(firebaseConfig);

export const auth: Auth = getAuth(firebaseApp);
export const googleAuthProvider = new GoogleAuthProvider();
export const db: Firestore = getFirestore(firebaseApp);
export const functions: Functions = getFunctions(firebaseApp);

// Per-tab (not per-browser) auth persistence. Firebase's default
// (browserLocalPersistence) shares one signed-in session across every tab
// of the same origin via localStorage — which would make two demo browser
// windows collapse into the *same* signed-in member and defeat the
// "open the same trip as two different people" multiplayer demo flow.
// browserSessionPersistence scopes the session to sessionStorage instead,
// so each tab/window can independently sign in as a different seeded
// member (Section 4's required two-window demo flow).
void setPersistence(auth, browserSessionPersistence);

// Guard against Vite HMR re-running this module and calling
// connectFirestoreEmulator/connectAuthEmulator more than once (both throw
// if called twice against an already-configured instance).
const globalScope = globalThis as unknown as { __tetherEmulatorsConnected?: boolean };

if (useEmulators && !globalScope.__tetherEmulatorsConnected) {
  const firestoreHost = import.meta.env.VITE_FIRESTORE_EMULATOR_HOST || "127.0.0.1";
  const firestorePort = Number(import.meta.env.VITE_FIRESTORE_EMULATOR_PORT || 8080);
  const authEmulatorUrl =
    import.meta.env.VITE_AUTH_EMULATOR_URL || "http://127.0.0.1:9099";

  try {
    connectFirestoreEmulator(db, firestoreHost, firestorePort);
  } catch {
    // Already connected (e.g. a previous HMR pass) — safe to ignore.
  }
  try {
    connectAuthEmulator(auth, authEmulatorUrl, { disableWarnings: true });
  } catch {
    // Already connected — safe to ignore.
  }
  try {
    connectFunctionsEmulator(functions, "127.0.0.1", 5001);
  } catch {
    // Already connected — safe to ignore.
  }
  globalScope.__tetherEmulatorsConnected = true;
}
