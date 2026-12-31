"use client";

import { useEffect, useRef, useState } from "react";
import { AI_SLOW_MS, AI_WAIT_MS } from "@/lib/ai-wait";

// One ask to the AI at a time, which a person can stop. `ask` answers null when it was stopped, or when the page part it
// was for is gone; the caller then changes nothing.
export function useAiAsk() {
  const going = useRef<AbortController | null>(null);
  const [state, setState] = useState<"idle" | "busy" | "stopped">("idle");
  useEffect(() => () => going.current?.abort(), []);
  async function ask<T>(call: (cancel: AbortSignal) => Promise<T>): Promise<T | null> {
    const mine = new AbortController();
    going.current = mine;
    setState("busy");
    const r = await call(mine.signal);
    if (mine.signal.aborted) {
      // Next hides a page instead of removing it, so what leaving ended must not look busy on the way back. After Stop it stays
      // "stopped", and an ask that ends after a new one has started leaves the new one's state alone.
      if (going.current === mine) setState((now) => (now === "busy" ? "idle" : now));
      return null;
    }
    setState("idle");
    return r;
  }
  function stop() {
    going.current?.abort();
    setState("stopped");
  }
  return { busy: state === "busy", stopped: state === "stopped", ask, stop };
}

// Under the button while the AI writes: that it is at work, that it still is once it takes long, and Stop.
export function AiWait({ onStop }: { onStop: () => void }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), AI_SLOW_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm text-ink-soft">
      <p role="status">{slow ? `Still working. This can take up to ${AI_WAIT_MS / 1000} seconds.` : "Writing..."}</p>
      <button type="button" className="btn btn-quiet btn-sm" onClick={onStop}>
        Stop<span className="sr-only"> writing</span>
      </button>
    </div>
  );
}

// After Stop. It takes the focus the Stop button had.
export function AiStopped() {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <p ref={ref} tabIndex={-1} role="status" className="text-sm text-ink-soft outline-none">
      Stopped. This ask may still count toward the team&apos;s AI use.
    </p>
  );
}
