"use client";

import { useEffect, useEffectEvent, useRef } from "react";
import { justLost, retryByItself } from "@/lib/recover";

// For a failed read whose message has no Retry of its own on screen (the sets behind the top bar): read again the same way.
export function useAgainAfterLoss(what: string, failed: boolean, retry: () => void) {
  const again = useEffectEvent(retry);
  useEffect(() => {
    if (failed && justLost()) return retryByItself(what, () => again(), () => false);
  }, [what, failed]);
}

// The Retry button of `LoadFailed`. After a read that got no answer it also presses itself (lib/recover.ts); after a refusal from brain only the person does.
export function RetryButton({ what, retry }: { what: string; retry: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  const again = useEffectEvent(retry);
  useEffect(() => {
    if (justLost()) return retryByItself(what, () => again(), () => button.current === document.activeElement);
  }, [what]);
  return (
    <button ref={button} type="button" className="btn btn-secondary btn-sm" onClick={retry}>
      Retry<span className="sr-only"> {what}</span>
    </button>
  );
}
