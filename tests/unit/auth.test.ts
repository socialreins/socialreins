import { afterEach, describe, expect, it, vi } from "vitest";
import { acceptTerms, cleanName, getMe, requestLink, signOut, termsGate, updateName } from "@/lib/auth";
import { apiUrl } from "@/lib/waitlist";

const respond = (status: number, body: unknown = null) =>
  vi.fn().mockResolvedValue(body === null ? new Response(null, { status }) : Response.json(body, { status }));
const offline = () => vi.fn().mockRejectedValue(new TypeError("offline"));

afterEach(() => vi.unstubAllGlobals());

describe("requestLink", () => {
  it("posts the email as JSON to /auth/link with credentials", async () => {
    const fetch = respond(202);
    vi.stubGlobal("fetch", fetch);
    expect(await requestLink("a@b.co")).toBe("sent");
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe(`${apiUrl}/auth/link`);
    expect(init).toMatchObject({ method: "POST", credentials: "include" });
    expect(JSON.parse(init.body)).toEqual({ email: "a@b.co", login_only: true });
  });

  it("sends the Turnstile token when there is one", async () => {
    const fetch = respond(202);
    vi.stubGlobal("fetch", fetch);
    await requestLink("a@b.co", "tok");
    expect(JSON.parse(fetch.mock.calls[0]![1].body)).toEqual({ email: "a@b.co", login_only: true, turnstile_token: "tok" });
  });

  it("sends the sign-up name when there is one", async () => {
    const fetch = respond(202);
    vi.stubGlobal("fetch", fetch);
    await requestLink("a@b.co", null, "Ann");
    expect(JSON.parse(fetch.mock.calls[0]![1].body)).toEqual({ email: "a@b.co", name: "Ann" });
  });

  it.each([
    [422, "invalid"],
    [429, "rate_limited"],
    [500, "error"],
  ])("maps %i to %s", async (status, result) => {
    vi.stubGlobal("fetch", respond(status));
    expect(await requestLink("a@b.co")).toBe(result);
  });

  it.each([
    [422, "captcha_failed"],
    [503, "captcha_unavailable"],
  ])("maps %i %s to the captcha result", async (status, code) => {
    vi.stubGlobal("fetch", respond(status, { error: code }));
    expect(await requestLink("a@b.co", "tok")).toBe(code);
  });

  it("reports a network failure as error and a timeout as timeout", async () => {
    vi.stubGlobal("fetch", offline());
    expect(await requestLink("a@b.co")).toBe("error");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new DOMException("slow", "TimeoutError")));
    expect(await requestLink("a@b.co")).toBe("timeout");
  });
});

describe("getMe", () => {
  it("returns the user from /auth/me, sending the cookie", async () => {
    const user = { id: "1", email: "a@b.co", name: "a", username: null };
    const fetch = respond(200, user);
    vi.stubGlobal("fetch", fetch);
    expect(await getMe()).toEqual({ user });
    expect(fetch).toHaveBeenCalledWith(`${apiUrl}/auth/me`, expect.objectContaining({ credentials: "include" }));
  });

  it("maps 401 to signed_out, other failures to error", async () => {
    vi.stubGlobal("fetch", respond(401));
    expect(await getMe()).toBe("signed_out");
    vi.stubGlobal("fetch", respond(500));
    expect(await getMe()).toBe("error");
    vi.stubGlobal("fetch", offline());
    expect(await getMe()).toBe("error");
  });

  it("offers another try only when brain never answered", async () => {
    const again = vi.fn(async (tries: number) => tries < 2);
    for (const fetch of [offline(), respond(502), respond(503), respond(504)]) {
      again.mockClear();
      vi.stubGlobal("fetch", fetch);
      expect(await getMe(again)).toBe("error");
      expect(again.mock.calls).toEqual([[1], [2]]);
      expect(fetch).toHaveBeenCalledTimes(2);
    }
    again.mockClear();
    for (const fetch of [respond(401), respond(404), respond(429), respond(500), vi.fn().mockResolvedValue(new Response("<html>"))]) {
      vi.stubGlobal("fetch", fetch);
      await getMe(again);
    }
    expect(again).not.toHaveBeenCalled();
  });
});

