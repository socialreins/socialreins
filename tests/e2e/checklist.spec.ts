import { expect, test, type Page } from "./brain";

// Home says "Good afternoon" and "Today" by the local clock: pin the zone so it reads the same everywhere.
test.use({ timezoneId: "Europe/Berlin" });

const me = (role: string) => ({
  id: "u-me",
  email: "me@example.com",
  name: "Me",
  username: null,
  current_team: { id: "t1", name: "Acme", code: "acme22", role },
});
const sets = [{ id: "d", name: "All sets", is_default: true, account_ids: ["c1"], account_count: 1, created_at: "2026-10-01T10:00:00Z", deleted_at: null }];
const alice = {
  id: "c1",
  provider: "bluesky",
  external_id: "did:plc:alice",
  handle: "alice.bsky.social",
  display_name: "Alice",
  avatar_url: null,
  token_expires_at: null,
  set_ids: ["d"],
  dm_access: true,
  created_at: "2026-10-20T10:00:00Z",
};
const all = { id: "all", number: 1, name: "All", is_all: true, account_ids: [], filters: { kinds: [], keywords: [], unanswered: false }, created_at: "", updated_at: "" };
const post = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  social_set_id: "d",
  platform: "bluesky",
  body: `Body of ${id}`,
  media: [],
  thread: [],
  status: "draft",
  scheduled_at: null,
  published_at: null,
  error: null,
  created_by: "u-me",
  created_at: "2026-11-01T10:00:00Z",
  updated_at: "2026-11-01T10:00:00Z",
  targets: [],
  lists: [],
  group_id: null,
  ...extra,
});

// A mock brain with room for the counts the checklist reads: accounts, posts, inboxes and replies.
async function brain(page: Page, options: { role?: string; accounts?: unknown[]; posts?: unknown[]; inboxes?: unknown[]; replied?: boolean; members?: number; invited?: number; aiSetup?: boolean | 500 } = {}) {
  const { role = "owner", accounts = [], posts = [], inboxes = [all], replied = false, members = 1, invited = 0, aiSetup = false } = options;
  await page.clock.setFixedTime(new Date("2026-11-10T12:00:00Z"));
  await page.addInitScript(() => {
    localStorage.setItem("passkey-prompt-snoozed-at", String(Date.now()));
    localStorage.setItem("current-set:t1", "d");
  });
  await page.route("http://localhost:8080/**", (r) => r.fulfill({ json: [] }));
  await page.route("**/auth/me", (r) => r.fulfill({ json: me(role) }));
  await page.route(/\/v1\/team\/members$/, (r) => r.fulfill({ json: Array.from({ length: members }, (_, i) => ({ user_id: `u${i}`, email: `u${i}@example.com`, name: `U${i}`, role: i ? "member" : "owner" })) }));
  await page.route(/\/v1\/team\/invitations$/, (r) => r.fulfill({ json: Array.from({ length: invited }, (_, i) => ({ id: `i${i}`, email: `i${i}@example.com`, role: "member" })) }));
  await page.route(/\/v1\/team\/ai\/reply-setup$/, (r) => (aiSetup === 500 ? r.fulfill({ status: 500, json: { error: "internal" } }) : r.fulfill({ json: { level: "team", set_id: null, setup: aiSetup, sets: [] } })));
  await page.route(/\/v1\/social-sets$/, (r) => r.fulfill({ json: sets }));
  await page.route("**/v1/connections", (r) => r.fulfill({ json: accounts }));
  await page.route("**/v1/inboxes", (r) => r.fulfill({ json: inboxes }));
  await page.route(/\/v1\/inboxes\/all\/items\?unanswered=false&limit=1$/, (r) => r.fulfill({ json: { items: replied ? [{ id: "m1" }] : [], next_cursor: null } }));
  await page.route(/\/v1\/social-sets\/d\/queue$/, (r) => r.fulfill({ json: { time_zone: "Europe/Berlin", slots: [], next: [] } }));
  await page.route(/\/v1\/posts(\?.*)?$/, (r) => r.fulfill({ json: new URL(r.request().url()).searchParams.get("status") === "published" ? [] : posts }));
}

const step = (page: Page) => page.getByRole("region", { name: "Get started" }).getByRole("listitem");

