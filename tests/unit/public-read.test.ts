import { describe, expect, it, vi } from "vitest";
import { sharedRead } from "@/lib/public-read";

const setup = (...answers: (string | null | Error)[]) => {
  let at = 0;
  const read = vi.fn(async () => {
    const answer = answers.length > 1 ? answers.shift()! : answers[0]!;
    if (answer instanceof Error) throw answer;
    return answer as string | null | "error";
  });
  return { read, get: sharedRead<string>(read, () => at), pass: (ms: number) => (at += ms) };
};

describe("sharedRead", () => {
  it("asks once for visitors who arrive together, and once per page", async () => {
    const { read, get } = setup("post");
    expect(await Promise.all([get("a"), get("a"), get("a")])).toEqual(["post", "post", "post"]);
    expect(read).toHaveBeenCalledTimes(1);
    await get("b");
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("never serves an edited or taken back page past 30 seconds, not even once while it asks again", async () => {
    const { get, pass } = setup("old", "new", null);
    expect(await get("a")).toBe("old");
    pass(29_999);
    expect(await get("a")).toBe("old");
    pass(1);
    expect(await get("a")).toBe("new");
    pass(30_000);
    expect(await get("a")).toBeNull();
  });

  it("counts the 30 seconds from the question, so a slow answer is not kept longer", async () => {
    let at = 0;
    const read = vi.fn(async () => {
      at += 4_000;
      return "post";
    });
    const get = sharedRead<string>(read, () => at);
    await get("a");
    at = 29_999;
    await get("a");
    expect(read).toHaveBeenCalledTimes(1);
    at = 30_000;
    await get("a");
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("asks again soon for a page that is not there, and sooner after a failure", async () => {
    const none = setup(null, "post");
    expect(await none.get("a")).toBeNull();
    none.pass(9_999);
    expect(await none.get("a")).toBeNull();
    none.pass(1);
    expect(await none.get("a")).toBe("post");

    const down = setup("error", new Error("down"), "post");
    expect(await down.get("a")).toBe("error");
    down.pass(2_999);
    expect(await down.get("a")).toBe("error");
    expect(down.read).toHaveBeenCalledTimes(1);
    down.pass(1);
    expect(await down.get("a")).toBe("error");
    down.pass(3_000);
    expect(await down.get("a")).toBe("post");
  });

  it("gives up waiting when told to, and keeps the late answer for the next visitor", async () => {
    let answer!: (v: string) => void;
    const read = vi.fn(() => new Promise<string>((done) => (answer = done)));
    const get = sharedRead<string>(read, () => 0);
    expect(await get("a", 5)).toBe("error");
    const next = get("a");
    answer("post");
    expect(await next).toBe("post");
    expect(await get("a", 5)).toBe("post");
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("forgets the oldest page when it holds 200", async () => {
    const { read, get } = setup("post");
    for (let i = 0; i < 201; i++) await get(`k${i}`);
    await get("k200");
    expect(read).toHaveBeenCalledTimes(201);
    await get("k0");
    expect(read).toHaveBeenCalledTimes(202);
  });
});
