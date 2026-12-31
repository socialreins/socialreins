"use client";

import { useEffect, useState } from "react";
import { useCurrentSet } from "@/components/app-shell";
import { useAgainAfterLoss } from "@/components/retry-by-itself";
import { listSets } from "@/lib/sets";
import { NOBODY } from "@/lib/waiting";

// What the set picked in the top bar narrows a page to. `ids` is null when nothing is narrowed (no pick, or the default
// set, which holds every account); otherwise the set's account ids, or one id no account has when the set is empty, so it
// lists nothing instead of everything. `ready` is false while the set is still being read, so a page waits instead of
// showing everyone first.
export type SetScope = { ready: boolean; id: string; ids: string[] | null };

export function useSetScope(): SetScope {
  const [current] = useCurrentSet();
  const [sets, setSets] = useState<{ for: string; list: Awaited<ReturnType<typeof listSets>> } | null>(null);
  useEffect(() => {
    if (!current) return;
    let live = true;
    listSets().then((list) => live && setSets({ for: current, list }));
    return () => {
      live = false;
    };
  }, [current]);
  // Without the sets the page shows every account: read again until the pick narrows it.
  useAgainAfterLoss("the set", sets?.for === current && !Array.isArray(sets.list), () => listSets().then((list) => setSets((old) => (old?.for === current ? { for: current, list } : old))));
  if (!current) return { ready: true, id: "", ids: null };
  if (sets?.for !== current) return { ready: false, id: current, ids: null };
  const set = Array.isArray(sets.list) ? sets.list.find((s) => s.id === current) : undefined;
  if (!set || set.is_default) return { ready: true, id: "", ids: null };
  return { ready: true, id: set.id, ids: set.account_ids.length ? set.account_ids : [NOBODY] };
}
