// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { watchPublish } from "@/lib/publish-watch";

let hidden = false;
const show = (on: boolean) => {
  hidden = !on;
  document.dispatchEvent(new Event("visibilitychange"));
};
const wait = (seconds: number) => vi.advanceTimersByTimeAsync(seconds * 1000);

describe("watchPublish", () => {
  let stop = () => {};
  const check = vi.fn<() => Promise<void>>();
  const onSlow = vi.fn();
  const onEnd = vi.fn();
  beforeEach(() => {
    vi.useFakeTimers();
    hidden = false;
    vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
    for (const f of [check, onSlow, onEnd]) f.mockReset();
    check.mockResolvedValue();
    stop = watchPublish(check, onSlow, onEnd);
  });
  afterEach(() => {
    stop();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("checks every 2 s for a minute, then every 10 s, and gives up after 15 minutes", async () => {
    await wait(59);
    expect(check).toHaveBeenCalledTimes(29);
    expect(onSlow).not.toHaveBeenCalled();
    await wait(1);
    expect(onSlow).toHaveBeenCalled();
    await wait(60);
    expect(check).toHaveBeenCalledTimes(36);
    await wait(13 * 60);
    expect(onEnd).toHaveBeenCalledTimes(1);
    const calls = check.mock.calls.length;
    expect(calls).toBe(114);
    await wait(3600);
    expect(check).toHaveBeenCalledTimes(calls);
  });

  it("asks nothing in a hidden tab and at once when the person is back", async () => {
    await wait(4);
    show(false);
    await wait(300);
    expect(check).toHaveBeenCalledTimes(2);
    show(true);
    expect(check).toHaveBeenCalledTimes(3);
    await wait(10);
    expect(check).toHaveBeenCalledTimes(4);
  });

  it("looks once more when the person is back after the end", async () => {
    show(false);
    await wait(3600);
    show(true);
    expect(check).toHaveBeenCalledTimes(1);
    await wait(60);
    expect(check).toHaveBeenCalledTimes(1);
    expect(onEnd).toHaveBeenCalled();
  });

  it("never has two checks out, and goes on after one that failed", async () => {
    let done = () => {};
    check.mockImplementationOnce(() => new Promise((_, no) => (done = () => no(new Error("offline")))));
    await wait(30);
    show(false);
    show(true);
    expect(check).toHaveBeenCalledTimes(1);
    done();
    await wait(2);
    expect(check).toHaveBeenCalledTimes(2);
  });

  it("stops for good, also with a check out", async () => {
    let done = () => {};
    check.mockImplementationOnce(() => new Promise((ok) => (done = ok)));
    await wait(2);
    stop();
    done();
    await wait(60);
    show(true);
    expect(check).toHaveBeenCalledTimes(1);
  });
});
