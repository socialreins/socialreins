import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

type Role = "owner" | "admin" | "member";
type Check = { kind: string; text?: string; max?: number };
type Rule = { id: string; text: string; checked: boolean; check: Check | null; recognised: boolean };
type Layer = { mode: string | null; instructions: string | null; rules: Rule[]; rules_off: string[]; setup: boolean; language: string | null; extra_languages: string[] };
const me = (role: Role) => ({ id: "u-me", email: "me@example.com", name: "Me", username: null, current_team: { id: "t1", name: "Acme", code: "acme22", role } });
const limits = { instructions_chars: 2000, rules: 30, rule_chars: 200, languages: [{ code: "bn", name: "Bengali" }, { code: "en", name: "English" }, { code: "hi", name: "Hindi" }], extra_languages: 5 };
const set = (id: string, name: string) => ({ id, name, is_default: id === "d", account_ids: [], account_count: 0, created_at: "2026-10-01T10:00:00Z", deleted_at: null });
const rule = (id: string, text: string, check: Check | null = null): Rule => ({ id, text, checked: true, check, recognised: check !== null });
// The wordings brain reads a check from, as far as these tests use them.
const recognise = (text: string): Check | null => {
  if (/^no em dashes$/i.test(text)) return { kind: "banned_text", text: "\u2014" };
  if (/^no emoji$/i.test(text)) return { kind: "no_emoji" };
  const max = /^max (\d+) sentences$/i.exec(text);
  return max ? { kind: "max_sentences", max: Number(max[1]) } : null;
};

