"use client";

import { useId, useMemo, useState } from "react";
import { platformName, platforms } from "@/components/platform-icons";
import { charCount, charLimit, limits, type Platform } from "@/lib/counts";

// The character counter of /tools/character-counter. One textarea, and the count for every network at once, using
// the same rules as the composer (lib/counts.ts). Nothing is sent anywhere: the text stays in this component.

const order = platforms.map((p) => p.id as Platform);
const over = "text-signal-deep";
const cell = "border-t border-ink/10 px-3 py-2 align-top";

export function CharacterCounter() {
  const [text, setText] = useState("");
  const id = useId();
  const rows = useMemo(
    () =>
      order.map((platform) => {
        const count = charCount(platform, text);
        const limit = charLimit(platform);
        return { platform, count, limit, fits: count <= limit };
      }),
    [text],
  );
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
          {typed ? `${fitting} of ${rows.length} networks fit this text.` : "Type something to see each network's count."}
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
                <tr key={r.platform}>
                  <th scope="row" className={`${cell} font-bold`}>
                    {platformName(r.platform)}
                  </th>
                  <td className={`${cell} tabular-nums ${r.fits ? "" : over}`}>{r.count.toLocaleString("en-US")}</td>
                  <td className={`${cell} tabular-nums text-ink-soft`}>{r.limit.toLocaleString("en-US")}</td>
                  <td className={`${cell} ${r.fits ? "text-ink-soft" : `${over} font-bold`}`}>
                    {r.fits ? "Fits" : `${(r.count - r.limit).toLocaleString("en-US")} over`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="hint mt-2">
          Bluesky counts graphemes, so an emoji family is one character. X counts most characters as 1, CJK and emoji as 2, and every link as 23.
          TikTok counts UTF-16 code units. YouTube counts only the first line, which becomes the video&apos;s title, against its{" "}
          {limits.youtube.chars} characters.
        </p>
      </div>
    </div>
  );
}
