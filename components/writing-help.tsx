"use client";

import { useId, useState } from "react";
import { AiStopped, AiWait, useAiAsk } from "@/components/ai-wait";
import { platformName } from "@/components/platform-icons";
import { isFailure } from "@/components/team-ui";
import { Icon } from "@/components/ui";
import type { Platform } from "@/lib/posts";
import { askHelp, fixedInAiSettings, helpProblem, type Composed, type HelpTask } from "@/lib/writing-help";
import { TeamLink } from "@/components/team-link";

const asks: { task: HelpTask; label: string }[] = [
  { task: "ideas", label: "Caption ideas" },
  { task: "rewrite", label: "Rewrite for each network" },
  { task: "hashtags", label: "Hashtags" },
];

// AI writing help beside the post box. It only suggests: a suggestion goes into the post when the person
// picks it, and they edit it there before anything is posted. `onUse` puts a text in the main box,
// `onUseFor` in one network's own box (null when only one network is picked), `onAppend` adds to the end.
export function WritingHelp({
  text,
  platforms,
  limitOf,
  onUse,
  onUseFor,
  onAppend,
}: {
  text: string;
  platforms: Platform[];
  limitOf: (p: Platform) => number;
  onUse: (text: string) => void;
  onUseFor: ((p: Platform, text: string) => void) | null;
  onAppend: (text: string) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const { busy, stopped, ask: askAi, stop } = useAiAsk();
  const [asking, setAsking] = useState<HelpTask | null>(null);
  const [answer, setAnswer] = useState<{ task: HelpTask; got: Composed } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [toSettings, setToSettings] = useState(false);
  // Where the last pick went, so a pick into a network's own tab is not missed.
  const [put, setPut] = useState<string | null>(null);
  const empty = !text.trim();

  async function ask(task: HelpTask) {
    setAsking(task);
    setProblem(null);
    setPut(null);
    const r = await askAi((cancel) => askHelp(task, text, Object.fromEntries(platforms.map((p) => [p, limitOf(p)])), cancel));
    if (r === null) return;
    if (isFailure(r)) {
      setToSettings(fixedInAiSettings(r));
      return setProblem(helpProblem(r));
    }
    setAnswer({ task, got: r });
  }

  return (
    <div className="grid gap-2">
      <button type="button" className="btn btn-quiet btn-sm justify-self-start" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
        <Icon name="edit" className="size-4" />
        Writing help
      </button>
      {open && (
        <section id={id} aria-label="Writing help" className="card grid gap-2 p-3">
          <p className="hint">
            {empty ? "Write a draft or a topic in the post box first. " : ""}AI suggests from your draft, within each network&apos;s limit. Nothing goes in until you pick it, so read and edit it before you post.
          </p>
          <div className="flex flex-wrap gap-2">
            {asks.map(({ task, label }) => (
              <button key={task} type="button" className="btn btn-secondary btn-sm" disabled={empty || busy || (task === "rewrite" && platforms.length === 0)} onClick={() => ask(task)}>
                {busy && asking === task ? "Writing..." : label}
              </button>
            ))}
          </div>
          {busy && <AiWait onStop={stop} />}
          {stopped && <AiStopped />}
          {problem && (
            <p role="alert" className="waitlist-error">
              {problem}
              {toSettings && (
                <>
                  {" "}
                  <TeamLink href="/ai" className="font-bold underline">
                    AI settings
                  </TeamLink>
                </>
              )}
            </p>
          )}
          {answer && !problem && (
            <div role="status" className="grid gap-2">
              <ul className="grid gap-2">
                {answer.got.suggestions.map((s, i) => {
                  const where = s.platform ? platformName(s.platform) : null;
                  return (
                    <li key={`${s.platform}-${i}`} className="grid gap-1 rounded-lg border border-[var(--line)] p-2">
                      {where && <span className="text-xs font-bold">{where}</span>}
                      <p className="text-sm whitespace-pre-wrap">{s.text}</p>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm justify-self-start"
                        onClick={() => {
                          if (answer.task === "hashtags") onAppend(s.text);
                          else if (s.platform && onUseFor) onUseFor(s.platform, s.text);
                          else onUse(s.text);
                          setPut(s.platform && onUseFor && answer.task !== "hashtags" ? `Put in ${where}'s own text, on its tab. Edit it there before you post.` : "Put in the post. Edit it there before you post.");
                        }}
                      >
                        {answer.task === "hashtags" ? "Add to the post" : s.platform && onUseFor ? `Use for ${where}` : "Use in the post"}
                        {answer.task === "ideas" && <span className="sr-only"> (idea {i + 1})</span>}
                      </button>
                    </li>
                  );
                })}
              </ul>
              {put && <p className="hint">{put}</p>}
              {answer.got.dropped.length > 0 && (
                <p className="hint">No rewrite came back that fits {answer.got.dropped.map(platformName).join(", ")}. Ask again, or write that one yourself.</p>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
