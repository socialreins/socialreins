import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

type Role = "owner" | "admin" | "member";
type Rule = { id: string; text: string; checked: boolean; check: null; recognised: boolean };
type Line = { id: string; text: string; pinned: boolean; edited: boolean; verdict: string | null; in_prompt: boolean; left_out: string | null; rule: string | null; run_id: string | null; created_at: string; updated_at: string };
type Changes = { added: string[]; removed: string[]; reworded: { from: string; to: string }[] };
type Run = { id: string; trigger: string; status: string; reason: string | null; changes: Changes; changed: boolean; cost: number; charged: string | null; started_at: string; [k: string]: unknown };
// How a run started by Update now ends: "nothing" starts no model call at all (202 with `running: false`).
type Outcome = "added" | "nothing" | "no_credits" | "failed";

const DAY = 86_400_000;
const iso = (ms: number) => new Date(Date.now() + ms).toISOString();
const me = (role: Role) => ({ id: "u-me", email: "me@example.com", name: "Me", username: null, current_team: { id: "t1", name: "Acme", code: "acme22", role } });
const set = (id: string, name: string) => ({ id, name, is_default: id === "d", account_ids: [], account_count: 0, created_at: "2026-10-01T10:00:00Z", deleted_at: null });
const rule = (id: string, text: string): Rule => ({ id, text, checked: true, check: null, recognised: false });
const line = (id: string, text: string, extra: Partial<Line> = {}): Line => ({
  id,
  text,
  pinned: false,
  edited: false,
  verdict: null,
  in_prompt: true,
  left_out: null,
  rule: null,
  run_id: "run1",
  created_at: iso(-2 * DAY),
  updated_at: iso(-2 * DAY),
  ...extra,
});
const none = (): Changes => ({ added: [], removed: [], reworded: [] });
const run = (id: string, extra: Partial<Run> = {}): Run => {
  const changes = (extra.changes as Changes | undefined) ?? none();
  return {
    id,
    batch_id: `b-${id}`,
    level: "team",
    set_id: null,
    started_at: iso(-2 * DAY),
    finished_at: iso(-2 * DAY + 5000),
    model: "m",
    trigger: "schedule",
    status: "done",
    reason: null,
    evidence: { typed: 5, edited: 4, picked: 2, notes: 1, new: 3 },
    input_tokens: 900,
    output_tokens: 80,
    cost: 1,
    charged: "plan",
    ...extra,
    changes,
    changed: changes.added.length + changes.removed.length + changes.reworded.length > 0,
  };
};
const cost = { unit: "ai_call", charged: true, paid_from: "plan_then_credits", per_run_cap: 10, levels: 1, per_run: 1, monthly_weekly: 5, monthly_daily: 31 };
const limits = { instructions_chars: 2000, rules: 30, rule_chars: 200, languages: [{ code: "bn", name: "Bengali" }, { code: "en", name: "English" }, { code: "hi", name: "Hindi" }], extra_languages: 5 };