// A small in-memory brain for reply setup: the team's level, each set's, the preview and what every call sent.
// `old`: the brain live before reply setup, with no `reply_setup` in the AI settings and 404 on the new addresses.
async function brain(page: Page, role: Role, opts: { old?: boolean; setup?: boolean; voice?: string; refuse?: string } = {}) {
  const state = {
    team: { mode: null, instructions: null, rules: [], rules_off: [], setup: opts.setup ?? true, language: null, extra_languages: [] } as Layer,
    sets: {} as Record<string, Layer>,
    voice: opts.voice ?? null,
    puts: [] as { set: string | null; body: Record<string, unknown> }[],
    deletes: [] as string[],
    previews: [] as (string | null)[],
    // Calls to an address an older brain does not have.
    unknown: 0,
    n: 0,
  };
  const names: Record<string, string> = { d: "All sets", s1: "Clients" };
  const shown = (level: "team" | "set", id: string | null, l: Layer | undefined) => {
    const voice = level === "team" && l?.instructions === null && !state.puts.some((p) => p.set === null) ? state.voice : null;
    const instructions = l?.instructions || voice;
    return {
      level,
      set_id: id,
      setup: l?.setup ?? false,
      setup_at: l?.setup ? "2026-12-07T10:00:00Z" : null,
      mode: l?.mode ?? null,
      instructions: instructions || null,
      instructions_from: instructions ? (voice ? "voice" : "saved") : null,
      rules: l?.rules ?? [],
      rules_off: l?.rules_off ?? [],
      language: l?.language ?? (level === "team" ? "en" : null),
      extra_languages: l?.extra_languages ?? [],
      sets: level === "team" ? Object.entries(state.sets).map(([set_id, s]) => ({ set_id, name: names[set_id], mode: s.mode, setup: s.setup })) : [],
      limits,
    };
  };
  const save = (body: Record<string, unknown>, before: Layer | undefined): Layer | string => {
    if (opts.refuse) return opts.refuse;
    const sent = (body.rules ?? []) as { id?: string; text: string; checked?: boolean; check?: Check | null; recognised?: boolean }[];
    const rules = sent.map((r) => {
      const read = recognise(r.text);
      state.n += 1;
      return { id: r.id ?? `r${state.n}`, text: r.text, checked: r.checked ?? true, check: read ?? (r.recognised ? null : (r.check ?? null)), recognised: read !== null };
    });
    const instructions = String(body.instructions ?? "");
    const off = (body.rules_off ?? []) as string[];
    const content = instructions !== "" || rules.length > 0 || off.length > 0;
    if (!content && !body.none && !body.mode) return "confirm_none";
    // Languages not sent stay as they were; sent ones replace them.
    const sentLanguages = body.languages as { primary: string | null; extra: string[] } | undefined;
    const language = sentLanguages ? sentLanguages.primary : (before?.language ?? null);
    const extra = sentLanguages ? sentLanguages.extra : (before?.extra_languages ?? []);
    return { mode: (body.mode as string | null) ?? null, instructions, rules, rules_off: off, setup: before?.setup || content || body.none === true, language, extra_languages: extra };
  };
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
        metered: false,
        usage: { used: 3, cap: 200 },
        key: null,
        auto_automation: null,
        learn: true,
        voice: state.voice,
        examples: 0,
        ...(opts.old ? {} : { reply_setup: state.team.setup }),
      },
    }),
  );
  await page.route(/\/v1\/team\/ai\/reply-setup$/, (route) => {
    if (opts.old) {
      state.unknown += 1;
      return route.fulfill({ status: 404, body: "" });
    }
    const req = route.request();
    if (req.method() === "PUT") {
      const body = req.postDataJSON();
      state.puts.push({ set: null, body });
      const saved = save(body, state.team);
      if (typeof saved === "string") return route.fulfill({ status: 422, json: { error: saved } });
      state.team = saved;
    }
    return route.fulfill({ json: shown("team", null, state.team) });
  });
  await page.route(/\/v1\/social-sets\/[^/]+\/reply-setup$/, (route) => {
    if (opts.old) {
      state.unknown += 1;
      return route.fulfill({ status: 404, body: "" });
    }
    const req = route.request();
    const id = /social-sets\/([^/]+)\//.exec(req.url())![1]!;
    if (req.method() === "DELETE") {
      state.deletes.push(id);
      delete state.sets[id];
      return route.fulfill({ status: 204 });
    }
    if (req.method() === "PUT") {
      const body = req.postDataJSON();
      state.puts.push({ set: id, body });
      const saved = save(body, state.sets[id]);
      if (typeof saved === "string") return route.fulfill({ status: 422, json: { error: saved } });
      state.sets[id] = saved;
    }
    return route.fulfill({ json: shown("set", id, state.sets[id]) });
  });
  await page.route(/\/v1\/team\/ai\/reply-setup\/preview(\?set=[^&]+)?$/, (route) => {
    if (opts.old) {
      state.unknown += 1;
      return route.fulfill({ status: 404, body: "" });
    }
    const id = new URL(route.request().url()).searchParams.get("set");
    state.previews.push(id);
    const own = id ? state.sets[id] : undefined;
    const lines = [
      { kind: "tone", from: "team", text: "Friendly", rule_id: null, check: null },
      ...(state.team.instructions ? [{ kind: "instructions", from: "team", text: state.team.instructions, rule_id: null, check: null }] : []),
      ...(own?.instructions ? [{ kind: "instructions", from: "set", text: own.instructions, rule_id: null, check: null }] : []),
      ...state.team.rules.filter((r) => !own?.rules_off.includes(r.id)).map((r) => ({ kind: "rule", from: "team", text: r.text, rule_id: r.id, check: r.check })),
      ...(own?.rules ?? []).map((r) => ({ kind: "rule", from: "set", text: r.text, rule_id: r.id, check: r.check })),
    ];
    return route.fulfill({
      json: {
        level: id ? "set" : "team",
        set_id: id,
        prompt: `<tone>Friendly</tone>\n<rules>\n${lines.filter((l) => l.kind === "rule").map((l) => `- ${l.text}`).join("\n")}\n</rules>`,
        guidance: "The rules are hard limits.",
        lines,
        rules_off: state.team.rules.filter((r) => own?.rules_off.includes(r.id)),
      },
    });
  });
  return state;
}

const section = (page: Page) => page.getByRole("region", { name: "Reply instructions" });

