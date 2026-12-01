"use client";

import { useEffect, useState } from "react";
import { itemAutomations, whyNot, type Verdict } from "@/lib/automations";
import { TeamLink as Link } from "@/components/team-link";
import { addressOf } from "@/lib/ref";
import { isFailure } from "@/components/team-ui";

// What the team's automations did with one inbox item: which ran, and for each that did not, why. Null when no
// automation has a say (none was on when the item came, or it is older than 14 days).
export function useItemAutomations(itemId: string): Verdict[] | null {
  const [list, setList] = useState<Verdict[] | null>(null);
  useEffect(() => {
    let live = true;
    itemAutomations(itemId).then((r) => live && setList(isFailure(r) ? [] : r.automations));
    return () => {
      live = false;
    };
  }, [itemId]);
  return list && list.length > 0 ? list : null;
}

// The reader's metadata line, so the count is read without opening anything: "2 automations ran",
// "1 of 3 automations ran", "none of 3 automations ran".
export function automationLine(list: Verdict[]): string {
  const ran = list.filter((v) => v.outcome === "ran").length;
  const n = list.length;
  if (ran === n) return `${ran} ${n === 1 ? "automation" : "automations"} ran`;
  if (ran === 0) return n === 1 ? "no automation ran" : `none of ${n} automations ran`;
  return `${ran} of ${n} automations ran`;
}

// Under the thread: a small Why? that opens the reasons, folded away by default. Nothing shows when every
// automation ran, since there is nothing to explain.
export function ItemAutomations({ list }: { list: Verdict[] }) {
  const ran = list.filter((v) => v.outcome === "ran");
  // A run that failed, was held back, or never started: each with its reasons.
  const not = list.filter((v) => v.outcome !== "ran");
  if (not.length === 0) return null;
  const link = (v: Verdict) => (
    <Link href={`/automations/${addressOf(v.automation_id, v.automation_number)}`} className="font-bold underline decoration-signal decoration-2 underline-offset-4">
      {v.name}
    </Link>
  );
  return (
    <details className="grid gap-1 text-sm">
      <summary className="cursor-pointer list-none justify-self-start text-xs font-bold text-ink-soft underline decoration-signal decoration-2 underline-offset-4 hover:text-ink [&::-webkit-details-marker]:hidden">
        Why?
      </summary>
      <section aria-label="Automations" className="grid gap-1 rounded-xl bg-canvas px-3 py-2">
        {ran.length > 0 && (
          <p>
            {ran.map((v, i) => (
              <span key={v.automation_id}>
                {i > 0 && ", "}
                {link(v)}
              </span>
            ))}{" "}
            ran.
          </p>
        )}
        <ul className="grid gap-0.5 text-ink-soft">
          {not.map((v) => (
            <li key={v.automation_id}>
              {link(v)}: {v.outcome === "failed" && "it failed. "}
              {v.reasons.length > 0 ? v.reasons.map(whyNot).join("; ") : v.outcome === "failed" ? "" : "it did not run"}
            </li>
          ))}
        </ul>
      </section>
    </details>
  );
}