// A small in-memory brain for the learning run: the team's learned lines, one set's, the schedule, Update now and what
// every call sent. `old`: the brain live before the learning run, with no `learning` in the AI settings and 404 on the
// new addresses.
async function brain(page: Page, role: Role, opts: { old?: boolean } = {}) {
  const state = {
    learn: true,
    notice: null as string | null,
    rules: [rule("t1", "No emoji")] as Rule[],
    lines: [
      line("l1", "Greets people by first name."),
      line("l2", "Signs off with the shop's name."),
      line("l3", "Uses a smiley now and then.", { in_prompt: false, left_out: "rule", rule: "No emoji" }),
    ] as Line[],
    history: [
      run("run1", { changes: { added: ["Greets people by first name.", "Uses a smiley now and then."], removed: ["Says sorry a lot."], reworded: [{ from: "Signs off with the name.", to: "Signs off with the shop's name." }] } }),
      run("run0", { started_at: iso(-9 * DAY), finished_at: iso(-9 * DAY), status: "skipped_no_evidence", reason: "not_enough_new_replies", cost: 0, charged: null, evidence: { typed: 2, edited: 0, picked: 0, notes: 0, new: 2 } }),
    ] as Run[],
    schedule: { schedule: "off", allowed: ["off", "weekly"], next_run_at: null as string | null, update_now_at: null as string | null, cost: { ...cost } },
    // The set s1: null follows the team, a list is a level of its own.
    setLines: null as Line[] | null,
    setRules: [] as Rule[],
    running: false,
    // How many questions a run that is going on still answers "running" to.
    hold: 0,
    outcome: "added" as Outcome,
    // What Update now is refused with, when it is.
    refuseRun: null as { status: number; error: string; retryAfter?: number } | null,
    // What a line change, a rule or a schedule is refused with.
    refuse: null as { status: number; body: Record<string, unknown> } | null,
    // Every call to a learning address, as "METHOD path".
    calls: [] as string[],
    bodies: [] as unknown[],
    n: 0,
  };
  const shown = (l: Line): Line => {
    const out = !state.learn ? "learn_off" : l.verdict === "wrong" ? "marked_wrong" : l.left_out;
    return { ...l, in_prompt: out === null, left_out: out, rule: out === "rule" ? l.rule : null };
  };
  const learning = (id: string | null) => {
    const own = id === null ? state.lines : state.setLines;
    const history = id === null ? state.history : [];
    return {
      level: id === null ? "team" : "set",
      set_id: id,
      learn: state.learn,
      setup: true,
      has_level: own !== null,
      lines: (own ?? []).map(shown),
      limits: { lines: 12, line_chars: 200 },
      running: state.running,
      last_run: history[0] ?? null,
      last_change: history.find((r) => r.changed) ?? null,
      history,
      schedule: id === null ? state.schedule : null,
      sets: [],
    };
  };
  const finish = () => {
    state.running = false;
    const base = { trigger: "manual", started_at: iso(-4000), finished_at: iso(0) };
    if (state.outcome === "added") {
      state.lines.push(line("l8", "Answers in the commenter's language."), line("l9", "Keeps it to two sentences."));
      state.history.unshift(run("run2", { ...base, changes: { ...none(), added: ["Answers in the commenter's language.", "Keeps it to two sentences."] } }));
    } else if (state.outcome === "no_credits") state.history.unshift(run("run2", { ...base, status: "skipped_no_credits", reason: "no_ai_credits", cost: 0, charged: null }));
    else state.history.unshift(run("run2", { ...base, status: "failed", reason: "ai_failed", cost: 0, charged: null }));
  };
  const setup = (level: "team" | "set", id: string | null, rules: Rule[], has: boolean) => ({
    level,
    set_id: id,
    setup: has,
    setup_at: has ? "2026-12-01T10:00:00Z" : null,
    mode: null,
    instructions: null,
    instructions_from: null,
    rules,
    rules_off: [],
    language: "en",
    extra_languages: [],
    sets: [],
    limits,
  });
  // An address only the new brain has: an old one answers 404, and the web must not ask.
  const added = (path: RegExp, answer: Parameters<Page["route"]>[1]) =>
    page.route(path, (route, req) => {
      state.calls.push(`${req.method()} ${new URL(req.url()).pathname}`);
      if (opts.old) return route.fulfill({ status: 404, body: "" });
      return answer(route, req);
    });

  await page.route("**/auth/me", (route) => route.fulfill({ json: me(role) }));
  await page.route("**/v1/connections", (route) => route.fulfill({ json: [] }));
  await page.route(/\/v1\/social-sets(\?deleted=true)?$/, (route) => route.fulfill({ json: route.request().url().endsWith("?deleted=true") ? [] : [set("d", "All sets"), set("s1", "Clients")] }));
  await page.route(/\/v1\/team\/ai$/, (route) =>
    route.fulfill({
      json: {
        source: "ours",
        tone: "Friendly",
        features: { comment_replies: { mode: "suggest", skip_handled: true } },
        ours_available: true,
        metered: true,
        usage: null,
        key: null,
        auto_automation: null,
        learn: state.learn,
        voice: null,
        examples: 12,
        reply_setup: true,
        ...(opts.old ? {} : { learning: { schedule: state.schedule, running: state.running, last_run: state.history[0] ?? null, notice: state.notice } }),
      },
    }),
  );
  await page.route(/\/v1\/team\/ai\/reply-setup$/, (route) => {
    if (route.request().method() === "PUT") state.bodies.push(route.request().postDataJSON());
    return route.fulfill({ json: setup("team", null, state.rules, true) });
  });
  await page.route(/\/v1\/social-sets\/[^/]+\/reply-setup$/, (route) => {
    const id = /social-sets\/([^/]+)\//.exec(route.request().url())![1]!;
    return route.fulfill({ json: setup("set", id, id === "s1" ? state.setRules : [], id === "s1" && state.setLines !== null) });
  });
  await page.route(/\/v1\/team\/ai\/reply-setup\/preview(\?set=[^&]+)?$/, (route) => {
    const id = new URL(route.request().url()).searchParams.get("set");
    const learned = (from: "team" | "set", list: Line[]) => list.map(shown).filter((l) => l.in_prompt).map((l) => ({ kind: "learned", from, text: l.text, rule_id: null, check: null, line_id: l.id }));
    const off = (from: "team" | "set", list: Line[]) => list.map(shown).filter((l) => l.left_out === "rule").map((l) => ({ line_id: l.id, from, text: l.text, rule: l.rule }));
    const own = id === "s1" ? (state.setLines ?? []) : [];
    return route.fulfill({
      json: {
        level: id ? "set" : "team",
        set_id: id,
        prompt: "<tone>Friendly</tone>",
        guidance: "The rules are hard limits.",
        lines: [
          { kind: "tone", from: "team", text: "Friendly", rule_id: null, check: null, line_id: null },
          ...state.rules.map((r) => ({ kind: "rule", from: "team", text: r.text, rule_id: r.id, check: null, line_id: null })),
          ...(opts.old ? [] : [...learned("set", own), ...learned("team", state.lines)]),
        ],
        rules_off: [],
        ...(opts.old ? {} : { learned_off: [...off("set", own), ...off("team", state.lines)] }),
      },
    });
  });
  await added(/\/v1\/team\/ai\/learning$/, (route) => {
    // The first question after a run started finds it done, unless the test holds it.
    if (state.running && state.hold > 0) state.hold -= 1;
    else if (state.running) finish();
    return route.fulfill({ json: learning(null) });
  });
  await added(/\/v1\/social-sets\/[^/]+\/learning$/, (route) => {
    const id = /social-sets\/([^/]+)\//.exec(route.request().url())![1]!;
    return route.fulfill({ json: id === "s1" ? learning("s1") : { ...learning("s1"), set_id: id, has_level: false, lines: [] } });
  });
  await added(/\/v1\/team\/ai\/learning\/lines\/[^/]+$/, (route, req) => {
    const id = req.url().split("/").pop()!;
    const inSet = !!state.setLines?.some((l) => l.id === id);
    const list = inSet ? state.setLines! : state.lines;
    const at = list.findIndex((l) => l.id === id);
    if (at < 0) return route.fulfill({ status: 404, json: { error: "not_found" } });
    if (state.refuse) return route.fulfill({ status: state.refuse.status, json: state.refuse.body });
    if (req.method() === "DELETE") list.splice(at, 1);
    else {
      const body = req.postDataJSON() as { text?: string; pinned?: boolean; verdict?: string };
      state.bodies.push(body);
      const l = list[at]!;
      if (body.text !== undefined) Object.assign(l, { text: body.text, edited: true });
      if (body.pinned !== undefined) l.pinned = body.pinned;
      if (body.verdict !== undefined) l.verdict = body.verdict === "none" ? null : body.verdict;
    }
    return route.fulfill({ json: learning(inSet ? "s1" : null) });
  });
  await added(/\/v1\/team\/ai\/learning\/lines\/[^/]+\/rule$/, (route, req) => {
    const id = req.url().split("/").at(-2)!;
    const inSet = !!state.setLines?.some((l) => l.id === id);
    const list = inSet ? state.setLines! : state.lines;
    const at = list.findIndex((l) => l.id === id);
    if (state.refuse) return route.fulfill({ status: state.refuse.status, json: state.refuse.body });
    const [gone] = list.splice(at, 1);
    state.n += 1;
    const rules = inSet ? state.setRules : state.rules;
    rules.push(rule(`made${state.n}`, gone!.text));
    return route.fulfill({ json: { rules, learning: learning(inSet ? "s1" : null) } });
  });
  await added(/\/v1\/team\/ai\/learning\/schedule$/, (route, req) => {
    const body = req.postDataJSON() as { schedule: string };
    state.bodies.push(body);
    if (state.refuse) return route.fulfill({ status: state.refuse.status, json: state.refuse.body });
    state.schedule.schedule = body.schedule;
    state.schedule.next_run_at = body.schedule === "off" ? null : iso(3 * DAY + 3_600_000);
    return route.fulfill({ json: state.schedule });
  });
  await added(/\/v1\/team\/ai\/learning\/run$/, (route) => {
    const no = state.refuseRun;
    if (no) {
      if (no.error === "running") state.running = true;
      if (no.retryAfter) state.schedule.update_now_at = iso(no.retryAfter * 1000);
      return route.fulfill({ status: no.status, json: { error: no.error }, headers: no.retryAfter ? { "Retry-After": String(no.retryAfter) } : {} });
    }
    if (state.outcome === "nothing") {
      state.history.unshift(run("run2", { trigger: "manual", started_at: iso(0), finished_at: iso(0), status: "skipped_no_evidence", reason: "not_enough_new_replies", cost: 0, charged: null }));
      return route.fulfill({ status: 202, json: learning(null) });
    }
    state.running = true;
    return route.fulfill({ status: 202, json: learning(null) });
  });
  return state;
}

