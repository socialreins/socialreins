"use client";

import { useState, type ReactNode } from "react";
import { Dialog, closeDialog } from "@/components/dialog";
import { TeamLink as Link } from "@/components/team-link";
import { platformName } from "@/components/platform-icons";
import { Icon } from "@/components/ui";
import { NetworkAccount } from "@/components/account-parts";
import { attention, endDate, type Connection } from "@/lib/connections";
import type { Item } from "@/lib/inbox";
import { needsReconnectToReply, RECONNECT_TO_REPLY } from "@/lib/reconnect";

const accountsLink = (
  <Link href="/connections" className="font-bold underline decoration-signal decoration-2 underline-offset-4">
    Open Accounts
  </Link>
);

// One state of an account that would otherwise strand a person, explained in a small dialog instead of a banner
// over the thread. The folded line keeps the reader quiet when nothing needs doing now.
type Explained = { key: string; label: string; title: string; body: ReactNode };

const line = "flex w-full items-center gap-2 px-3 py-2 text-left text-sm font-bold";
const fold = "rounded-xl border border-ink/10 bg-canvas";
const body = "grid gap-2 px-3 pb-3 text-sm text-ink-soft";

// The reader's notices: one folded line per state, with a short label. A line starts open only when what it says
// blocks replying (an account that is gone); the rest open on a click. A state of the account opens a small dialog
// with the explanation and the way to fix it, so no banner sits between the comment and its reply box.
export function ReaderNotices({
  item,
  account,
  canManage,
  accountsLoaded,
  onReconnect,
}: {
  item: Item;
  account?: Connection;
  canManage: boolean;
  // Whether the accounts have loaded: until they do, a missing one is not a removed one.
  accountsLoaded: boolean;
  // The page's Reconnect action for this account, the same one its banner offers.
  onReconnect: () => void;
}) {
  const [explaining, setExplaining] = useState<Explained | null>(null);
  // Lines the person opened; an account that is gone is the one that starts open, since it blocks the reply.
  const [opened, setOpened] = useState<string[]>([]);
  const gone = accountsLoaded && !account;
  const care = account ? attention(account) : null;
  const platform = platformName(account?.provider ?? item.platform);
  const ask = canManage ? null : <p>Ask a team owner or admin to reconnect it.</p>;
  const explained: Explained[] = [];
  if (care === "expiring") {
    explained.push({
      key: "expiring",
      label: `${platform} stops working soon`,
      title: `${platform} stops working soon`,
      body: (
        <>
          <p>Its sign-in stops working on {account && endDate(account)}, so this inbox stops reading and sending then.</p>
          {ask}
          <p>{accountsLink}</p>
        </>
      ),
    });
  }
  const held = item.moderation?.hidden === true && item.moderation?.deleted !== true;
  const reconnect = !!account && needsReconnectToReply(account);
  if (!gone && !reconnect && explained.length === 0 && !held) return null;
  const isOpen = (key: string, startsOpen: boolean) => startsOpen || opened.includes(key);
  const toggle = (key: string) => setOpened((l) => (l.includes(key) ? l.filter((k) => k !== key) : [...l, key]));
  const chevron = (open: boolean) => <Icon name="down" className={`size-4 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />;
  return (
    <div aria-label="Notices" className="grid gap-2">
      {gone && (
        <div className={fold}>
          <button type="button" className={line} aria-expanded={isOpen("gone", true)} aria-controls="notice-gone" onClick={() => toggle("gone")}>
            <Icon name="warning" className="size-4 shrink-0 text-signal-deep" />
            <span className="min-w-0 flex-1">Account removed</span>
            {chevron(isOpen("gone", true))}
          </button>
          {isOpen("gone", true) && (
            <div id="notice-gone" role="note" className={body}>
              <p>
                <strong className="text-ink">This account was removed.</strong> What it received stays here, but nothing can be sent from it.
              </p>
              <p>{canManage ? accountsLink : "Ask a team owner or admin to connect it again under Accounts."}</p>
            </div>
          )}
        </div>
      )}
      {account && reconnect && (
        <button type="button" disabled={!canManage} className="flex w-full items-center gap-2 rounded-xl border border-ink/10 bg-canvas px-3 py-2 text-left text-sm font-bold enabled:hover:bg-ink/5" onClick={onReconnect}>
          <Icon name="warning" className="size-4 shrink-0 text-signal-deep" />
          <span className="min-w-0 flex-1 break-words">
            <NetworkAccount connection={account} />: {RECONNECT_TO_REPLY}
            {!canManage && <span className="font-normal text-ink-soft">. Ask a team owner or admin.</span>}
          </span>
        </button>
      )}
      {explained.map((n) => (
        <button key={n.key} type="button" className="flex w-full items-center gap-2 rounded-xl border border-ink/10 bg-canvas px-3 py-2 text-left text-sm hover:bg-ink/5" onClick={() => setExplaining(n)}>
          <Icon name="warning" className="size-4 shrink-0 text-signal-deep" />
          <span className="min-w-0 flex-1 font-bold">{n.label}</span>
          <Icon name="right" className="size-4 shrink-0" />
        </button>
      ))}
      {held && (
        <div className={fold}>
          <button type="button" className={line} aria-expanded={isOpen("held", false)} aria-controls="notice-held" onClick={() => toggle("held")}>
            <Icon name="warning" className="size-4 shrink-0 text-signal-deep" />
            <span className="min-w-0 flex-1">{item.platform === "youtube" ? "Held for review" : `Hidden on ${platform}`}</span>
            {chevron(isOpen("held", false))}
          </button>
          {isOpen("held", false) && (
            <div id="notice-held" role="note" className={body}>
              <p>
                {item.platform === "youtube"
                  ? "Held for review, so only you can see it on YouTube until you publish it again."
                  : `Hidden on ${platformName(item.platform)}, so it no longer shows under the post.`}
              </p>
            </div>
          )}
        </div>
      )}
      {explaining && (
        <Dialog title={explaining.title} onClose={() => setExplaining(null)}>
          <div className="grid gap-3 text-sm">
            {explaining.body}
            <div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={closeDialog}>
                Close
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}
