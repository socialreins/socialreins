import { afterEach, describe, expect, it, vi } from "vitest";
import { getAi } from "@/lib/ai";
import { lineSource } from "@/lib/reply-setup";
import {
  changesText,
  costText,
  deleteLine,
  evidenceText,
  getLearning,
  isLimited,
  learningProblems,
  learningUsageText,
  leftOutText,
  lineToRule,
  nextRunText,
  resultText,
  runCostText,
  runFailure,
  runLearning,
  saveSchedule,
  scheduleLocked,
  statusText,
  triggerText,
  updateLine,
  waitText,
  type Changes,
  type Cost,
} from "@/lib/reply-learning";

const reply = (status: number, body?: unknown, headers?: Record<string, string>) =>
  vi.fn(async () => (body === undefined ? new Response(null, { status, headers }) : Response.json(body, { status, headers })));
const sent = (fetch: ReturnType<typeof reply>) => {
  const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
  return { url, method: init.method ?? "GET", body: init.body ? JSON.parse(init.body as string) : undefined };
};
const changes = (added = 0, removed = 0, reworded = 0): Changes => ({
  added: Array.from({ length: added }, (_, n) => `a${n}`),
  removed: Array.from({ length: removed }, (_, n) => `r${n}`),
  reworded: Array.from({ length: reworded }, (_, n) => ({ from: `f${n}`, to: `t${n}` })),
});
const cost = (extra: Partial<Cost> = {}): Cost => ({ unit: "ai_call", charged: true, paid_from: "plan_then_credits", per_run_cap: 10, levels: 1, per_run: 1, monthly_weekly: 5, monthly_daily: 31, ...extra });
const NOW = Date.parse("2026-12-07T10:00:00Z");

afterEach(() => vi.unstubAllGlobals());

describe("learning requests", () => {
  it("reads the team's level and a set's at its own address", async () => {
    let fetch = reply(200, {});
    vi.stubGlobal("fetch", fetch);
    await getLearning();
    expect(sent(fetch).url).toMatch(/\/v1\/team\/ai\/learning$/);
    fetch = reply(200, {});
    vi.stubGlobal("fetch", fetch);
    await getLearning("s 1");
    expect(sent(fetch).url).toMatch(/\/v1\/social-sets\/s%201\/learning$/);
  });
  it("changes, deletes and promotes one line by its id", async () => {
    let fetch = reply(200, {});
    vi.stubGlobal("fetch", fetch);
    await updateLine("l1", { verdict: "none" });
    expect(sent(fetch)).toMatchObject({ method: "PATCH", body: { verdict: "none" } });
    expect(sent(fetch).url).toMatch(/\/v1\/team\/ai\/learning\/lines\/l1$/);
    fetch = reply(200, {});
    vi.stubGlobal("fetch", fetch);
    await deleteLine("l1");
    expect(sent(fetch).method).toBe("DELETE");
    fetch = reply(200, { rules: [], learning: {} });
    vi.stubGlobal("fetch", fetch);
    await lineToRule("l1");
    expect(sent(fetch).method).toBe("POST");
    expect(sent(fetch).url).toMatch(/\/v1\/team\/ai\/learning\/lines\/l1\/rule$/);
  });
  it("maps brain's refusals", async () => {
    vi.stubGlobal("fetch", reply(422, { error: "invalid_line" }));
    expect(await updateLine("l1", { text: "" })).toBe("invalid_line");
    vi.stubGlobal("fetch", reply(422, { error: "too_many_rules" }));
    expect(await lineToRule("l1")).toBe("too_many_rules");
    vi.stubGlobal("fetch", reply(402, { error: "plan_limit", limit: "learn_schedule" }));
    expect(await saveSchedule("daily")).toBe("plan_limit_learn_schedule");
    vi.stubGlobal("fetch", reply(422, { error: "invalid_schedule" }));
    expect(await saveSchedule("off")).toBe("invalid_schedule");
  });
  it("starts a run and tells its refusals apart", async () => {
    const fetch = reply(202, { running: true });
    vi.stubGlobal("fetch", fetch);
    expect(await runLearning()).toEqual({ running: true });
    expect(sent(fetch)).toMatchObject({ method: "POST" });
    expect(sent(fetch).url).toMatch(/\/v1\/team\/ai\/learning\/run$/);
    for (const [status, error] of [[422, "ai_off"], [422, "learn_off"], [409, "setup_needed"], [409, "running"], [403, "forbidden"]] as const) {
      vi.stubGlobal("fetch", reply(status, { error }));
      expect(await runLearning()).toBe(error);
    }
    vi.stubGlobal("fetch", reply(429, { error: "rate_limited" }, { "Retry-After": "480" }));
    const limited = await runLearning();
    expect(limited).toEqual({ limited: true, seconds: 480 });
    expect(isLimited(limited)).toBe(true);
    // The header cannot always be read across origins.
    vi.stubGlobal("fetch", reply(429, { error: "rate_limited" }));
    expect(await runLearning()).toEqual({ limited: true, seconds: null });
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("offline"))));
    expect(await runLearning()).toBe("error");
  });
  it("reads AI settings from a brain without the learning run as having none", async () => {
    vi.stubGlobal("fetch", reply(200, { source: "ours", learn: true }));
    const s = await getAi();
    expect(typeof s === "object" && s.learning).toBeUndefined();
  });
});

