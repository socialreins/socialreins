"use client";

import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { getProviders } from "@/lib/auth";
import { subscribe, type SubscribeResult } from "@/lib/newsletter";
import { reportPage, REPORT_REASONS, type ReportReason, type ReportResult } from "@/lib/page-report";
import { captchaMessages, useTurnstile } from "@/components/turnstile";
import { getPublicPost, linked, pageMedia, type PublicPost } from "@/lib/posts";
import { LocalDate } from "@/components/local-date";
import { platformName, PlatformMark } from "@/components/platform-icons";
import { Icon } from "@/components/ui";
import { apiUrl } from "@/lib/waitlist";

// The author's text with its links made clickable. They are someone else's links: no referrer, not endorsed.
function Text({ text, className = "" }: { text: string; className?: string }) {
  return (
    <p className={`whitespace-pre-wrap break-words ${className}`}>
      {linked(text).map((part, i) =>
        i % 2 ? (
          <a key={i} href={part} target="_blank" rel="nofollow ugc noopener noreferrer" className="font-bold underline">
            {part}
          </a>
        ) : (
          part
        ),
      )}
    </p>
  );
}

// `api` is brain's URL as the server knows it, so the HTML has the address the browser will use.
function Part({ body, media, alt, api, top }: { body: string; media: string[]; alt?: string[]; api?: string; top?: boolean }) {
  // An uploaded picture shows as brain's small copy and opens in full.
  const uploads = `${api ?? apiUrl}/media/`;
  const pictures = media.flatMap((url, at) =>
    pageMedia([url], false, [alt?.[at] ?? ""], 1200, api).map((m) => ({ ...m, full: m.kind === "image" && url.startsWith(uploads) ? url : undefined })),
  );
  return (
    <div className="grid gap-3">
      {body.trim() && <Text text={body} className="text-lg" />}
      {pictures.map((m, i) => {
        if (m.kind === "link")
          return (
            <a key={i} href={m.href} target="_blank" rel="nofollow ugc noopener noreferrer" className="btn btn-secondary btn-sm justify-self-start">
              {m.label}
              <Icon name="external" className="size-4" />
            </a>
          );
        // The author's alt text, when brain sends it; an image without one stays out of a screen reader's way.
        // eslint-disable-next-line @next/next/no-img-element -- fetched by brain, never from the author's host
        const img = <img src={m.src} alt={m.alt ?? ""} loading={top && i === 0 ? "eager" : "lazy"} referrerPolicy="no-referrer" className="max-h-[32rem] w-full rounded-2xl object-contain" />;
        return m.href ? (
          <a key={i} href={m.href} target="_blank" rel="nofollow ugc noopener noreferrer" aria-label={m.alt ? `Open the picture: ${m.alt}` : "Open the picture"}>
            {img}
          </a>
        ) : m.full ? (
          <a key={i} href={m.full} target="_blank" rel="noopener noreferrer" aria-label={m.alt ? `Open the full picture: ${m.alt}` : "Open the full picture"}>
            {img}
          </a>
        ) : (
          <span key={i}>{img}</span>
        );
      })}
    </div>
  );
}

// The form is in the page before its script runs. What a visitor typed by then is in the box but not in the state, and
// the next render would empty the box, so the state takes it over first.
function useTyped(take: (form: HTMLFormElement) => void) {
  const form = useRef<HTMLFormElement>(null);
  const latest = useRef(take);
  useLayoutEffect(() => {
    if (form.current) latest.current(form.current);
  }, []);
  return form;
}
const typed = (form: HTMLFormElement, id: string) => (form.elements.namedItem(id) as HTMLInputElement).value;

const subscribeProblems: Record<Exclude<SubscribeResult, "ok">, string> = {
  ...captchaMessages,
  invalid: "That doesn't look like an email address.",
  gone: "This newsletter is not open any more.",
  rate_limited: "Too many attempts from this connection. Wait a minute, then try again.",
  timeout: "That took too long. Try again in a moment.",
  error: "Signing up didn't work. Try again in a moment.",
};

// Brain answers the same for a new email and a known one, so this never says whether it was subscribed before.
function Newsletter({ code, team }: { code: string; team: string }) {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<SubscribeResult | "idle" | "sending">("idle");
  const [siteKey, setSiteKey] = useState<string | null>();
  const turnstile = useTurnstile(siteKey, "subscribe");
  const form = useTyped((f) => setEmail(typed(f, "newsletter-email")));
  useEffect(() => {
    getProviders().then((p) => setSiteKey(p.turnstileSiteKey));
  }, []);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // Commit the empty message first so a repeated identical error is announced again.
    flushSync(() => setStatus("sending"));
    setStatus(await subscribe(code, email.trim(), turnstile.token));
    turnstile.reset();
  }

  if (status === "ok")
    return (
      <p role="status" tabIndex={-1} ref={(el) => el?.focus()} className="card p-5 outline-none">
        Check your email: we sent a link to confirm your subscription.
      </p>
    );
  const failed = status !== "idle" && status !== "sending";
  return (
    <section aria-labelledby="newsletter-heading" className="card grid gap-3 p-5">
      <h2 id="newsletter-heading" className="font-display text-lg font-extrabold tracking-tight">
        Get the newsletter
      </h2>
      <form ref={form} onSubmit={onSubmit} className="waitlist">
        <label htmlFor="newsletter-email">Your email, to get the newsletter of {team}</label>
        <div className="waitlist-row">
          <input id="newsletter-email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={status === "invalid" || undefined} />
          <button type="submit" disabled={status === "sending" || siteKey === undefined || turnstile.missing}>
            {status === "sending" ? "Sending..." : "Subscribe"}
          </button>
        </div>
        {turnstile.widget}
        <p role="status" aria-live="polite" className={failed ? "waitlist-error" : "waitlist-empty"}>
          {failed ? subscribeProblems[status] : ""}
        </p>
      </form>
    </section>
  );
}