test("a new team sets AI replies up: start without instructions, or write some", async ({ page }) => {
  const state = await brain(page, "owner", { setup: false });
  await page.goto("/ai");
  const s = section(page);
  await expect(s.getByText("Setup needed")).toBeVisible();
  await expect(s.getByLabel("Instructions")).toHaveValue("");
  await expect(s.getByText("0 of 2000")).toBeVisible();
  // With nothing written, the one button says what saving means.
  await s.getByRole("button", { name: "Start without instructions" }).click();
  await expect(s.getByRole("status")).toHaveText("Saved.");
  expect(state.puts).toEqual([{ set: null, body: { instructions: "", rules: [], none: true, languages: { primary: "en", extra: [] } } }]);
  await expect(s.getByText("Setup needed")).toHaveCount(0);
  await expect(s.getByRole("button", { name: "Save", exact: true })).toBeVisible();
});

test("a new team that writes instructions gets Save, and a rule typed but not added is saved too", async ({ page }) => {
  const state = await brain(page, "owner", { setup: false });
  await page.goto("/ai");
  const s = section(page);
  await s.getByLabel("Instructions").fill("Reply in the commenter's language.");
  await expect(s.getByText("34 of 2000")).toBeVisible();
  await expect(s.getByRole("button", { name: "Start without instructions" })).toHaveCount(0);
  await s.getByLabel("Add a rule").fill("No emoji");
  await s.getByRole("button", { name: "Save", exact: true }).click();
  await expect(s.getByRole("status")).toHaveText("Saved.");
  expect(state.puts).toEqual([{ set: null, body: { instructions: "Reply in the commenter's language.", rules: [{ text: "No emoji" }], languages: { primary: "en", extra: [] } } }]);
  await expect(s.getByRole("textbox", { name: "Rule 1", exact: true })).toHaveValue("No emoji");
  await expect(s.getByLabel("Add a rule")).toHaveValue("");
});

test("an existing team sees its voice as the instructions until it saves", async ({ page }) => {
  const state = await brain(page, "owner", { voice: "Warm and brief, first names." });
  await page.goto("/ai");
  const s = section(page);
  await expect(s.getByLabel("Instructions")).toHaveValue("Warm and brief, first names.");
  await expect(s.getByText("This is your Voice. Saving makes it your instructions.")).toBeVisible();
  await expect(s.getByText("Setup needed")).toHaveCount(0);
  // The voice has one box now: the old one under Learning is gone, and the settings still send it unchanged.
  await expect(page.getByLabel("Voice")).toHaveCount(0);
  await expect(page.getByRole("checkbox", { name: /Learn from our replies/ })).toBeChecked();
  await s.getByRole("button", { name: "Save", exact: true }).click();
  await expect(s.getByRole("status")).toHaveText("Saved.");
  expect(state.puts.at(-1)!.body).toEqual({ instructions: "Warm and brief, first names.", rules: [], languages: { primary: "en", extra: [] } });
  await expect(s.getByText("This is your Voice.")).toHaveCount(0);
});

