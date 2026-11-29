"use client";

import { useEffect, useState, type FormEvent } from "react";
import { getProviders } from "@/lib/auth";
import { REPORT_REASONS, reportWall, type ReportReason, type ReportResult } from "@/lib/page-report";
import { getWall, wallAttribution, type Wall } from "@/lib/testimonials";
import { captchaMessages, useTurnstile } from "@/components/turnstile";

// What a wall's address says when it is no team's, or when its wall was taken down: the page has
// always worded it so, and its own not-found page keeps the words.
export function WallMissing() {
  return (
    <>
      <h1 className="font-display text-2xl font-extrabold tracking-tight">No wall at this address</h1>
      <p className="text-ink-soft">
        Either the address is not a team&apos;s, or the team does not have a wall. Check the link, or ask the team for
        theirs.
      </p>
    </>
  );
}

// The wall's quotes, read in the browser like a public post page: brain limits its public route
// per IP and the page itself is one answer for any visitor.
export function PublicWallView({ team }: { team: string }) {
  const [wall, setWall] = useState<Wall | null | "error" | "loading">("loading");
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let live = true;
    getWall(team).then((w) => live && setWall(w));
    return () => {
      live = false;
    };
  }, [team, tries]);

  if (wall === "loading") return <p className="text-ink-soft">Loading the wall...</p>;
  if (wall === "error")
    return (
      <div className="grid justify-items-start gap-2">
        <p role="alert" className="waitlist-error">
          The wall couldn&apos;t be loaded. Try again in a moment.
        </p>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => {
            setWall("loading");
            setTries((n) => n + 1);
          }}
        >
          Retry
        </button>
      </div>
    );
  if (wall === null)
    return (
      <WallMissing />
    );
  return (
    <>
      <header className="grid gap-2">
        <p className="text-sm font-bold tracking-wide text-ink-soft uppercase">What people say</p>
        <h1 className="font-display text-3xl font-extrabold tracking-tight break-words">{wall.team}</h1>
        <p className="text-sm text-ink-soft">
          {wall.items.length === 0
            ? "Nothing is on this wall yet."
            : `${wall.items.length === 1 ? "One quote" : `${wall.items.length} quotes`}. Each is shown with its author's name and network because they agreed to it.`}
        </p>
      </header>
      {wall.items.length === 0 ? (
        <p className="card px-4 py-3 text-ink-soft">
          The team has not put any testimonial on its wall. Only a quote whose author said yes can appear here.
        </p>
      ) : (
        <ul aria-label={`What people say about ${wall.team}`} className="grid gap-3">
          {wall.items.map((q, i) => (
            <li key={`${q.published_at}-${i}`} className="card grid gap-3 p-5">
              <blockquote className="border-l-2 border-signal pl-3 text-lg whitespace-pre-wrap break-words">
                {q.text}
              </blockquote>
              <p className="flex flex-wrap items-center gap-x-2 text-sm text-ink-soft">
                <span className="font-bold text-ink">{wallAttribution(q) || "Someone"}</span>
                <span>
                  added <time dateTime={q.published_at}>{new Date(q.published_at).toLocaleDateString(undefined, { dateStyle: "long" })}</time>
                </span>
              </p>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

const reportProblems: Record<Exclude<ReportResult, "ok">, string> = {
  ...captchaMessages,
  invalid: "Check the reason and the email address.",
  gone: "This wall is not available any more.",
  rate_limited: "Too many reports from this connection. Try again later.",
  timeout: "That took too long. Try again in a moment.",
  error: "The report didn't go through. Try again in a moment.",
};

// "Report this wall": anyone may tell the operators a wall is phishing, spam or illegal. Brain
// stores the report and mails them, and an admin can take the wall down.
export function WallReport({ team }: { team: string }) {
  const [reason, setReason] = useState<ReportReason>("phishing");
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<ReportResult | "idle" | "sending">("idle");
  const [siteKey, setSiteKey] = useState<string | null>();
  const turnstile = useTurnstile(siteKey, "report");
  useEffect(() => {
    getProviders().then((p) => setSiteKey(p.turnstileSiteKey));
  }, []);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setStatus("sending");
    setStatus(await reportWall(team, { reason, email, token: turnstile.token }));
    turnstile.reset();
  }

  if (status === "ok")
    return (
      <p role="status" tabIndex={-1} ref={(el) => el?.focus()} className="text-sm outline-none">
        Thank you. We read every report.
      </p>
    );
  const failed = status !== "idle" && status !== "sending";
  return (
    <details className="text-sm text-ink-soft">
      <summary className="cursor-pointer font-bold text-ink">Report this wall</summary>
      <form onSubmit={onSubmit} className="waitlist mt-3">
        <label htmlFor="wall-report-reason">What is wrong with it?</label>
        <select id="wall-report-reason" value={reason} onChange={(e) => setReason(e.target.value as ReportReason)}>
          {REPORT_REASONS.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </select>
        <label htmlFor="wall-report-email">Email for an answer (optional)</label>
        <input id="wall-report-email" type="email" autoComplete="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} />
        {turnstile.widget}
        <button type="submit" disabled={status === "sending" || siteKey === undefined || turnstile.missing}>
          {status === "sending" ? "Sending..." : "Send the report"}
        </button>
        <p role="status" aria-live="polite" className={failed ? "waitlist-error" : "waitlist-empty"}>
          {failed ? reportProblems[status] : ""}
        </p>
      </form>
    </details>
  );
}
