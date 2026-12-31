"use client";

import { useEffect, useEffectEvent } from "react";

const AWAY_MS = 60_000;

// Runs `ask` when the person comes back to this tab after more than a minute, so the page is not hours old. A short look elsewhere asks nothing.
export function useComingBack(ask: () => void) {
  const run = useEffectEvent(ask);
  useEffect(() => {
    let left = document.visibilityState === "visible" ? Infinity : Date.now();
    const onChange = () => {
      if (document.visibilityState !== "visible") {
        left = Date.now();
        return;
      }
      const away = Date.now() - left;
      left = Infinity;
      if (away >= AWAY_MS) run();
    };
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, []);
}
