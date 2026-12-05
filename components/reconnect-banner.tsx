"use client";

import { TeamLink as Link } from "@/components/team-link";
import { accountName, NetworkChip } from "@/components/connections";
import { oauthProviders, type Connection } from "@/lib/connections";
import { RECONNECT_BANNER, RECONNECT_TO_REPLY } from "@/lib/reconnect";

// One banner for the whole page: every account that needs reconnecting to reply, each with its Reconnect button.
// Owners and admins connect (a member is told who can). Bluesky has an app password, not a sign-in page, so it opens Accounts.
export function ReconnectBanner({ accounts, canManage, onReconnect }: { accounts: Connection[]; canManage: boolean; onReconnect: (c: Connection) => void }) {
  if (accounts.length === 0) return null;
  return (
    <div id={RECONNECT_BANNER} role="status" className="mb-3 grid gap-1.5 rounded-lg bg-signal/10 px-3 py-2 text-sm">
      {accounts.map((c) => (
        <p key={c.id} className="flex items-center gap-3">
          {/* Two short lines, the account's name cut to fit: "Threads Harun R.:" over "Reconnect to reply". */}
          <span className="grid min-w-0 flex-1 gap-0.5">
            <span className="flex min-w-0 items-center gap-1.5">
              <NetworkChip provider={c.provider} />{" "}
              <strong className="truncate">
                {accountName(c)}
                <span className="sr-only">:</span>
              </strong>
            </span>{" "}
            <span className="text-xs text-ink-soft">{RECONNECT_TO_REPLY}</span>
          </span>
          {!canManage ? (
            <span className="shrink-0 text-xs text-ink-soft">Ask a team owner or admin.</span>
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
