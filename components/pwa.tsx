"use client";

import { useEffect, useState } from "react";
import { watchInstall } from "@/lib/install";

// How often an app left open asks whether a newer version is out, besides every time it comes back to the front.
const CHECK_MS = 10 * 60 * 1000;

// Mounted once in the root layout: registers the offline service worker (public/sw.js) in production only, since a
// dev server's pages must never be intercepted, starts listening for the browser's install offer (lib/install.ts), and tells
// an app that has been open since before a deploy that a new version is ready. Pages always load from the network, so a
// reload is all it takes; nothing is forced, because the person may be in the middle of a reply.
export function Pwa() {
  const [stale, setStale] = useState(false);

  useEffect(() => {
    watchInstall();
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      // Same-origin by construction: the worker file is served from the site it controls.
      navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {});
    }
    let first: string | null = null;
    const check = async () => {
      try {
        const res = await fetch("/version", { cache: "no-store" });
        if (!res.ok) return;
        const { version } = (await res.json()) as { version?: string };
        if (typeof version !== "string") return;
        if (first === null) first = version;
        else if (version !== first) setStale(true);
      } catch {
        // Offline or a hiccup: ask again later.
      }
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void check();
    };
    void check();
    const timer = setInterval(onVisible, CHECK_MS);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  if (!stale) return null;
  return (
    <div role="status" className="card fixed inset-x-4 top-[calc(env(safe-area-inset-top)+0.5rem)] z-50 mx-auto flex max-w-md items-center justify-between gap-3 p-3 shadow-lg">
      <p>A new version of SocialReins is ready.</p>
      <button type="button" className="btn btn-primary" onClick={() => location.reload()}>
        Reload
      </button>
    </div>
  );
}
