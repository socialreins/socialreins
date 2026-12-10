"use client";

import { Tip } from "@/components/tip";
import { useEffect, useState } from "react";
import { isFailure } from "@/components/team-ui";
import { getShortLinks, SHORT_LINK_PREFIX, shortLinkText, type PostShortLink } from "@/lib/short-links";

// The composer's short links switch: the team's setting to start with (the post's own on an edit). brain makes the
// links when the post publishes; a post keeps the setting it was made with.
export function ShortLinksToggle({ on, onChange, team }: { on: boolean; onChange: (on: boolean) => void; team: boolean }) {
  return (
    <div className="grid gap-2">
      <div className="flex items-center gap-1">
        <label className="flex cursor-pointer items-center gap-2 text-sm font-bold">
          <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} />
          Shorten links and count clicks
        </label>
        <Tip label="short links">
          <p>{team ? "On for the team. Untick it to send this post's links as they are." : `Off for the team. Each web link goes out as a ${SHORT_LINK_PREFIX} link when the post publishes, and its clicks are counted.`}</p>
        </Tip>
      </div>
    </div>
  );
}

// A published post's short links with their clicks, on the post's own page. Asked only for a post that has some
// (`clicks` is null for a post without one), so a team without short links makes no call and sees nothing.
export function PostShortLinks({ postId, clicks, headingClass }: { postId: string; clicks?: number | null; headingClass: string }) {
  const has = clicks !== null && clicks !== undefined;
  const [got, setGot] = useState<{ postId: string; links: PostShortLink[] } | null>(null);
  // Read again when `clicks` changes: Refresh stats brings a new sum, and the list follows it.
  useEffect(() => {
    if (!has) return;
    let live = true;
    getShortLinks(postId).then((r) => live && setGot({ postId, links: isFailure(r) ? [] : r.links }));
    return () => {
      live = false;
    };
  }, [postId, has, clicks]);
  // The list read last stays while a newer one loads, but never under another post.
  const links = has && got?.postId === postId ? got.links : [];
  if (links.length === 0) return null;
  const id = `short-links-${postId}`;
  return (
    <section aria-labelledby={id} className="grid gap-3">
      <h3 id={id} className={headingClass}>
        Short links
      </h3>
      {/* relative: the table scrolls inside the section on a narrow screen instead of widening the page. */}
      <div className="relative overflow-x-auto rounded-lg border border-[var(--line)]">
        <table className="w-full min-w-[28rem] border-collapse text-sm">
          <thead>
            <tr className="text-left text-xs text-ink-soft">
              <th scope="col" className="px-3 py-2 font-semibold">Short link</th>
              <th scope="col" className="px-3 py-2 font-semibold">Goes to</th>
              <th scope="col" className="px-3 py-2 text-right font-semibold">Clicks</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--line-soft)]">
            {links.map((l) => (
              <tr key={l.code}>
                <th scope="row" className="px-3 py-2 text-left font-normal">
                  <code className="break-all">{shortLinkText(l.short_url)}</code>
                  {l.disabled && <span className="block text-xs text-ink-soft">Switched off</span>}
                </th>
                <td className="px-3 py-2">
                  <a href={l.url} target="_blank" rel="noopener noreferrer" className="break-all underline">
                    {l.url}
                  </a>
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{l.clicks.toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="hint">Clicks since the post went out. Crawlers and link previews are not counted, and nothing about a visitor is kept.</p>
    </section>
  );
}
