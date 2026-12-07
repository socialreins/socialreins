"use client";

import { useId, useMemo, useState } from "react";
import { platformName, publicPlatforms as platforms } from "@/components/platform-icons";
import { BLUESKY_MAX_BYTES, YOUTUBE_DESCRIPTION_BYTES, charCount, charLimit, limits, withinLimit, type Platform } from "@/lib/counts";

// The character counter of /tools/character-counter. One textarea, and the count for every network at once, using
// the same rules as the composer (lib/counts.ts). Nothing is sent anywhere: the text stays in this component.

const order = platforms.map((p) => p.id as Platform);
const over = "text-signal-deep";
const cell = "border-t border-ink/10 px-3 py-2 align-top";

// What the status cell says. A post can be inside its character count and still be refused: brain also caps a
// Bluesky post at 3,000 UTF-8 bytes and a YouTube description at 5,000, so say which measure it is over.
function status(r: { platform: Platform; count: number; limit: number; fits: boolean }) {
  if (r.fits) return "Fits";
  if (r.count > r.limit) return `${(r.count - r.limit).toLocaleString("en-US")} over`;
  const bytes = r.platform === "bluesky" ? BLUESKY_MAX_BYTES : YOUTUBE_DESCRIPTION_BYTES;
  return `${r.platform === "youtube" ? "Description " : ""}over ${bytes.toLocaleString("en-US")} bytes`;
}

export function CharacterCounter({ focus }: { focus?: Platform }) {
  const [text, setText] = useState("");
  const id = useId();
  const rows = useMemo(() => {
    const all = order.map((platform) => {
      const count = charCount(platform, text);
      const limit = charLimit(platform);
      return { platform, count, limit, fits: withinLimit(platform, text) };
    });
    // A network's own page puts that network first, so its count is the one the page is about.
    return focus ? [...all.filter((r) => r.platform === focus), ...all.filter((r) => r.platform !== focus)] : all;
  }, [text, focus]);
  const own = focus ? rows.find((r) => r.platform === focus) : undefined;
  const fitting = rows.filter((r) => r.fits).length;
  const typed = text.trim().length > 0;

  return (
    <div className="grid gap-5">
      <div className="grid gap-1.5">
        <label htmlFor={`${id}-text`} className="label">
          Your text
        </label>
        <textarea
          id={`${id}-text`}
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={8}
          spellCheck
          placeholder="Paste or type the post here."
          className="field resize-y font-mono text-[0.95rem]"
          aria-describedby={`${id}-hint`}
        />
        <p id={`${id}-hint`} className="hint">
          The text stays in this browser. Nothing is sent to a server or saved.
        </p>
      </div>

      <div>
        <p role="status" aria-live="polite" className="text-sm font-bold">
          {!typed
            ? "Type something to see each network's count."
            : own
              ? `Your text uses ${own.count.toLocaleString("en-US")} of ${own.limit.toLocaleString("en-US")} on ${platformName(own.platform)}, and ${own.fits ? "fits." : `${status(own).toLowerCase()}.`}`
              : `${fitting} of ${rows.length} networks fit this text.`}
        </p>
        <div className="mt-2 min-w-0 overflow-x-auto rounded-lg border border-ink/10 bg-paper">
          <table className="w-full border-collapse text-left text-[0.95rem]">
            <caption className="sr-only">Characters used of the limit for each network</caption>
            <thead>
              <tr>
                <th scope="col" className="px-3 py-3 font-display font-extrabold">
                  Network
                </th>
                <th scope="col" className="px-3 py-3 font-display font-extrabold">
                  Characters
                </th>
                <th scope="col" className="px-3 py-3 font-display font-extrabold">
                  Limit
                </th>
                <th scope="col" className="px-3 py-3 font-display font-extrabold">
                  Status
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.platform} className={r.platform === focus ? "bg-ink/[0.04]" : undefined}>
                  <th scope="row" className={`${cell} font-bold`}>
                    {platformName(r.platform)}
                  </th>
                  <td className={`${cell} tabular-nums ${r.fits ? "" : over}`}>{r.count.toLocaleString("en-US")}</td>
                  <td className={`${cell} tabular-nums text-ink-soft`}>{r.limit.toLocaleString("en-US")}</td>
                  <td className={`${cell} ${r.fits ? "text-ink-soft" : `${over} font-bold`}`}>{status(r)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="hint mt-2">
          Bluesky counts graphemes, so an emoji family is one character, and it also caps a post at{" "}
          {BLUESKY_MAX_BYTES.toLocaleString("en-US")} bytes, which a text full of emoji can reach first. X counts most characters as 1, CJK and
          emoji as 2, and every link as 23. TikTok counts UTF-16 code units. YouTube counts only the first line, which becomes the
          video&apos;s title, against its {limits.youtube.chars} characters, and its description against{" "}
          {YOUTUBE_DESCRIPTION_BYTES.toLocaleString("en-US")} bytes.
        </p>
      </div>
    </div>
  );
}