test("a fresh team sees the checklist at the top, with the steps that cannot apply yet disabled and explained", async ({ page }) => {
  await brain(page);
  await page.goto("/home");
  const card = page.getByRole("region", { name: "Get started" });
  await expect(card.getByRole("heading", { name: "Get started", level: 2 })).toBeVisible();
  await expect(step(page)).toHaveCount(5);
  await expect(step(page).nth(0)).toContainText("Connect your first account");
  await expect(step(page).nth(1)).toContainText("Schedule your first post");
  await expect(step(page).nth(2)).toContainText("Reply to your first comment or message");
  await expect(step(page).nth(3).getByRole("link", { name: "Invite a teammate" })).toHaveAttribute("href", "/t/acme22/team/members");
  // Not every team has teammates, so inviting one is offered, not asked.
  await expect(step(page).nth(3)).toContainText("Optional");
  await expect(step(page).nth(4).getByRole("link", { name: "Set up AI replies" })).toHaveAttribute("href", "/t/acme22/ai");
  // With no account, nothing else can happen: the steps stay, disabled, with the reason in words.
  await expect(step(page).nth(0).getByRole("link", { name: "Connect your first account" })).toHaveAttribute("href", "/t/acme22/connections");
  await expect(step(page).nth(1).getByText("Connect an account first.")).toBeVisible();
  await expect(step(page).nth(2)).toContainText("so a comment or message can arrive.");
  await expect(step(page).nth(1).getByRole("link")).toHaveCount(0);
  await expect(card).not.toContainText("Create an inbox");
  await expect(card).toContainText("0 of 4 done");
});

test("scheduling a post ticks its step, and the rest stay as they were", async ({ page }) => {
  await brain(page, { accounts: [alice] });
  let made = false;
  // Home reads the week's posts again after the composer sends one.
  await page.route(/\/v1\/posts(\?.*)?$/, (r) =>
    r.fulfill({ json: made ? [post("p1", { status: "scheduled", scheduled_at: "2026-11-20T08:30:00Z", body: "Launch day" })] : [] }),
  );
  await page.route("**/v1/posts", (r) => {
    made = true;
    return r.fulfill({ status: 201, json: post("p1", { ...r.request().postDataJSON(), status: "scheduled" }) });
  });
  await page.route("**/v1/posts/p1", (r) => r.fulfill({ json: post("p1", { status: "scheduled", scheduled_at: "2026-11-20T08:30:00Z", body: "Launch day" }) }));
  await page.goto("/home");
  await expect(step(page).nth(0).getByText("Done", { exact: true })).toBeVisible();
  await expect(step(page).nth(1).getByText("Done", { exact: true })).toHaveCount(0);

  await step(page).nth(1).getByRole("link", { name: "Schedule your first post" }).click();
  await expect(page).toHaveURL("/t/acme22/posts/new");
  await page.getByLabel("Post", { exact: true }).fill("Launch day");
  await page.getByLabel("Publish at").fill("2026-11-20T09:30");
  await page.getByRole("button", { name: "Schedule" }).click();
  await expect(page).toHaveURL("/t/acme22/posts/p1");
  expect(made).toBe(true);

  await page.goto("/home");
  await expect(step(page).nth(1).getByText("Done", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Get started" })).toContainText("2 of 4 done");
  // The reply step is for a person who has done the inbox work, not this one.
  await expect(step(page).nth(2).getByText("Done", { exact: true })).toHaveCount(0);
});

test("a dismissal is remembered for that person after a reload", async ({ page }) => {
  await brain(page, { accounts: [alice] });
  await page.goto("/home");
  const card = page.getByRole("region", { name: "Get started" });
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "Dismiss" }).click();
  await expect(card).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { name: /Good (morning|afternoon|evening)/ })).toBeVisible();
  await expect(page.getByRole("region", { name: "Get started" })).toHaveCount(0);
});

test("the card is gone when every step is done", async ({ page }) => {
  const inbox = { ...all, id: "i2", number: 2, name: "Brand", is_all: false, account_ids: ["c1"] };
  await brain(page, { accounts: [alice], inboxes: [all, inbox], posts: [post("p1", { status: "scheduled", scheduled_at: "2026-11-12T09:00:00Z" })], replied: true, members: 2, aiSetup: true });
  await page.goto("/home");
  await expect(page.getByRole("heading", { name: /Good (morning|afternoon|evening)/ })).toBeVisible();
  await expect(page.getByRole("region", { name: "Get started" })).toHaveCount(0);
});

test("a member sees only the steps they can do", async ({ page }) => {
  await brain(page, { role: "member", accounts: [alice] });
  await page.goto("/home");
  const card = page.getByRole("region", { name: "Get started" });
  await expect(card).toBeVisible();
  await expect(step(page)).toHaveCount(2);
  await expect(step(page).nth(0)).toContainText("Schedule your first post");
  await expect(step(page).nth(1)).toContainText("Reply to your first comment or message");
  await expect(card).not.toContainText("Connect your first account");
  await expect(card).not.toContainText("Create an inbox");
  await expect(card).toContainText("0 of 2 done");
});

