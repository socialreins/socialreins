// Whether an address is a team's wall (/wall/<team>) or a link in bio page (/l/<handle>), asked from proxy.ts before the page renders.
// A page under Cache Components cannot set a 404 once its shell has been sent, so the answer has to
// come first. Server only.

type Entry = { exists: boolean; until: number };
const cache = new Map<string, Entry>();
const pending = new Map<string, Promise<boolean>>();
const MAX_ENTRIES = 500;
// A wall that is there stays for a minute; one that is not is asked again soon, in case the team
// just made it public. brain slow or down: say yes, so the page renders and its reader says it
// could not load instead of a false 404.
const YES_MS = 60_000;
const NO_MS = 15_000;
const FAIL_MS = 5_000;
const ASK_MS = 2_000;

function remember(key: string, exists: boolean, until: number) {
  cache.delete(key);
  if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value!);
  cache.set(key, { exists, until });
}

async function ask(key: string, brain: string, get: typeof fetch, now: number, route: string): Promise<boolean> {
  try {
    const res = await get(`${brain}/v1/public/${route}/${encodeURIComponent(key)}`, {
      signal: AbortSignal.timeout(ASK_MS),
      cache: "no-store",
    });
    if (res.status !== 200 && res.status !== 404) throw new Error(`brain answered ${res.status}`);
    const exists = res.status === 200;
    remember(`${route}:${key}`, exists, now + (exists ? YES_MS : NO_MS));
    return exists;
  } catch {
    remember(`${route}:${key}`, true, now + FAIL_MS);
    return true;
  }
}

// Whether brain has a wall at `team` (an address as read from /wall/<team>); `route` is the public
// route to ask, "bio" for a link in bio handle.
export async function wallExists(team: string, brain: string, get: typeof fetch = fetch, now = Date.now(), route = "testimonials"): Promise<boolean> {
  const name = team.trim().toLowerCase();
  // Not a possible address: no wall, and nothing to ask.
  if (!/^[a-z0-9-]{3,32}$/.test(name)) return false;
  const key = `${route}:${name}`;
  const seen = cache.get(key);
  if (seen && seen.until > now) return seen.exists;
  // One question at a time per address, however many requests wait on it.
  const asking = pending.get(key) ?? ask(name, brain, get, now, route).finally(() => pending.delete(key));
  pending.set(key, asking);
  return asking;
}

// Whether a link in bio page is at `/l/<handle>`.
export const bioExists = (handle: string, brain: string, get: typeof fetch = fetch, now = Date.now()) => wallExists(handle, brain, get, now, "bio");

export const forgetWalls = () => {
  cache.clear();
  pending.clear();
};
