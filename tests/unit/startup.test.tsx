// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const user = { id: "u1", email: "me@example.com", name: "Me", username: null, current_team: { id: "t1", name: "Acme", code: "acme22", slug: null, role: "owner" } };
const replace = vi.fn();
const router = { replace, push: vi.fn(), prefetch: vi.fn(), back: vi.fn() };
vi.mock("next/navigation", () => ({ usePathname: () => "/t/acme22/home", useRouter: () => router, useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/billing", async (original) => ({ ...(await original<typeof import("@/lib/billing")>()), loadBilling: async () => ({ kind: "error" }) }));

import { AppShell } from "@/components/app-shell";
import { apiUrl } from "@/lib/waitlist";
import { earlyMeScript, retryPause, SLOW_MS, startupScript } from "@/lib/startup";
import { readdirSync } from "node:fs";

// What brain does with the next /auth/me: a status, or "drop" for a lost connection.
let brain: () => Response | "drop";
let asked = 0;
const down = () => "drop" as const;
const up = () => Response.json(user);
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
  asked = 0;
  replace.mockReset();
  vi.stubGlobal("fetch", async (url: string) => {
    if (!url.endsWith("/auth/me")) return new Response("{}", { status: 500 });
    asked++;
    const r = brain();
    if (r === "drop") throw new TypeError("Failed to fetch");
    return r;
  });
  window.matchMedia ??= (() => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })) as never;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("retryPause", () => {
  it("grows, varies by a quarter, and ends", () => {
    expect([1, 2, 3, 4, 5, 6].map((n) => retryPause(n, 0.5))).toEqual([500, 1000, 2000, 4000, 4000, 4000]);
    expect([retryPause(1, 0), retryPause(1, 1)]).toEqual([375, 625]);
    expect(retryPause(7)).toBeNull();
  });
});

describe("the sign-in check of an app page", () => {
  it("makes good one lost request without a word", async () => {
    brain = () => (asked === 1 ? "drop" : up());
    render(<AppShell>the page</AppShell>);
    await pass(0);
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    await pass(700);
    expect(screen.getByText("the page")).toBeTruthy();
    expect(asked).toBe(2);
  });

  it("stops after seven tries while brain is down, and the button starts afresh and keeps the focus until the page is there", async () => {
    brain = () => new Response(null, { status: 503 });
    render(<AppShell>the page</AppShell>);
    await pass(2500);
    expect(screen.getByText("SocialReins can't be reached. Trying again...").closest("[role=alert]")).toBeTruthy();
    await pass(60_000);
    expect(asked).toBe(7);
    expect(screen.getByText(/Sign-in couldn't be checked\./)).toBeTruthy();
    const button = screen.getByRole("button", { name: "Try again" });
    button.focus();
    let answer: (r: Response) => void = () => {};
    vi.stubGlobal("fetch", (url: string) => (url.endsWith("/auth/me") ? new Promise<Response>((resolve) => (answer = resolve)) : Promise.resolve(new Response("{}", { status: 500 }))));
    fireEvent.click(button);
    await pass(0);
    expect(document.activeElement).toBe(button);
    answer(up());
    await pass(0);
    expect(screen.getByText("the page")).toBeTruthy();
    expect(document.activeElement).toBe(document.getElementById("main"));
  });

  it("asks at once when the browser is back online, and not again once it has the answer", async () => {
    brain = down;
    render(<AppShell>the page</AppShell>);
    await pass(60_000);
    brain = up;
    act(() => void window.dispatchEvent(new Event("online")));
    await pass(0);
    expect(screen.getByText("the page")).toBeTruthy();
    expect(asked).toBe(8);
    act(() => void window.dispatchEvent(new Event("online")));
    await pass(60_000);
    expect(asked).toBe(8);
  });

  it.each([
    [401, 1],
    [404, 1],
    [500, 1],
  ])("takes %i as brain's answer and never asks again", async (status, times) => {
    brain = () => new Response(null, { status });
    render(<AppShell>the page</AppShell>);
    await pass(60_000);
    expect(asked).toBe(times);
    if (status === 401) expect(replace).toHaveBeenCalledWith("/login");
  });

  it("stops asking when the page is left", async () => {
    brain = down;
    const { unmount } = render(<AppShell>the page</AppShell>);
    await pass(0);
    unmount();
    await pass(60_000);
    expect(asked).toBe(1);
  });
});

describe("the end of the start", () => {
  const { dataset } = document.documentElement;
  beforeEach(() => {
    delete dataset.started;
    dataset.stuck = "failed";
  });

  it("comes with the page", async () => {
    brain = () => (asked === 1 ? "drop" : up());
    render(<AppShell>the page</AppShell>);
    await pass(0);
    expect([dataset.started, dataset.stuck]).toEqual([undefined, "failed"]);
    await pass(700);
    expect([dataset.started, dataset.stuck]).toEqual(["", undefined]);
  });

  it("comes when the shell sends the person elsewhere, once it is gone", async () => {
    brain = () => new Response(null, { status: 401 });
    const { unmount } = render(<AppShell>the page</AppShell>);
    await pass(0);
    expect(replace).toHaveBeenCalledWith("/login");
    expect(dataset.started).toBeUndefined();
    unmount();
    expect([dataset.started, dataset.stuck]).toEqual(["", undefined]);
  });
});

describe("the inline start script", () => {
  // Its own document and window, so its listeners end with the test.
  function start(body = '<div class="app-root"><button data-reload></button></div>') {
    const doc = document.implementation.createHTMLDocument();
    doc.body.innerHTML = body;
    const reload = vi.fn();
    const win = Object.assign(new EventTarget(), { location: { reload } });
    new Function("document", "window", startupScript)(doc, win);
    const lose = (tag: string, src: string) => {
      const el = Object.assign(doc.createElement(tag), { src });
      const e = new Event("error");
      Object.defineProperty(e, "target", { value: el });
      win.dispatchEvent(e);
    };
    return { doc, win, reload, lose, stuck: () => doc.documentElement.dataset.stuck };
  }

  it("notes a lost script file of ours, and no other", () => {
    const s = start();
    s.lose("img", "https://x.test/_next/a.png");
    s.lose("script", "https://www.googletagmanager.com/gtag/js");
    expect(s.stuck()).toBeUndefined();
    s.lose("script", "https://x.test/_next/static/chunks/a.js");
    expect(s.stuck()).toBe("failed");
  });

  it("reloads on its button or a returning connection, never by itself", async () => {
    const s = start();
    s.win.dispatchEvent(new Event("online"));
    s.lose("script", "https://x.test/config.js");
    await pass(120_000);
    expect(s.reload).not.toHaveBeenCalled();
    s.win.dispatchEvent(new Event("online"));
    expect(s.reload).toHaveBeenCalledTimes(1);
    s.doc.querySelector("button")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(s.reload).toHaveBeenCalledTimes(2);
  });

  it("speaks up when the app has not run in time, and not when it has", async () => {
    const late = start();
    await pass(SLOW_MS);
    expect(late.stuck()).toBe("slow");
    const running = start();
    running.doc.documentElement.dataset.app = "";
    await pass(SLOW_MS);
    expect(running.stuck()).toBeUndefined();
  });

  it("is over once the page has started, or on a page without the shell", () => {
    const s = start();
    s.doc.documentElement.dataset.started = "";
    s.lose("script", "https://x.test/_next/a.js");
    expect(s.stuck()).toBeUndefined();
    const landing = start("<main></main>");
    landing.doc.dispatchEvent(new Event("DOMContentLoaded"));
    landing.lose("script", "https://x.test/_next/a.js");
    expect(landing.stuck()).toBeUndefined();
  });
});

describe("the early sign-in check", () => {
  const calls: { url: string; init: RequestInit }[] = [];
  // Runs the inline script as the browser would on `path`, and says what it asked.
  function early(path: string, answer: () => Promise<Response> = async () => up()) {
    history.replaceState(null, "", path);
    calls.length = 0;
    delete window.__earlyMe;
    vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
      if (!url.endsWith("/auth/me")) return Promise.resolve(new Response("{}", { status: 500 }));
      calls.push({ url, init });
      return calls.length === 1 ? answer() : Promise.resolve(up());
    });
    new Function(earlyMeScript(apiUrl))();
    return calls;
  }
  afterEach(() => {
    delete window.__earlyMe;
    history.replaceState(null, "", "/");
  });
  const show = async () => {
    render(<AppShell>the page</AppShell>);
    await pass(0);
  };

  it("asks what the shell would ask: the address's team, in lower case, or none", () => {
    for (const [path, team] of [["/t/acme22/home", "acme22"], ["/t/ACME22/posts/1", "acme22"], ["/t/_/home", undefined], ["/security", undefined], ["/profile/shortcuts", undefined], ["/admin", undefined], ["/admin/users", undefined]] as const) {
      const [call, second] = early(path);
      expect([path, call.url, call.init.credentials, call.init.headers]).toEqual([path, `${apiUrl}/auth/me`, "include", team ? { "X-Team": team } : {}]);
      expect(second).toBeUndefined();
    }
  });

  it("asks nothing on a public or a sign-in page", () => {
    for (const path of ["/", "/login", "/login/email", "/signup", "/welcome/terms", "/pricing", "/docs/cloud/use", "/r/token", "/wall/acme22", "/l/acme", "/p/acme22/terms", "/invite/x", "/tools", "/security-policy", "/administrators"]) {
      expect([path, early(path).length]).toEqual([path, 0]);
    }
  });

  it("knows every page that has the shell", () => {
    const top = [...readdirSync("app/(app)", { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name), "admin"];
    for (const dir of top) expect([dir, early(`/${dir}/acme22`).length]).toEqual([dir, 1]);
  });

  it("can't be broken out of by brain's address", () => {
    expect(earlyMeScript('https://x.example/</script><script>alert(1)//"')).not.toContain("</script");
  });

  it("is the shell's one check, used once", async () => {
    early("/t/acme22/home");
    await show();
    expect(screen.getByText("the page")).toBeTruthy();
    expect(calls).toHaveLength(1);
    expect(window.__earlyMe).toBeNull();
    cleanup();
    await show();
    expect(calls).toHaveLength(2);
  });

  it("asks nothing when the shell was first", async () => {
    early("/t/acme22/home");
    await show();
    new Function(earlyMeScript(apiUrl))();
    expect(calls).toHaveLength(1);
  });

  it("still sends a signed-out visitor to the sign-in page", async () => {
    early("/t/acme22/home", async () => new Response("{}", { status: 401 }));
    await show();
    expect(replace).toHaveBeenCalledWith("/login");
    expect(calls).toHaveLength(1);
  });

  it("still puts the Terms first", async () => {
    early("/t/acme22/home", async () => Response.json({ ...user, terms: { accepted: false, version: null, current: "2026-11-30" } }));
    await show();
    expect(replace).toHaveBeenCalledWith("/welcome/terms?next=%2Ft%2Facme22%2Fhome");
  });

  it("counts as the first try when it is lost", async () => {
    early("/t/acme22/home", () => Promise.reject(new TypeError("Failed to fetch")));
    await show();
    expect(calls).toHaveLength(1);
    await pass(625);
    expect(calls).toHaveLength(2);
    expect(screen.getByText("the page")).toBeTruthy();
  });

  it.each([
    ["for another team", () => (window.__earlyMe!.team = "beta33")],
    ["for another page", () => (window.__earlyMe!.path = "/t/acme22/posts")],
    ["from another address than config.js names", () => (window.__earlyMe!.url = "https://api.example.com/auth/me")],
    ["too long ago", () => (window.__earlyMe!.at -= 30_000)],
    ["before the page was left", () => window.dispatchEvent(new Event("pagehide"))],
  ])("is not used when it was asked %s", async (_, change) => {
    early("/t/acme22/home");
    change();
    await show();
    expect(calls).toHaveLength(2);
    expect(window.__earlyMe).toBeNull();
  });
});
