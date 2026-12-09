"use client";

import { store, useSession, useStored } from "@/components/app-shell";
import { TeamLink as Link } from "@/components/team-link";
import { checklistDismissKey, checklistDone, checklistSteps, networkPages, type ChecklistCounts } from "@/lib/checklist";
import { Icon } from "@/components/ui";

// The first-run steps, at the top of Home until every step is done or the person dismisses them.
// A tick is one icon and one word, never a colour alone; each row keeps one height, so a step
// done or disabled moves nothing else on the card. It is drawn only once its counts are in, and
// it goes on a click (Dismiss) or is already complete at the first paint, so it never shifts the
// page while it is being read.
export function HomeChecklist({ counts }: { counts: ChecklistCounts }) {
  const { user } = useSession();
  const key = checklistDismissKey(user.current_team.id, user.id);
  const dismissed = useStored(key) === "1";
  const steps = checklistSteps(counts);
  if (dismissed || checklistDone(steps)) return null;
  const done = steps.filter((s) => s.done).length;
  const pages = networkPages(counts.providers);

  return (
    <section aria-labelledby="checklist-heading" className="card enter overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-[var(--line)] px-4 py-2.5">
        <div className="flex items-baseline gap-2">
          <h2 id="checklist-heading" className="font-semibold">
            Get started
          </h2>
          <span className="text-xs text-ink-soft tabular-nums">
            {done} of {steps.length} done
          </span>
        </div>
        <button type="button" className="text-sm font-semibold text-ink-soft hover:text-ink hover:underline" onClick={() => store(key, "1")}>
          Dismiss
        </button>
      </div>
      <ol className="divide-y divide-[var(--line-soft)]">
        {steps.map((step, i) => (
          <li key={step.id} className="flex min-h-14 items-start gap-3 px-4 py-2.5">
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
              {step.done ? (
                <span className="text-sm text-ink-soft">Done</span>
              ) : (
                step.disabled && <span className="text-sm text-ink-soft">{step.reason}</span>
              )}
            </span>
          </li>
        ))}
      </ol>
      {(pages.length > 0 || steps.some((s) => s.id === "inbox")) && (
        <div className="grid gap-1 border-t border-[var(--line)] px-4 py-2.5 text-sm text-ink-soft">
          {pages.length > 0 && (
            <p>
              What each network takes, with its limits:{" "}
              {pages.map((n, i) => (
                <span key={n.slug}>
                  {i > 0 && ", "}
                  <a href={`/${n.slug}`} className="font-semibold text-ink underline">
                    {n.name}
                  </a>
                </span>
              ))}
              .
            </p>
          )}
          {steps.some((s) => s.id === "inbox") && <p>In the Inbox, press ? to see the keyboard shortcuts.</p>}
        </div>
      )}
    </section>
  );
}
