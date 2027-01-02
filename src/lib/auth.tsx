/**
 * Auth context: email/password accounts and Google sign-in. Firestore rules
 * require `request.auth.uid` in `trip.members`; people join a trip through
 * the `joinTrip` callable or by creating their own.
 *
 * Persistence is per tab so two tabs can be two different people.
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
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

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
    { uid: firebaseUser.uid, name },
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
          upsertUserProfile(firebaseUser).catch(() => undefined);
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
