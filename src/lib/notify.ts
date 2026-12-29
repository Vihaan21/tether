/** One-line failure notices. Success is visible in the plan itself, so only errors get a toast. */
type Listener = (message: string) => void;
const listeners = new Set<Listener>();

export function onNotice(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Runs a write that the UI doesn't wait for, and tells the user if it failed. */
export function attempt(work: Promise<unknown>, failure: string): void {
  work.catch(() => listeners.forEach((l) => l(failure)));
}
