import { expect, test, type Page } from "./brain";

// The open calendar reads its month again by itself, and leaves alone whatever the person is doing.
test.use({ timezoneId: "Europe/Berlin" });

const me = { id: "u-me", email: "me@example.com", name: "Me", username: null, current_team: { id: "t1", name: "Acme", code: "acme22", role: "member" } };
const sets = [{ id: "d", name: "All sets", is_default: true, account_ids: ["c1"], account_count: 1, created_at: "2026-10-01T10:00:00Z", deleted_at: null }];
const post = (id: string, day: number, extra: Record<string, unknown> = {}) => ({
  id,
  social_set_id: "d",
  platform: "bluesky",
  body: `Body of ${id}`,
  media: [],
  thread: [],
  status: "scheduled",
  scheduled_at: `2026-11-${day}T09:30:00Z`,
  published_at: null as string | null,
  error: null,
  created_by: "u-me",
  created_at: "2026-11-01T10:00:00Z",
  updated_at: "2026-11-01T10:00:00Z",
  targets: [],
  lists: [],
  group_id: null,
  ...extra,
});

async function calendar(page: Page, path = "/calendar") {
  // `hold` keeps a read of the month waiting until it settles; `fail` cuts it.
  const brain = { posts: [post("p1", 12), post("p2", 13)], reads: 0, fail: false, hold: null as Promise<void> | null };
  await page.clock.install({ time: new Date("2026-11-10T12:00:00+01:00") });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.route("**/auth/me", (r) => r.fulfill({ json: me }));
  await page.route(/\/v1\/social-sets$/, (r) => r.fulfill({ json: sets }));
  // An account, so no note about connecting one pushes the grid off the screen: a page that scrolls cancels a drag.
  await page.route("**/v1/connections", (r) => r.fulfill({ json: [{ id: "c1", provider: "bluesky", external_id: "c1", handle: null, display_name: "Alice", avatar_url: null, token_expires_at: null, set_ids: ["d"], created_at: "2026-10-20T10:00:00Z" }] }));
  await page.route(/\/v1\/posts\?.*from=/, async (r) => {
    brain.reads++;
    const now = JSON.parse(JSON.stringify(brain.posts));
    if (brain.hold) await brain.hold;
    return brain.fail ? r.abort("connectionreset") : r.fulfill({ json: now });
  });
  await page.route(/\/v1\/posts\?.*status=draft/, (r) => r.fulfill({ json: [] }));
  await page.goto(path);
  const chip = (name: string) => page.getByRole("table").getByRole("link", { name: new RegExp(`Body of ${name}`) });
  if (path === "/calendar") await expect(chip("p1")).toContainText("Scheduled");
  const publish = () => (brain.posts[0] = { ...brain.posts[0]!, status: "published", published_at: "2026-11-12T09:30:00Z" });
  // The tab hidden or shown again, as the browser tells the page.
  const show = (state: "visible" | "hidden") =>
    page.evaluate((s) => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => s });
      document.dispatchEvent(new Event("visibilitychange"));
    }, state);
  // Time passes in small steps, up to the first read: a jump past a read's own time limit would cut it off.
  const pass = async (ms: number) => {
    const start = brain.reads;
    for (let t = 0; t < ms && brain.reads === start; t += 2_000) {
      await page.clock.runFor(2_000);
      await new Promise((done) => setTimeout(done, 20));
    }
  };
  return { brain, chip, publish, show, pass };
}

test("a post published meanwhile shows as published within a minute", async ({ page }) => {
  const { brain, chip, publish, pass } = await calendar(page);
  const reads = brain.reads;
  publish();
  await pass(30_000);
  expect(brain.reads).toBe(reads);
  await pass(32_000);
  await expect(chip("p1")).toContainText("Published");
  expect(brain.reads).toBe(reads + 1);
});