const section = (page: Page) => page.getByRole("region", { name: "Learned" });
const list = (page: Page) => section(page).getByRole("list", { name: "Learned" });
const setRegion = (page: Page) => page.getByRole("region", { name: "AI replies for Clients" });

test("the learned lines are listed in plain words, one of them left out with its reason, and what changed and the runs open on a click", async ({ page }) => {
  await brain(page, "owner");
  await page.goto("/ai");
  const s = section(page);
  const items = list(page).getByRole("listitem");
  await expect(items).toHaveCount(3);
  await expect(items.nth(0)).toContainText("Greets people by first name.");
  // The line a rule keeps out is dimmed and says which rule.
  await expect(items.nth(2).getByText("Uses a smiley now and then.")).toHaveClass(/text-ink-soft/);
  await expect(items.nth(2)).toContainText("Conflicts with rule: No emoji");
  await expect(items.nth(0).getByText("Greets people by first name.")).not.toHaveClass(/text-ink-soft/);
  // Every per-line action is an icon button with a name and a tooltip.
  await expect(items.nth(0).getByRole("button")).toHaveCount(6);
  for (const name of ["Right", "Wrong", "Pin", "Edit", "Make it a rule", "Delete"]) await expect(items.nth(0).getByRole("button", { name: `${name}: Greets people by first name.` })).toHaveAttribute("title", name);
  // One line of status, the rest behind two disclosures.
  await expect(s.getByText("Changed 2 days ago")).toBeVisible();
  const what = s.getByRole("button", { name: "What changed" });
  await expect(what).toHaveAttribute("aria-expanded", "false");
  await expect(s.getByRole("list", { name: "What changed" })).toBeHidden();
  await what.click();
  await expect(what).toHaveAttribute("aria-expanded", "true");
  await expect(s.getByRole("list", { name: "What changed" }).getByRole("listitem")).toHaveText([
    "AddedGreets people by first name.",
    "AddedUses a smiley now and then.",
    "RemovedSays sorry a lot.",
    "RewordedSigns off with the shop's name.Was: Signs off with the name.",
  ]);
  await s.getByRole("button", { name: "History" }).click();
  await expect(s.getByRole("list", { name: "What changed" })).toBeHidden();
  const history = s.getByRole("list", { name: "History" }).getByRole("listitem");
  await expect(history).toHaveCount(2);
  await expect(history.nth(0)).toContainText("Scheduled: 2 lines added, 1 removed, 1 reworded. 12 examples, 3 new. 1 AI call.");
  await expect(history.nth(1)).toContainText("Scheduled: Nothing new to learn yet. 2 examples. No charge.");
});