const noPlan = (extra: Record<string, unknown> = {}) => ({
  enabled: true,
  plan: null,
  limits: { accounts: 0, members: 0, automation: false, contacts: 0 },
  usage: { accounts: 0, members: 1 },
  trial_available: true,
  offers: ["scheduler", "automation", "agency"],
  ...extra,
});

test("a team with no plan is told to start the trial, with a link to choose one", async ({ page }) => {
  await brain(page);
  await page.route(/\/v1\/team\/billing$/, (r) => r.fulfill({ json: noPlan() }));
  await page.goto("/home");
  const card = page.getByRole("region", { name: "Start your 7-day free trial" });
  await expect(card).toContainText("Your first plan starts with a 7-day free trial.");
  await expect(card.getByRole("link", { name: "Choose a plan" })).toHaveAttribute("href", "/t/acme22/billing");
});

test("after a trial there is no trial offer, and a member is pointed to the owner", async ({ page }) => {
  await brain(page);
  await page.route(/\/v1\/team\/billing$/, (r) => r.fulfill({ json: noPlan({ trial_available: false }) }));
  await page.goto("/home");
  const card = page.getByRole("region", { name: "This team has no plan" });
  await expect(card).toContainText("Posts wait until there is a plan. Choose one to publish again.");
  await expect(card).not.toContainText("free trial");
});

test("a member sees who can choose the plan and no button, and a team with a plan sees nothing", async ({ page }) => {
  await brain(page, { role: "member" });
  await page.route(/\/v1\/team\/billing$/, (r) => r.fulfill({ json: noPlan() }));
  await page.goto("/home");
  const card = page.getByRole("region", { name: "Start your 7-day free trial" });
  await expect(card).toContainText("Ask the team owner to choose one.");
  await expect(card.getByRole("link")).toHaveCount(0);
  await page.route(/\/v1\/team\/billing$/, (r) => r.fulfill({ json: noPlan({ plan: { id: "p1", name: "Scheduler", status: "active", trial_ends_at: null, current_period_end: "2026-12-20T00:00:00Z", cancel_at_period_end: false } }) }));
  await page.goto("/home");
  await expect(page.getByRole("heading", { name: "Good afternoon, Me" })).toBeVisible();
  await expect(page.locator("#plan-note-heading")).toHaveCount(0);
});

test("inviting someone or saving the AI setup ticks its step; an open invitation counts", async ({ page }) => {
  await brain(page, { accounts: [alice], invited: 1, aiSetup: true });
  await page.goto("/home");
  await expect(step(page).filter({ hasText: "Invite a teammate" }).getByText("Done", { exact: true })).toBeVisible();
  await expect(step(page).filter({ hasText: "Set up AI replies" }).getByText("Done", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Get started" })).toContainText("2 of 4 done");
});

test("a step whose data cannot be read is left out, not guessed", async ({ page }) => {
  await brain(page, { accounts: [alice], aiSetup: 500 });
  await page.goto("/home");
  const card = page.getByRole("region", { name: "Get started" });
  await expect(card).toContainText("1 of 3 done");
  await expect(card).not.toContainText("Set up AI replies");
  await expect(card).toContainText("Invite a teammate");
});

test("a reply given from here ticks its step", async ({ page }) => {
  await brain(page, { accounts: [alice], replied: true });
  await page.goto("/home");
  await expect(step(page).filter({ hasText: "Reply to your first comment or message" }).getByText("Done", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Get started" })).toContainText("2 of 4 done");
});

test("what needs attention does not wait for the reply step, and a dismissed checklist never asks for it", async ({ page }) => {
  await brain(page, { accounts: [alice], inboxes: [{ ...all, open_count: 3, open_dm_count: 3, open_comment_count: 0 }] });
  await page.route(/\/v1\/tasks\/counts/, (r) => r.fulfill({ json: { open: 0, done: 0, overdue: 0, due_today: 0, mine_open: 0 } }));
  let asked = 0;
  let answer = () => {};
  const held = new Promise<void>((done) => (answer = done));
  await page.route(/\/v1\/inboxes\/all\/items\?unanswered=false&limit=1$/, async (r) => {
    asked += 1;
    await held;
    await r.fulfill({ json: { items: [{ id: "m1" }], next_cursor: null } });
  });
  await page.goto("/home");
  await expect(page.getByRole("region", { name: "Needs attention" }).getByRole("link", { name: /3 open messages/ })).toBeVisible();
  const card = page.getByRole("region", { name: "Get started" });
  await expect(card).toHaveCount(0);
  expect(asked).toBe(1);
  answer();
  await expect(card).toContainText("2 of 4 done");
  await card.getByRole("button", { name: "Dismiss" }).click();
  await page.reload();
  await expect(page.getByRole("region", { name: "Needs attention" })).toBeVisible();
  expect(asked).toBe(1);
});
