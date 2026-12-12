"use client";

import { useRef } from "react";
import { PlatformIcon, platformOf } from "@/components/platform-icons";
import { Icon } from "@/components/ui";

// What each network's API lets an app do with a list of posts (a playlist), as the networks' own documentation says
// (read in December 2026). Only YouTube can make one and fill it; Meta lets an app read a Facebook Page's playlists and
// nothing more. On the rest the list still keeps the posts in order here, as Part 1, Part 2 and so on.
type Level = "yes" | "read" | "no";
const rows: { id: string; level: Level; what: string }[] = [
  { id: "youtube", level: "yes", what: "Makes the playlist, adds each video in order as it publishes, and keeps its title, description and privacy." },
  { id: "facebook", level: "read", what: "Meta lets an app read a Page's playlists, but not make or change one, or add a video to it." },
  { id: "instagram", level: "no", what: "Meta's Instagram API has no playlist, series or collection." },
  { id: "threads", level: "no", what: "Meta's Threads API has no list or collection." },
  { id: "tiktok", level: "no", what: "TikTok's posting API has no playlist." },
  { id: "x", level: "no", what: "X's API has lists of accounts, not an ordered list of posts." },
  { id: "linkedin", level: "no", what: "LinkedIn's API has no ordered list of posts." },
  { id: "bluesky", level: "no", what: "Bluesky has no list of posts, only lists of people." },
  { id: "pinterest", level: "no", what: "Pinterest has boards, which are not an ordered series." },
  { id: "mastodon", level: "no", what: "Mastodon's lists hold accounts, not an ordered list of posts." },
];
const label: Record<Level, string> = { yes: "Supported", read: "Read only", no: "Not supported" };
const tone: Record<Level, string> = {
  yes: "bg-emerald-100 text-emerald-900",
  read: "bg-amber-100 text-amber-900",
  no: "bg-ink/10 text-ink-soft",
};

// A button that opens a native dialog saying which networks can have a list of their own, so it is clear which API does
// and which does not. Esc or a click on the veil closes it, and the focus goes back to the button.
export function ListSupport() {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" className="btn btn-quiet btn-sm" onClick={() => ref.current?.showModal()}>
        <Icon name="info" className="size-4" />
        Which networks support lists?
      </button>
      <dialog
        ref={ref}
        aria-labelledby="list-support-title"
        onClick={(e) => e.target === ref.current && ref.current?.close()}
        className="shortcuts app-root m-auto max-h-[calc(100dvh-2rem)] w-[min(40rem,calc(100vw-2rem))] overscroll-contain overflow-y-auto rounded-2xl bg-paper p-0 text-ink shadow-2xl backdrop:bg-ink/40"
      >
        <div className="grid gap-4 p-5 sm:p-7">
          <div className="flex items-start justify-between gap-3">
            <div className="grid gap-1">
              <h2 id="list-support-title" className="font-display text-2xl font-extrabold tracking-tight">
                Which networks support lists?
              </h2>
              <p className="text-sm text-ink-soft">
                A list puts posts in order, as Part 1, Part 2 and so on. Only some networks let an app make a list of its own. On the others the order is kept here.
              </p>
            </div>
            <button type="button" className="icon-btn shrink-0" aria-label="Close" onClick={() => ref.current?.close()}>
              <Icon name="close" />
            </button>
          </div>
          <ul className="grid divide-y divide-ink/10 rounded-xl border border-ink/10">
            {rows.map((r) => {
              const p = platformOf(r.id)!;
              return (
                <li key={r.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1 p-3">
                  <PlatformIcon platform={p} className="mt-0.5 size-5" />
                  <div className="grid gap-0.5">
                    <strong>{p.name}</strong>
                    <p className="text-sm text-ink-soft">{r.what}</p>
                  </div>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold whitespace-nowrap ${tone[r.level]}`}>{label[r.level]}</span>
                </li>
              );
            })}
          </ul>
          <p className="hint">When a network adds list support to its API, it is added here and in the list.</p>
        </div>
      </dialog>
    </>
  );
}
