import { expect, test, type Page } from "./brain";

// Home and the Posts list, left in a hidden tab, are read again when the person comes back after more than a minute.
const me = { id: "u-me", email: "me@example.com", name: "Me", username: null, current_team: { id: "t1", name: "Acme", code: "acme22", role: "member" } };
const at = "2026-11-01T10:00:00Z";
const post = (id: string, day: number, extra: Record<string, unknown> = {}) => ({
  id, social_set_id: "d", platform: "bluesky", body: `Body of ${id}`, media: [], thread: [], status: "scheduled", scheduled_at: `2026-11-${day}T09:30:00Z`, published_at: null, error: null, created_by: "u-me",
  created_at: at, updated_at: at, targets: [], lists: [], group_id: null, ...extra,
});

async function open(page: Page, path: string) {
  const brain = { posts: Array.from({ length: 12 }, (_, i) => post(`p${i + 10}`, 12 + i)), drafts: [post("d1", 0, { status: "draft", scheduled_at: null })], labels: [{ id: "l1", name: "Launch", color: "blue", created_at: at }], fail: false, reads: 0 };
  await page.clock.install({ time: new Date("2026-11-10T12:00:00Z") });
  await page.addInitScript(() => localStorage.setItem("current-set:t1", "d"));
  await page.route("**/auth/me", (r) => r.fulfill({ json: me }));
  await page.route(/\/v1\//, (r) => {
    const { pathname, searchParams } = new URL(r.request().url());
    if (/posts$/.test(pathname) && searchParams.has("from")) brain.reads++;
    if (brain.fail) return r.abort("connectionreset");
    if (pathname === "/v1/social-sets") return r.fulfill({ json: [{ id: "d", name: "All sets", is_default: true, account_ids: ["c1"], account_count: 1, time_zone: "UTC", slot_count: 1, created_at: at, deleted_at: null }] });
    if (pathname === "/v1/connections") return r.fulfill({ json: [{ id: "c1", provider: "bluesky", external_id: "c1", handle: "a.example", display_name: "Alice", avatar_url: null, token_expires_at: null, set_ids: ["d"], created_at: at }] });
    if (pathname === "/v1/posts") return r.fulfill({ json: searchParams.get("status") === "draft" ? brain.drafts : searchParams.get("status") ? [] : brain.posts });
    if (pathname === "/v1/labels") return r.fulfill({ json: brain.labels });
    if (/\/queue$/.test(pathname)) return r.fulfill({ json: { time_zone: "UTC", slots: [], next: [] } });
    if (pathname === "/v1/tasks/counts") return r.fulfill({ json: { open: 0, mine: 0, overdue: 0, due_today: 0 } });
    return r.fulfill({ json: [] });
  });
  await page.goto(path);
  const show = (state: "visible" | "hidden") =>
    page.evaluate((s) => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => s });
      document.dispatchEvent(new Event("visibilitychange"));
    }, state);
  const away = async (seconds: number) => {
    await show("hidden");
    await page.clock.runFor(seconds * 1000);
    await show("visible");
  };
  return { brain, away };
}

for (const path of ["/home", "/posts"]) {
  test(`${path} shows what changed after more than a minute away, asks nothing after a short look elsewhere, and a failed read changes nothing`, async ({ page }) => {
    const { brain, away } = await open(page, path);
    const text = (s: string) => page.getByRole("main").getByText(s).first();
    await expect(text("Body of p10")).toBeVisible();
    const reads = brain.reads;
    brain.posts[0] = { ...brain.posts[0]!, body: "Changed by a colleague" };
    await away(30);
    await page.clock.runFor(1_000);
    expect(brain.reads).toBe(reads);
    await away(61);
    await expect(text("Changed by a colleague")).toBeVisible();
    expect(brain.reads).toBe(reads + 1);
    brain.fail = true;
    await away(61);
    await expect.poll(() => brain.reads).toBeGreaterThan(reads + 1);
    await page.clock.runFor(5_000);
    await expect(text("Changed by a colleague")).toBeVisible();
    await expect(page.getByText(/couldn't be loaded/)).toHaveCount(0);
  });
}

test("Home left open overnight shows the new day, and its numbers are for the new week", async ({ page }) => {
  const { away } = await open(page, "/home");
  const main = page.getByRole("main");
  await expect(main.getByText("Tuesday, November 10")).toBeVisible();
  const asked: string[] = [];
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (url.pathname === "/v1/analytics") asked.push(`${url.searchParams.get("from")} ${url.searchParams.get("to")}`);
  });
  await away(24 * 3600);
  await expect(main.getByText("Wednesday, November 11")).toBeVisible();
  await expect.poll(() => asked.sort()).toEqual(["2026-10-29 2026-11-04", "2026-11-05 2026-11-11"]);
});

test("Posts keeps the search being typed, the picked posts and the place on the page", async ({ page }) => {
  const { brain, away } = await open(page, "/posts");
  await expect(page.getByText("Body of p10")).toBeVisible();
  const reads = brain.reads;
  const search = page.getByRole("searchbox").first();
  await search.fill("Body");
  await away(61);
  await page.clock.runFor(1_000);
  await expect(search).toHaveValue("Body");
  await expect(search).toBeFocused();
  expect(brain.reads).toBe(reads);
  await search.blur();
  await page.getByRole("button", { name: "Label posts" }).click();
  const tick = page.getByRole("checkbox", { name: /Body of p11/ });
  await tick.check();
  await tick.blur();
  await away(61);
  await page.clock.runFor(1_000);
  await expect(tick).toBeChecked();
  expect(brain.reads).toBe(reads);
});

test("Posts keeps the row under the eyes in place when a post comes in above it", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 500 });
  const { brain, away } = await open(page, "/posts");
  const row = page.getByText("Body of p20");
  await row.scrollIntoViewIfNeeded();
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(0))));
  const before = (await row.boundingBox())!.y;
  brain.posts.unshift(post("p09", 11));
  await away(61);
  await expect(page.getByText("Body of p09")).toHaveCount(1);
  expect(Math.abs((await row.boundingBox())!.y - before)).toBeLessThan(3);
});
