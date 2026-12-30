// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const user = { id: "u1", email: "me@example.com", name: "Me", username: null, current_team: { id: "t1", name: "Acme", code: "acme22", slug: null, role: "owner" } };
const replace = vi.fn();
const router = { replace, push: vi.fn(), prefetch: vi.fn(), back: vi.fn() };
vi.mock("next/navigation", () => ({ usePathname: () => "/t/acme22/home", useRouter: () => router, useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/billing", async (original) => ({ ...(await original<typeof import("@/lib/billing")>()), loadBilling: async () => ({ kind: "error" }) }));

import { AppShell } from "@/components/app-shell";
import { retryPause, SLOW_MS, startupScript } from "@/lib/startup";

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
