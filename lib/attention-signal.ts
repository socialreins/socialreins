// No imports on purpose: lib/auth.ts reads this on every call, and lib/attention.ts reads auth.
// The header's count is read every minute, and at once when something that moves it changes: a task made, changed or deleted,
// a comment or message marked done or answered. Whoever changes it says so with this; the shell's one reader hears it
// (components/attention.tsx). A page without the shell, or a server render, has nobody listening and nothing happens.
const REFRESH_EVENT = "attention:refresh";
export const refreshAttention = () => {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(REFRESH_EVENT));
};
export const onRefreshAttention = (fn: () => void) => {
  window.addEventListener(REFRESH_EVENT, fn);
  return () => window.removeEventListener(REFRESH_EVENT, fn);
};
// The calls that change what is waiting: tasks, and inbox items (state, assignee, hiding, deleting, bulk), but not the queueing of a
// reply, which changes nothing until it has been sent (lib/inbox.ts says so when it has).
export const movesAttention = (path: string, method: string) =>
  method !== "GET" && /^\/v1\/(tasks|inbox-items)(\/|\?|$)/.test(path) && !/\/reply-jobs(\?|$)/.test(path);
