"use client";

import { useEffect, useState } from "react";
import type { Failure } from "@/lib/auth";
import { getAi, suggestReplies } from "@/lib/ai";
import { isFailure, problemText } from "@/components/team-ui";
import { TeamLink } from "@/components/team-link";

const messages: Partial<Record<Failure, string>> = {
  ai_daily_cap: "The team's AI allowance for the last 24 hours is used up. Try again later.",
  no_ai_credits: "This month's AI replies and the team's AI credits are used up.",
  no_ai_key: "The team's own AI key is missing. An owner or admin can save one on the AI page.",
  ai_failed: "The AI gave no reply that could be sent. Try again.",
  ai_off: "AI is off for this team.",
  feature_off: "Comment replies are off for this team.",
};

// One comment's reply suggestions: whether the team's Comment replies are on, the ask in flight and the last answer.
// The reader keeps the button in the reply box's toolbar and the panel under the box, so neither carries a card.
export function useReplySuggestions(item: string) {
  const [on, setOn] = useState(false);
  const [list, setList] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Failure | null>(null);
  useEffect(() => {
    let live = true;
    getAi().then((s) => {
      if (live) setOn(!isFailure(s) && s.source !== "off" && s.features.comment_replies.mode !== "off");
    });
    return () => {
      live = false;
    };
  }, []);
  // Asks for 3 to 5, or for different ones once there are some. Nothing is sent from here.
  async function ask() {
    setBusy(true);
    setProblem(null);
    const r = await suggestReplies(item, list);
    setBusy(false);
    if (isFailure(r)) setProblem(r);
    else setList(r.suggestions);
  }
  return { on, list, busy, problem, ask };
}

export type Suggestions = ReturnType<typeof useReplySuggestions>;

// The panel, shown only once the box has suggestions or the ask is on its way: the AI note, the list and Use.
export function ReplySuggestions({ suggestions, onUse }: { suggestions: Suggestions; onUse: (text: string) => void }) {
  const { list, busy, problem } = suggestions;
  if (!busy && list.length === 0 && !problem) return null;
  return (
    <section aria-label="Reply suggestions" className="grid gap-2 rounded-xl bg-ink/5 p-3 text-sm">
      <p className="text-ink-soft">AI writes them; nothing is sent until you send it.</p>
      {busy && (
        <p role="status" className="text-ink-soft">
          Writing...
        </p>
      )}
      {list.length > 0 && (
        <ul className="grid gap-2" aria-live="polite">
          {list.map((s) => (
            <li key={s} className="flex items-start justify-between gap-2 rounded-md bg-paper p-2">
              <p className="whitespace-pre-wrap break-words">{s}</p>
              <button type="button" className="btn btn-quiet btn-sm shrink-0" onClick={() => onUse(s)} aria-label={`Use: ${s}`}>
                Use
              </button>
            </li>
          ))}
        </ul>
      )}
      {problem && (
        <p role="alert" className="waitlist-error">
          {messages[problem] ?? problemText(problem)}{" "}
          {(problem === "no_ai_key" || problem === "ai_daily_cap") && (
            <TeamLink href="/ai" className="font-bold underline">
              AI settings
            </TeamLink>
          )}
        </p>
      )}
    </section>
  );
}