test("rules are added with Enter, edited in place and deleted, and show Checked as brain answered", async ({ page }) => {
  const state = await brain(page, "owner");
  state.team.rules = [rule("t1", "Never apologise for the bank"), rule("t2", "Keep it tight", { kind: "max_words", max: 20 })];
  state.team.rules[1]!.recognised = false;
  await page.goto("/ai");
  const s = section(page);
  const rules = s.getByRole("list", { name: "Rules", exact: true });
  await expect(rules.getByRole("listitem")).toHaveCount(2);
  // A check set by hand shows too, with what it looks for.
  await expect(rules.getByRole("listitem").nth(1).getByTitle(/^Every reply is checked/)).toHaveAttribute("title", "Every reply is checked: at most 20 words.");
  await expect(rules.getByRole("listitem").nth(0).getByTitle(/^Every reply is checked/)).toHaveCount(0);
  // Enter adds and keeps the focus in the box for the next one; it never sends the form.
  const add = s.getByLabel("Add a rule");
  await add.fill("No em dashes");
  await add.press("Enter");
  await expect(add).toHaveValue("");
  await expect(add).toBeFocused();
  await add.fill("  Max 2   sentences ");
  await add.press("Enter");
  await expect(rules.getByRole("listitem")).toHaveCount(4);
  await expect(s.getByRole("textbox", { name: "Rule 4", exact: true })).toHaveValue("Max 2 sentences");
  expect(state.puts).toEqual([]);
  // Edit the first in place, delete the second; the focus goes to the add box.
  await s.getByRole("textbox", { name: "Rule 1", exact: true }).fill("Never apologise for the bank or its fees");
  await s.getByRole("textbox", { name: "Rule 1", exact: true }).press("Enter");
  await expect(add).toBeFocused();
  await s.getByRole("button", { name: "Delete rule 2: Keep it tight" }).click();
  await expect(rules.getByRole("listitem")).toHaveCount(3);
  await expect(add).toBeFocused();
  await s.getByRole("button", { name: "Save", exact: true }).click();
  await expect(s.getByRole("status")).toHaveText("Saved.");
  // A changed rule goes with its id and words; new ones with their words.
  expect(state.puts.at(-1)!.body).toEqual({
    instructions: "",
    rules: [{ id: "t1", text: "Never apologise for the bank or its fees", checked: true }, { text: "No em dashes" }, { text: "Max 2 sentences" }],
    languages: { primary: "en", extra: [] },
  });
  // The rules as brain returned them: the two it could read a check from say so.
  await expect(rules.getByRole("listitem").nth(0).getByTitle(/^Every reply is checked/)).toHaveCount(0);
  await expect(rules.getByRole("listitem").nth(1).getByTitle(/^Every reply is checked/)).toHaveAttribute("title", 'Every reply is checked: it never holds "\u2014".');
  await expect(rules.getByRole("listitem").nth(2).getByTitle(/^Every reply is checked/)).toHaveAttribute("title", "Every reply is checked: at most 2 sentences.");
  // A saved rule left alone goes back as answered, so its check is kept; one being edited shows no badge until saved.
  await s.getByRole("textbox", { name: "Rule 3", exact: true }).fill("Max 3 sentences");
  await expect(rules.getByRole("listitem").nth(2).getByTitle(/^Every reply is checked/)).toHaveCount(0);
  await s.getByRole("button", { name: "Save", exact: true }).click();
  await expect(rules.getByRole("listitem").nth(2).getByTitle(/^Every reply is checked/)).toHaveAttribute("title", "Every reply is checked: at most 3 sentences.");
  expect((state.puts.at(-1)!.body.rules as Rule[])[1]).toEqual({ id: "r2", text: "No em dashes", checked: true, check: { kind: "banned_text", text: "\u2014" }, recognised: true });
});

test("a refused save says why in a sentence", async ({ page }) => {
  await brain(page, "owner", { refuse: "too_many_rules" });
  await page.goto("/ai");
  const s = section(page);
  await s.getByLabel("Add a rule").fill("No emoji");
  await s.getByRole("button", { name: "Save", exact: true }).click();
  await expect(s.getByRole("alert")).toHaveText("30 rules at most. Delete one first.");
  // What was typed is still there.
  await expect(s.getByLabel("Add a rule")).toHaveValue("No emoji");
});

test("the full prompt loads only when it is opened and says where each line comes from", async ({ page }) => {
  const state = await brain(page, "owner");
  state.team.instructions = "Reply in their language.";
  state.team.rules = [rule("t1", "No emoji", { kind: "no_emoji" })];
  await page.goto("/ai");
  const s = section(page);
  await expect(s.getByRole("textbox", { name: "Rule 1", exact: true })).toHaveValue("No emoji");
  expect(state.previews).toEqual([]);
  await s.getByText("Show the full prompt").click();
  const lines = s.getByRole("list", { name: "Where each line comes from" });
  await expect(lines.getByRole("listitem")).toHaveText(["Team toneFriendly", "Team instructionsReply in their language.", "Team ruleNo emoji"]);
  await expect(s.getByRole("group", { name: "Prompt" })).toHaveText("The rules are hard limits.\n\n<tone>Friendly</tone>\n<rules>\n- No emoji\n</rules>");
  expect(state.previews).toEqual([null]);
  // Unsaved edits are not in it, and it says so.
  await s.getByLabel("Add a rule").fill("No hashtags");
  await s.getByLabel("Add a rule").press("Enter");
  await expect(s.getByText("Shows what is saved.")).toBeVisible();
});

