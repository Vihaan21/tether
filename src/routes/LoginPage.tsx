import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Sparkles, ShieldCheck } from "lucide-react";
import { useAuth } from "../lib/auth";
import { Button } from "../components/ui/Button";
import { Avatar } from "../components/ui/Avatar";
import { DemoModeBadge } from "../components/layout/DemoModeBadge";
import { isDemoMode } from "../lib/demoMode";
import { DEMO_MEMBERS, DEMO_MEMBER_NAMES, DEMO_TRIP_ID } from "../data/mockTripData";

// Section 10.1: brand, positioning, Google Sign-In, demo mode, privacy statement.
export default function LoginPage() {
  const navigate = useNavigate();
  const { signInWithGoogle, continueAsDemoUser } = useAuth();
  const [showMemberPicker, setShowMemberPicker] = useState(false);
  const [googleError, setGoogleError] = useState<string | null>(null);
  const [memberError, setMemberError] = useState<string | null>(null);
  const [joiningUid, setJoiningUid] = useState<string | null>(null);

  async function handleGoogleSignIn() {
    setGoogleError(null);
    try {
      await signInWithGoogle();
      navigate(`/trip/${DEMO_TRIP_ID}`);
    } catch {
      setGoogleError("Google sign-in isn't configured for this environment — try demo mode instead.");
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

        {!showMemberPicker ? (
          <div className="mt-6 flex flex-col gap-2">
            <Button onClick={() => void handleGoogleSignIn()}>Continue with Google</Button>
            {googleError && <p className="text-xs text-danger">{googleError}</p>}
            <Button variant="secondary" onClick={() => setShowMemberPicker(true)}>
              Try the demo trip
            </Button>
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
