import { afterEach, describe, expect, it, vi } from "vitest";
import { suggestReplies } from "@/lib/ai";
import { chars, checkText, drafts, followTeam, getReplyPreview, getReplySetup, isEmpty, lineSource, oneLine, saveReplySetup, setupInput, setupPath, unchanged, type Rule } from "@/lib/reply-setup";

const reply = (status: number, body?: unknown) =>
  vi.fn(async () => (body === undefined ? new Response(null, { status }) : Response.json(body, { status })));
const sent = (fetch: ReturnType<typeof reply>) => {
  const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
  return { url, method: init.method ?? "GET", body: init.body ? JSON.parse(init.body as string) : undefined };
};
const rule = (id: string, text: string, extra: Partial<Rule> = {}): Rule => ({ id, text, checked: true, check: null, recognised: false, ...extra });

afterEach(() => vi.unstubAllGlobals());

describe("reply setup requests", () => {
  it("reads and saves the team's level, and a set's at its own address", async () => {
    let fetch = reply(200, {});
    vi.stubGlobal("fetch", fetch);
    await getReplySetup();
    expect(sent(fetch).url).toMatch(/\/v1\/team\/ai\/reply-setup$/);
    fetch = reply(200, {});
    vi.stubGlobal("fetch", fetch);
    await saveReplySetup({ instructions: "Be brief", rules: [] }, "s 1");
    expect(sent(fetch)).toMatchObject({ method: "PUT", body: { instructions: "Be brief", rules: [] } });
    expect(sent(fetch).url).toMatch(/\/v1\/social-sets\/s%201\/reply-setup$/);
    fetch = reply(204);
    vi.stubGlobal("fetch", fetch);
    expect(await followTeam("s1")).toBe("ok");
    expect(sent(fetch).method).toBe("DELETE");
    fetch = reply(200, {});
    vi.stubGlobal("fetch", fetch);
    await getReplyPreview("s1");
    expect(sent(fetch).url).toMatch(/\/v1\/team\/ai\/reply-setup\/preview\?set=s1$/);
  });
  it("maps brain's refusals, and an older brain's 404", async () => {
    for (const code of ["invalid_instructions", "too_many_rules", "invalid_rule", "invalid_check", "confirm_none", "invalid_mode", "invalid_rules_off"] as const) {
      vi.stubGlobal("fetch", reply(422, { error: code }));
      expect(await saveReplySetup({ instructions: "", rules: [] })).toBe(code);
    }
    vi.stubGlobal("fetch", reply(404, { error: "not_found" }));
    expect(await getReplySetup()).toBe("not_found");
  });
  it("tells setup_needed from every other answer to Generate replies", async () => {
    vi.stubGlobal("fetch", reply(409, { error: "setup_needed", level: "set", set_id: "s1" }));
    expect(await suggestReplies("12")).toEqual({ setup_needed: { level: "set", set_id: "s1" } });
    vi.stubGlobal("fetch", reply(409, { error: "setup_needed", level: "team", set_id: null }));
    expect(await suggestReplies("12")).toEqual({ setup_needed: { level: "team", set_id: null } });
    vi.stubGlobal("fetch", reply(409, { error: "feature_off" }));
    expect(await suggestReplies("12")).toBe("feature_off");
    vi.stubGlobal("fetch", reply(409));
    expect(await suggestReplies("12")).toBe("error");
  });
});

describe("what a save sends", () => {
  const saved = rule("r1", "Keep it tight", { check: { kind: "max_words", max: 20 } });
  it("sends an untouched rule back as answered and a changed one with its words only", () => {
    const [a] = drafts([saved]);
    expect(unchanged(a!)).toBe(true);
    expect(setupInput(" Be brief ", [a!]).rules).toEqual([saved]);
    const edited = { ...a!, text: "Keep it  short " };
    expect(unchanged(edited)).toBe(false);
    expect(setupInput("", [edited]).rules).toEqual([{ id: "r1", text: "Keep it short", checked: true }]);
    // A rule the team asked to be stated only stays that way when its words change.
    const stated = { ...drafts([rule("r2", "Never say sorry", { checked: false })])[0]!, text: "Never say sorry to anyone" };
    expect(setupInput("", [stated]).rules).toEqual([{ id: "r2", text: "Never say sorry to anyone", checked: false }]);
  });
  it("drops empty rules, sends a repeated one once and trims the instructions", () => {
    const out = setupInput("  Reply in their language.\n", [
      { key: "a", text: " No   emoji " },
      { key: "b", text: "   " },
      { key: "c", text: "no EMOJI" },
    ]);
    expect(out).toEqual({ instructions: "Reply in their language.", rules: [{ text: "No emoji" }] });
  });
  it("says none only when there is nothing to save, and never for a set switched off", () => {
    expect(setupInput("", [])).toEqual({ instructions: "", rules: [], none: true });
    expect(setupInput("x", []).none).toBeUndefined();
    expect(setupInput("", [], { mode: "suggest", rulesOff: [] })).toEqual({ instructions: "", rules: [], mode: "suggest", rules_off: [], none: true });
    expect(setupInput("", [], { mode: "off", rulesOff: [] }).none).toBeUndefined();
    expect(setupInput("", [], { mode: null, rulesOff: ["t1"] })).toEqual({ instructions: "", rules: [], mode: null, rules_off: ["t1"] });
  });
  it("knows an empty level", () => {
    expect(isEmpty(" ", [{ key: "a", text: "  " }])).toBe(true);
    expect(isEmpty("", [{ key: "a", text: "No emoji" }])).toBe(false);
    expect(isEmpty("", [], ["t1"])).toBe(false);
  });
});

describe("reply setup wording", () => {
  it("counts characters as brain does and folds a rule to one line", () => {
    expect(chars("a😀b")).toBe(3);
    expect(oneLine("  No\n em   dashes ")).toBe("No em dashes");
  });
  it("says what each check looks for", () => {
    expect(checkText({ kind: "banned_text", text: "sorry" })).toBe('Every reply is checked: it never holds "sorry".');
    expect(checkText({ kind: "no_emoji" })).toBe("Every reply is checked: no emoji.");
    expect(checkText({ kind: "no_hashtags" })).toBe("Every reply is checked: no hashtags.");
    expect(checkText({ kind: "max_sentences", max: 1 })).toBe("Every reply is checked: at most 1 sentence.");
    expect(checkText({ kind: "max_characters", max: 200 })).toBe("Every reply is checked: at most 200 characters.");
    expect(checkText({ kind: "max_words", max: 20 })).toBe("Every reply is checked: at most 20 words.");
  });
  it("links a level's setup and names a preview line's source", () => {
    expect(setupPath("team", null)).toBe("/ai#reply-instructions");
    expect(setupPath("set", "s 1")).toBe("/sets?replies=s%201");
    expect(setupPath("set", null)).toBe("/ai#reply-instructions");
    expect(lineSource({ kind: "rule", from: "team" })).toBe("Team rule");
    expect(lineSource({ kind: "instructions", from: "set" })).toBe("Set instructions");
    expect(lineSource({ kind: "tone", from: "default" })).toBe("Default tone");
  });
});
