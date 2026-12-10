"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { reportError } from "@/lib/report-error";

/**
 * What a page shows when it throws (an unexpected answer from brain, a chunk a deploy removed):
 * try again, reload (fetches the new build), or go home. Used by `app/error.tsx` and
 * `app/(app)/error.tsx`, the latter inside the app shell, so the sidebar and team switcher stay.
 */
export function ErrorView({ error, retry, home }: { error: unknown; retry: () => void; home: string }) {
  // The console, Next's digest, and Sentry when it is switched on (lib/error-tracking.ts).
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    console.error(error);
    reportError(error);
    heading.current?.focus();
  }, [error]);
  return (
    <div role="alert" className="grid max-w-xl gap-3 py-8">
      <h1 ref={heading} tabIndex={-1} className="font-display text-3xl font-bold tracking-tight outline-none">Something went wrong</h1>
      <p className="text-ink-soft">
        This page hit a problem. Your posts and settings are safe. If SocialReins was just updated, a reload fixes it.
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary" onClick={() => retry()}>
          Try again
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => window.location.reload()}>
          Reload the page
        </button>
        <Link href={home} className="btn btn-quiet">
          Go to {home === "/" ? "the home page" : home === "/admin" ? "the admin overview" : "your team"}
        </Link>
      </div>
    </div>
  );
}
