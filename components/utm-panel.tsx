"use client";

import { Tip } from "@/components/tip";
import { useEffect, useId, useState } from "react";
import { isFailure } from "@/components/team-ui";
import { platformName } from "@/components/platform-icons";
import type { Platform } from "@/lib/counts";
import { linksOf, previewUtm, utmOut, utmValueOk, type UtmTemplate } from "@/lib/utm";

// The composer's link tags: a switch (the team's setting to start with), an optional campaign for this post, and what each
// network's links will look like. brain tags them when the post publishes; this only shows it.
export type UtmForm = { on: boolean; campaign: string };

export function UtmPanel({ form, onChange, team, texts, listId }: { form: UtmForm; onChange: (f: UtmForm) => void; team: UtmTemplate; texts: { platform: Platform; text: string }[]; listId?: string }) {
  const id = useId();
  const campaignOk = utmValueOk(form.campaign);
  const linked = texts.filter((t) => linksOf(t.text).length > 0);
  const key = JSON.stringify([form, linked, listId]);
  const [shown, setShown] = useState<{ key: string; rows: { platform: Platform; before: string[]; after: string[] }[] } | null>(null);
  useEffect(() => {
    if (!form.on || !campaignOk || linked.length === 0) return;
    let stale = false;
    const timer = setTimeout(async () => {
      const own = utmOut(form.on, form.campaign, team) ?? { on: form.on };
      // One call for each distinct text; most posts have one.
      const texts = [...new Set(linked.map((t) => t.text))];
      const rows: { platform: Platform; before: string[]; after: string[] }[] = [];
      for (const text of texts) {
        const platforms = linked.filter((t) => t.text === text).map((t) => t.platform);
        const r = await previewUtm({ text, platforms, utm: own, list_id: listId || undefined });
        if (stale) return;
        if (isFailure(r)) return setShown(null);
        for (const p of platforms) rows.push({ platform: p, before: linksOf(text), after: linksOf(r.previews[p] ?? text) });
      }
      setShown({ key, rows });
    }, 500);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
    // `key` carries every input of the call.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const rows = form.on && shown?.key === key ? shown.rows : [];
  return (
    <div className="grid gap-2">
      <div className="flex items-center gap-1">
        <label className="flex cursor-pointer items-center gap-2 text-sm font-bold">
          <input type="checkbox" checked={form.on} onChange={(e) => onChange({ ...form, on: e.target.checked })} />
          Tag links with UTM parameters
        </label>
        <Tip label="UTM parameters">
          <p>{team.on ? "On for the team. Untick it to leave this post's links as written." : "Off for the team. Each network's links get its name as utm_source when the post publishes."}</p>
        </Tip>
      </div>
      {form.on && (
        <div className="grid gap-1 pl-6">
          <label htmlFor={`${id}-campaign`} className="text-sm font-bold">
            Campaign for this post
          </label>
          <input
            id={`${id}-campaign`}
            className="field"
            value={form.campaign}
            maxLength={100}
            placeholder={team.campaign ?? "The name of the list, if the post has one"}
            aria-invalid={!campaignOk || undefined}
            aria-describedby={`${id}-note`}
            onChange={(e) => onChange({ ...form, campaign: e.target.value })}
          />
          <p id={`${id}-note`} className="hint">
            {campaignOk ? "Optional. Saved in lower case with dashes." : "Use letters or digits."}
          </p>
          {linked.length === 0 && <p className="hint">Nothing to tag yet: no web link in the text.</p>}
          {rows.length > 0 && (
            <details className="hint" open>
              <summary className="cursor-pointer select-none font-bold">Links as each network gets them</summary>
              <ul className="mt-1 grid gap-2">
                {rows.map((r) => (
                  <li key={r.platform} className="grid gap-0.5">
                    <span className="font-bold">{platformName(r.platform)}</span>
                    {r.after.map((l, i) => (
                      <code key={i} className="break-all">
                        {l}
                        {l === r.before[i] && " (as written)"}
                      </code>
                    ))}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </div>
  );
}
