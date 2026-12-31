"use client";

import { useEffect, useEffectEvent, useState } from "react";
import type { Failure } from "@/lib/auth";

// null while loading.
export type Load<T> = T | Failure | null;

// One call to brain per section, so a slow or failed one never holds the others back. A new `key` or a retry loads again.
// With `enabled` false nothing is asked and the answer stays null (a section that is not showing, like a range nobody picked).
export function useLoad<T>(fn: () => Promise<T | Failure>, key: string, enabled = true): [Load<T>, () => void, () => void] {
  const [got, setGot] = useState<{ key: string; value: T | Failure } | null>(null);
  const [tries, setTries] = useState(0);
  const run = useEffectEvent(fn);
  const k = `${key} ${tries}`;
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    run().then((value) => live && setGot({ key: k, value }));
    return () => {
      live = false;
    };
  }, [k, enabled]);
  // Asks again behind what is on screen: only a new answer changes it, a failure never does. A section that failed has its own Retry.
  const [behind, setBehind] = useState(0);
  const askBehind = useEffectEvent(() => {
    if (!enabled || got?.key !== k || typeof got.value === "string") return;
    void run().then((value) => {
      if (typeof value !== "string") setGot((old) => (old?.key !== k || JSON.stringify(old.value) === JSON.stringify(value) ? old : { key: k, value }));
    });
  });
  useEffect(() => {
    if (behind) askBehind();
  }, [behind]);
  return [enabled && got?.key === k ? got.value : null, () => setTries((t) => t + 1), () => setBehind((n) => n + 1)];
}