test("a line is edited in place, pinned, marked right or wrong and deleted", async ({ page }) => {
  const state = await brain(page, "owner");
  await page.goto("/ai");
  const s = section(page);
  const first = list(page).getByRole("listitem").nth(0);
  // Edit: Escape gives up and puts the focus back; Enter saves.
  await first.getByRole("button", { name: /^Edit: / }).click();
  const box = first.getByRole("textbox", { name: "Line" });
  await expect(box).toBeFocused();
  await expect(box).toHaveValue("Greets people by first name.");
  await box.fill("Something else");
  await box.press("Escape");
  await expect(first.getByRole("button", { name: "Edit: Greets people by first name." })).toBeFocused();
  await first.getByRole("button", { name: /^Edit: / }).click();
  await first.getByRole("textbox", { name: "Line" }).fill("  Greets people   by their first name. ");
  await first.getByRole("textbox", { name: "Line" }).press("Enter");
  await expect(s.getByRole("status")).toHaveText("Saved.");
  await expect(first).toContainText("Greets people by their first name.");
  expect(state.bodies.at(-1)).toEqual({ text: "Greets people by their first name." });
  // Pin and unpin.
  const pin = first.getByRole("button", { name: /^Pin: / });
  await expect(pin).toHaveAttribute("aria-pressed", "false");
  await pin.click();
  await expect(pin).toHaveAttribute("aria-pressed", "true");
  await expect(pin).toHaveAttribute("title", "Unpin");
  expect(state.bodies.at(-1)).toEqual({ pinned: true });
  await pin.click();
  await expect(pin).toHaveAttribute("aria-pressed", "false");
  expect(state.bodies.at(-1)).toEqual({ pinned: false });
  // Right, then wrong: a line marked wrong is out of the prompt at once and says so. The mark comes off again.
  const right = first.getByRole("button", { name: /^Right: / });
  const wrong = first.getByRole("button", { name: /^Wrong: / });
  await right.click();
  await expect(right).toHaveAttribute("aria-pressed", "true");
  expect(state.bodies.at(-1)).toEqual({ verdict: "right" });
  await wrong.click();
  await expect(wrong).toHaveAttribute("aria-pressed", "true");
  await expect(right).toHaveAttribute("aria-pressed", "false");
  await expect(first).toContainText("Not used: marked wrong");
  await wrong.click();
  await expect(wrong).toHaveAttribute("aria-pressed", "false");
  expect(state.bodies.at(-1)).toEqual({ verdict: "none" });
  await expect(first.getByText("Not used: marked wrong")).toHaveCount(0);
  // Delete.
  await first.getByRole("button", { name: /^Delete: / }).click();
  await expect(s.getByRole("status")).toHaveText("Deleted.");
  await expect(list(page).getByRole("listitem")).toHaveCount(2);
  expect(state.calls.filter((c) => c.startsWith("DELETE"))).toEqual(["DELETE /v1/team/ai/learning/lines/l1"]);
  // A refused edit says why and keeps what was typed.
  state.refuse = { status: 422, body: { error: "invalid_line" } };
  const next = list(page).getByRole("listitem").nth(0);
  await next.getByRole("button", { name: /^Edit: / }).click();
  await next.getByRole("textbox", { name: "Line" }).fill("See https://example.com");
  await next.getByRole("button", { name: "Save" }).click();
  await expect(s.getByRole("alert")).toHaveText("A line is one plain sentence of 1 to 200 characters, with no link or @name.");
  await expect(next.getByRole("textbox", { name: "Line" })).toHaveValue("See https://example.com");
});

test("a line made a rule leaves the list and shows in the rules without a reload, next to a rule being edited", async ({ page }) => {
  const state = await brain(page, "owner");
  await page.goto("/ai");
  const s = section(page);
  const setup = page.getByRole("region", { name: "Reply instructions" });
  await setup.getByRole("textbox", { name: "Rule 1", exact: true }).fill("No emoji at all");
  await list(page).getByRole("listitem").nth(1).getByRole("button", { name: "Make it a rule: Signs off with the shop's name." }).click();
  await expect(s.getByRole("status")).toHaveText("Now a rule.");
  await expect(list(page).getByRole("listitem")).toHaveCount(2);
  await expect(setup.getByRole("textbox", { name: "Rule 2", exact: true })).toHaveValue("Signs off with the shop's name.");
  await expect(setup.getByRole("textbox", { name: "Rule 1", exact: true })).toHaveValue("No emoji at all");
  expect(state.calls).toContain("POST /v1/team/ai/learning/lines/l2/rule");
  // Saving the rules then sends the new one as brain answered it, and the edited one with its new words.
  await setup.getByRole("button", { name: "Save", exact: true }).click();
  await expect(setup.getByRole("status")).toHaveText("Saved.");
  expect(state.bodies.at(-1)).toEqual({
    instructions: "",
    languages: { primary: "en", extra: [] },
    rules: [
      { id: "t1", text: "No emoji at all", checked: true },
      { id: "made1", text: "Signs off with the shop's name.", checked: true, check: null, recognised: false },
    ],
  });
  // A full rules list is said in a sentence, and the line stays.
  state.refuse = { status: 422, body: { error: "too_many_rules" } };
  await list(page).getByRole("listitem").nth(0).getByRole("button", { name: /^Make it a rule: / }).click();
  await expect(s.getByRole("alert")).toHaveText("The rules list is full. Delete a rule first.");
  await expect(list(page).getByRole("listitem")).toHaveCount(2);
});

