/**
 * Auth context — email/password accounts, Google Sign-In, and the seeded
 * demo-member shortcut. Firestore rules require `request.auth.uid` in
 * `trip.members`; new accounts join a trip via the `joinTrip` callable
 * (or create their own). Demo members still sign in to fixed-uid emulator
 * accounts provisioned by `npm run seed:auth`.
 *
 * Persistence is browserSessionPersistence so each tab can be a different
 * person (Section 4 two-window demo).
 */
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import {
  onAuthStateChanged,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  updateProfile,
  signOut as firebaseSignOut,
  type AuthError,
  type User,
} from "firebase/auth";
import { setDoc } from "firebase/firestore";
import { auth, googleAuthProvider } from "./firebase";
import { userDoc } from "./firestore";
import { DEMO_MEMBER_NAMES } from "../data/mockTripData";

export type AppUser = {
  uid: string;
  name: string;
  email: string | null;
  isDemo: boolean;
};

type AuthContextValue = {
  user: AppUser | null;
  loading: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (input: { name: string; email: string; password: string }) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  continueAsDemoUser: (uid: string) => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

const DEMO_AUTH_PASSWORD = "tether-demo-local-pass";

function demoEmail(uid: string): string {
  return `${uid}@demo.tether.local`;
}

function toAppUser(firebaseUser: User): AppUser {
  const demoName = DEMO_MEMBER_NAMES[firebaseUser.uid];
  return {
    uid: firebaseUser.uid,
    name:
      demoName ??
      firebaseUser.displayName ??
      firebaseUser.email?.split("@")[0] ??
      "Traveler",
    email: firebaseUser.email,
    isDemo: Boolean(demoName),
  };
}

async function upsertUserProfile(firebaseUser: User, nameOverride?: string): Promise<void> {
  const name =
    nameOverride ??
    DEMO_MEMBER_NAMES[firebaseUser.uid] ??
    firebaseUser.displayName ??
    firebaseUser.email?.split("@")[0] ??
    "Traveler";
  await setDoc(
    userDoc(firebaseUser.uid),
    { uid: firebaseUser.uid, name, email: firebaseUser.email ?? null },
    { merge: true },
  );
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(
      auth,
      (firebaseUser) => {
        if (firebaseUser) {
          setUser(toAppUser(firebaseUser));
          void upsertUserProfile(firebaseUser);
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
    const cred = await signInWithPopup(auth, googleAuthProvider);
    await upsertUserProfile(cred.user);
  }

  async function signInWithEmail(email: string, password: string): Promise<void> {
    await signInWithEmailAndPassword(auth, email.trim(), password);
  }

  async function signUpWithEmail(input: { name: string; email: string; password: string }): Promise<void> {
    const cred = await createUserWithEmailAndPassword(auth, input.email.trim(), input.password);
    const name = input.name.trim() || "Traveler";
    await updateProfile(cred.user, { displayName: name });
    await upsertUserProfile(cred.user, name);
    setUser({
      uid: cred.user.uid,
      name,
      email: cred.user.email,
      isDemo: false,
    });
  }

  async function resetPassword(email: string): Promise<void> {
    await sendPasswordResetEmail(auth, email.trim());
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
    <AuthContext.Provider
      value={{
        user,
        loading,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        resetPassword,
        continueAsDemoUser,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within an AuthProvider");
  return ctx;
}
