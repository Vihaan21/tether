/** Short notices at the bottom of the screen: something failed, or something changed and can be undone. */
export type Notice = {
  message: string;
  tone: "info" | "error";
  action?: { label: string; run: () => void };
};
type Listener = (notice: Notice) => void;
const listeners = new Set<Listener>();

export function onNotice(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const send = (notice: Notice) => listeners.forEach((l) => l(notice));

/** Runs a write that the UI doesn't wait for, and tells the user if it failed. */
export function attempt(work: Promise<unknown>, failure: string): void {
  work.catch(() => send({ message: failure, tone: "error" }));
}

/** Like attempt, and offers a way back once the change has been made. */
export function attemptWithUndo(work: Promise<unknown>, done: string, undo: () => Promise<unknown>, failure: string): void {
  announce(done, { label: "Undo", run: () => attempt(undo(), "Couldn't undo that. Try again.") });
  attempt(work, failure);
}

export function announce(message: string, action?: Notice["action"]): void {
  send({ message, tone: "info", action });
}