test("the schedule is one select with the cost beside it; an option the plan lacks is disabled, and a refusal names the plan", async ({ page }) => {
  const state = await brain(page, "owner");
  await page.goto("/ai");
  const s = section(page);
  const select = s.getByLabel("Schedule");
  await expect(select).toHaveValue("off");
  await expect(select.getByRole("option")).toHaveText(["Off", "Weekly", "Daily (on the top plan)"]);
  await expect(select.getByRole("option", { name: /Daily/ })).toBeDisabled();
  await expect(select.getByRole("option", { name: /Daily/ })).toHaveAttribute("title", "On the top plan");
  await expect(select.getByRole("option", { name: "Weekly" })).toBeEnabled();
  await expect(s.getByText("1 AI call per run", { exact: true })).toBeVisible();
  await select.selectOption("weekly");
  await expect(s.getByRole("status")).toHaveText("Saved.");
  await expect(select).toHaveValue("weekly");
  expect(state.bodies.at(-1)).toEqual({ schedule: "weekly" });
  await expect(s.getByText("1 AI call per run, up to 5 a month. Next run in 3 days")).toBeVisible();
  // The plan changed under the page: brain refuses, the select stays where it was.
  state.schedule.allowed = ["off", "weekly", "daily"];
  await page.reload();
  state.refuse = { status: 402, body: { error: "plan_limit", limit: "learn_schedule" } };
  await section(page).getByLabel("Schedule").selectOption("daily");
  await expect(section(page).getByRole("alert")).toHaveText("That schedule is not on your plan. Upgrade");
  await expect(section(page).getByRole("alert").getByRole("link", { name: "Upgrade" })).toHaveAttribute("href", "/t/acme22/billing");
  await expect(section(page).getByLabel("Schedule")).toHaveValue("weekly");
});

test("the cost line follows the data: a free plan, the team's own key and the daily allowance", async ({ page }) => {
  const state = await brain(page, "owner");
  state.schedule = { ...state.schedule, allowed: ["off"], cost: { ...cost } };
  await page.goto("/ai");
  await expect(section(page).getByLabel("Schedule").getByRole("option")).toHaveText(["Off", "Weekly (on a paid plan)", "Daily (on the top plan)"]);
  await expect(section(page).getByLabel("Schedule").getByRole("option", { name: /Weekly/ })).toHaveAttribute("title", "On a paid plan");
  state.schedule = { ...state.schedule, schedule: "daily", allowed: ["off", "weekly", "daily"], next_run_at: iso(5 * 3_600_000 + 60_000), cost: { ...cost, charged: false, paid_from: "own_key", per_run: 0, monthly_weekly: 0, monthly_daily: 0 } };
  await page.reload();
  await expect(section(page).getByText("Uses your own key. Next run in 5 hours")).toBeVisible();
  state.schedule = { ...state.schedule, schedule: "weekly", next_run_at: null, cost: { ...cost, paid_from: "daily_cap", levels: 2, per_run: 2, monthly_weekly: 10, monthly_daily: 62 } };
  await page.reload();
  await expect(section(page).getByText("Up to 2 AI calls per run, from the daily allowance. Next run soon")).toBeVisible();
});

test("Update now runs, waits until the run is over, shows the new lines and says what happened", async ({ page }) => {
  const state = await brain(page, "owner");
  await page.goto("/ai");
  const s = section(page);
  await expect(list(page).getByRole("listitem")).toHaveCount(3);
  await s.getByRole("button", { name: "Update now" }).click();
  // While it runs the button says so and nothing else can be pressed.
  await expect(s.getByRole("button", { name: "Updating..." })).toBeDisabled();
  await expect(s.getByLabel("Schedule")).toBeDisabled();
  await expect(s.getByRole("status")).toHaveText("2 lines added.", { timeout: 15_000 });
  await expect(list(page).getByRole("listitem")).toHaveCount(5);
  await expect(list(page).getByRole("listitem").nth(4)).toContainText("Keeps it to two sentences.");
  await expect(s.getByRole("button", { name: "Update now" })).toBeEnabled();
  await expect(s.getByText("Changed just now")).toBeVisible();
  // One call started it, and the page asked again until the run was over.
  expect(state.calls.filter((c) => c === "POST /v1/team/ai/learning/run")).toHaveLength(1);
  expect(state.calls.filter((c) => c === "GET /v1/team/ai/learning").length).toBeGreaterThanOrEqual(2);
});

test("Update now with nothing new to learn says so at once", async ({ page }) => {
  const state = await brain(page, "owner");
  state.outcome = "nothing";
  await page.goto("/ai");
  const s = section(page);
  await s.getByRole("button", { name: "Update now" }).click();
  await expect(s.getByRole("status")).toHaveText("Nothing new to learn yet.");
  await expect(list(page).getByRole("listitem")).toHaveCount(3);
  // No run was started, so there was nothing to wait for.
  expect(state.calls.filter((c) => c === "GET /v1/team/ai/learning")).toHaveLength(1);
});

