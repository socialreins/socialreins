import type { ErrorEvent } from "@sentry/nextjs";
import { describe, expect, it } from "vitest";
import { dsnOf, ignoredErrors, ingestOrigin, plainUrl, scrubEvent, sentryOptions } from "@/lib/error-tracking";

const ev = (e: object) => e as ErrorEvent;
const dsn = "https://abc123@o42.ingest.de.sentry.io/7";

describe("error tracking", () => {
  it("is off without a usable https DSN", () => {
    expect(dsnOf(undefined)).toBeNull();
    expect(dsnOf("")).toBeNull();
    expect(dsnOf("  ")).toBeNull();
    expect(dsnOf("not a url")).toBeNull();
    expect(dsnOf("http://abc@host/1")).toBeNull();
    expect(dsnOf("https://host/1")).toBeNull();
    expect(dsnOf(` ${dsn} `)).toBe(dsn);
  });

  it("names the origin events go to, for the CSP, and none without a DSN", () => {
    expect(ingestOrigin(dsn)).toBe("https://o42.ingest.de.sentry.io");
    expect(ingestOrigin(undefined)).toBeNull();
    expect(ingestOrigin("junk")).toBeNull();
  });

  it("keeps an address's origin and path and drops its query and fragment", () => {
    expect(plainUrl("https://socialreins.com/t/acme/posts?q=secret&token=x#top")).toBe("https://socialreins.com/t/acme/posts");
    expect(plainUrl("/relative?q=1")).toBe("/relative");
  });

  it("takes the request details, the person, the server and the breadcrumbs off an event", () => {
    const out = scrubEvent(ev({
      message: "boom",
      request: { url: "https://socialreins.com/inbox?item=1", cookies: { s: "1" }, headers: { authorization: "x" }, data: "a private comment", query_string: "item=1" },
      user: { email: "a@b.test", ip_address: "1.2.3.4" },
      server_name: "host",
      breadcrumbs: [{ message: "click" }],
    }));
    expect(out.message).toBe("boom");
    expect(out.request).toEqual({ url: "https://socialreins.com/inbox" });
    expect(out.user).toBeUndefined();
    expect(out.server_name).toBeUndefined();
    expect(out.breadcrumbs).toBeUndefined();
    expect(scrubEvent(ev({ message: "x" })).request).toBeUndefined();
  });

  it("sends no traces, breadcrumbs or personal data, and tags the release", () => {
    const o = sentryOptions(dsn, "abc1234");
    expect(o).toMatchObject({ dsn, release: "abc1234", sendDefaultPii: false, tracesSampleRate: 0, maxBreadcrumbs: 0 });
    expect(sentryOptions(dsn, "").release).toBeUndefined();
    expect(o.beforeBreadcrumb()).toBeNull();
  });

  it("ignores a stale chunk after a deploy and a browser that went offline, not a real error", () => {
    const ignored = (m: string) => ignoredErrors.some((r) => r.test(m));
    expect(ignored("ChunkLoadError: Loading chunk 123 failed.")).toBe(true);
    expect(ignored("TypeError: Failed to fetch")).toBe(true);
    expect(ignored("TypeError: Failed to parse body as FormData.")).toBe(true);
    expect(ignored("TypeError: Cannot read properties of undefined (reading 'id')")).toBe(false);
  });
});
