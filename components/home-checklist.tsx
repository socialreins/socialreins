"use client";

import { store, useSession, useStored } from "@/components/app-shell";
import { TeamLink as Link } from "@/components/team-link";
import { checklistDismissKey, checklistDone, checklistSteps, requiredSteps, type ChecklistCounts } from "@/lib/checklist";
import { useRoom } from "@/components/keep-room";
import { Icon } from "@/components/ui";

// The first-run steps, at the top of Home until every step is done or the person dismisses them.
// A tick is one icon and one word, never a colour alone. A row is one line; only a step that cannot
// start yet says why, under its name. It is drawn only once its counts are in, and
// it goes on a click (Dismiss) or is already complete at the first paint, so it never shifts the
// page while it is being read.
// `counts` is null until they are in, or when one could not be read; `settled` once every read it waits for has ended.
export function HomeChecklist({ counts, settled }: { counts: ChecklistCounts | null; settled: boolean }) {
  const { user } = useSession();
  const key = checklistDismissKey(user.current_team.id, user.id);
  const dismissed = useStored(key) === "1";
  const { ref, room } = useRoom<HTMLElement>("checklist", settled);
  if (dismissed) return null;
  // The card of the last visit is coming again: its room is kept, so the page under it does not jump.
  if (!counts) return room ? <div aria-hidden="true" className="skeleton rounded-xl" style={{ height: room }} /> : null;
  const steps = checklistSteps(counts);
  if (checklistDone(steps)) return null;
  const needed = requiredSteps(steps);
  const done = needed.filter((s) => s.done).length;

  return (
    <section ref={ref} style={room ? { minHeight: room } : undefined} aria-labelledby="checklist-heading" className="card enter overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-[var(--line)] px-4 py-2.5">
        <div className="flex items-baseline gap-2">
          <h2 id="checklist-heading" className="font-semibold">
            Get started
          </h2>
          <span className="text-xs text-ink-soft tabular-nums">
            {done} of {needed.length} done
          </span>
        </div>
        <button type="button" className="text-sm font-semibold text-ink-soft hover:text-ink hover:underline" onClick={() => store(key, "1")}>
          Dismiss
        </button>
      </div>
      <ol className="divide-y divide-[var(--line-soft)]">
        {steps.map((step, i) => (
          <li key={step.id} className="flex min-h-11 items-start gap-3 px-4 py-2.5">
            {step.done ? (
              <span aria-hidden="true" className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-[#2f9e5b]/15 text-[#2f9e5b]">
                <Icon name="check" className="size-3.5" />
              </span>
            ) : (
              <span aria-hidden="true" className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border border-[var(--line)] text-xs font-semibold text-ink-soft tabular-nums">
                {i + 1}
              </span>
            )}
            <span className="grid min-w-0 gap-0.5">
              {!step.done && <span className="sr-only">{step.disabled ? "Not yet possible:" : "Not done:"}</span>}
              {step.disabled && !step.done ? (
                <span aria-disabled="true" className="font-medium text-ink-soft">
                  {step.label}
                </span>
              ) : (
                <Link href={step.href} className="font-medium hover:underline">
                  {step.label}
                </Link>
              )}
              {!step.done && step.disabled && <span className="text-sm text-ink-soft">{step.reason}</span>}
            </span>
            {step.done ? (
              <span className="ml-auto text-sm text-ink-soft">Done</span>
            ) : (
              step.optional && <span className="ml-auto text-sm text-ink-soft">Optional</span>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
