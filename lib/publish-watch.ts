const SOON_MS = 2000;
const SOON_FOR_MS = 60_000;
const LATER_MS = 10_000;
const FOR_MS = 15 * 60_000;

// Calls `check` until the returned stop is called: every 2 s for the first minute, then every 10 s until 15 minutes
// have passed. Only while the tab is visible (back on it, at once), and never a second check while one is out.
// `onSlow` runs when the first minute is over and `onEnd` when it gives up; a later return to the tab still checks once.
export function watchPublish(check: () => Promise<void>, onSlow: () => void, onEnd: () => void): () => void {
  const started = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let busy = false;
  let stopped = false;
  const next = () => {
    if (stopped) return;
    const past = Date.now() - started;
    if (past >= FOR_MS) return onEnd();
    if (past >= SOON_FOR_MS) onSlow();
    if (!document.hidden) timer = setTimeout(run, past < SOON_FOR_MS ? SOON_MS : LATER_MS);
  };
  const run = () => {
    clearTimeout(timer);
    if (busy || stopped || document.hidden) return;
    busy = true;
    // A check that failed is only one missed look.
    void check()
      .catch(() => {})
      .finally(() => {
        busy = false;
        next();
      });
  };
  document.addEventListener("visibilitychange", run);
  next();
  return () => {
    stopped = true;
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", run);
  };
}