for (const [outcome, sentence] of [
  ["no_credits", "Skipped: no AI credits."],
  ["failed", "The run failed. Try again later."],
] as const)
  test(`Update now that ends ${outcome} says "${sentence}"`, async ({ page }) => {
    const state = await brain(page, "owner");
    state.outcome = outcome;
    // The notice about the run before goes once this one has its own line.
    state.notice = "failed";
    await page.goto("/ai");
    const s = section(page);
    await expect(s.getByText("The last run failed.")).toBeVisible();
    await s.getByRole("button", { name: "Update now" }).click();
    await expect(s.getByRole("alert")).toHaveText(sentence, { timeout: 15_000 });
    await expect(s.getByText("The last run failed.")).toHaveCount(0);
    await expect(list(page).getByRole("listitem")).toHaveCount(3);
    await expect(s.getByRole("button", { name: "Update now" })).toBeEnabled();
  });

test("Update now used a moment ago says how long to wait and stays disabled until then", async ({ page }) => {
  const state = await brain(page, "owner");
  state.refuseRun = { status: 429, error: "rate_limited", retryAfter: 450 };
  await page.goto("/ai");
  const s = section(page);
  await s.getByRole("button", { name: "Update now" }).click();
  await expect(s.getByRole("alert")).toHaveText("Try again in 8 minutes.");
  const button = s.getByRole("button", { name: "Update now" });
  await expect(button).toBeDisabled();
  await expect(button).toHaveAttribute("title", "Again in 8 minutes");
  // A page opened during the wait starts with the button disabled.
  await page.reload();
  await expect(section(page).getByRole("button", { name: "Update now" })).toBeDisabled();
  expect(state.calls.filter((c) => c === "POST /v1/team/ai/learning/run")).toHaveLength(1);
});

test("Update now before the setup is saved, and with AI or learning off, each say what to do", async ({ page }) => {
  const state = await brain(page, "owner");
  await page.goto("/ai");
  const s = section(page);
  for (const [status, error, sentence] of [
    [409, "setup_needed", "Save the reply instructions first."],
    [422, "ai_off", "Turn AI on first."],
    [422, "learn_off", "Learning is off. Turn on Learn from our replies first."],
    [403, "forbidden", "Only team owners and admins can change AI replies."],
  ] as const) {
    state.refuseRun = { status, error };
    await s.getByRole("button", { name: "Update now" }).click();
    await expect(s.getByRole("alert")).toHaveText(sentence);
  }
});

test("Update now while a run is already going waits for that run and says what it did", async ({ page }) => {
  const state = await brain(page, "owner");
  state.refuseRun = { status: 409, error: "running" };
  await page.goto("/ai");
  const s = section(page);
  await s.getByRole("button", { name: "Update now" }).click();
  await expect(s.getByRole("button", { name: "Updating..." })).toBeDisabled();
  await expect(s.getByRole("status")).toHaveText("2 lines added.", { timeout: 15_000 });
  await expect(list(page).getByRole("listitem")).toHaveCount(5);
});

test("a page opened while a run is going shows it and takes the new lines when it ends", async ({ page }) => {
  const state = await brain(page, "owner");
  await page.goto("/ai");
  await expect(list(page).getByRole("listitem")).toHaveCount(3);
  // The schedule starts a run: the next page finds it running, and the question after that finds it done.
  state.running = true;
  state.hold = 1;
  await page.reload();
  await expect(section(page).getByRole("button", { name: "Updating..." })).toBeDisabled();
  await expect(list(page).getByRole("listitem")).toHaveCount(5, { timeout: 15_000 });
  await expect(section(page).getByRole("button", { name: "Update now" })).toBeEnabled();
  // Nobody here asked for it, so nothing is announced.
  await expect(section(page).getByRole("status")).toHaveCount(0);
});

test("a run that was skipped or failed leaves one line in the section, and nothing elsewhere", async ({ page }) => {
  const state = await brain(page, "owner");
  state.notice = "skipped_no_credits";
  await page.goto("/ai");
  await expect(section(page).getByText("Last run skipped: no AI credits.")).toBeVisible();
  await expect(page.getByText("Last run skipped: no AI credits.")).toHaveCount(1);
  await expect(page.locator("main").getByRole("alert")).toHaveCount(0);
  state.notice = "failed";
  await page.reload();
  await expect(section(page).getByText("The last run failed.")).toBeVisible();
  state.notice = null;
  await page.reload();
  await expect(list(page).getByRole("listitem")).toHaveCount(3);
  await expect(section(page).getByText(/last run/i)).toHaveCount(0);
});

test("a team with no lines yet reads one line with Update now beside it", async ({ page }) => {
  const state = await brain(page, "owner");
  state.lines = [];
  state.history = [];
  await page.goto("/ai");
  const s = section(page);
  await expect(s.getByText("No lines yet. They appear after the first run.")).toBeVisible();
  await expect(s.getByRole("button", { name: "Update now" })).toHaveCount(1);
  await expect(s.getByRole("list")).toHaveCount(0);
  await expect(s.getByRole("button", { name: "History" })).toHaveCount(0);
  await expect(s.getByText(/^Changed/)).toHaveCount(0);
});