describe("updateName", () => {
  it("patches /auth/me with the name and returns the user", async () => {
    const user = { id: "1", email: "a@b.co", name: "Mira", username: null };
    const fetch = respond(200, user);
    vi.stubGlobal("fetch", fetch);
    expect(await updateName("Mira")).toEqual(user);
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe(`${apiUrl}/auth/me`);
    expect(init).toMatchObject({ method: "PATCH", credentials: "include" });
    expect(JSON.parse(init.body)).toEqual({ name: "Mira" });
  });

  it("maps invalid_name and a lost session", async () => {
    vi.stubGlobal("fetch", respond(422, { error: "invalid_name" }));
    expect(await updateName("")).toBe("invalid_name");
    vi.stubGlobal("fetch", respond(401, { error: "unauthorized" }));
    expect(await updateName("Mira")).toBe("signed_out");
  });
});

describe("cleanName", () => {
  it("trims and takes 1 to 80 characters", () => {
    expect(cleanName("  Mira ")).toBe("Mira");
    expect(cleanName("   ")).toBeNull();
    expect(cleanName("Mira\tLee")).toBeNull();
    expect(cleanName("a".repeat(80))).toBe("a".repeat(80));
    expect(cleanName("a".repeat(81))).toBeNull();
    // Counted as characters, not UTF-16 units.
    expect(cleanName("😀".repeat(80))).toBe("😀".repeat(80));
  });
});

describe("signOut", () => {
  it("posts to /auth/logout with credentials and reports success", async () => {
    const fetch = respond(204);
    vi.stubGlobal("fetch", fetch);
    expect(await signOut()).toBe(true);
    expect(fetch).toHaveBeenCalledWith(
      `${apiUrl}/auth/logout`,
      expect.objectContaining({ method: "POST", credentials: "include" }),
    );
  });

  it("reports a failure", async () => {
    vi.stubGlobal("fetch", respond(500));
    expect(await signOut()).toBe(false);
    vi.stubGlobal("fetch", offline());
    expect(await signOut()).toBe(false);
  });
});

describe("acceptTerms", () => {
  it("posts the version read to /auth/terms with credentials", async () => {
    const fetch = respond(200, { accepted: true, version: "2026-11-29", current: "2026-11-29" });
    vi.stubGlobal("fetch", fetch);
    expect(await acceptTerms("2026-11-29")).toBe("ok");
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe(`${apiUrl}/auth/terms`);
    expect(init).toMatchObject({ method: "POST", credentials: "include" });
    expect(JSON.parse(init.body)).toEqual({ version: "2026-11-29" });
  });

  it("keeps brain's word for an old version and for a failure", async () => {
    vi.stubGlobal("fetch", respond(422, { error: "stale_terms" }));
    expect(await acceptTerms("2026-01-01")).toBe("stale_terms");
    vi.stubGlobal("fetch", respond(500));
    expect(await acceptTerms("2026-11-29")).toBe("error");
    vi.stubGlobal("fetch", offline());
    expect(await acceptTerms("2026-11-29")).toBe("error");
  });
});

describe("termsGate", () => {
  const accepted = { accepted: true, version: "2026-11-29", current: "2026-11-29" };
  const pending = { accepted: false, version: null, current: "2026-11-29" };

  it("sends an unaccepted person to the terms page with the page they asked for", () => {
    expect(termsGate({ terms: pending }, "/t/acme22/posts?status=draft#top")).toBe(
      `/welcome/terms?next=${encodeURIComponent("/t/acme22/posts?status=draft#top")}`,
    );
    // A version they agreed to that is no longer current asks again.
    expect(termsGate({ terms: { accepted: false, version: "2026-01-01", current: "2026-11-29" } }, "/home")).toBe(
      `/welcome/terms?next=${encodeURIComponent("/home")}`,
    );
  });

  it("lets an accepted person through, and an older brain with no terms at all", () => {
    expect(termsGate({ terms: accepted }, "/home")).toBeNull();
    expect(termsGate({}, "/home")).toBeNull();
  });
});
