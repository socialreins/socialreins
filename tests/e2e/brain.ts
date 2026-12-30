import { test as base, type Page, type Request, type Route } from "@playwright/test";

export * from "@playwright/test";

// The specs' stand-in for brain reads a call the way brain does: the team it is for is named in the X-Team header or, on a
// read, in `?team=` (lib/auth.ts), and is no part of the address. So a `page.route` pattern is written without it, and its
// handler sees the address without it and the team in `headers()["x-team"]`, whichever way it came.
// What goes over the wire (page.on("request")) is untouched; tests/e2e/team-query.spec.ts checks that.
const named = /^(https?:\/\/[^/]+\/(?:v1|auth)\/.*)[?&]team=([^&]*)$/;
const bare = (url: string) => named.exec(url)?.[1] ?? url;

const over = <T extends object>(target: T, own: Partial<T>): T =>
  new Proxy(target, {
    get(t, key) {
      const value = key in own ? own[key as keyof T] : Reflect.get(t, key);
      return typeof value === "function" ? value.bind(t) : value;
    },
  });

function asBrain(request: Request): Request {
  const team = named.exec(request.url())?.[2];
  if (team === undefined) return request;
  return over(request, { url: () => bare(request.url()), headers: () => ({ ...request.headers(), "x-team": decodeURIComponent(team) }) });
}

// Playwright's glob, for the few signs the specs use: ** any text, * any text without a slash, all else as written.
const glob = (pattern: string) => new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*+/g, (stars) => (stars.length > 1 ? ".*" : "[^/]*"))}$`);

type Match = Parameters<Page["route"]>[0];

export function readAsBrain(page: Page): Page {
  const route = page.route.bind(page);
  const unroute = page.unroute.bind(page);
  // One matcher for each pattern, so `unroute` finds what `route` was given.
  const matchers = new Map<string, (url: URL) => boolean>();
  const matcher = (match: Match): Match => {
    // A pattern for a page of ours ("/version"), or one that names the team itself, is Playwright's to read.
    if (typeof match === "string" ? !/^(\*\*|https?:)/.test(match) || match.includes("team=") : !(match instanceof RegExp)) return match;
    const key = String(match);
    if (!matchers.has(key)) {
      const pattern = match instanceof RegExp ? new RegExp(match.source, match.flags.replace(/[gy]/g, "")) : glob(key);
      matchers.set(key, (url) => pattern.test(bare(url.href)));
    }
    return matchers.get(key)!;
  };
  page.route = (match, handler, options) =>
    route(matcher(match), (r: Route) => {
      const request = asBrain(r.request());
      return handler(over(r, { request: () => request }), request);
    }, options);
  page.unroute = (match, handler) => unroute(matcher(match), handler);
  return page;
}

export const test = base.extend({
  // Playwright's own `page` comes from here too.
  context: async ({ context }, run) => {
    const newPage = context.newPage.bind(context);
    context.newPage = async () => readAsBrain(await newPage());
    await run(context);
  },
});