test("a hidden tab asks nothing, and coming back asks once at once", async ({ page }) => {
  const { brain, chip, publish, show, pass } = await calendar(page);
  const reads = brain.reads;
  await show("hidden");
  publish();
  await pass(200_000);
  expect(brain.reads).toBe(reads);
  await show("visible");
  await expect(chip("p1")).toContainText("Published");
  expect(brain.reads).toBe(reads + 1);
  // Flicking between tabs does not ask each time.
  await show("hidden");
  await show("visible");
  await page.clock.runFor(1_000);
  expect(brain.reads).toBe(reads + 1);
});

test("a failed read keeps the month and tries again, and a read under way is not asked twice", async ({ page }) => {
  const { brain, chip, publish, show, pass } = await calendar(page);
  const reads = brain.reads;
  let let1: () => void = () => {};
  brain.hold = new Promise<void>((done) => (let1 = done));
  brain.fail = true;
  await pass(62_000);
  await expect.poll(() => brain.reads).toBe(reads + 1);
  await show("hidden");
  await show("visible");
  expect(brain.reads).toBe(reads + 1);
  let1();
  brain.hold = null;
  await page.clock.runFor(1_000);
  await expect(chip("p1")).toContainText("Scheduled");
  await expect(page.getByText("Posts couldn't be loaded.")).toHaveCount(0);
  brain.fail = false;
  publish();
  await pass(62_000);
  await expect(chip("p1")).toContainText("Published");
});

test("an open dialog keeps what was typed and is not refreshed under, nor by a read that was on its way", async ({ page }) => {
  const { brain, chip, publish, pass } = await calendar(page);
  let let1: () => void = () => {};
  brain.hold = new Promise<void>((done) => (let1 = done));
  publish();
  const reads = brain.reads;
  await pass(62_000);
  await expect.poll(() => brain.reads).toBe(reads + 1);
  // The dialog opens while the read is under way.
  await page.getByRole("button", { name: "Move to... Body of p1" }).click();
  const dialog = page.getByRole("dialog", { name: "Move Body of p1" });
  await dialog.getByLabel("New date").fill("2026-11-24");
  let1();
  brain.hold = null;
  await pass(130_000);
  await expect(dialog.getByLabel("New date")).toHaveValue("2026-11-24");
  await expect(page.locator("table").getByRole("link", { name: /Body of p1/, includeHidden: true })).toContainText("Scheduled");
  expect(brain.reads).toBe(reads + 1);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await pass(62_000);
  await expect(chip("p1")).toContainText("Published");
});

test("a chip being dragged stays in the hand, and a move being saved is not put back", async ({ page }) => {
  const { brain, show, pass } = await calendar(page);
  const cell = (day: number) => page.getByRole("table").locator("td", { has: page.locator("p", { hasText: new RegExp(`^${day}$`) }) });
  let save: () => void = () => {};
  const saved = new Promise<void>((done) => (save = done));
  await page.route(/\/v1\/posts\/p1$/, async (r) => {
    await saved;
    brain.posts[0] = { ...brain.posts[0]!, ...r.request().postDataJSON() };
    return r.fulfill({ json: brain.posts[0] });
  });
  const reads = brain.reads;
  await page.getByRole("table").locator("li[data-movable]").filter({ hasText: "Body of p1" }).hover();
  await page.mouse.down();
  await cell(20).hover();
  await cell(20).hover({ position: { x: 20, y: 60 } });
  await expect(cell(20)).toHaveAttribute("data-drop", "ok");
  await pass(62_000);
  expect(brain.reads).toBe(reads);
  await page.mouse.up();
  await expect(cell(20).getByRole("link", { name: /Body of p1/ })).toBeVisible();
  // brain still has the old day until the save lands, so coming back to the tab now reads nothing.
  await show("hidden");
  await show("visible");
  await page.clock.runFor(1_000);
  await expect(cell(20).getByRole("link", { name: /Body of p1/ })).toBeVisible();
  expect(brain.reads).toBe(reads);
  save();
  await expect(cell(20).getByRole("link", { name: /Body of p1/ })).toBeVisible();
});

test("Posts, the list, does not refresh by itself", async ({ page }) => {
  const { brain, pass } = await calendar(page, "/posts");
  await expect(page.getByText("Body of p1")).toBeVisible();
  const reads = brain.reads;
  await pass(130_000);
  expect(brain.reads).toBe(reads);
});
