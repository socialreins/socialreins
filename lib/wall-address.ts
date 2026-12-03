// Whether an address is a team's wall (/wall/<team>) or a link in bio page (/l/<handle>), asked from proxy.ts before the page renders.
// A page under Cache Components cannot set a 404 once its shell has been sent, so the answer has to
// come first. Server only.

type Entry = { exists: boolean; until: number; to?: string };
const cache = new Map<string, Entry>();
const pending = new Map<string, Promise<Entry>>();
const MAX_ENTRIES = 500;
// A wall that is there stays for a minute; one that is not is asked again soon, in case the team
// just made it public. brain slow or down: say yes, so the page renders and its reader says it
// could not load instead of a false 404.
const YES_MS = 60_000;
const NO_MS = 15_000;
const FAIL_MS = 5_000;
const ASK_MS = 2_000;

// What an address can be: the same shape for a team's address and a bio handle. Anything else is no page, and brain is
// not asked, so a probe with random text costs no request.
export const addressOk = (name: string) => /^[a-z0-9-]{3,32}$/.test(name);

function remember(key: string, entry: Entry) {
  cache.delete(key);
  if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value!);
  cache.set(key, entry);
}

// The web server's own key (WEB_SERVER_KEY, the same as brain's): brain leaves a read that carries it out of its per-IP
// page limit, since every visitor's read comes from this one address. Sent to the bio route only, never to a browser.
export const serverKey = () => process.env.WEB_SERVER_KEY?.trim() || undefined;

async function ask(name: string, key: string, brain: string, get: typeof fetch, now: number, route: string): Promise<Entry> {
  try {
    const web = route === "bio" ? serverKey() : undefined;
    const res = await get(`${brain}/v1/public/${route}/${encodeURIComponent(name)}`, {
      signal: AbortSignal.timeout(ASK_MS),
      cache: "no-store",
      ...(web && { headers: { "x-web-key": web } }),
    });
    if (res.status !== 200 && res.status !== 404) throw new Error(`brain answered ${res.status}`);
    const exists = res.status === 200;
    // A handle renamed lately says where it went; the page redirects there.
    const moved = !exists && route === "bio" ? ((await res.json().catch(() => null)) as { moved_to?: unknown } | null)?.moved_to : undefined;
    const entry: Entry = { exists, until: now + (exists ? YES_MS : NO_MS), ...(typeof moved === "string" && addressOk(moved) && { to: moved }) };
    remember(key, entry);
    return entry;
  } catch {
    const entry: Entry = { exists: true, until: now + FAIL_MS };
    remember(key, entry);
    return entry;
  }
}

async function lookup(address: string, brain: string, get: typeof fetch, now: number, route: string): Promise<Entry> {
  const name = address.trim().toLowerCase();
  // Not a possible address: no wall, and nothing to ask.
  if (!addressOk(name)) return { exists: false, until: now };
  const key = `${route}:${name}`;
  const seen = cache.get(key);
  if (seen && seen.until > now) return seen;
  // One question at a time per address, however many requests wait on it.
  const asking = pending.get(key) ?? ask(name, key, brain, get, now, route).finally(() => pending.delete(key));
  pending.set(key, asking);
  return asking;
}

// Whether brain has a wall at `team` (an address as read from /wall/<team>); `route` is the public
// route to ask, "bio" for a link in bio handle.
export async function wallExists(team: string, brain: string, get: typeof fetch = fetch, now = Date.now(), route = "testimonials"): Promise<boolean> {
  return (await lookup(team, brain, get, now, route)).exists;
}

// Whether a link in bio page is at `/l/<handle>`, and where a handle that was renamed lately went.
export const bioPage = (handle: string, brain: string, get: typeof fetch = fetch, now = Date.now()) => lookup(handle, brain, get, now, "bio");
export const bioExists = async (handle: string, brain: string, get: typeof fetch = fetch, now = Date.now()) => (await bioPage(handle, brain, get, now)).exists;

export const forgetWalls = () => {
  cache.clear();
  pending.clear();
};
