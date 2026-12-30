import { afterEach, describe, expect, it, vi } from "vitest";
import { keyInput, saveAi, setAiKey, suggestReplies, testAiKey, testText, usageText, writeVoice } from "@/lib/ai";
import { AI_WAIT_MS } from "@/lib/ai-wait";
import { askHelp } from "@/lib/writing-help";

const reply = (status: number, body?: unknown) =>
  vi.fn(async () => (body === undefined ? new Response(null, { status }) : Response.json(body, { status })));
const sent = (fetch: ReturnType<typeof reply>) => {
  const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
  return { url, method: init.method, body: JSON.parse(init.body as string) };
};

afterEach(() => vi.unstubAllGlobals());

describe("AI requests", () => {
  it("sends a compatible endpoint with its base URL and model, and the provider's own without", () => {
    expect(keyInput("openai", " gsk_1 ", " https://api.groq.com/openai/v1 ", " llama ")).toEqual({
      provider: "openai",
      key: "gsk_1",
      base_url: "https://api.groq.com/openai/v1",
      model: "llama",
    });
    expect(keyInput("anthropic", "sk-ant-1", "  ", "ignored")).toEqual({ provider: "anthropic", key: "sk-ant-1" });
  });
  it("maps brain's refusals", async () => {
    vi.stubGlobal("fetch", reply(422, { error: "invalid_base_url" }));
    expect(await setAiKey({ provider: "openai", key: "k", base_url: "http://x" })).toBe("invalid_base_url");
    vi.stubGlobal("fetch", reply(403, { error: "reauth_required" }));
    expect(await setAiKey({ provider: "openai", key: "sk-x" })).toBe("reauth_required");
    vi.stubGlobal("fetch", reply(422, { error: "ai_off" }));
    expect(await saveAi({ source: "off", tone: "", features: { comment_replies: { mode: "suggest", skip_handled: true } }, learn: true, voice: "" })).toBe("ai_off");
    vi.stubGlobal("fetch", reply(429, { error: "ai_daily_cap" }));
    expect(await suggestReplies("12")).toBe("ai_daily_cap");
  });
  it("asks for suggestions of one item, naming the ones shown", async () => {
    const fetch = reply(200, { suggestions: ["Thanks!"], model: "m" });
    vi.stubGlobal("fetch", fetch);
    expect(await suggestReplies("12", ["Old"])).toEqual({ suggestions: ["Thanks!"], model: "m" });
    expect(sent(fetch)).toMatchObject({ method: "POST", body: { previous: ["Old"] } });
    expect(sent(fetch).url).toMatch(/\/v1\/inbox-items\/12\/suggestions$/);
  });
  it("sends a member's note only when there is one", async () => {
    const withNote = reply(200, { suggestions: ["Thanks!"], model: "m" });
    vi.stubGlobal("fetch", withNote);
    await suggestReplies("12", ["Old"], "  shorter  ");
    expect(sent(withNote).body).toEqual({ previous: ["Old"], feedback: "shorter" });
    const blank = reply(200, { suggestions: ["Thanks!"], model: "m" });
    vi.stubGlobal("fetch", blank);
    await suggestReplies("12", ["Old"], "   ");
    expect(sent(blank).body).toEqual({ previous: ["Old"] });
  });
});

describe("AI words", () => {
  it("say what a key test found", () => {
    expect(testText({ ok: true, status: null, model: "llama" })).toBe("It works: llama answered.");
    expect(testText({ ok: false, status: 401, model: null })).toMatch(/refused the key/);
    expect(testText({ ok: false, status: 404, model: null })).toMatch(/base URL and the model/);
    expect(testText({ ok: false, status: null, model: null })).toMatch(/did not answer/);
  });
  it("say the allowance used and left, never below zero", () => {
    expect(usageText({ used: 12, cap: 200 })).toBe("12 of 200 used, 188 left in the last 24 hours.");
    expect(usageText({ used: 205, cap: 200 })).toContain("0 left");
    expect(usageText({ used: 3, cap: 0 })).toMatch(/No daily limit/);
  });
});

describe("the wait for an AI answer", () => {
  // A fetch that never answers and fails with its signal's reason, as a browser's does.
  const never = () => vi.fn((_: string, init: RequestInit) => new Promise<Response>((_, no) => init.signal!.addEventListener("abort", () => no(init.signal!.reason))));

  it("fits brain's two model calls of 20 seconds", () => expect(AI_WAIT_MS).toBeGreaterThan(2 * 20_000));

  it("gives up at its own limit, not at the 10 seconds of other calls", async () => {
    vi.useFakeTimers();
    try {
      vi.stubGlobal("fetch", never());
      const cancel = new AbortController().signal;
      let done = 0;
      const asks = [suggestReplies("12", [], "", cancel), askHelp("ideas", "x", {}, cancel)].map((p) => p.finally(() => done++));
      await vi.advanceTimersByTimeAsync(AI_WAIT_MS - 1);
      expect(done).toBe(0);
      await vi.advanceTimersByTimeAsync(1);
      expect(await Promise.all(asks)).toEqual(["timeout", "timeout"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("stops at once when the person stops it, also before it was sent", async () => {
    const fetch = never();
    vi.stubGlobal("fetch", fetch);
    const cancel = new AbortController();
    const ask = askHelp("ideas", "x", {}, cancel.signal);
    cancel.abort();
    expect(await ask).toBe("error");
    expect((fetch.mock.calls[0]![1].signal as AbortSignal).aborted).toBe(true);
    void askHelp("ideas", "x", {}, cancel.signal);
    expect((fetch.mock.calls[1]![1].signal as AbortSignal).aborted).toBe(true);
  });

  it("gives the key test and the voice draft the same time", async () => {
    const limit = vi.spyOn(AbortSignal, "timeout");
    vi.stubGlobal("fetch", reply(200, {}));
    await testAiKey();
    await writeVoice();
    expect(limit.mock.calls).toEqual([[AI_WAIT_MS], [AI_WAIT_MS]]);
    limit.mockRestore();
  });
});
