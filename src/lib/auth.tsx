/**
 * Auth context — Firebase Google Sign-In with a demo-user fallback.
 *
 * Section 6: "A controlled demo-user fallback if live auth setup is
 * unavailable." Firestore security rules require `request.auth.uid` to be
 * in `trip.members` (fixed seed ids like "demo-alex"), so the demo login
 * path must produce a *real* signed-in Firebase Auth user with that exact
 * uid — not a client-only fake identity — for reads/writes to actually
 * pass the rules and sync live to other members.
 *
 * The four demo-member Auth Emulator accounts (uid "demo-alex", etc.,
 * matching trip.members exactly) are provisioned by `npm run seed:auth`
 * (scripts/seedDemoAuthUsers.mjs) using the Admin SDK, which is the only
 * client capable of assigning a caller-chosen uid — the public signUp REST
 * endpoint always assigns a random uid, even against the emulator. This
 * module only ever *signs in* to those pre-provisioned accounts.
 *
 * Auth persistence is set to browserSessionPersistence in
 * src/lib/firebase.ts so each browser tab keeps its own independent signed
 * -in session — this is what lets two windows join the same trip as two
 * different seeded members (Section 4's two-window demo flow).
 */
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import {
  onAuthStateChanged,
  signInWithPopup,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  type AuthError,
} from "firebase/auth";
import { auth, googleAuthProvider } from "./firebase";
import { DEMO_MEMBER_NAMES } from "../data/mockTripData";

export type AppUser = {
  uid: string;
  name: string;
  isDemo: boolean;
};

type AuthContextValue = {
  user: AppUser | null;
  loading: boolean;
  signInWithGoogle: () => Promise<void>;
  continueAsDemoUser: (uid: string) => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

// Local-emulator-only credential — never valid against a real project.
const DEMO_AUTH_PASSWORD = "tether-demo-local-pass";

function demoEmail(uid: string): string {
  return `${uid}@demo.tether.local`;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(
      auth,
      (firebaseUser) => {
        if (firebaseUser) {
          const demoName = DEMO_MEMBER_NAMES[firebaseUser.uid];
          setUser({
            uid: firebaseUser.uid,
            name: demoName ?? firebaseUser.displayName ?? firebaseUser.email ?? "Traveler",
            isDemo: Boolean(demoName),
          });
        } else {
          setUser(null);
        }
        setLoading(false);
      },
      () => setLoading(false),
    );
    return () => unsubscribe();
  }, []);

  async function signInWithGoogle(): Promise<void> {
    await signInWithPopup(auth, googleAuthProvider);
  }

  async function continueAsDemoUser(uid: string): Promise<void> {
    try {
      await signInWithEmailAndPassword(auth, demoEmail(uid), DEMO_AUTH_PASSWORD);
    } catch (err) {
      const code = (err as AuthError)?.code;
      if (code === "auth/user-not-found" || code === "auth/invalid-credential") {
        throw new Error(
          `Demo member "${uid}" isn't provisioned yet. Run \`npm run seed:auth\` (with the emulator running) and try again.`,
        );
      }
      throw new Error(
        "Could not reach the Firebase Auth emulator. Run `firebase emulators:start` (see SEED.md) and try again.",
      );
    }
  }

  async function signOut(): Promise<void> {
    await firebaseSignOut(auth);
  }

  return (
    <AuthContext.Provider value={{ user, loading, signInWithGoogle, continueAsDemoUser, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within an AuthProvider");
  return ctx;
}
