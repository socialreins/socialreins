// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Recover = typeof import("@/lib/recover");
let auth: typeof import("@/lib/auth");
let recover: Recover;
const show = (state: "visible" | "hidden") => {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
  document.dispatchEvent(new Event("visibilitychange"));
};
const online = () => window.dispatchEvent(new Event("online"));
const cut = () => Promise.reject(new TypeError("Failed to fetch"));
const slow = () => Promise.reject(new DOMException("slow", "TimeoutError"));
const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }));

beforeEach(async () => {
  vi.useFakeTimers();
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  vi.resetModules();
  show("visible");
  auth = await import("@/lib/auth");
  recover = await import("@/lib/recover");
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
const asks = (...answers: (() => Promise<Response>)[]) => {
  const fetch = vi.fn(() => (answers.length > 1 ? answers.shift()! : answers[0]!)());
  vi.stubGlobal("fetch", fetch);
  return fetch;
};

describe("a read that gets no answer", () => {
  it("is sent once when it is answered", async () => {
    const fetch = asks(() => json({ a: 1 }));
    expect(await auth.api("/v1/x")).toEqual({ a: 1 });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("is sent once more, a second later, when the network cut it", async () => {
    const fetch = asks(cut, () => json({ a: 1 }));
    const r = auth.api("/v1/x");
    await vi.advanceTimersByTimeAsync(999);
    expect(fetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(await r).toEqual({ a: 1 });
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  it("is not repeated when the repeat of another read was just lost", async () => {
    const fetch = asks(cut);
    const first = auth.api("/v1/x");
    await vi.advanceTimersByTimeAsync(100);
    const second = auth.api("/v1/y");
    await vi.advanceTimersByTimeAsync(2_000);
    expect([await first, await second]).toEqual(["error", "error"]);
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(recover.justLost()).toBe(true);
  });
  it("is sent once more when it ran out of time", async () => {
    const fetch = asks(slow);
    const r = auth.api("/v1/x");
    await vi.advanceTimersByTimeAsync(20_000);
    expect(await r).toBe("timeout");
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  it("is final with any answer from brain, and a write is never sent twice", async () => {
    for (const status of [400, 401, 404, 429, 500, 502, 503]) {
      const fetch = asks(() => json({ error: "x" }, status));
      expect(typeof (await auth.api("/v1/x"))).toBe("string");
      await vi.advanceTimersByTimeAsync(10_000);
      expect(fetch).toHaveBeenCalledTimes(1);
    }
    for (const method of ["POST", "PUT", "PATCH", "DELETE"])
      for (const lost of [cut, slow]) {
        const fetch = asks(lost);
        const r = auth.api("/v1/x", method, {});
        online();
        await vi.advanceTimersByTimeAsync(20_000);
        await r;
        expect(fetch).toHaveBeenCalledTimes(1);
      }
  });
  it("is dropped and sent again at once when the connection comes back while it hangs", async () => {
    let n = 0;
    const fetch = vi.fn((_: string, init: RequestInit) => (++n > 1 ? json({ a: 1 }) : new Promise<Response>((_, no) => init.signal!.addEventListener("abort", () => no(new DOMException("", "AbortError"))))));
    vi.stubGlobal("fetch", fetch);
    const r = auth.api("/v1/x");
    await vi.advanceTimersByTimeAsync(2_000);
    online();
    await vi.advanceTimersByTimeAsync(0);
    expect(await r).toEqual({ a: 1 });
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  it("is sent once each while brain stays away, and with its repeat again after the tab comes back", async () => {
    const fetch = asks(cut);
    const all = async () => {
      fetch.mockClear();
      const r = auth.api("/v1/x");
      await vi.advanceTimersByTimeAsync(5_000);
      await r;
      return fetch.mock.calls.length;
    };
    expect(await all()).toBe(2);
    expect(await all()).toBe(1);
    show("hidden");
    show("visible");
    expect(await all()).toBe(2);
  });
  it("is not repeated for a team the tab has left", async () => {
    auth.setTabTeam("one");
    const fetch = asks(cut);
    const r = auth.api("/v1/x");
    auth.setTabTeam("two");
    await vi.advanceTimersByTimeAsync(5_000);
    await r;
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe("a failed load on screen", () => {
  it("presses its Retry after growing waits, across messages, and never in a hidden tab", async () => {
    const retry = vi.fn();
    let stop = recover.retryByItself("posts", retry, () => false);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(retry).toHaveBeenCalledTimes(1);
    // The message went away while it loaded and is back.
    stop();
    stop = recover.retryByItself("posts", retry, () => false);
    await vi.advanceTimersByTimeAsync(14_000);
    expect(retry).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(retry).toHaveBeenCalledTimes(2);
    show("hidden");
    await vi.advanceTimersByTimeAsync(3_600_000);
    online();
    expect(retry).toHaveBeenCalledTimes(2);
    show("visible");
    online();
    expect(retry).toHaveBeenCalledTimes(3);
    stop();
    await vi.advanceTimersByTimeAsync(3_600_000);
    expect(retry).toHaveBeenCalledTimes(3);
  });
  it("leaves the button to a person who is on it", async () => {
    const retry = vi.fn();
    const stop = recover.retryByItself("lists", retry, () => true);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(retry).not.toHaveBeenCalled();
    stop();
  });
});
