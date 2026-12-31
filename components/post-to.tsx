"use client";

import { useRef } from "react";
import { Avatar, accountName } from "@/components/account-parts";
import { useDismiss } from "@/components/menu";
import { platformName, PlatformMark } from "@/components/platform-icons";
import { Skeleton } from "@/components/ui";
import type { Connection } from "@/lib/connections";
import type { Platform } from "@/lib/posts";

// One row of networks for "Post to". A network with one account is a plain tick; one with several opens a list of its accounts
// to tick, with Select all and Unselect all. The set's accounts are never listed twice (once as networks, once as accounts).
export function PostTo({
  platforms,
  accountsOf,
  ticked,
  onChange,
}: {
  platforms: Platform[];
  accountsOf: (p: Platform) => Connection[];
  // The ids of the accounts of a network that the post goes to.
  ticked: (p: Platform) => string[];
  onChange: (changes: Partial<Record<Platform, string[]>>) => void;
}) {
  const all = Object.fromEntries(platforms.map((p) => [p, accountsOf(p).filter((a) => !a.posting_off).map((a) => a.id)])) as Record<Platform, string[]>;
  const total = platforms.reduce((n, p) => n + all[p].length, 0);
  const on = platforms.reduce((n, p) => n + ticked(p).length, 0);
  return (
    <div className="grid gap-2">
      <ul className="flex flex-wrap gap-1.5">
        {platforms.map((p) => (
          <li key={p}>{all[p].length === 1 ? <One p={p} account={accountsOf(p)[0]!} on={ticked(p).length > 0} onChange={onChange} /> : <Several p={p} accounts={accountsOf(p)} ticked={ticked(p)} onChange={onChange} />}</li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <button type="button" className="underline decoration-2 underline-offset-4 disabled:no-underline disabled:opacity-50" disabled={on === total} onClick={() => onChange(all)}>
          Select all
        </button>
        <button type="button" className="underline decoration-2 underline-offset-4 disabled:no-underline disabled:opacity-50" disabled={on === 0} onClick={() => onChange(Object.fromEntries(platforms.map((p) => [p, []])))}>
          Unselect all
        </button>
        <span className="text-ink-soft" aria-live="polite">
          {on} of {total} {total === 1 ? "account" : "accounts"} ticked
        </span>
      </div>
    </div>
  );
}

// In the place of the networks while they are read: one row and the line below it, the least they take for anybody with an account.
export const PostToLoading = () => (
  <div role="status" className="grid gap-2">
    <span className="sr-only">Loading accounts...</span>
    <div className="flex flex-wrap gap-1.5">
      <Skeleton className="h-[1.9rem] w-28" />
      <Skeleton className="h-[1.9rem] w-28" />
    </div>
    <Skeleton className="h-5 w-52 max-md:h-11" />
  </div>
);

const chip = "flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm ring-1 ring-[var(--line)] hover:ring-[var(--edge)]";
const lit = "bg-ink/[0.04] ring-[var(--color-ink)]/40";

function One({ p, account, on, onChange }: { p: Platform; account: Connection; on: boolean; onChange: (c: Partial<Record<Platform, string[]>>) => void }) {
  return (
    <label title={accountName(account)} className={`${chip} has-checked:bg-ink/[0.04] has-checked:ring-[var(--color-ink)]/40`}>
      <input type="checkbox" className="size-3.5 accent-[var(--color-signal-deep)]" checked={on} disabled={account.posting_off && !on} onChange={() => onChange({ [p]: on ? [] : [account.id] })} aria-describedby={`post-to-${p}`} />
      <PlatformMark platform={p} className="size-4" named />
      {account.posting_off && <span className="text-xs text-ink-soft">Posting off</span>}
      <span id={`post-to-${p}`} className="sr-only">
        1 account: {accountName(account)}
      </span>
    </label>
  );
}

function Several({ p, accounts, ticked, onChange }: { p: Platform; accounts: Connection[]; ticked: string[]; onChange: (c: Partial<Record<Platform, string[]>>) => void }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useDismiss(ref);
  const ids = accounts.filter((a) => !a.posting_off).map((a) => a.id);
  const some = ticked.length > 0;
  return (
    <details ref={ref} className="group relative">
      <summary
        className={`${chip} list-none [&::-webkit-details-marker]:hidden ${some ? lit : ""}`}
        aria-label={`${platformName(p)}, ${ticked.length} of ${accounts.length} accounts ticked`}
      >
        <span aria-hidden="true" className={`grid size-3.5 place-items-center rounded-[3px] border text-[10px] leading-none ${some ? "border-[var(--color-signal-deep)] bg-[var(--color-signal-deep)] text-white" : "border-[var(--edge)]"}`}>
          {ticked.length === accounts.length ? "✓" : some ? "–" : ""}
        </span>
        <PlatformMark platform={p} className="size-4" named />
        <span aria-hidden="true" className="rounded bg-ink/[0.07] px-1 text-xs tabular-nums text-ink-soft">
          {ticked.length}/{accounts.length}
        </span>
        <svg viewBox="0 0 12 12" aria-hidden="true" className="size-3 transition-transform group-open:rotate-180">
          <path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </summary>
      <fieldset className="absolute left-0 z-20 mt-1.5 grid w-72 max-w-[calc(100vw-2rem)] gap-1 rounded-xl border-2 border-ink/10 bg-paper p-2 text-ink shadow-lg">
        <legend className="sr-only">{platformName(p)} accounts</legend>
        <div className="flex items-center justify-between gap-2 px-1.5 pb-1 text-sm">
          <button type="button" className="underline decoration-2 underline-offset-4 disabled:no-underline disabled:opacity-50" disabled={ticked.length === accounts.length} onClick={() => onChange({ [p]: ids })}>
            Select all
          </button>
          <button type="button" className="underline decoration-2 underline-offset-4 disabled:no-underline disabled:opacity-50" disabled={!some} onClick={() => onChange({ [p]: [] })}>
            Unselect all
          </button>
        </div>
        <ul className="grid max-h-64 gap-0.5 overflow-y-auto">
          {accounts.map((a) => (
            <li key={a.id}>
              <label className="flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1.5 text-sm hover:bg-ink/5">
                <input
                  type="checkbox"
                  className="size-3.5 shrink-0 accent-[var(--color-signal-deep)]"
                  checked={ticked.includes(a.id)}
                  disabled={a.posting_off && !ticked.includes(a.id)}
                  onChange={() => onChange({ [p]: ticked.includes(a.id) ? ticked.filter((x) => x !== a.id) : [...ticked, a.id] })}
                />
                <Avatar connection={a} size="size-6" />
                <span className="min-w-0 flex-1 truncate">{accountName(a)}</span>
                {a.posting_off && <span className="shrink-0 whitespace-nowrap text-xs text-ink-soft">Posting off</span>}
                {a.post_by_default === false && !a.posting_off && <span className="shrink-0 whitespace-nowrap text-xs text-ink-soft">Off by default</span>}
              </label>
            </li>
          ))}
        </ul>
      </fieldset>
    </details>
  );
}