test("with learning off the section says so, the lines are dimmed and nothing can be scheduled or run, until the switch is on again", async ({ page }) => {
  const state = await brain(page, "owner");
  state.learn = false;
  state.schedule.schedule = "weekly";
  await page.route(/\/v1\/team\/ai$/, async (route) => {
    if (route.request().method() !== "PUT") return route.fallback();
    state.learn = (route.request().postDataJSON() as { learn: boolean }).learn;
    return route.fallback();
  });
  await page.goto("/ai");
  const s = section(page);
  await expect(s.getByText("Learning is off. Turn on Learn from our replies above.")).toBeVisible();
  await expect(list(page).getByRole("listitem").nth(0).getByText("Greets people by first name.")).toHaveClass(/text-ink-soft/);
  // Said once, not on every line.
  await expect(list(page).getByText(/Not used|Conflicts/)).toHaveCount(0);
  await expect(s.getByLabel("Schedule")).toBeDisabled();
  await expect(s.getByRole("button", { name: "Update now" })).toBeDisabled();
  await expect(s.getByText(/Next run/)).toHaveCount(0);
  // The switch on the page turns it on, and the section follows.
  await page.getByRole("checkbox", { name: /Learn from our replies/ }).check();
  await page.locator("form").filter({ has: page.getByRole("heading", { name: "AI source" }) }).getByRole("button", { name: "Save", exact: true }).click();
  await expect(s.getByText(/Learning is off/)).toHaveCount(0);
  await expect(s.getByLabel("Schedule")).toBeEnabled();
  await expect(s.getByRole("button", { name: "Update now" })).toBeEnabled();
  await expect(list(page).getByRole("listitem").nth(2)).toContainText("Conflicts with rule: No emoji");
});

test("a set with its own level has its own learned lines, without a schedule; a set that follows the team has none", async ({ page }) => {
  const state = await brain(page, "owner");
  state.setLines = [line("s-l1", "Addresses clients formally."), line("s-l2", "Names the account manager.")];
  await page.goto("/sets");
  await page.getByRole("button", { name: "AI replies for Clients" }).click();
  const s = setRegion(page);
  const lines = s.getByRole("list", { name: "Learned" }).getByRole("listitem");
  await expect(lines).toHaveText(["Addresses clients formally.", "Names the account manager."]);
  // The schedule and Update now are the team's.
  await expect(s.getByLabel("Schedule")).toHaveCount(0);
  await expect(s.getByRole("button", { name: "Update now" })).toHaveCount(0);
  await lines.nth(0).getByRole("button", { name: /^Pin: / }).click();
  await expect(lines.nth(0).getByRole("button", { name: /^Pin: / })).toHaveAttribute("aria-pressed", "true");
  expect(state.calls).toContain("PATCH /v1/team/ai/learning/lines/s-l1");
  // Made a rule, it joins the set's rules.
  await lines.nth(1).getByRole("button", { name: /^Make it a rule: / }).click();
  await expect(s.getByRole("status").filter({ hasText: "Now a rule." })).toBeVisible();
  await expect(s.getByRole("textbox", { name: "Rule 1", exact: true })).toHaveValue("Names the account manager.");
  await expect(lines).toHaveCount(1);
  // The set that follows the team: its editor, and no learned list.
  await page.getByRole("button", { name: "AI replies for Clients" }).click();
  await page.getByRole("button", { name: "AI replies for All sets" }).click();
  const all = page.getByRole("region", { name: "AI replies for All sets" });
  await expect(all.getByLabel("Instructions")).toBeVisible();
  await expect.poll(() => state.calls.includes("GET /v1/social-sets/d/learning")).toBe(true);
  await expect(all.getByText("Learned")).toHaveCount(0);
  await expect(all.getByRole("list", { name: "Learned" })).toHaveCount(0);
});

test("the full prompt names learned lines by their source and lists the ones a rule leaves out", async ({ page }) => {
  const state = await brain(page, "owner");
  state.setLines = [line("s-l1", "Addresses clients formally.")];
  await page.goto("/ai");
  const setup = page.getByRole("region", { name: "Reply instructions" });
  await setup.getByText("Show the full prompt").click();
  await expect(setup.getByRole("list", { name: "Where each line comes from" }).getByRole("listitem")).toHaveText([
    "Team toneFriendly",
    "Team ruleNo emoji",
    "Team learnedGreets people by first name.",
    "Team learnedSigns off with the shop's name.",
  ]);
  await expect(setup.getByRole("list", { name: "Left out" }).getByRole("listitem")).toHaveText(["Left outUses a smiley now and then.Conflicts with rule: No emoji"]);
  await page.goto("/sets");
  await page.getByRole("button", { name: "AI replies for Clients" }).click();
  await setRegion(page).getByText("Show the full prompt").click();
  await expect(setRegion(page).getByRole("list", { name: "Where each line comes from" }).getByRole("listitem")).toContainText(["Team tone", "Team rule", "Set learnedAddresses clients formally.", "Team learned", "Team learned"]);
});

