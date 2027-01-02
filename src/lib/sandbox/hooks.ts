import { useSyncExternalStore } from "react";
import { getSandboxUid, getState, subscribe, type SandboxState } from "./store";

const noop = () => () => undefined;

/** Live view of the demo trip, or null when the current trip is a real one. */
export function useSandboxState(enabled: boolean): SandboxState | null {
  return useSyncExternalStore(enabled ? subscribe : noop, () => (enabled ? getState() : null));
}

export function useSandboxUid(): string {
  return useSyncExternalStore(subscribe, getSandboxUid);
}
