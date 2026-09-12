import { Component, type ErrorInfo, type ReactNode } from "react";

/**
 * SPEC.md Section 7: "Error boundaries or equivalent user-safe failure
 * states." Catches unexpected render-time exceptions anywhere in the trip
 * room so a single bad state (e.g. a malformed Firestore document) shows a
 * calm, recoverable message instead of a blank white screen mid-demo.
 *
 * This is a last-resort safety net, not a substitute for the
 * loading/error states each hook/component already handles.
 */
type Props = { children: ReactNode };
type State = { hasError: boolean };

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // eslint-disable-next-line no-console
    console.error("Tether: unexpected UI error", error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-screen w-full items-center justify-center bg-bg p-6">
          <div className="max-w-sm rounded-card border border-border bg-surface p-6 text-center">
            <p className="text-sm font-semibold text-text-primary">Tether hit a snag</p>
            <p className="mt-2 text-sm text-text-secondary">
              Something unexpected happened while rendering the trip room. Your data is safe in
              Firestore — refreshing usually fixes this.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 rounded-full bg-primary px-4 py-1.5 text-sm font-medium text-on-primary hover:bg-primary-hover"
            >
              Refresh
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