test("a member reads the lines, the marks, the schedule and the runs, with nothing to press but the disclosures", async ({ page }) => {
  const state = await brain(page, "member");
  state.lines[0] = { ...state.lines[0]!, pinned: true, verdict: "right" };
  state.schedule = { ...state.schedule, schedule: "weekly", next_run_at: iso(3 * DAY + 3_600_000) };
  state.notice = "failed";
  state.setLines = [line("s-l1", "Addresses clients formally.")];
  await page.goto("/ai");
  const s = section(page);
  const items = list(page).getByRole("listitem");
  await expect(items).toHaveText(["Greets people by first name.PinnedRight", "Signs off with the shop's name.", "Uses a smiley now and then.Conflicts with rule: No emoji"]);
  await expect(s.getByText("The last run failed.")).toBeVisible();
  await expect(s.getByText("Schedule: Weekly")).toBeVisible();
  await expect(s.getByText("1 AI call per run, up to 5 a month. Next run in 3 days")).toBeVisible();
  await expect(s.getByRole("button")).toHaveText(["What changed", "History"]);
  await expect(s.getByRole("combobox")).toHaveCount(0);
  await expect(s.getByRole("textbox")).toHaveCount(0);
  await s.getByRole("button", { name: "History" }).click();
  await expect(s.getByRole("list", { name: "History" }).getByRole("listitem")).toHaveCount(2);
  // A set's lines too.
  await page.goto("/sets");
  await page.getByRole("button", { name: "AI replies for Clients" }).click();
  await expect(setRegion(page).getByRole("list", { name: "Learned" }).getByRole("listitem")).toHaveText(["Addresses clients formally."]);
  await expect(setRegion(page).getByRole("button")).toHaveCount(0);
  expect(state.calls.every((c) => c.startsWith("GET "))).toBe(true);
});

test("with a brain from before the learning run nothing new shows and none of its addresses is asked", async ({ page }) => {
  const state = await brain(page, "owner", { old: true });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/ai");
  const setup = page.getByRole("region", { name: "Reply instructions" });
  await expect(setup.getByRole("textbox", { name: "Rule 1", exact: true })).toHaveValue("No emoji");
  await expect(section(page)).toHaveCount(0);
  await expect(page.getByText("Learned", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Update now" })).toHaveCount(0);
  await expect(page.getByLabel("Schedule")).toHaveCount(0);
  // The preview of that brain has no learned lines and no list of left out ones.
  await setup.getByText("Show the full prompt").click();
  await expect(setup.getByRole("list", { name: "Where each line comes from" }).getByRole("listitem")).toHaveText(["Team toneFriendly", "Team ruleNo emoji"]);
  await expect(setup.getByRole("list", { name: "Left out" })).toHaveCount(0);
  await expect(page.locator("main").getByRole("alert")).toHaveCount(0);
  await page.goto("/sets");
  await page.getByRole("button", { name: "AI replies for Clients" }).click();
  await expect(setRegion(page).getByLabel("Instructions")).toBeVisible();
  await expect(setRegion(page).getByText("Learned")).toHaveCount(0);
  await expect(page.locator("main").getByRole("alert")).toHaveCount(0);
  expect(state.calls).toEqual([]);
  expect(errors).toEqual([]);
});

test("the learned lines have no serious accessibility problems, on the AI page and in a set", async ({ page }) => {
  const state = await brain(page, "owner");
  state.notice = "failed";
  state.lines[0] = { ...state.lines[0]!, pinned: true, verdict: "wrong" };
  state.setLines = [line("s-l1", "Addresses clients formally.")];
  const serious = async () => {
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    return results.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id);
  };
  await page.goto("/ai");
  const s = section(page);
  await s.getByRole("button", { name: "What changed" }).click();
  await expect(s.getByRole("list", { name: "What changed" })).toBeVisible();
  expect(await serious()).toEqual([]);
  await s.getByRole("button", { name: "History" }).click();
  await list(page).getByRole("listitem").nth(1).getByRole("button", { name: /^Edit: / }).click();
  await expect(s.getByRole("textbox", { name: "Line" })).toBeVisible();
  expect(await serious()).toEqual([]);
  await page.goto("/sets");
  await page.getByRole("button", { name: "AI replies for Clients" }).click();
  await expect(setRegion(page).getByRole("list", { name: "Learned" })).toBeVisible();
  expect(await serious()).toEqual([]);
});

test("on a phone the learned lines keep thumb sized controls and nothing scrolls sideways", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const state = await brain(page, "owner");
  state.lines.push(line("l4", "A long learned line that takes more room than one line of a phone has, so it has to wrap inside its box and stay there."));
  state.setLines = [line("s-l1", "Addresses clients formally.")];
  const audit = () =>
    page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      small: [...document.querySelectorAll('main button, main [role="switch"]')]
        .map((el) => ({ name: el.getAttribute("aria-label") ?? el.textContent, r: el.getBoundingClientRect() }))
        .filter((x) => x.r.width > 1 && (x.r.width < 44 || x.r.height < 44))
        .map((x) => x.name),
    }));
  await page.goto("/ai");
  const s = section(page);
  await expect(list(page).getByRole("listitem")).toHaveCount(4);
  await s.getByRole("button", { name: "History" }).click();
  expect(await audit()).toEqual({ overflow: 0, small: [] });
  await list(page).getByRole("listitem").nth(3).getByRole("button", { name: /^Edit: / }).click();
  await expect(s.getByRole("textbox", { name: "Line" })).toBeVisible();
  expect(await audit()).toEqual({ overflow: 0, small: [] });
  await page.goto("/sets");
  await page.getByRole("button", { name: "AI replies for Clients" }).click();
  await expect(setRegion(page).getByRole("list", { name: "Learned" })).toBeVisible();
  expect(await audit()).toEqual({ overflow: 0, small: [] });
});
