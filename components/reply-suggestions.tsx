"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Failure } from "@/lib/auth";
import { getAi, MAX_FEEDBACK, suggestReplies } from "@/lib/ai";
import { isFailure, problemText } from "@/components/team-ui";
import { TeamLink } from "@/components/team-link";

const messages: Partial<Record<Failure, string>> = {
  ai_daily_cap: "The team's AI allowance for the last 24 hours is used up. Try again later.",
  no_ai_credits: "This month's AI replies and the team's AI credits are used up.",
  no_ai_key: "The team's own AI key is missing. An owner or admin can save one on the AI page.",
  ai_failed: "The AI gave no reply that could be sent. Try again.",
  ai_off: "AI is off for this team.",
  feature_off: "Comment replies are off for this team.",
  not_a_comment: "This kind of item doesn't take generated replies.",
  no_dm_access: "This account's app password doesn't allow DMs. Reconnect it with one that does.",
  outside_window: "Meta takes no message more than 24 hours after the person's last one.",
  x_reconnect_required: "Reconnect the X account: it was connected without the permission DMs need.",
  threads_no_dm: "Threads has no direct messages, so there is nothing to send.",
  youtube_no_dm: "YouTube has no DMs, so a comment takes only a public reply.",
  linkedin_no_dm: "LinkedIn gives apps no messages, so a comment takes only a public reply.",
  unsupported_platform: "This kind of item can't take a message.",
  invalid_feedback: `Keep the note under ${MAX_FEEDBACK} characters.`,
};

// Whether the team's Comment replies are on, the ask in flight and the last answer. The reader keeps the
// Generate replies button in the reply box's toolbar and the rows under it, so nothing else carries a card.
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
  // Asks for 3 to 5; once there are some, brain is asked for different ones and leaves these out, with the member's
  // note on what to change when there is one. Nothing is sent from here.
  async function ask(feedback = "") {
    setBusy(true);
    setProblem(null);
    const r = await suggestReplies(item, list, feedback);
    setBusy(false);
    if (isFailure(r)) setProblem(r);
    else setList(r.suggestions);
  }
  return { on, list, busy, problem, ask };
}

export type Suggestions = ReturnType<typeof useReplySuggestions>;
// What one row's Reply came to: sent, refused with the reason, or no clear answer (never retried blindly).
export type Suggested = { state: "sent" } | { state: "failed"; line: ReactNode } | { state: "unsure" };

type Row = { busy?: boolean; sent?: boolean; line?: ReactNode; unsure?: boolean; confirming?: boolean };

