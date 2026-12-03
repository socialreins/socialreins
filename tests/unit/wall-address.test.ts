import { beforeEach, describe, expect, it, vi } from "vitest";
import { bioExists, bioPage, forgetWalls, wallExists } from "@/lib/wall-address";

const brain = "http://brain.test";
const reply = (status: number) => vi.fn(async () => (status === 200 ? Response.json({ team: "Acme Co.", items: [] }) : new Response(null, { status })));
const ask = (f: ReturnType<typeof vi.fn>) => f as unknown as typeof fetch;

beforeEach(forgetWalls);

describe("wallExists", () => {
  it("asks brain, lowercased, and remembers the answer for a while", async () => {
    const f = reply(200);
    expect(await wallExists("Acme", brain, ask(f), 1000)).toBe(true);
    expect((f.mock.calls[0] as unknown as [string])[0]).toBe(`${brain}/v1/public/testimonials/acme`);
    expect(await wallExists("acme", brain, ask(f), 1000 + 59_000)).toBe(true);
    expect(f).toHaveBeenCalledTimes(1);
    expect(await wallExists("acme", brain, ask(f), 1000 + 61_000)).toBe(true);
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("remembers a missing wall for 15 seconds, so a new one is found soon", async () => {
    const f = reply(404);
    expect(await wallExists("not-a-team", brain, ask(f), 0)).toBe(false);
    expect(await wallExists("not-a-team", brain, ask(f), 14_000)).toBe(false);
    expect(f).toHaveBeenCalledTimes(1);
    expect(await wallExists("not-a-team", brain, ask(f), 16_000)).toBe(false);
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("asks once for requests that arrive together", async () => {
    const f = reply(200);
    expect(await Promise.all([1, 2, 3].map(() => wallExists("acme", brain, ask(f), 0)))).toEqual([true, true, true]);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("does not ask for what cannot be an address", async () => {
    const f = reply(200);
    for (const odd of ["_", "ab", "a_b", "x".repeat(33), "a/b", "  "]) expect(await wallExists(odd, brain, ask(f))).toBe(false);
    expect(f).not.toHaveBeenCalled();
  });

  it("says yes when brain cannot be asked, so the page is not a false 404", async () => {
    const down = vi.fn(async () => Promise.reject(new Error("down")));
    expect(await wallExists("acme", brain, ask(down), 0)).toBe(true);
    expect(await wallExists("acme", brain, ask(down), 4000)).toBe(true);
    expect(down).toHaveBeenCalledTimes(1);
  });
});

describe("bioExists", () => {
  it("asks the bio route and keeps its answer apart from a wall of the same name", async () => {
    const f = vi.fn(async (url: string) => (url.includes("/bio/") ? new Response(null, { status: 404 }) : Response.json({ team: "Acme", items: [] })));
    expect(await wallExists("acme", brain, ask(f), 0)).toBe(true);
    expect(await bioExists("acme", brain, ask(f), 0)).toBe(false);
    expect(f.mock.calls.map((c) => (c as unknown as [string])[0])).toEqual([`${brain}/v1/public/testimonials/acme`, `${brain}/v1/public/bio/acme`]);
    // Each is remembered on its own.
    expect(await bioExists("acme", brain, ask(f), 1000)).toBe(false);
    expect(await wallExists("acme", brain, ask(f), 1000)).toBe(true);
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("shows a page that was deleted or switched off as missing within a minute, and a new one within 15 seconds", async () => {
    let live = true;
    const f = vi.fn(async () => (live ? Response.json({ title: "Acme" }) : new Response(null, { status: 404 })));
    expect(await bioExists("acme", brain, ask(f), 0)).toBe(true);
    live = false;
    expect(await bioExists("acme", brain, ask(f), 59_000)).toBe(true);
    expect(await bioExists("acme", brain, ask(f), 60_001)).toBe(false);
    // A page switched on after a miss is found by the next ask after 15 seconds.
    live = true;
    expect(await bioExists("acme", brain, ask(f), 74_000)).toBe(false);
    expect(await bioExists("acme", brain, ask(f), 75_002)).toBe(true);
    // Asked at 0, at 60 s (the "exists" answer ran out) and at 75 s (the miss ran out): nothing in between.
    expect(f).toHaveBeenCalledTimes(3);
  });

  it("does not ask about a handle that cannot be one", async () => {
    const f = reply(200);
    expect(await bioExists("a", brain, ask(f), 0)).toBe(false);
    expect(await bioExists("has_underscore", brain, ask(f), 0)).toBe(false);
    expect(f).not.toHaveBeenCalled();
  });
});

describe("bioPage", () => {
  it("reads where a renamed handle went, and remembers it like any other answer", async () => {
    const f = vi.fn(async () => Response.json({ error: "not_found", moved_to: "new-name" }, { status: 404 }));
    expect(await bioPage("Old-Name", brain, ask(f), 0)).toMatchObject({ exists: false, to: "new-name" });
    expect(await bioPage("old-name", brain, ask(f), 10_000)).toMatchObject({ to: "new-name" });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("takes a moved_to that is no address for none", async () => {
    const f = vi.fn(async () => Response.json({ moved_to: "../admin" }, { status: 404 }));
    expect((await bioPage("old-name", brain, ask(f), 0)).to).toBeUndefined();
  });

  it("sends the web server's key to the bio route and to no other", async () => {
    vi.stubEnv("WEB_SERVER_KEY", "secret-key-of-the-web-server-00000");
    const f = vi.fn(async (_url: string, _init?: RequestInit) => new Response(null, { status: 404 }));
    await bioExists("acme", brain, ask(f), 0);
    await wallExists("acme", brain, ask(f), 0);
    const sent = f.mock.calls.map((c) => (c[1]?.headers as Record<string, string> | undefined)?.["x-web-key"]);
    expect(sent).toEqual(["secret-key-of-the-web-server-00000", undefined]);
    vi.unstubAllEnvs();
  });

  it("asks nothing for text that cannot be an address, however many probes", async () => {
    const f = reply(200);
    for (const probe of ["a", "has space", "UP/../x", "x".repeat(33), "ünï-code", ""]) expect(await bioExists(probe, brain, ask(f), 0)).toBe(false);
    expect(f).not.toHaveBeenCalled();
  });

  it("asks once for the same handle in any case", async () => {
    const f = reply(404);
    await Promise.all(["Acme", "ACME", "acme"].map((h) => bioExists(h, brain, ask(f), 0)));
    expect(f).toHaveBeenCalledTimes(1);
  });
});
