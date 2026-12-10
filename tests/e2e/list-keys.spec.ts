import { expect, test, type Page } from "@playwright/test";

test.use({ timezoneId: "Europe/Berlin" });

const team = { id: "t1", name: "Acme", code: "acme22", role: "owner" };
const me = { id: "u-me", email: "me@example.com", name: "Me", username: null, current_team: team };
const sets = [{ id: "d", name: "All sets", is_default: true, account_ids: [], account_count: 0, created_at: "2026-10-01T10:00:00Z", deleted_at: null }];
const post = (id: string, time: string) => ({
  id, social_set_id: "d", platform: "bluesky", body: `Body of ${id}`, media: [], thread: [], status: "scheduled",
  scheduled_at: `2026-11-12T${time}:00Z`, published_at: null, error: null, created_by: "u-me",
  created_at: "2026-11-01T10:00:00Z", updated_at: "2026-11-01T10:00:00Z", targets: [], lists: [], group_id: null,
});

async function brain(page: Page, posts: unknown[]) {
  await page.clock.setFixedTime(new Date("2026-11-10T12:00:00Z"));
  await page.addInitScript(() => {
    localStorage.setItem("passkey-prompt-snoozed-at", String(Date.now()));
    localStorage.setItem("current-set:t1", "d");
  });
  await page.route("**/auth/me", (r) => r.fulfill({ json: me }));
  await page.route("**/auth/passkeys", (r) => r.fulfill({ json: [{ id: "k1", name: "Laptop", created_at: "2026-10-01T10:00:00Z" }] }));
  await page.route(/\/v1\//, (r) => {
    const url = new URL(r.request().url());
    const path = url.pathname;
    if (r.request().method() !== "GET") return r.fulfill({ status: 204 });
    // The drafts come from the same address with status=draft: none here.
    const list = url.searchParams.get("status") === "draft" ? [] : posts;
    return r.fulfill({ json: /\/social-sets$/.test(path) ? sets : /\/v1\/teams$/.test(path) ? [team] : /\/v1\/posts$/.test(path) ? list : [] });
  });
}

// A key does nothing before the app has mounted and started to listen, so it is pressed again until it has an effect.
const until = (page: Page, key: string, done: () => Promise<void>) =>
  expect(async () => {
    await page.keyboard.press(key);
    await done();
  }).toPass();

const rows = (page: Page) => page.locator("#main [data-nav]:visible");

test("on the Posts list J and K walk the rows, Enter opens one, / finds the search and the arrows change the month", async ({ page }) => {
  await brain(page, [post("p1", "09:00"), post("p2", "10:00"), post("p3", "11:00")]);
  await page.goto("/t/acme22/posts");
  await expect(page.getByRole("heading", { name: /November 2026/ })).toBeVisible();
  await expect(rows(page)).toHaveCount(3);
  await until(page, "j", async () => expect(rows(page).nth(0)).toBeFocused({ timeout: 800 }));
  await page.keyboard.press("j");
  await expect(rows(page).nth(1)).toBeFocused();
  await page.keyboard.press("k");
  await expect(rows(page).nth(0)).toBeFocused();
  await page.keyboard.press("k");
  await expect(rows(page).nth(0)).toBeFocused();
  await page.keyboard.press("j");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/posts\/[^/]+$/);

  await page.goBack();
  await expect(rows(page)).toHaveCount(3);
  await page.keyboard.press("/");
  await expect(page.getByRole("searchbox")).toBeFocused();
  // In the box the keys are letters.
  await page.keyboard.type("jk");
  await expect(page.getByRole("searchbox")).toHaveValue("jk");
  await page.keyboard.press("Escape");
  await page.locator("#main").click({ position: { x: 4, y: 4 } });

  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("heading", { name: /December 2026/ })).toBeVisible();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("heading", { name: /October 2026/ })).toBeVisible();
  await page.keyboard.press("t");
  await expect(page.getByRole("heading", { name: /November 2026/ })).toBeVisible();
});

test("the help lists the list keys and the month keys on the Posts list", async ({ page }) => {
  await brain(page, [post("p1", "09:00")]);
  await page.goto("/t/acme22/posts");
  await expect(rows(page).first()).toBeVisible();
  await page.getByRole("banner").getByRole("button", { name: "Keyboard shortcuts" }).click();
  const help = page.getByRole("dialog", { name: "Keyboard shortcuts" });
  await expect(help.getByRole("heading", { name: "In the list" })).toBeVisible();
  await expect(help.getByText("J or K")).toBeVisible();
  await expect(help.getByText("Previous or next month")).toBeVisible();
});

test("the calendar changes the month with the arrow keys, once per press", async ({ page }) => {
  await brain(page, [post("p1", "09:00")]);
  await page.goto("/t/acme22/calendar");
  await expect(page.getByRole("table", { name: "Posts in November 2026" })).toBeVisible();
  await until(page, "ArrowRight", async () => expect(page.getByRole("table", { name: "Posts in December 2026" })).toBeVisible({ timeout: 800 }));
  await expect(page.getByRole("table", { name: "Posts in December 2026" })).toBeVisible();
});