describe("learning words", () => {
  it("say what a run changed", () => {
    expect(changesText(changes(3))).toBe("3 lines added");
    expect(changesText(changes(1))).toBe("1 line added");
    expect(changesText(changes(2, 1, 1))).toBe("2 lines added, 1 removed, 1 reworded");
    expect(changesText(changes(0, 1))).toBe("1 line removed");
    expect(changesText(changes(0, 0, 2))).toBe("2 lines reworded");
    expect(changesText(changes())).toBe("");
  });
  it("say how a run ended", () => {
    expect(statusText({ status: "done", reason: null, changes: changes(3) })).toBe("3 lines added");
    expect(statusText({ status: "done", reason: null, changes: changes() })).toBe("No changes");
    expect(statusText({ status: "skipped_no_evidence", reason: "not_enough_new_replies", changes: changes() })).toBe("Nothing new to learn yet");
    expect(statusText({ status: "skipped_no_credits", reason: "no_ai_credits", changes: changes() })).toBe("Skipped: no AI credits");
    expect(statusText({ status: "skipped_no_credits", reason: "ai_daily_cap", changes: changes() })).toBe("Skipped: daily AI limit reached");
    expect(statusText({ status: "failed", reason: "ai_failed", changes: changes() })).toBe("Failed");
    expect(statusText({ status: "running", reason: null, changes: changes() })).toBe("Running");
  });
  it("say what Update now did in one line", () => {
    expect(resultText({ status: "done", reason: null, changes: changes(3) })).toBe("3 lines added.");
    expect(resultText({ status: "done", reason: null, changes: changes() })).toBe("No changes.");
    expect(resultText({ status: "skipped_no_evidence", reason: null, changes: changes() })).toBe("Nothing new to learn yet.");
    expect(resultText(null)).toBe("Nothing new to learn yet.");
    expect(resultText({ status: "skipped_no_credits", reason: null, changes: changes() })).toBe("Skipped: no AI credits.");
    expect(resultText({ status: "failed", reason: null, changes: changes() })).toBe("The run failed. Try again later.");
    expect(resultText({ status: "running", reason: null, changes: changes() })).toBe("Still running. Check back later.");
  });
  it("name a run that ended badly as a failure", () => {
    expect(runFailure({ status: "failed", reason: "bad_answer" })).toBe("ai_failed");
    expect(runFailure({ status: "skipped_no_credits", reason: "no_ai_credits" })).toBe("no_ai_credits");
    expect(runFailure({ status: "skipped_no_credits", reason: "ai_daily_cap" })).toBe("ai_daily_cap");
    expect(runFailure({ status: "done", reason: null })).toBeNull();
    expect(runFailure({ status: "skipped_no_evidence", reason: null })).toBeNull();
    expect(runFailure(null)).toBeNull();
  });
  it("say the trigger, the evidence and the charge of a run", () => {
    expect(triggerText("manual")).toBe("Update now");
    expect(triggerText("schedule")).toBe("Scheduled");
    expect(evidenceText({ typed: 5, edited: 4, picked: 2, notes: 1, new: 3 })).toBe("12 examples, 3 new");
    expect(evidenceText({ typed: 1, edited: 0, picked: 0, notes: 0, new: 1 })).toBe("1 example");
    expect(evidenceText({ typed: 0, edited: 0, picked: 0, notes: 0, new: 0 })).toBe("0 examples");
    expect(runCostText({ cost: 1, charged: "plan" })).toBe("1 AI call");
    expect(runCostText({ cost: 0, charged: "own_key" })).toBe("Own key");
    expect(runCostText({ cost: 0, charged: null })).toBe("No charge");
  });
  it("say what a run costs in one short line", () => {
    expect(costText(cost(), "weekly")).toBe("1 AI call per run, up to 5 a month");
    expect(costText(cost(), "daily")).toBe("1 AI call per run, up to 31 a month");
    expect(costText(cost(), "off")).toBe("1 AI call per run");
    expect(costText(cost({ levels: 3, per_run: 3, monthly_weekly: 15, monthly_daily: 93 }), "weekly")).toBe("Up to 3 AI calls per run, up to 15 a month");
    expect(costText(cost({ charged: false, paid_from: "own_key", per_run: 0, monthly_weekly: 0, monthly_daily: 0 }), "daily")).toBe("Uses your own key");
    expect(costText(cost({ paid_from: "daily_cap" }), "weekly")).toBe("1 AI call per run, from the daily allowance");
    expect(costText(cost({ charged: false, per_run: 0 }), "weekly")).toBe("No charge");
  });
  it("say when the next run is, relative to now", () => {
    expect(nextRunText({ schedule: "weekly", next_run_at: "2026-12-10T10:00:00Z" }, true, NOW)).toBe("Next run in 3 days");
    expect(nextRunText({ schedule: "daily", next_run_at: "2026-12-07T15:00:00Z" }, true, NOW)).toBe("Next run in 5 hours");
    // No time, or one that passed: the run is due.
    expect(nextRunText({ schedule: "daily", next_run_at: null }, true, NOW)).toBe("Next run soon");
    expect(nextRunText({ schedule: "daily", next_run_at: "2026-12-07T09:00:00Z" }, true, NOW)).toBe("Next run soon");
    expect(nextRunText({ schedule: "off", next_run_at: null }, true, NOW)).toBe("");
    expect(nextRunText({ schedule: "weekly", next_run_at: "2026-12-10T10:00:00Z" }, false, NOW)).toBe("");
  });
  it("say how long Update now waits", () => {
    expect(waitText("2026-12-07T10:08:00Z", NOW)).toBe("8 minutes");
    expect(waitText("2026-12-07T10:01:00Z", NOW)).toBe("1 minute");
    expect(waitText("2026-12-07T10:00:20Z", NOW)).toBe("a minute");
    expect(waitText("2026-12-07T09:59:00Z", NOW)).toBe("");
    expect(waitText(null, NOW)).toBe("");
  });
  it("say why a line is left out of the prompt", () => {
    expect(leftOutText({ in_prompt: true, left_out: null, rule: null })).toBe("");
    expect(leftOutText({ in_prompt: false, left_out: "rule", rule: "No emoji" })).toBe("Conflicts with rule: No emoji");
    expect(leftOutText({ in_prompt: false, left_out: "marked_wrong", rule: null })).toBe("Not used: marked wrong");
    expect(leftOutText({ in_prompt: false, left_out: "repeated", rule: null })).toBe("Not used: already said");
    // Said once for the whole list.
    expect(leftOutText({ in_prompt: false, left_out: "learn_off", rule: null })).toBe("");
  });
  it("say why a schedule is locked and the month's runs", () => {
    expect(scheduleLocked("daily")).toBe("On the top plan");
    expect(scheduleLocked("weekly")).toBe("On a paid plan");
    expect(learningUsageText(3, 2)).toBe("3 runs, 2 AI calls");
    expect(learningUsageText(1, 1)).toBe("1 run, 1 AI call");
    expect(learningUsageText(4)).toBe("4 runs");
    expect(learningUsageText(0, 0)).toBe("0 runs");
  });
  it("map each refusal to a short sentence", () => {
    const p = learningProblems(200, "8 minutes");
    expect(p.ai_off).toBe("Turn AI on first.");
    expect(p.learn_off).toBe("Learning is off. Turn on Learn from our replies first.");
    expect(p.setup_needed).toBe("Save the reply instructions first.");
    expect(p.running).toBe("A run is already going.");
    expect(p.rate_limited).toBe("Try again in 8 minutes.");
    expect(learningProblems(200).rate_limited).toBe("Try again in a few minutes.");
    expect(p.ai_failed).toBe("The run failed. Try again later.");
    expect(p.no_ai_credits).toBe("Skipped: no AI credits.");
    expect(p.ai_daily_cap).toBe("Skipped: daily AI limit reached.");
    expect(p.invalid_line).toBe("A line is one plain sentence of 1 to 200 characters, with no link or @name.");
    expect(p.too_many_rules).toBe("The rules list is full. Delete a rule first.");
    expect(p.invalid_schedule).toBe("Pick Off, Weekly or Daily.");
    expect(p.forbidden).toBe("Only team owners and admins can change AI replies.");
  });
  it("name a learned line's source in the prompt preview", () => {
    expect(lineSource({ kind: "learned", from: "team" })).toBe("Team learned");
    expect(lineSource({ kind: "learned", from: "set" })).toBe("Set learned");
  });
});
