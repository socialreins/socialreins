"use client";

import { useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { Failure } from "@/lib/auth";
import { relativeTime } from "@/lib/inbox";
import {
  costText,
  deleteLine,
  evidenceText,
  getLearning,
  isLimited,
  learningProblems,
  leftOutText,
  lineToRule,
  nextRunText,
  resultText,
  runCostText,
  runFailure,
  runLearning,
  saveSchedule,
  scheduleLocked,
  scheduleName,
  statusText,
  triggerText,
  updateLine,
  waitText,
  type LearnedLine,
  type Learning,
  type LearningRun,
  type LearningSummary,
  type LinePatch,
  type ScheduleName,
} from "@/lib/reply-learning";
import { oneLine, type Rule } from "@/lib/reply-setup";
import { isFailure, Status, useAction } from "@/components/team-ui";
import { Icon, LoadFailed, Skeleton, type IconName } from "@/components/ui";

// How often a run that is going on is asked about, and for how long before the page stops waiting for it.
const POLL_MS = 3000;
const MAX_POLLS = 100;
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
// "2 days ago", and "just now" for under a minute.
const ago = (iso: string) => relativeTime(iso).replace(/^now$/, "just now");
const notices: Record<NonNullable<LearningSummary["notice"]>, string> = {
  skipped_no_credits: "Last run skipped: no AI credits.",
  failed: "The last run failed.",
};

// What the team's AI replies learned, on the AI page under Reply instructions: the lines, the schedule and Update now.
// `onRuled` hands the level's rules on after a line became one, so the rules list shows it.
export function TeamLearned({ canWrite, notice, onRuled }: { canWrite: boolean; notice: LearningSummary["notice"]; onRuled: (rules: Rule[]) => void }) {
  // undefined: loading.
  const [l, setL] = useState<Learning | Failure | undefined>(undefined);
  useEffect(() => {
    getLearning().then(setL);
  }, []);
  return (
    <section id="learned" aria-labelledby="learned-heading" className="grid scroll-mt-20 gap-4">
      <h2 id="learned-heading" className="font-display text-xl font-extrabold tracking-tight">
        Learned
      </h2>
      {l === undefined ? (
        <Skeleton className="h-24 w-full" />
      ) : isFailure(l) ? (
        <LoadFailed
          what="learned lines"
          retry={() => {
            setL(undefined);
            getLearning().then(setL);
          }}
        >
          The learned lines couldn&apos;t be loaded.
        </LoadFailed>
      ) : (
        <Learned initial={l} canWrite={canWrite} notice={notice} onRuled={onRuled} labelledBy="learned-heading" />
      )}
    </section>
  );
}

// One set's own learned lines, in its AI replies on the Sets page. A set that follows the team has none and shows nothing;
// the schedule and Update now are the team's.
export function SetLearned({ set, canWrite, onRuled }: { set: { id: string; name: string }; canWrite: boolean; onRuled: (rules: Rule[]) => void }) {
  const id = useId();
  const [l, setL] = useState<Learning | Failure | undefined>(undefined);
  useEffect(() => {
    getLearning(set.id).then(setL);
  }, [set.id]);
  if (l === undefined || (!isFailure(l) && !l.has_level)) return null;
  return (
    <div className="grid gap-3">
      <p id={id} className="label">
        Learned
      </p>
      {isFailure(l) ? <p className="hint">The learned lines couldn&apos;t be loaded.</p> : <Learned initial={l} canWrite={canWrite} notice={null} onRuled={onRuled} labelledBy={id} />}
    </div>
  );
}

// The per-line actions, as icon buttons: `pressed` for the ones that stay on.
type LineButton = { key: "right" | "wrong" | "pin" | "edit" | "rule" | "delete"; icon: IconName; label: string; title?: string; pressed?: boolean };
const lineButtons = (line: LearnedLine): LineButton[] => [
  { key: "right", icon: "thumbUp", label: "Right", pressed: line.verdict === "right" },
  { key: "wrong", icon: "thumbDown", label: "Wrong", pressed: line.verdict === "wrong" },
  { key: "pin", icon: "pin", label: "Pin", title: line.pinned ? "Unpin" : "Pin", pressed: line.pinned },
  { key: "edit", icon: "edit", label: "Edit" },
  { key: "rule", icon: "lists", label: "Make it a rule" },
  { key: "delete", icon: "trash", label: "Delete" },
];

// The list both levels share, with what a run last changed and the last runs. The team's adds the schedule, what a run
// costs and Update now. A member reads the same without the buttons.
function Learned({
  initial,
  canWrite,
  notice,
  onRuled,
  labelledBy,
}: {
  initial: Learning;
  canWrite: boolean;
  notice: LearningSummary["notice"];
  onRuled: (rules: Rule[]) => void;
  labelledBy: string;
}) {
  const id = useId();
  const [l, setL] = useState(initial);
  // A run ended while the page was open: its own line says how, so the notice about the one before goes.
  const [ran, setRan] = useState(false);
  const [open, setOpen] = useState<"changes" | "history" | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [text, setText] = useState("");
  // Counts up when the wait for Update now is over, to draw the button again.
  const [, setTick] = useState(0);
  const alive = useRef(true);
  const editRef = useRef<HTMLInputElement>(null);
  const action = useAction();
  const busy = action.busy !== null;
  const set = l.set_id ?? undefined;
  const { schedule } = l;
  const until = schedule?.update_now_at ?? null;
  const wait = waitText(until);
  // A run someone else started (the schedule, another tab): ask again until it ends, without a word.
  const watching = l.running && action.busy !== "run";

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    if (!watching) return;
    const timer = setTimeout(() => getLearning(set).then((r) => !isFailure(r) && setL(r)), POLL_MS);
    return () => clearTimeout(timer);
  }, [watching, l, set]);
  useEffect(() => {
    if (!until) return;
    const timer = setTimeout(() => setTick((n) => n + 1), Math.max(0, Date.parse(until) - Date.now()) + 500);
    return () => clearTimeout(timer);
  }, [until]);

  const patch = (key: string, line: LearnedLine, p: LinePatch, done?: string) =>
    action.run(`${key}:${line.id}`, () => updateLine(line.id, p), (r) => {
      setL(r);
      setEditing(null);
      return done;
    });

  function edit(line: LearnedLine | null) {
    const was = editing;
    flushSync(() => {
      setEditing(line?.id ?? null);
      setText(line?.text ?? "");
    });
    if (line) editRef.current?.focus();
    // Giving up puts the focus back on the line's Edit button.
    else if (was) document.getElementById(`${id}-edit-${was}`)?.focus();
  }
  function saveEdit(line: LearnedLine) {
    const next = oneLine(text);
    if (next === line.text) return edit(null);
    patch("edit", line, { text: next }, "Saved.");
  }

  // Update now: start the run, then ask until it ends and say what it did. A run already going on is waited for too.
  const update = () =>
    action.run(
      "run",
      async (): Promise<Learning | Failure> => {
        const started = await runLearning();
        if (isLimited(started)) {
          // The answer names when it may be used again.
          const r = await getLearning();
          if (!isFailure(r)) setL(r);
          return "rate_limited";
        }
        if (isFailure(started) && started !== "running") return started;
        let now = isFailure(started) ? null : started;
        if (now) setL(now);
        for (let n = 0; n < MAX_POLLS && (!now || now.running); n++) {
          await sleep(POLL_MS);
          if (!alive.current) return "error";
          const r = await getLearning();
          if (isFailure(r)) return r;
          now = r;
          setL(r);
        }
        if (!now) return "error";
        setRan(true);
        return (now.running ? null : runFailure(now.last_run)) ?? now;
      },
      (r) => resultText(r.running ? { status: "running", reason: null, changes: { added: [], removed: [], reworded: [] } } : r.last_run),
    );

  function press(key: LineButton["key"], line: LearnedLine) {
    switch (key) {
      case "right":
      case "wrong":
        return patch(key, line, { verdict: line.verdict === key ? "none" : key });
      case "pin":
        return patch(key, line, { pinned: !line.pinned });
      case "edit":
        return edit(line);
      case "rule":
        return action.run(`rule:${line.id}`, () => lineToRule(line.id), (r) => {
          setL(r.learning);
          onRuled(r.rules);
          return "Now a rule.";
        });
      case "delete":
        return action.run(`delete:${line.id}`, () => deleteLine(line.id), (r) => {
          setL(r);
          return "Deleted.";
        });
    }
  }

  const updateButton = canWrite && schedule && (
    <button type="button" className="btn btn-secondary btn-sm" disabled={busy || l.running || !l.learn || wait !== ""} title={wait ? `Again in ${wait}` : undefined} onClick={update}>
      {action.busy === "run" || l.running ? "Updating..." : "Update now"}
    </button>
  );
  const changed = l.last_change;
  const panel = (name: "changes" | "history", label: string) => (
    <button
      type="button"
      className="flex items-center gap-1 rounded-md font-medium hover:text-ink"
      aria-expanded={open === name}
      aria-controls={`${id}-${name}`}
      onClick={() => setOpen((o) => (o === name ? null : name))}
    >
      {label}
      <Icon name="down" className={`size-4 ${open === name ? "rotate-180" : ""}`} />
    </button>
  );

  return (
    <div className="grid gap-4">
      {notice && !ran && (
        <p className="flex items-center gap-1.5 text-sm font-medium">
          <Icon name="warning" className="size-4 text-signal-deep" />
          {notices[notice]}
        </p>
      )}
      {!l.learn && <p className="hint">{canWrite ? "Learning is off. Turn on Learn from our replies above." : "Learning is off."}</p>}
      {l.lines.length === 0 ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="hint">No lines yet. They appear after the first run.</p>
          {updateButton}
        </div>
      ) : (
        <ul aria-labelledby={labelledBy} className="grid gap-2">
          {l.lines.map((line) => {
            const why = leftOutText(line);
            const marks = [line.pinned && "Pinned", line.verdict === "right" && "Right", line.verdict === "wrong" && "Wrong"].filter((m): m is string => !!m);
            return (
              <li key={line.id} className="flex flex-col gap-1.5 sm:flex-row sm:items-start sm:gap-3">
                {editing === line.id ? (
                  <>
                    <input
                      ref={editRef}
                      className="field min-w-0 flex-1"
                      aria-label="Line"
                      maxLength={l.limits.line_chars}
                      value={text}
                      disabled={busy}
                      onChange={(e) => setText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") saveEdit(line);
                        if (e.key === "Escape") edit(null);
                      }}
                      aria-invalid={action.problem === "invalid_line" || undefined}
                    />
                    <div className="flex shrink-0 gap-1.5">
                      <button type="button" className="btn btn-primary btn-sm" disabled={busy || !oneLine(text)} onClick={() => saveEdit(line)}>
                        Save
                      </button>
                      <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => edit(null)}>
                        Cancel
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="grid min-w-0 flex-1 gap-0.5 sm:pt-1">
                      <p className={`break-words text-sm ${line.in_prompt ? "" : "text-ink-soft"}`}>{line.text}</p>
                      {why && <p className="hint break-words">{why}</p>}
                      {!canWrite && marks.length > 0 && (
                        <p className="flex flex-wrap gap-1.5">
                          {marks.map((m) => (
                            <span key={m} className="badge tone">
                              {m}
                            </span>
                          ))}
                        </p>
                      )}
                    </div>
                    {canWrite && (
                      <div className="flex shrink-0 flex-wrap gap-1.5">
                        {lineButtons(line).map((b) => (
                          <button
                            key={b.key}
                            id={b.key === "edit" ? `${id}-edit-${line.id}` : undefined}
                            type="button"
                            className="icon-btn aria-pressed:bg-ink aria-pressed:text-paper"
                            disabled={busy}
                            aria-label={`${b.label}: ${line.text}`}
                            aria-pressed={b.pressed}
                            title={b.title ?? b.label}
                            onClick={() => press(b.key, line)}
                          >
                            <Icon name={b.icon} />
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {(changed || l.history.length > 0) && (
        <div className="grid gap-2">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-soft">
            {changed && <p>Changed {ago(changed.finished_at ?? changed.started_at)}</p>}
            {changed && panel("changes", "What changed")}
            {l.history.length > 0 && panel("history", "History")}
          </div>
          {changed && (
            <ul id={`${id}-changes`} hidden={open !== "changes"} aria-label="What changed" className="grid gap-1.5">
              {changed.changes.added.map((t, n) => (
                <Change key={`a${n}`} word="Added" text={t} />
              ))}
              {changed.changes.removed.map((t, n) => (
                <Change key={`r${n}`} word="Removed" text={t} />
              ))}
              {changed.changes.reworded.map((r, n) => (
                <Change key={`w${n}`} word="Reworded" text={r.to} was={r.from} />
              ))}
            </ul>
          )}
          {l.history.length > 0 && (
            <ul id={`${id}-history`} hidden={open !== "history"} aria-label="History" className="grid gap-1 text-sm">
              {l.history.map((run) => (
                <li key={run.id}>{runLine(run)}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      {schedule && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          {canWrite ? (
            <>
              <label htmlFor={`${id}-schedule`} className="label">
                Schedule
              </label>
              <select
                id={`${id}-schedule`}
                className="field w-auto"
                value={schedule.schedule}
                disabled={busy || l.running || !l.learn}
                onChange={(e) => {
                  const next = e.target.value as ScheduleName;
                  action.run("schedule", () => saveSchedule(next), (s) => {
                    setL((x) => ({ ...x, schedule: s }));
                    return "Saved.";
                  });
                }}
              >
                {(Object.keys(scheduleName) as ScheduleName[]).map((s) => {
                  const locked = !schedule.allowed.includes(s) && s !== schedule.schedule;
                  return (
                    <option key={s} value={s} disabled={locked} title={locked ? scheduleLocked(s) : undefined}>
                      {scheduleName[s]}
                      {locked && ` (${scheduleLocked(s).toLowerCase()})`}
                    </option>
                  );
                })}
              </select>
            </>
          ) : (
            <p className="text-sm">
              Schedule: <span className="font-bold">{scheduleName[schedule.schedule] ?? schedule.schedule}</span>
            </p>
          )}
          <p className="hint">{[costText(schedule.cost, schedule.schedule), nextRunText(schedule, l.learn)].filter(Boolean).join(". ")}</p>
          {l.lines.length > 0 && updateButton}
        </div>
      )}
      <Status problem={action.problem} done={action.done} overrides={learningProblems(l.limits.line_chars, wait)} />
    </div>
  );
}

function Change({ word, text, was }: { word: string; text: string; was?: string }) {
  return (
    <li className="flex items-start gap-2 text-sm">
      <span className="badge tone shrink-0">{word}</span>
      <span className="min-w-0 break-words">
        {text}
        {was && <span className="block text-ink-soft">Was: {was}</span>}
      </span>
    </li>
  );
}

// "7 Dec, Scheduled: 2 lines added. 12 examples, 3 new. 1 AI call."
const runLine = (run: LearningRun) => `${day(run.started_at)}, ${triggerText(run.trigger)}: ${statusText(run)}. ${evidenceText(run.evidence)}. ${runCostText(run)}.`;
