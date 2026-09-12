import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { Sparkles, ShieldCheck } from "lucide-react";
import { useAuth } from "../lib/auth";
import { isFirebaseEmulator } from "../lib/firebase";
import { Button } from "../components/ui/Button";
import { Avatar } from "../components/ui/Avatar";
import { DemoModeBadge } from "../components/layout/DemoModeBadge";
import { isDemoMode } from "../lib/demoMode";
import { DEMO_MEMBERS, DEMO_MEMBER_NAMES, DEMO_TRIP_ID } from "../data/mockTripData";

const inputClass =
  "w-full rounded-lg border border-border bg-surface-elevated px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:border-primary focus:outline-none";

type Mode = "signup" | "signin";

export default function LoginPage() {
  const navigate = useNavigate();
  const {
    user,
    loading,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    resetPassword,
    continueAsDemoUser,
  } = useAuth();
  const [mode, setMode] = useState<Mode>("signup");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showMemberPicker, setShowMemberPicker] = useState(false);
  const [memberError, setMemberError] = useState<string | null>(null);
  const [joiningUid, setJoiningUid] = useState<string | null>(null);
  const [showResetForm, setShowResetForm] = useState(false);
  const [resetEmail, setResetEmail] = useState("");
  const [resetStatus, setResetStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [resetError, setResetError] = useState<string | null>(null);

  if (!loading && user) {
    return <Navigate to="/" replace />;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setBusy(true);
    try {
      if (mode === "signup") {
        if (!name.trim()) throw new Error("Add your name so friends can see who you are.");
        if (password.length < 6) throw new Error("Password needs at least 6 characters.");
        await signUpWithEmail({ name, email, password });
      } else {
        await signInWithEmail(email, password);
      }
      navigate("/");
    } catch (err) {
      setFormError(friendlyAuthError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleGoogleSignIn() {
    setFormError(null);
    setBusy(true);
    try {
      await signInWithGoogle();
      navigate("/");
    } catch {
      setFormError(
        isFirebaseEmulator()
          ? "Google popup was closed or blocked. Create an email account instead — that works fully on this local demo."
          : "Google sign-in isn't configured for this project. Create an account with email instead.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    setResetError(null);
    setResetStatus("sending");
    try {
      await resetPassword(resetEmail);
      setResetStatus("sent");
    } catch (err) {
      setResetStatus("error");
      setResetError(friendlyAuthError(err));
    }
  }

  async function handlePickMember(uid: string) {
    setMemberError(null);
    setJoiningUid(uid);
    try {
      await continueAsDemoUser(uid);
      navigate(`/trip/${DEMO_TRIP_ID}`);
    } catch (err) {
      setMemberError(
        err instanceof Error
          ? err.message
          : "Could not join as that member. Is the Firebase emulator running?",
      );
    } finally {
      setJoiningUid(null);
    }
  }

  return (
    <div className="flex h-full items-center justify-center px-4">
      <div className="w-full max-w-md rounded-card border border-border bg-surface p-8">
        <div className="flex items-center gap-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary-soft text-primary">
            <Sparkles size={18} />
          </div>
          <span className="text-lg font-semibold text-text-primary">Tether</span>
        </div>

        <p className="mt-4 text-sm text-text-secondary">
          Turn messy group-trip chat into one realistic, personalized, group-approved itinerary —
          without overwhelming your friends with endless options.
        </p>

        {isDemoMode() && (
          <div className="mt-4">
            <DemoModeBadge />
          </div>
        )}

        {showResetForm ? (
          <div className="mt-6">
            <p className="mb-3 text-sm text-text-secondary">
              Enter your account email and we'll send a link to reset your password.
            </p>
            {resetStatus === "sent" ? (
              <p className="text-sm text-text-primary">
                If an account exists for <span className="font-medium">{resetEmail}</span>, a reset
                link is on its way — check your inbox.
              </p>
            ) : (
              <form className="flex flex-col gap-2" onSubmit={(e) => void handleResetPassword(e)}>
                <input
                  className={inputClass}
                  type="email"
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  placeholder="Email"
                  autoComplete="email"
                  required
                  aria-label="Email"
                />
                <Button type="submit" disabled={resetStatus === "sending"}>
                  {resetStatus === "sending" ? "Sending…" : "Send reset link"}
                </Button>
                {resetError && <p className="text-xs text-danger">{resetError}</p>}
              </form>
            )}
            <button
              type="button"
              onClick={() => {
                setShowResetForm(false);
                setResetStatus("idle");
                setResetError(null);
              }}
              className="mt-3 text-xs text-text-muted hover:text-text-secondary"
            >
              Back to sign in
            </button>
          </div>
        ) : !showMemberPicker ? (
          <div className="mt-6">
            <div className="mb-3 flex gap-2 text-sm">
              <button
                type="button"
                className={mode === "signup" ? "font-medium text-primary" : "text-text-muted"}
                onClick={() => setMode("signup")}
              >
                Create account
              </button>
              <span className="text-text-muted">·</span>
              <button
                type="button"
                className={mode === "signin" ? "font-medium text-primary" : "text-text-muted"}
                onClick={() => setMode("signin")}
              >
                Sign in
              </button>
            </div>

            <form className="flex flex-col gap-2" onSubmit={(e) => void handleSubmit(e)}>
              {mode === "signup" && (
                <input
                  className={inputClass}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name"
                  autoComplete="name"
                  aria-label="Your name"
                />
              )}
              <input
                className={inputClass}
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email"
                autoComplete="email"
                required
                aria-label="Email"
              />
              <input
                className={inputClass}
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
                required
                aria-label="Password"
              />
              <Button type="submit" disabled={busy}>
                {busy ? "Working…" : mode === "signup" ? "Create account" : "Sign in"}
              </Button>
              {mode === "signin" && (
                <button
                  type="button"
                  onClick={() => {
                    setResetEmail(email);
                    setShowResetForm(true);
                  }}
                  className="self-start text-xs text-text-muted hover:text-text-secondary"
                >
                  Forgot password?
                </button>
              )}
            </form>

            <Button
              className="mt-2 w-full"
              variant="secondary"
              disabled={busy}
              onClick={() => void handleGoogleSignIn()}
            >
              Continue with Google
            </Button>
            {isFirebaseEmulator() && (
              <p className="mt-2 text-xs text-text-muted">
                Local Google sign-in opens the Auth emulator form, not a real Google page. Prefer
                creating two email accounts in two tabs — that's the real multiplayer path.
              </p>
            )}
            {formError && <p className="mt-2 text-xs text-danger">{formError}</p>}

            <button
              type="button"
              onClick={() => setShowMemberPicker(true)}
              className="mt-4 text-xs text-text-muted hover:text-text-secondary"
            >
              Judges: use a seeded demo identity
            </button>
          </div>
        ) : (
          <div className="mt-6">
            <p className="mb-2 text-xs uppercase tracking-wide text-text-muted">
              Join the NYC Weekend trip as
            </p>
            <div className="flex flex-col gap-2">
              {Object.values(DEMO_MEMBERS).map((uid) => (
                <button
                  key={uid}
                  onClick={() => void handlePickMember(uid)}
                  disabled={joiningUid !== null}
                  className="flex items-center gap-2.5 rounded-lg border border-border bg-surface-elevated px-3 py-2 text-left text-sm text-text-primary hover:border-primary/50 disabled:opacity-50"
                >
                  <Avatar name={DEMO_MEMBER_NAMES[uid]} size={26} />
                  {DEMO_MEMBER_NAMES[uid]}
                  {joiningUid === uid && <span className="ml-auto text-xs text-text-muted">Joining…</span>}
                </button>
              ))}
            </div>
            {memberError && <p className="mt-2 text-xs text-danger">{memberError}</p>}
            <button
              onClick={() => setShowMemberPicker(false)}
              className="mt-3 text-xs text-text-muted hover:text-text-secondary"
            >
              Back
            </button>
          </div>
        )}

        <div className="mt-6 flex items-start gap-2 border-t border-border pt-4 text-xs text-text-muted">
          <ShieldCheck size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
          <p>
            When planning analysis is enabled, Tether reads messages in this trip room to identify
            travel preferences and generate recommendations. You can review, edit, or delete what
            Tether extracts. Tether does not use this room for unrelated tracking.
          </p>
        </div>
      </div>
    </div>
  );
}

function friendlyAuthError(err: unknown): string {
  const code = typeof err === "object" && err && "code" in err ? String((err as { code: string }).code) : "";
  if (code === "auth/email-already-in-use") return "That email already has an account. Sign in instead.";
  if (code === "auth/invalid-email") return "That email doesn't look valid.";
  if (code === "auth/weak-password") return "Password needs at least 6 characters.";
  if (code === "auth/invalid-credential" || code === "auth/wrong-password" || code === "auth/user-not-found") {
    return "Email or password is incorrect.";
  }
  if (err instanceof Error && err.message) return err.message;
  return "Could not sign in. Try again.";
}