const reportProblems: Record<Exclude<ReportResult, "ok">, string> = {
  ...captchaMessages,
  invalid: "Check the reason, the note (up to 1000 characters) and the email address.",
  gone: "This page is not available any more.",
  rate_limited: "Too many reports from this connection. Try again later.",
  timeout: "That took too long. Try again in a moment.",
  error: "The report didn't go through. Try again in a moment.",
};

// "Report this page": anyone may tell the operators the page is phishing, spam or illegal. Brain mails them and an admin can take it down.
function Report({ code }: { code: string }) {
  const [reason, setReason] = useState<ReportReason>("phishing");
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<ReportResult | "idle" | "sending">("idle");
  const [siteKey, setSiteKey] = useState<string | null>();
  const turnstile = useTurnstile(siteKey, "report");
  const form = useTyped((f) => {
    setReason(typed(f, "report-reason") as ReportReason);
    setMessage(typed(f, "report-message"));
    setEmail(typed(f, "report-email"));
  });
  useEffect(() => {
    getProviders().then((p) => setSiteKey(p.turnstileSiteKey));
  }, []);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    flushSync(() => setStatus("sending"));
    setStatus(await reportPage(code, { reason, message, email, token: turnstile.token }));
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
      <summary className="cursor-pointer font-bold text-ink">Report this page</summary>
      <form ref={form} onSubmit={onSubmit} className="waitlist mt-3">
        <label htmlFor="report-reason">What is wrong with it?</label>
        <select id="report-reason" value={reason} onChange={(e) => setReason(e.target.value as ReportReason)}>
          {REPORT_REASONS.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </select>
        <label htmlFor="report-message">More detail (optional)</label>
        <textarea id="report-message" maxLength={1000} rows={3} value={message} onChange={(e) => setMessage(e.target.value)} />
        <label htmlFor="report-email">Email for an answer (optional)</label>
        <input id="report-email" type="email" autoComplete="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} />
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

// `first` is the post the server has read for this page; without one (none there, or brain slow or down) the browser asks.
export function PublicPostView({ code, first, api }: { code: string; first?: PublicPost; api?: string }) {
  const [post, setPost] = useState<PublicPost | null | "error" | "loading">(first ?? "loading");
  // A failed read used to be a dead end: the only way on was reloading the whole page.
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (first) return;
    let live = true;
    getPublicPost(code).then((p) => live && setPost(p));
    return () => {
      live = false;
    };
  }, [code, tries, first]);
  const retry = () => {
    setPost("loading");
    setTries((n) => n + 1);
  };

  if (post === "loading") return <p className="text-ink-soft">Loading the post...</p>;
  if (post === "error")
    return (
      <div className="grid justify-items-start gap-2">
        <p role="alert" className="waitlist-error">
          The post couldn&apos;t be loaded. Try again in a moment.
        </p>
        <button type="button" className="btn btn-secondary btn-sm" onClick={retry}>
          Retry
        </button>
      </div>
    );
  if (post === null) return <p>This page is not available. The post may not be published yet, or its page was switched off.</p>;
  return (
    <article className="grid gap-6">
      <p className="text-sm text-ink-soft">
        Posted by <strong className="text-ink">{post.team}</strong> on <LocalDate at={post.published_at} />
      </p>
      <Part body={post.body} media={post.media} alt={post.media_alt} api={api} top />
      {post.thread.map((t, i) => (
        <Part key={i} body={t.body} media={t.media} alt={t.media_alt} api={api} />
      ))}
      {post.details.trim() && (
        <section aria-labelledby="details-heading" className="card grid gap-2 p-5">
          <h2 id="details-heading" className="font-display text-lg font-extrabold tracking-tight">
            Details
          </h2>
          <Text text={post.details} />
        </section>
      )}
      {post.links.length > 0 && (
        <ul aria-label="Where this was posted" className="flex flex-wrap gap-2">
          {post.links
            .filter((l) => l.url.startsWith("https://"))
            .map((l, i) => (
            <li key={i}>
              <a href={l.url} target="_blank" rel="noopener noreferrer" className="btn btn-secondary btn-sm">
                <PlatformMark platform={l.platform} className="size-4" />
                See it on {platformName(l.platform)}
                <Icon name="external" className="size-4" />
              </a>
            </li>
          ))}
        </ul>
      )}
      {post.newsletter && <Newsletter code={code} team={post.team} />}
      <Report code={code} />
    </article>
  );
}