test("a member reads the instructions and rules, with no way to change them", async ({ page }) => {
  const state = await brain(page, "member");
  state.team.instructions = "Reply in their language.";
  state.team.rules = [rule("t1", "No emoji", { kind: "no_emoji" }), rule("t2", "Never apologise for the bank")];
  await page.goto("/ai");
  const s = section(page);
  await expect(s.getByText("Reply in their language.")).toBeVisible();
  await expect(s.getByRole("list", { name: "Rules", exact: true }).getByRole("listitem")).toHaveText(["No emojiChecked. Every reply is checked: no emoji.", "Never apologise for the bank"]);
  await expect(s.getByRole("textbox")).toHaveCount(0);
  await expect(s.getByRole("button")).toHaveCount(0);
  // The preview is theirs to read too.
  await s.getByText("Show the full prompt").click();
  await expect(s.getByRole("group", { name: "Prompt" })).toContainText("- No emoji");
  expect(state.puts).toEqual([]);
});

test("a set gets its own switch, instructions and rules, switches a team rule off, and follows the team again", async ({ page }) => {
  const state = await brain(page, "owner");
  state.team.rules = [rule("t1", "No emoji", { kind: "no_emoji" }), rule("t2", "Never apologise for the bank")];
  await page.goto("/sets");
  const open = page.getByRole("button", { name: "AI replies for Clients" });
  await expect(open).toHaveAttribute("aria-expanded", "false");
  await open.click();
  const s = page.getByRole("region", { name: "AI replies for Clients" });
  // A set that saved nothing follows the team.
  await expect(s.getByLabel("AI replies")).toHaveValue("");
  await expect(s.getByRole("button", { name: "Follow the team again" })).toHaveCount(0);
  const team = s.getByRole("list", { name: "Team rules" });
  await expect(team.getByRole("switch", { name: "No emoji" })).toBeChecked();
  // Switched on for itself, with nothing of its own yet: that is the set's setup.
  await s.getByLabel("AI replies").selectOption("suggest");
  await expect(s.getByRole("button", { name: "Start without instructions" })).toBeVisible();
  await s.getByLabel("Instructions").fill("Clients are addressed formally.");
  await s.getByLabel("Add a rule").fill("Max 2 sentences");
  await s.getByLabel("Add a rule").press("Enter");
  await team.getByRole("switch", { name: "No emoji" }).click();
  await expect(team.getByRole("switch", { name: "No emoji" })).not.toBeChecked();
  await s.getByRole("button", { name: "Save", exact: true }).click();
  await expect(s.getByRole("status")).toHaveText("Saved.");
  expect(state.puts).toEqual([{ set: "s1", body: { instructions: "Clients are addressed formally.", rules: [{ text: "Max 2 sentences" }], mode: "suggest", rules_off: ["t1"], languages: { primary: null, extra: [] } } }]);
  await expect(s.getByRole("list", { name: "Rules", exact: true }).getByTitle(/^Every reply is checked/)).toHaveAttribute("title", "Every reply is checked: at most 2 sentences.");
  // The set's preview has the team's lines and its own, without the rule it switched off.
  await s.getByText("Show the full prompt").click();
  await expect(s.getByRole("list", { name: "Where each line comes from" }).getByRole("listitem")).toHaveText(["Team toneFriendly", "Set instructionsClients are addressed formally.", "Team ruleNever apologise for the bank", "Set ruleMax 2 sentences"]);
  expect(state.previews).toEqual(["s1"]);
  // Follow the team again asks first; Cancel changes nothing.
  const again = s.getByRole("button", { name: "Follow the team again" });
  await again.click();
  const confirm = page.getByRole("dialog", { name: "Follow the team again?" });
  await expect(confirm).toContainText("Clients's own switch, instructions and rules are deleted.");
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await expect(confirm).toHaveCount(0);
  expect(state.deletes).toEqual([]);
  await again.click();
  await confirm.getByRole("button", { name: "Yes, follow the team" }).click();
  await expect(s.getByRole("status")).toHaveText("Clients follows the team again.");
  expect(state.deletes).toEqual(["s1"]);
  await expect(s.getByLabel("AI replies")).toHaveValue("");
  await expect(s.getByLabel("Instructions")).toHaveValue("");
  await expect(team.getByRole("switch", { name: "No emoji" })).toBeChecked();
  await expect(s.getByRole("button", { name: "Follow the team again" })).toHaveCount(0);
});

