"use client";

import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { useSession } from "@/components/app-shell";
import { linkButton } from "@/components/team-ui";
import { dropKept, keptKey, readKept, writeKept } from "@/lib/kept-text";

// A key press only marks the text; it is written this much later, or at once when the page is hidden or left.
const WRITE_AFTER_MS = 1000;

const same = (a: object, b: object) => {
  const [x, y] = [a, b] as Record<string, unknown>[];
  return Object.keys(y!).every((k) => Object.is(x![k], y![k]));
};

// The person and team a form opened under: what is typed in it stays theirs.
function useOwner() {
  const { user } = useSession();
  return useState(() => ({ since: Date.now(), keyOf: (place: string) => keptKey(user.id, user.current_team.id, place) }))[0];
}
// Reads what was kept for a place.
export function useReadKept() {
  const { keyOf } = useOwner();
  return useCallback(<T extends object>(place: string) => readKept<T>(keyOf(place)), [keyOf]);
}

// Keeps `value` for `place` while it is `unsaved` (lib/kept-text.ts). `place` null keeps nothing.
// The function it returns drops it, for the moment the text is saved, sent or thrown away: it works after the page was left too.
// `saving`: a save is on its way or got no clear answer, so brain may have the text by now.
export function useKept(place: string | null, value: object, unsaved: boolean, saving = false) {
  const owner = useOwner();
  const key = place === null ? null : owner.keyOf(place);
  const last = useRef({ key, value, unsaved, saving });
  const waiting = useRef<(() => void) | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const settle = useCallback((write: boolean) => {
    clearTimeout(timer.current);
    timer.current = undefined;
    if (write) waiting.current?.();
    waiting.current = null;
  }, []);

  useEffect(() => {
    const was = last.current;
    last.current = { key, value, unsaved, saving };
    // Another place now: the last words of the one before are written, and what this one opens with is kept already.
    if (was.key !== key) return settle(true);
    // The end of a save writes nothing: a page that closes ends it as well, and the mark must stay. The next change takes it off.
    const starts = saving && !was.saving;
    if (!key || (was.unsaved === unsaved && !starts && same(was.value, value))) return;
    if (!unsaved) {
      settle(false);
      if (was.unsaved) dropKept(key);
      return;
    }
    waiting.current = () => writeKept(key, value, saving, owner.since);
    if (starts) settle(true);
    else timer.current ??= setTimeout(() => settle(true), WRITE_AFTER_MS);
  });

  useEffect(() => {
    const now = () => settle(true);
    const hidden = () => document.hidden && now();
    window.addEventListener("pagehide", now);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("pagehide", now);
      document.removeEventListener("visibilitychange", hidden);
      now();
    };
  }, [settle]);

  return () => {
    settle(false);
    if (key) dropKept(key);
  };
}

// The same for a form that opens empty: `restore` puts back what was kept, once, and `back` says that it did.
export function useKeptForm<T extends object>(place: string | null, value: T, unsaved: boolean, restore: (value: T) => void, saving = false) {
  const drop = useKept(place, value, unsaved, saving);
  const read = useReadKept();
  const [back, setBack] = useState<"unsaved" | "saving" | null>(null);
  const asked = useRef(false);
  const open = useEffectEvent(() => {
    if (asked.current) return;
    asked.current = true;
    const kept = place === null ? null : read<T>(place);
    if (!kept) return;
    // A copy from before a field was added opens that field as an empty form does.
    restore({ ...value, ...kept.value });
    setBack(kept.saving ? "saving" : "unsaved");
  });
  // eslint-disable-next-line react-hooks/set-state-in-effect -- once, after hydration: the server has no such text
  useEffect(() => open(), []);
  return {
    // Without a place the form has since taken other text.
    back: unsaved && place !== null ? back : null,
    drop: () => {
      drop();
      setBack(null);
    },
  };
}

// Says that the text in the box is from before, so nobody sends it without noticing.
export function KeptLine({ what, note, disabled, onDiscard }: { what: string; note?: string; disabled?: boolean; onDiscard: () => void }) {
  return (
    <p role="status" className="hint flex flex-wrap items-center gap-x-2">
      <span>
        <strong className="text-ink">{what} is back.</strong>
        {note && ` ${note}`}
      </span>
      <button type="button" className={linkButton} disabled={disabled} onClick={onDiscard}>
        Discard
      </button>
    </p>
  );
}
