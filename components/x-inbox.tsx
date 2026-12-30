"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Dialog } from "@/components/dialog";
import { isFailure, problemText } from "@/components/team-ui";
import { connectUrl } from "@/lib/connections";
import type { Item } from "@/lib/inbox";
import { everyText, getXInbox, isRefusal, POLL_CHOICES, resumeXInbox, setXInbox, usd, xAction, xMessages, type XAction, type XInbox } from "@/lib/x-inbox";

// Connecting X again, asking for the inbox's scopes too (the plain connect leaves them out, so an X app that does not allow DMs still connects).
const inboxConnect = () => connectUrl("x", true);
const said = (r: unknown): ReactNode => (isRefusal(r) ? (r.message ?? xMessages[r.code] ?? "X refused it.") : problemText(r as never));

// An X account's inbox settings, inside its settings dialog. Off by default: X bills every post, user and DM it returns,
// so the team turns reading on, picks how often and what the account may spend a month, and sees what that costs.
export function XInboxSettings({ id, canManage }: { id: string; canManage: boolean }) {
  const [state, setState] = useState<XInbox | null>(null);
  const [problem, setProblem] = useState<ReactNode>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [post, setPost] = useState(false);
  const [reply, setReply] = useState(false);
  const [on, setOn] = useState(false);
  const [dms, setDms] = useState(false);
  const [every, setEvery] = useState(60);
  const [budget, setBudget] = useState("2");

  function show(s: XInbox) {
    setState(s);
    setPost(s.post);
    setReply(s.reply);
    setOn(s.enabled);
    setDms(s.read_dms);
    setEvery(s.poll_minutes);
    setBudget(String(s.budget_usd));
  }
  useEffect(() => {
    let live = true;
    getXInbox(id).then((r) => {
      if (!live) return;
      if (isFailure(r) || isRefusal(r)) setProblem(<>The inbox settings couldn&apos;t be read. {said(r)}</>);
      else show(r);
    });
    return () => {
      live = false;
    };
  }, [id]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setSaved(false);
    // A "$5" or "5,50" would go to brain as null, which keeps the old budget while this says Saved.
    const { min_budget_usd: low, max_budget_usd: high } = state!.limits;
    const dollars = /^\d+(\.\d{1,2})?$/.test(budget.trim()) ? Number(budget) : NaN;
    if (!(dollars >= low && dollars <= high)) return setProblem(`Write the budget as a number of dollars, from ${usd(low)} to ${usd(high)}, for example 5 or 2.50.`);
    setBusy(true);
    setProblem(null);
    const r = await setXInbox(id, { post, reply: on && reply, enabled: on, read_dms: on && dms && state!.can_read_dms, poll_minutes: every, budget_usd: dollars });
    setBusy(false);
    if (isFailure(r) || isRefusal(r)) return setProblem(said(r));
    show(r);
    setSaved(true);
  }
  async function resume() {
    setBusy(true);
    setProblem(null);
    const r = await resumeXInbox(id);
    setBusy(false);
    if (isFailure(r) || isRefusal(r)) return setProblem(said(r));
    show(r);
  }

  if (!state) return <p className="text-sm text-ink-soft">{problem ?? "Loading the inbox settings..."}</p>;
  const e = state.estimate;
  return (
    <form onSubmit={submit} className="grid gap-3" aria-labelledby={`x-inbox-${id}`}>
      <fieldset className="grid gap-2" disabled={!canManage}>
        <legend id={`x-inbox-${id}`} className="sr-only">
          What SocialReins does on this X account
        </legend>
        <p className="text-sm text-ink-soft">X charges for each of these.</p>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={post} onChange={(ev) => setPost(ev.target.checked)} />
          Post to this account
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={on} onChange={(ev) => setOn(ev.target.checked)} />
          Read this account&apos;s mentions and replies
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={dms && on && state.can_read_dms} disabled={!on || !state.can_read_dms} onChange={(ev) => setDms(ev.target.checked)} />
          Read and send DMs
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={reply && on} disabled={!on} onChange={(ev) => setReply(ev.target.checked)} />
          Reply, like, repost and hide
        </label>
        {(() => {
          const missing = [!state.can_read_dms && "DMs", !state.can_like && "likes", !state.can_hide && "hiding"].filter(
            (m): m is string => Boolean(m),
          );
          if (missing.length === 0) return null;
          const need = missing.length === 1 ? missing[0] : `${missing.slice(0, -1).join(", ")} and ${missing[missing.length - 1]}`;
          return (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-canvas p-3 text-sm">
              <strong>Reconnect for {need}.</strong>
              <a href={inboxConnect()} className="btn btn-secondary btn-sm">
                Reconnect
              </a>
            </div>
          );
        })()}
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1">
            <label htmlFor={`x-every-${id}`} className="label">
              Read every
            </label>
            <select id={`x-every-${id}`} className="field" value={every} onChange={(ev) => setEvery(Number(ev.target.value))}>
              {[...new Set([...POLL_CHOICES, every])].sort((a, b) => a - b).map((m) => (
                <option key={m} value={m}>
                  {everyText(m)}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-1">
            <label htmlFor={`x-budget-${id}`} className="label">
              Most to spend a month ($)
            </label>
            <input id={`x-budget-${id}`} className="field" inputMode="decimal" value={budget} onChange={(ev) => setBudget(ev.target.value)} aria-describedby={`x-cost-${id}`} />
          </div>
        </div>
        <p id={`x-cost-${id}`} className="text-sm text-ink-soft">
          Each new mention or reply costs about {usd(e.per_mention_usd)} and each new DM about {usd(e.per_dm_usd)}. Nothing new costs nothing{state.read_dms ? `, except about ${usd(e.idle_month_usd)} a month to check for DMs` : ""}. Spent this month:{" "}
          <strong>{usd(state.spent_usd)}</strong> of {usd(state.budget_usd)}
          {state.spent_usd > 0 ? `, heading for ${usd(e.projected_month_usd)}` : ""}.{" "}
          {state.credits ? `On Cloud your X credits pay too: 1 for each reply or action, and 1 for every ${state.reads_per_credit} items read.` : ""}
        </p>
      </fieldset>
      {state.paused && (
        <p role="alert" className="rounded-xl bg-canvas p-3 text-sm">
          <strong>Reading is paused.</strong> {state.message}
          {state.paused !== "budget" && canManage && (
            <>
              {" "}
              <button type="button" className="font-bold underline decoration-2 underline-offset-4" disabled={busy} onClick={resume}>
                Resume
              </button>
            </>
          )}
        </p>
      )}
      {!state.paused && state.last_error && <p className="text-sm text-ink-soft">Last problem: {state.last_error}</p>}
      {state.reconnect && (
        <p role="alert" className="waitlist-error">
          X refused this account&apos;s sign-in, so nothing is read until you reconnect it.{" "}
          <a href={inboxConnect()} className="font-bold underline decoration-2 underline-offset-4">
            Reconnect
          </a>
        </p>
      )}
      {problem && (
        <p role="alert" className="waitlist-error">
          {problem}
        </p>
      )}
      {saved && (
        <p role="status" className="text-sm font-bold">
          Saved.
        </p>
      )}
      {canManage && (
        <button type="submit" className="btn btn-primary btn-sm justify-self-start" disabled={busy}>
          {busy ? "Saving..." : "Save"}
        </button>
      )}
    </form>
  );
}

// DMs need a permission a plain connect does not ask for, so X is visited again. The choice waits here for the way back.
const DMS_WANTED = "x-dms-wanted";
export async function finishXDms() {
  const id = sessionStorage.getItem(DMS_WANTED);
  if (!id) return;
  sessionStorage.removeItem(DMS_WANTED);
  // brain refuses it if the permission was not given, and DMs stay off.
  await setXInbox(id, { read_dms: true });
}

// Asked once, when an X account has just been connected. X charges for what it does, so everything is off until a person ticks it.
export function XInboxAsk({ id, onClose }: { id: string; onClose: () => void }) {
  const [state, setState] = useState<XInbox | null>(null);
  const [problem, setProblem] = useState<ReactNode>(null);
  const [busy, setBusy] = useState(false);
  const [post, setPost] = useState(false);
  const [read, setRead] = useState(false);
  const [reply, setReply] = useState(false);
  const [dms, setDms] = useState(false);
  const [budget, setBudget] = useState("2");
  useEffect(() => {
    let live = true;
    getXInbox(id).then((r) => {
      if (!live) return;
      if (isFailure(r) || isRefusal(r)) return setProblem(<>The settings couldn&apos;t be read. {said(r)}</>);
      setState(r);
      setBudget(String(r.budget_usd));
    });
    return () => {
      live = false;
    };
  }, [id]);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (busy || !state) return;
    const { min_budget_usd: low, max_budget_usd: high } = state.limits;
    const dollars = /^\d+(\.\d{1,2})?$/.test(budget.trim()) ? Number(budget) : NaN;
    if (read && !(dollars >= low && dollars <= high)) return setProblem(`Write the budget as a number of dollars, from ${usd(low)} to ${usd(high)}, for example 5 or 2.50.`);
    setBusy(true);
    setProblem(null);
    const wantsDms = read && dms;
    const r = await setXInbox(id, { post, reply: read && reply, ...(read ? { enabled: true, poll_minutes: state.poll_minutes, budget_usd: dollars } : {}), ...(wantsDms && state.can_read_dms ? { read_dms: true } : {}) });
    setBusy(false);
    if (isFailure(r) || isRefusal(r)) return setProblem(said(r));
    if (wantsDms && !state.can_read_dms) {
      sessionStorage.setItem(DMS_WANTED, id);
      return window.location.assign(inboxConnect());
    }
    onClose();
  }

  return (
    <Dialog title="What should SocialReins do on this X account?" onClose={onClose}>
      <form onSubmit={save} className="grid gap-3">
        <p className="text-sm">
          <strong>X charges for each of these</strong>, so all are off.
        </p>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={post} onChange={(ev) => setPost(ev.target.checked)} />
          Post
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={read} onChange={(ev) => setRead(ev.target.checked)} />
          Read mentions and replies{state ? ` (about ${usd(state.estimate.per_mention_usd)} each)` : ""}
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={read && reply} disabled={!read} onChange={(ev) => setReply(ev.target.checked)} />
          Reply
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={read && dms} disabled={!read} onChange={(ev) => setDms(ev.target.checked)} />
          Read and send DMs{state ? ` (about ${usd(state.estimate.per_dm_usd)} each)` : ""}
        </label>
        {read && dms && state && !state.can_read_dms && <p className="text-sm text-ink-soft">X asks you to allow DMs next.</p>}
        {read && (
          <div className="grid gap-1">
            <label htmlFor={`x-ask-budget-${id}`} className="label">
              Most to spend a month ($)
            </label>
            <input id={`x-ask-budget-${id}`} className="field w-32" inputMode="decimal" value={budget} onChange={(ev) => setBudget(ev.target.value)} />
          </div>
        )}
        {problem && (
          <p role="alert" className="waitlist-error">
            {problem}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="btn btn-primary" disabled={busy || !state || !(post || read)}>
            {busy ? "Saving..." : "Save"}
          </button>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Not now
          </button>
        </div>
      </form>
    </Dialog>
  );
}

// Like, repost or hide the post of an X comment or mention. Each press asks X once.
export function XActions({ item }: { item: Pick<Item, "id" | "kind" | "platform"> }) {
  const [busy, setBusy] = useState<XAction | null>(null);
  const [note, setNote] = useState<{ text: ReactNode; ok: boolean } | null>(null);
  if (item.platform !== "x" || (item.kind !== "comment" && item.kind !== "mention")) return null;
  async function press(action: XAction, done: string) {
    setBusy(action);
    setNote(null);
    const r = await xAction(item.id, action);
    setBusy(null);
    setNote(isFailure(r) || isRefusal(r) ? { text: said(r), ok: false } : { text: done, ok: true });
  }
  const buttons: [XAction, string, string][] = [
    ["like", "Like", "Liked."],
    ["repost", "Repost", "Reposted."],
    ...(item.kind === "comment" ? ([["hide", "Hide reply", "Reply hidden."]] as [XAction, string, string][]) : []),
  ];
  return (
    <section aria-label="Actions on X" className="grid gap-2 border-t border-ink/10 pt-3">
      <p className="text-sm font-bold text-ink-soft">On X</p>
      <div className="flex flex-wrap items-center gap-2">
        {buttons.map(([action, label, done]) => (
          <button key={action} type="button" className="btn btn-secondary btn-sm" disabled={busy !== null} aria-busy={busy === action} onClick={() => press(action, done)}>
            {label}
          </button>
        ))}
        {note && (
          <p role={note.ok ? "status" : "alert"} className={note.ok ? "text-sm font-bold" : "waitlist-error"}>
            {note.text}
          </p>
        )}
      </div>
    </section>
  );
}