// The generated replies, as compact rows: Reply sends that text at once through the reader's own reply path,
// Use puts it in the box to edit, and Regenerate asks for new ones. A refusal says Not sent with its reason and
// a plain Retry; an unclear answer offers only Send again behind a confirm.
export function ReplySuggestions({
  suggestions,
  onReply,
  onUse,
}: {
  suggestions: Suggestions;
  onReply: (text: string) => Promise<Suggested>;
  onUse: (text: string) => void;
}) {
  const { list, busy, problem, ask } = suggestions;
  // Keyed by the text, so a new list never shows an old sent or failed line under a reply it was not about.
  const [rows, setRows] = useState<Record<string, Row>>({});
  if (!busy && list.length === 0 && !problem) return null;
  const sending = Object.values(rows).some((r) => r.busy);

  async function go(text: string) {
    setRows((r) => ({ ...r, [text]: { busy: true } }));
    const out = await onReply(text);
    setRows((r) => ({
      ...r,
      [text]: out.state === "sent" ? { sent: true, line: "Reply sent." } : out.state === "unsure" ? { line: "This may have been sent. Check the conversation before sending again.", unsure: true } : { line: <>Not sent. {out.line}</> },
    }));
  }

  return (
    <section aria-label="Reply suggestions" className="grid gap-2 rounded-xl border border-ink/10 bg-ink/[0.03] p-3 text-sm">
      <p className="text-ink-soft">AI writes them. Reply sends one; Use puts it in the box to edit.</p>
      {busy && (
        <p role="status" className="text-ink-soft">
          Writing...
        </p>
      )}
      {list.length > 0 && (
        <ul className="grid gap-2" aria-live="polite">
          {list.map((s, n) => {
            const row = rows[s] ?? {};
            return (
              <li key={`${n}-${s}`} className="grid gap-1 rounded-lg bg-paper px-3 py-2">
                <div className="flex items-start justify-between gap-3">
                  <p className="min-w-0 whitespace-pre-wrap break-words">{s}</p>
                  {!row.sent && (
                    <span className="flex shrink-0 items-center gap-2">
                      <button type="button" className="btn btn-primary btn-sm" disabled={sending || row.busy} onClick={() => go(s)} aria-label={`Reply with: ${s}`}>
                        {row.busy ? "Sending..." : "Reply"}
                      </button>
                      <button type="button" className="btn btn-quiet btn-sm" disabled={sending} onClick={() => onUse(s)} aria-label={`Use: ${s}`}>
                        Use
                      </button>
                    </span>
                  )}
                </div>
                {row.line && (
                  <p role={row.sent ? "status" : "alert"} className={`text-xs ${row.sent ? "text-ink-soft" : "font-bold text-signal-deep"}`}>
                    {row.line}
                  </p>
                )}
                {row.unsure &&
                  (row.confirming ? (
                    <p className="flex flex-wrap items-center gap-2 text-xs">
                      <span id={`again-${n}`}>It may have been sent already. Send again?</span>
                      <button type="button" className="font-bold underline decoration-2 underline-offset-4" aria-describedby={`again-${n}`} autoFocus disabled={sending} onClick={() => go(s)}>
                        Yes, send again
                      </button>
                      <button type="button" className="font-bold text-ink-soft hover:text-ink" onClick={() => setRows((r) => ({ ...r, [s]: { ...r[s], confirming: false } }))}>
                        Cancel
                      </button>
                    </p>
                  ) : (
                    <button type="button" className="justify-self-start text-xs font-bold underline decoration-2 underline-offset-4" disabled={sending} onClick={() => setRows((r) => ({ ...r, [s]: { ...r[s], confirming: true } }))}>
                      Send again
                    </button>
                  ))}
                {row.line && !row.sent && !row.unsure && (
                  <button type="button" className="justify-self-start text-xs font-bold underline decoration-2 underline-offset-4" disabled={sending} onClick={() => go(s)}>
                    Retry
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {list.length > 0 && <Regenerate busy={busy} disabled={busy || sending} onAsk={ask} />}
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

// Regenerate opens a small panel first: an optional note on what should change, then Regenerate or Cancel.
// Esc and Cancel close it and give the focus back to the button; the note is kept until a regenerate uses it.
function Regenerate({ busy, disabled, onAsk }: { busy: boolean; disabled: boolean; onAsk: (feedback: string) => void }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const opener = useRef<HTMLButtonElement>(null);
  const close = () => {
    setOpen(false);
    opener.current?.focus();
  };
  function submit() {
    onAsk(note);
    setNote("");
    close();
  }
  return (
    <div className="grid gap-2 justify-self-start">
      <button ref={opener} type="button" className="btn btn-secondary btn-sm justify-self-start" disabled={disabled} aria-expanded={open} aria-controls="regenerate-panel" onClick={() => setOpen(!open)}>
        {busy ? "Writing..." : "Regenerate"}
      </button>
      {open && (
        // Not a <form>: it sits inside the reply box's form, and a nested submit would send the reply.
        <div
          id="regenerate-panel"
          role="form"
          aria-label="Regenerate replies"
          onKeyDown={(e) => {
            // Its keys stay its own: a letter typed here is not the page's shortcut, and Esc closes only this.
            e.stopPropagation();
            if (e.key === "Escape") close();
            else if (e.key === "Enter" && !e.shiftKey && !disabled) {
              e.preventDefault();
              submit();
            }
          }}
          className="grid w-full max-w-sm gap-2 rounded-lg border border-ink/10 bg-paper p-3"
        >
          <label htmlFor="regenerate-note" className="text-xs font-bold">
            What should change? <span className="font-normal text-ink-soft">(optional)</span>
          </label>
          <textarea id="regenerate-note" rows={2} maxLength={MAX_FEEDBACK} className="field text-sm" placeholder="e.g. shorter, mention the free plan" value={note} autoFocus onChange={(e) => setNote(e.target.value)} />
          <span className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary btn-sm" disabled={disabled} onClick={submit}>
              Regenerate
            </button>
            <button type="button" className="btn btn-quiet btn-sm" onClick={close}>
              Cancel
            </button>
          </span>
        </div>
      )}
    </div>
  );
}