test("a link to a set's AI replies opens them, a set switched off saves its switch alone, and the AI page lists the set", async ({ page }) => {
  const state = await brain(page, "admin");
  await page.goto("/t/acme22/sets?replies=s1");
  const s = page.getByRole("region", { name: "AI replies for Clients" });
  await expect(page.getByRole("button", { name: "AI replies for Clients" })).toHaveAttribute("aria-expanded", "true");
  await s.getByLabel("AI replies").selectOption("off");
  await s.getByRole("button", { name: "Save", exact: true }).click();
  await expect(s.getByRole("status")).toHaveText("Saved.");
  // No `none`: switching it on later still asks for its setup.
  expect(state.puts).toEqual([{ set: "s1", body: { instructions: "", rules: [], mode: "off", rules_off: [], languages: { primary: null, extra: [] } } }]);
  await page.goto("/ai");
  await expect(section(page).getByRole("link", { name: "Clients" })).toHaveAttribute("href", "/t/acme22/sets?replies=s1");
});

test("a member reads a set's AI replies as text", async ({ page }) => {
  const state = await brain(page, "member");
  state.team.rules = [rule("t1", "No emoji", { kind: "no_emoji" })];
  state.sets.s1 = { mode: "off", instructions: "Clients are addressed formally.", rules: [rule("s1r", "Max 2 sentences", { kind: "max_sentences", max: 2 })], rules_off: ["t1"], setup: true, language: null, extra_languages: [] };
  await page.goto("/sets");
  await page.getByRole("button", { name: "AI replies for Clients" }).click();
  const s = page.getByRole("region", { name: "AI replies for Clients" });
  await expect(s.getByText("AI replies: Off")).toBeVisible();
  await expect(s.getByText("Clients are addressed formally.")).toBeVisible();
  await expect(s.getByRole("list", { name: "Team rules" }).getByRole("listitem")).toContainText(["Off"]);
  await expect(s.getByRole("textbox")).toHaveCount(0);
  await expect(s.getByRole("combobox")).toHaveCount(0);
  await expect(s.getByRole("switch")).toHaveCount(0);
  await expect(s.getByRole("button")).toHaveCount(0);
});

