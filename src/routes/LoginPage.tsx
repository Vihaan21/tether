import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { Button } from "../components/ui/Button";
import { Logo } from "../components/ui/Logo";
import { useAuth } from "../lib/auth";
import { isFirebaseConfigured } from "../lib/firebase";

type Mode = "signin" | "signup" | "reset";
const COPY: Record<Mode, { title: string; action: string }> = {
  signin: { title: "Sign in", action: "Sign in" },
  signup: { title: "Create your account", action: "Create account" },
  reset: { title: "Reset your password", action: "Send reset link" },
};

export default function LoginPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = params.get("next");
  // Only ever follow links back into this app.
  const destination = next && /^\/trip\/[\w-]+$/.test(next) ? next : "/";
  const { user, loading, signInWithGoogle, signInWithEmail, signUpWithEmail, resetPassword } = useAuth();
  const [mode, setMode] = useState<Mode>("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!loading && user && !busy) return <Navigate to={destination} replace />;

  async function run(work: () => Promise<void>) {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await work();
    } catch (err) {
      setError(explain(err));
    } finally {
      setBusy(false);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    void run(async () => {
      if (mode === "reset") {
        await resetPassword(email);
        setNotice("If that email has an account, a reset link is on its way.");
        return;
      }
      if (mode === "signup") await signUpWithEmail({ name, email, password });
      else await signInWithEmail(email, password);
      navigate(destination, { replace: true });
    });
  }

  function switchTo(to: Mode) {
    setMode(to);
    setError(null);
    setNotice(null);
  }

  const link = "font-semibold text-primary hover:text-primary-hover";

  return (
    <main className="mx-auto flex min-h-full max-w-sm flex-col px-5 py-6">
      <Link to="/" className="w-fit rounded-md">
        <Logo />
      </Link>
      <div className="my-auto py-12">
        <h1 className="text-3xl font-extrabold tracking-tight">{COPY[mode].title}</h1>
        {!isFirebaseConfigured() ? (
          <p className="mt-3 text-base text-text-secondary">
            Accounts aren't switched on for this deployment.{" "}
            <Link to="/trip/demo" className={link}>
              Open the demo trip
            </Link>{" "}
            instead. It needs no account.
          </p>
        ) : (
          <>
            <form className="mt-6 flex flex-col gap-4" onSubmit={submit}>
              {mode === "signup" && (
                <label className="text-sm text-text-secondary">
                  Your name
                  <input className="field mt-1" required maxLength={60} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
                </label>
              )}
              <label className="text-sm text-text-secondary">
                Email
                <input className="field mt-1" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
              </label>
              {mode !== "reset" && (
                <label className="text-sm text-text-secondary">
                  Password
                  <input
                    className="field mt-1"
                    type="password"
                    required
                    minLength={6}
                    autoComplete={mode === "signup" ? "new-password" : "current-password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </label>
              )}
              {error && (
                <p role="alert" className="text-sm text-danger">
                  {error}
                </p>
              )}
              {notice && (
                <p role="status" className="text-sm text-text-primary">
                  {notice}
                </p>
              )}
              <Button type="submit" disabled={busy}>
                {COPY[mode].action}
              </Button>
            </form>
            {mode !== "reset" && (
              <Button
                variant="secondary"
                className="mt-3 w-full"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await signInWithGoogle();
                    navigate(destination, { replace: true });
                  })
                }
              >
                Continue with Google
              </Button>
            )}
            <div className="mt-6 flex flex-col items-start gap-2 text-[15px] text-text-secondary">
              {mode === "signin" ? (
                <>
                  <p>
                    New here?{" "}
                    <button type="button" className={link} onClick={() => switchTo("signup")}>
                      Create an account
                    </button>
                  </p>
                  <button type="button" className={link} onClick={() => switchTo("reset")}>
                    Forgot your password?
                  </button>
                </>
              ) : (
                <button type="button" className={link} onClick={() => switchTo("signin")}>
                  Sign in with an existing account
                </button>
              )}
            </div>
          </>
        )}
      </div>
      <p className="text-sm text-text-muted">
        Tether reads messages in a trip room only while the group has listening switched on. Anyone in the room can turn it off.
      </p>
    </main>
  );
}

function explain(err: unknown): string {
  const code = err && typeof err === "object" && "code" in err ? String((err as { code: unknown }).code) : "";
  switch (code) {
    case "auth/email-already-in-use":
      return "That email already has an account. Sign in instead.";
    case "auth/invalid-email":
      return "That email address doesn't look right.";
    case "auth/weak-password":
      return "Use at least 6 characters for your password.";
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "That email and password don't match an account.";
    case "auth/too-many-requests":
      return "Too many attempts. Wait a minute and try again.";
    case "auth/popup-closed-by-user":
    case "auth/cancelled-popup-request":
      return "The Google window closed before you finished.";
    case "auth/popup-blocked":
      return "Your browser blocked the Google window. Allow pop-ups and try again.";
    case "auth/network-request-failed":
      return "Can't reach the sign-in service. Check your connection and try again.";
    default:
      return "Sign-in didn't work. Try again.";
  }
}
