// Error tracking with Sentry, off until a DSN is set (SENTRY_DSN on the server, NEXT_PUBLIC_SENTRY_DSN in the browser).
// What leaves: the error, its stack, the release (the commit) and the environment. What never leaves: request bodies,
// cookies, headers, the person, query strings (a search term or a token can sit in one), breadcrumbs, traces, replays.
// Types only from the SDK, so the proxy and the unit tests use this without pulling it in.

import type { ErrorEvent } from "@sentry/nextjs";

/** The DSN when it is a usable https address, else null (unset, empty or malformed means error tracking stays off). */
export function dsnOf(value: string | undefined | null): string | null {
  const v = value?.trim();
  if (!v) return null;
  try {
    const u = new URL(v);
    return u.protocol === "https:" && u.username && u.pathname.length > 1 ? v : null;
  } catch {
    return null;
  }
}

/** The origin the browser sends events to, for the CSP's connect-src; null with no DSN. */
export function ingestOrigin(dsn: string | undefined | null): string | null {
  const v = dsnOf(dsn);
  return v ? new URL(v).origin : null;
}

/** An address without its query and fragment. */
export function plainUrl(url: string): string {
  try {
    const u = new URL(url);
    return `${u.origin}${u.pathname}`;
  } catch {
    return url.split(/[?#]/)[0] ?? "";
  }
}

/** Takes everything about the request and the person off an event; keeps only the plain address. */
export function scrubEvent(event: ErrorEvent): ErrorEvent {
  const url = event.request?.url;
  return {
    ...event,
    request: url ? { url: plainUrl(url) } : undefined,
    user: undefined,
    server_name: undefined,
    breadcrumbs: undefined,
  };
}

// What is not worth a report: a tab that kept an old build across a deploy (the error page offers a reload), a browser
// that went offline, the browser's own harmless loop notice, and a scanner posting a broken form to a page (Next answers
// it with a 500 from the body parser, nothing of ours failed).
export const ignoredErrors = [
  /ChunkLoadError/,
  /Loading chunk [\w-]+ failed/,
  /Failed to fetch dynamically imported module/,
  /Failed to load chunk/,
  /Failed to fetch/,
  /NetworkError when attempting to fetch/,
  /Load failed/,
  /ResizeObserver loop/,
  /Non-Error promise rejection captured/,
  /Failed to parse body as FormData/,
];

/** The options both sides share. `release` is the commit Railway built; `dsn` is already checked by dsnOf. */
export function sentryOptions(dsn: string, release: string | undefined) {
  return {
    dsn,
    release: release || undefined,
    environment: process.env.RAILWAY_ENVIRONMENT || "local",
    sendDefaultPii: false,
    tracesSampleRate: 0,
    maxBreadcrumbs: 0,
    ignoreErrors: ignoredErrors,
    beforeSend: scrubEvent,
    beforeBreadcrumb: () => null,
  };
}