test("with a brain from before reply setup the AI and Sets pages look as they did", async ({ page }) => {
  const state = await brain(page, "owner", { old: true, voice: "Warm and brief." });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/ai");
  await expect(page.getByRole("radio", { name: /Suggestions only/ })).toBeChecked();
  // The voice keeps its own box, and nothing about reply instructions shows or is asked for.
  await expect(page.getByLabel("Voice")).toHaveValue("Warm and brief.");
  await expect(page.getByRole("button", { name: "Write from our replies" })).toBeVisible();
  await expect(section(page)).toHaveCount(0);
  await expect(page.locator("main").getByRole("alert")).toHaveCount(0);
  await page.goto("/t/acme22/sets?replies=s1");
  await expect(page.getByRole("heading", { name: "Clients" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Rename Clients" })).toBeVisible();
  await expect(page.getByRole("button", { name: /AI replies for/ })).toHaveCount(0);
  await expect(page.getByRole("region", { name: /AI replies for/ })).toHaveCount(0);
  await expect(page.locator("main").getByRole("alert")).toHaveCount(0);
  expect(state.unknown).toBe(0);
  expect(errors).toEqual([]);
});

test("reply setup has no serious accessibility problems, on the AI page and in a set", async ({ page }) => {
  const state = await brain(page, "owner", { setup: false });
  state.team.rules = [rule("t1", "No emoji", { kind: "no_emoji" })];
  const serious = async () => {
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    return results.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id);
  };
  await page.goto("/ai");
  await section(page).getByText("Show the full prompt").click();
  await expect(section(page).getByRole("group", { name: "Prompt" })).toBeVisible();
  expect(await serious()).toEqual([]);
  await page.goto("/sets");
  await page.getByRole("button", { name: "AI replies for Clients" }).click();
  await expect(page.getByRole("region", { name: "AI replies for Clients" }).getByRole("switch", { name: "No emoji" })).toBeVisible();
  expect(await serious()).toEqual([]);
});

test("on a phone the reply setup controls are thumb sized and nothing scrolls sideways", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const state = await brain(page, "owner", { setup: false });
  state.team.rules = [rule("t1", "No emoji", { kind: "no_emoji" }), rule("t2", "A long rule that takes more room than one line of a phone has, so it has to stay inside its box")];
  const audit = () =>
    page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      small: [...document.querySelectorAll('main button, main [role="switch"]')]
        .map((el) => ({ name: el.getAttribute("aria-label") ?? el.textContent, r: el.getBoundingClientRect() }))
        .filter((x) => x.r.width > 1 && (x.r.width < 44 || x.r.height < 44))
        .map((x) => x.name),
    }));
  await page.goto("/ai");
  await section(page).getByText("Show the full prompt").click();
  await expect(section(page).getByRole("group", { name: "Prompt" })).toBeVisible();
  expect(await audit()).toEqual({ overflow: 0, small: [] });
  await page.goto("/sets");
  await page.getByRole("button", { name: "AI replies for Clients" }).click();
  await expect(page.getByRole("region", { name: "AI replies for Clients" }).getByRole("switch", { name: "No emoji" })).toBeVisible();
  expect(await audit()).toEqual({ overflow: 0, small: [] });
});

test("the team picks the languages replies are in: English first, a primary language and others beside it", async ({ page }) => {
  const state = await brain(page, "owner");
  await page.goto("/ai");
  const s = page.getByRole("region", { name: "Reply instructions" });
  const primary = s.getByLabel("Primary language");
  // English until the team picks.
  await expect(primary).toHaveValue("en");
  await expect(s.getByRole("checkbox", { name: "English" })).toHaveCount(0);
  await primary.selectOption("bn");
  await s.getByRole("checkbox", { name: "English" }).check();
  await s.getByRole("checkbox", { name: "Hindi" }).check();
  await expect(s.getByText("in Bengali when it is any other")).toBeVisible();
  await s.getByLabel("Instructions").fill("Warm.");
  await s.getByRole("button", { name: "Save", exact: true }).click();
  await expect(s.getByRole("status")).toHaveText("Saved.");
  expect(state.puts.at(-1)!.body.languages).toEqual({ primary: "bn", extra: ["en", "hi"] });
  // The new primary language is no longer one of the others.
  await primary.selectOption("hi");
  await expect(s.getByRole("checkbox", { name: "Hindi" })).toHaveCount(0);
  await expect(s.getByRole("checkbox", { name: "Bengali" })).not.toBeChecked();
});

test("a set follows the team's languages until it picks a primary language of its own", async ({ page }) => {
  const state = await brain(page, "owner");
  await page.goto("/sets?replies=s1");
  const s = page.getByRole("region", { name: "AI replies for Clients" });
  const primary = s.getByLabel("Primary language");
  await expect(primary).toHaveValue("");
  await expect(s.getByText("This set replies in the languages the team picked.")).toBeVisible();
  await primary.selectOption("hi");
  await s.getByRole("checkbox", { name: "English" }).check();
  await s.getByLabel("Instructions").fill("Hindi desk.");
  await s.getByRole("button", { name: "Save", exact: true }).click();
  await expect.poll(() => state.puts.at(-1)?.body.languages).toEqual({ primary: "hi", extra: ["en"] });
});

test("a member reads the languages and cannot change them", async ({ page }) => {
  await brain(page, "member");
  await page.goto("/ai");
  const s = page.getByRole("region", { name: "Reply instructions" });
  await expect(s.getByText("English", { exact: true })).toBeVisible();
  await expect(s.getByLabel("Primary language")).toHaveCount(0);
});
