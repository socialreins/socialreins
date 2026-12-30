"use client";

// The small pieces that show a connected account anywhere in the app. On their own, not in components/connections.tsx: that is the whole Accounts
// page, and every page that names an account would load it.

import { useState } from "react";
import { TeamLink as Link } from "@/components/team-link";
import { PlatformIcon, platformName, platformOf } from "@/components/platform-icons";
import { atHandle, attention, mastodonConnectUrl, mastodonServer, connectOf, connectUrl, endDate, oauthProviders, safeAvatar, type Connection } from "@/lib/connections";

export const accountName = (c: Connection) => c.display_name || (c.handle ? atHandle(c.handle) : c.external_id);

// The network as a pill tinted with its colour: its mark (hidden from screen readers) and its name in words.
export function NetworkChip({ provider }: { provider: string }) {
  const p = platformOf(provider);
  return (
    <span
      data-network-chip
      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 align-[0.05em] text-xs font-bold whitespace-nowrap text-ink"
      style={{ backgroundColor: `color-mix(in srgb, ${p?.color ?? "var(--color-ink)"} 14%, transparent)` }}
    >
      {p && (
        <span className="inline-flex" style={{ color: p.color }}>
          <PlatformIcon platform={p} className="size-3.5" />
        </span>
      )}
      {platformName(provider)}
    </span>
  );
}

// Which account a reconnect message means: the network's chip, then the account in bold.
export function NetworkAccount({ connection: c }: { connection: Connection }) {
  return (
    <>
      <NetworkChip provider={c.provider} />{" "}
      <strong className="break-words">{accountName(c)}</strong>
    </>
  );
}

// How to sign the account in again: its network's sign-in page, the bot token form for Telegram, or Connections for the rest.
export function ReconnectAction({ connection: c }: { connection: Connection }) {
  return oauthProviders.has(c.provider) ? (
    <a href={connectUrl(connectOf(c), c.provider === "x")} className="btn btn-secondary btn-sm">
      Reconnect {accountName(c)}
    </a>
  ) : c.provider === "mastodon" ? (
    // Its own server's sign-in again; the server is part of the account.
    <a href={mastodonConnectUrl(mastodonServer(c))} className="btn btn-secondary btn-sm">
      Reconnect {accountName(c)}
    </a>
  ) : c.provider === "telegram" ? (
    // No sign-in page: Accounts opens the bot token form for this chat.
    <Link href={`/connections?reconnect=${encodeURIComponent(c.id)}`} className="btn btn-secondary btn-sm">
      Reconnect {accountName(c)}
    </Link>
  ) : (
    <Link href="/connections" className="btn btn-secondary btn-sm">
      Open Connections
    </Link>
  );
}

// Accounts that need reconnecting or soon will, each with what is wrong and a Reconnect link for owners and admins. Used on Home and in the post editor.
export function ReconnectNotice({ accounts, title, lead, canManage }: { accounts: Connection[]; title: string; lead: string; canManage: boolean }) {
  if (accounts.length === 0) return null;
  return (
    <section aria-label={title} className="card grid gap-2 border-signal/40 p-4">
      <p>
        <strong className="block">{title}</strong>
        <span className="text-ink-soft">{lead}</span>
      </p>
      <ul className="grid gap-2">
        {accounts.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="min-w-0">
              <NetworkAccount connection={c} />{" "}
              <span className="text-ink-soft">{attention(c) === "expiring" ? `stops working on ${endDate(c)}` : "needs reconnecting"}</span>
            </span>
            {canManage && <ReconnectAction connection={c} />}
          </li>
        ))}
      </ul>
      {!canManage && <p className="text-sm text-ink-soft">Ask a team owner or admin to reconnect it.</p>}
    </section>
  );
}

// The account's avatar from Bluesky's CDN, else its initial. Decorative: the name is always next to it.
export function Avatar({ connection: c, size = "size-10" }: { connection: Connection; size?: string }) {
  return <Picture url={c.avatar_url} name={accountName(c)} size={size} />;
}

// The avatar with its network's mark on the corner, so one name on two networks reads as two accounts.
export function NetworkAvatar({ connection: c, small = false }: { connection: Connection; small?: boolean }) {
  const platform = platformOf(c.provider);
  return (
    <span className="relative shrink-0">
      <Avatar connection={c} size={small ? "size-8" : "size-12"} />
      {platform && (
        <span
          className={`absolute -right-1 -bottom-1 grid ${small ? "size-4" : "size-5"} place-items-center rounded-full bg-paper ring-2 ring-paper`}
          style={{ color: platform.color }}
        >
          <PlatformIcon platform={platform} className={small ? "size-2.5" : "size-3.5"} />
        </span>
      )}
    </span>
  );
}

// A remote picture, else the name's initial on the neutral fill the badges use (canvas vanished on white paper): also when it fails to load, as Meta's signed CDN links expire.
export function Picture({ url, name, size, bg = "bg-ink/[0.06]" }: { url: string | null; name: string; size: string; bg?: string }) {
  const [broken, setBroken] = useState(false);
  const picture = broken ? null : safeAvatar(url);
  return picture ? (
    // eslint-disable-next-line @next/next/no-img-element -- a remote avatar, no Next image loader configured
    <img
      src={picture}
      alt=""
      width={40}
      height={40}
      // An account list can be long, and its pictures are not what the reader came for.
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      className={`${size} rounded-full`}
      onError={() => setBroken(true)}
    />
  ) : (
    <span aria-hidden="true" className={`grid ${size} place-items-center rounded-full ${bg} font-bold`}>
      {name.replace(/^@/, "").charAt(0).toUpperCase()}
    </span>
  );
}
