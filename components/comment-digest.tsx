"use client";

import { useId } from "react";
import type { Team } from "@/lib/auth";
import { setCommentDigest } from "@/lib/teams";
import { Status, useAction } from "@/components/team-ui";

export type Digest = "weekly" | "daily" | "off";

// How the team hears of the comments and mentions nobody has answered: one mail to its owners and admins, weekly unless the team
// chooses otherwise (brain sends it at 08:00 UTC). Saved the moment one is picked. Used by Team settings and the welcome page.
const choices: { value: Digest; label: string; saved: string }[] = [
  { value: "weekly", label: "Once a week (recommended)", saved: "You will get one email a week." },
  { value: "daily", label: "Every day", saved: "You will get an email every day there is something waiting." },
  { value: "off", label: "Never", saved: "You will get no emails about waiting comments." },
];

export const digestOf = (team: Team): Digest => (team.comment_digest === "daily" || team.comment_digest === "off" ? team.comment_digest : "weekly");

export function CommentDigestChoice({ team, onChanged }: { team: Team; onChanged: (t: Team) => void }) {
  const { busy, problem, done, run } = useAction();
  const name = useId();
  const now = digestOf(team);
  return (
    <fieldset className="grid gap-2" disabled={busy !== null}>
      <legend className="sr-only">How often to email about waiting comments</legend>
      {choices.map((c) => (
        <label key={c.value} className="flex cursor-pointer items-center gap-2 font-medium">
          <input
            type="radio"
            name={name}
            checked={now === c.value}
            onChange={() => run("digest", () => setCommentDigest(c.value), (t) => {
              onChanged(t);
              return c.saved;
            })}
          />
          {c.label}
        </label>
      ))}
      <Status problem={problem} done={done} />
    </fieldset>
  );
}
