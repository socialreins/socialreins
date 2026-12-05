"use client";

import { TeamLink as Link } from "@/components/team-link";
import { accountName, NetworkAccount } from "@/components/connections";
import { Icon } from "@/components/ui";
import { oauthProviders, type Connection } from "@/lib/connections";
import { RECONNECT_BANNER, RECONNECT_TO_REPLY } from "@/lib/reconnect";

// One banner for the whole page: every account that needs reconnecting to reply, each with its Reconnect button.
// Owners and admins connect (a member is told who can). Bluesky has an app password, not a sign-in page, so it opens Accounts.
export function ReconnectBanner({ accounts, canManage, onReconnect }: { accounts: Connection[]; canManage: boolean; onReconnect: (c: Connection) => void }) {
  if (accounts.length === 0) return null;
  return (
    <div id={RECONNECT_BANNER} role="status" className="mb-3 grid gap-1.5 rounded-lg bg-signal/10 px-3 py-2 text-sm">
      {accounts.map((c) => (
        <p key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <Icon name="warning" className="size-4 shrink-0 text-signal-deep" />
          <span className="min-w-0 flex-1 break-words">
            <NetworkAccount connection={c} />: <strong>{RECONNECT_TO_REPLY}</strong>
          </span>
          {!canManage ? (
            <span className="text-ink-soft">Ask a team owner or admin.</span>
          ) : oauthProviders.has(c.provider) ? (
            <button type="button" className="btn btn-secondary btn-sm" aria-label={`Reconnect ${accountName(c)}`} onClick={() => onReconnect(c)}>
              Reconnect
            </button>
          ) : (
            <Link href="/connections" className="btn btn-secondary btn-sm">
              Open Accounts
            </Link>
          )}
        </p>
      ))}
    </div>
  );
}
