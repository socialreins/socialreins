// Team addresses: every page about a team lives at /t/<team>/<page>, where <team> is the team's own
// address (its slug) when it has one, else its permanent 6-character code from brain. Both lead to the
// team. This file is the one place that builds and reads them.

// First path segments of the pages that belong to a team. Profile, security, /admin and the
// sign-in pages are about the person, so they stay outside /t/.
// The moved ones (MOVED below) stay listed, so their old addresses still count as team pages.
export const TEAM_PAGES = ["home", "posts", "calendar", "queue", "lists", "library", "feeds", "analytics", "inbox", "comments", "tasks", "testimonials", "bio", "review", "contacts", "broadcasts", "newsletters", "automations", "connections", "sets", "team", "settings", "ai", "api-tokens", "billing"];

// Pages that folded into another when the sidebar got lean: old first segment to its new place.
// The rest of the address (/feeds/3) and the query follow, so old links and mails still land.
export const MOVED: Record<string, string> = {
  queue: "/calendar/slots",
  feeds: "/library/feeds",
  // Settings held the API tokens and the webhook until Team got tabs (components/team-tabs.tsx).
  settings: "/team/tokens",
  "api-tokens": "/team/tokens",
};

// "/queue/x" gives "/calendar/slots/x"; a page that did not move gives null.
export function movedPage(page: string): string | null {
  const m = /^\/([^/]+)(\/.*)?$/.exec(page);
  return m && Object.hasOwn(MOVED, m[1]) ? MOVED[m[1]] + (m[2] ?? "") : null;
}

// Stands for "my current team" where the code is not known (old addresses, links in emails,
// after sign-in). The app shell swaps it for the real code.
export const MY_TEAM = "_";

type Addressed = { code: string; slug?: string | null };
// The team's part of every address built: the slug when it has one, else the code.
export const teamSegment = (team: Addressed) => team.slug ?? team.code;
// Whether a team segment read from an address names this team: its slug or its code.
export const isTeamSegment = (team: Addressed, part: string) => part === team.code || (!!team.slug && part === team.slug);

const segment = (path: string) => path.split(/[/?#]/)[1] ?? "";

// `path` ("/posts/new?x=1") inside team `code`. A path that is not a team page comes back as it is.
export const teamPath = (code: string, path: string) => (TEAM_PAGES.includes(segment(path)) ? `/t/${code}${path}` : path);

// The team code of an address and the page inside it: "/t/k7q2mf/posts/1" gives ["k7q2mf", "/posts/1"],
// and an address outside /t/ gives [null, the address].
export function splitTeamPath(pathname: string): [string | null, string] {
  const m = /^\/t\/([^/]+)(\/.*)?$/.exec(pathname);
  return m ? [m[1].toLowerCase(), m[2] ?? "/home"] : [null, pathname];
}

// Old addresses (/home, /posts/12) for proxy.ts: each goes to the current team's address, keeping the
// path. Next keeps the query string on a redirect; proxy.ts clones the request's address, so it keeps
// the query too. A team's bare address (/t/k7q2mf) goes to its home.
// The first segment after /app must start with a letter or digit, so a decoded "//evil.example" or
// "\\evil.example" can never lead the destination off site.
export function legacyRedirect(pathname: string): { to: string; permanent: boolean } | null {
  if (pathname === "/app") return { to: "/home", permanent: true };
  const old = /^\/app\/([a-z0-9][a-z0-9_-]*)(\/.*)?$/.exec(pathname);
  if (old) return { to: `/${old[1]}${old[2] ?? ""}`, permanent: true };
  const bare = /^\/t\/([^/]+)$/.exec(pathname);
  if (bare) return { to: `/t/${bare[1]}/home`, permanent: false };
  const [team, page] = splitTeamPath(pathname);
  if (team) {
    const moved = movedPage(page);
    return moved ? { to: `/t/${team}${moved}`, permanent: false } : null;
  }
  if (TEAM_PAGES.some((p) => pathname === `/${p}` || pathname.startsWith(`/${p}/`))) {
    return { to: `/t/${MY_TEAM}${movedPage(pathname) ?? pathname}`, permanent: false };
  }
  return null;
}
