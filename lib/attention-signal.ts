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

// A change the person just made that the header can show at once, before brain has the new state (a reply to a comment counts
// as answered on screen while it is still being sent). The shell applies it to the number it holds; the next real read, which
// the change asks for as well, replaces it.
export type AttentionNudge = { comments?: number; messages?: number };
const NUDGE_EVENT = "attention:nudge";
export const nudgeAttention = (by: AttentionNudge) => {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent<AttentionNudge>(NUDGE_EVENT, { detail: by }));
};
export const onNudgeAttention = (fn: (by: AttentionNudge) => void) => {
  const listener = (e: Event) => fn((e as CustomEvent<AttentionNudge>).detail);
  window.addEventListener(NUDGE_EVENT, listener);
  return () => window.removeEventListener(NUDGE_EVENT, listener);
};
