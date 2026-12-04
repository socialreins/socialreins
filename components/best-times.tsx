"use client";

import { useEffect, useState } from "react";
import { getBestTimes, hasStats, nextSlot, slotName, type BestTimes } from "@/lib/analytics";
import type { Failure } from "@/lib/auth";
import type { Platform } from "@/lib/counts";
import { platformName } from "@/components/platform-icons";
import { isFailure } from "@/components/team-ui";

const day = (iso: string, zone: string) => new Intl.DateTimeFormat("en", { day: "numeric", month: "short", year: "numeric", timeZone: zone }).format(new Date(`${iso}T12:00:00Z`));

// Under the schedule picker: when this set's own past posts on each picked network got the most likes, comments and shares,
// in the picker's time zone. Nothing is suggested without enough posts, and the line says how many it has. Picking one fills the time.
export function BestTimeSuggestions({ setId, zone, platforms, onPick }: { setId: string; zone: string; platforms: Platform[]; onPick: (iso: string) => void }) {
  const known = platforms.filter(hasStats);
  const without = platforms.filter((p) => !hasStats(p));
  const key = `${setId} ${zone} ${known.join()}`;
  // Kept with what was asked, so an answer for another set, zone or network never shows.
  const [got, setGot] = useState<{ key: string; list: (BestTimes | Failure)[] } | null>(null);
  useEffect(() => {
    let live = true;
    Promise.all(known.map((p) => getBestTimes(p, zone, setId))).then((list) => live && setGot({ key, list }));
    return () => {
      live = false;
    };
    // `known` is in the key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  if (platforms.length === 0) return null;
  const list = got?.key === key ? got.list : [];
  return (
    <div role="group" className="basis-full space-y-1 text-xs" aria-label="Best times to post">
      {list.map((r, i) => {
        const name = platformName(known[i]!);
        // An answer that is not a read (or a failed one) must never take the composer down with it.
        if (isFailure(r) || !Array.isArray(r.suggestions)) return <p key={name} className="hint">{name}: best times could not be read.</p>;
        const basis = `${r.posts} of your posts${r.from && r.to ? `, ${day(r.from, zone)} to ${day(r.to, zone)}` : ""}`;
        if (r.reason === "too_few_posts") return <p key={name} className="hint">{name}: no suggestion yet. It needs {r.min_posts} of your posts with numbers, and there {r.posts === 1 ? "is 1" : `are ${r.posts}`}.</p>;
        if (r.reason === "no_clear_time") return <p key={name} className="hint">{name}: no day and hour stands out in {basis}.</p>;
        return (
          <div key={name} className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-bold">{name}</span>
            {r.suggestions.map((s) => {
              const at = nextSlot(s.weekday, s.hour, zone);
              return (
                <button key={`${s.weekday}-${s.hour}`} type="button" disabled={!at} onClick={() => at && onPick(at)} className="rounded-full border border-ink/15 px-2.5 py-0.5 font-bold hover:border-ink disabled:opacity-50" title={`${s.posts} posts here averaged ${s.average} likes, comments and shares`}>
                  {slotName(s)}
                </button>
              );
            })}
            <span className="hint">Most likes, comments and shares per post, from {basis}. Past results, not a promise.</span>
          </div>
        );
      })}
      {without.length > 0 && <p className="hint">No suggestion for {new Intl.ListFormat("en-GB").format(without.map(platformName))}: {without.length === 1 ? "it gives" : "they give"} no post numbers yet.</p>}
    </div>
  );
}
