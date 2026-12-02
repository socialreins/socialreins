import { expect, test, type Page } from "@playwright/test";

const me = { id: "u-me", email: "me@example.com", name: "Me", username: null, current_team: { id: "t1", name: "Acme", code: "acme22", role: "owner" } };

// Two unanswered comments, and two open tasks due (one today, one overdue).
const comments = { all: 3, unanswered: 2, assigned_to_me: 0, hidden: 0, by_network: {} };
const tasks = { open: 4, done: 1, overdue: 1, due_today: 1, mine_open: 0 };
const none = { comments: { all: 0, unanswered: 0, assigned_to_me: 0, hidden: 0, by_network: {} }, tasks: { open: 0, done: 0, overdue: 0, due_today: 0, mine_open: 0 } };

// A signed-in shell with the Posts page's own calls, and the two counts the header reads. `calls` counts
// those two, so a test can wait for the answer before saying what the header should show.
async function signedIn(page: Page, opts: { comments?: object; tasks?: object; commentsFail?: boolean } = {}) {
  const calls = { comments: 0, tasks: 0 };
  await page.route("**/auth/me", (route) => route.fulfill({ json: me }));
  await page.route("**/auth/passkeys", (route) => route.fulfill({ json: [] }));
  await page.route("**/v1/teams", (route) => route.fulfill({ json: [me.current_team] }));
  await page.route(/\/v1\/posts(\?.*)?$/, (route) => route.fulfill({ json: [] }));
  await page.route(/\/v1\/social-sets(\?.*)?$/, (route) => route.fulfill({ json: [] }));
  await page.route(/\/v1\/lists(\?.*)?$/, (route) => route.fulfill({ json: [] }));
  await page.route("**/v1/connections", (route) => route.fulfill({ json: [] }));
  await page.route(/\/v1\/team\/billing$/, (route) => route.fulfill({ json: { enabled: false, plan: null, limits: {}, usage: { accounts: 0, members: 1 } } }));
  await page.route(/\/v1\/comments\/counts/, (route) => {
    calls.comments++;
    return opts.commentsFail ? route.fulfill({ status: 500, json: { error: "error" } }) : route.fulfill({ json: opts.comments ?? comments });
  });
  await page.route(/\/v1\/tasks\/counts/, (route) => {
    calls.tasks++;
    return route.fulfill({ json: opts.tasks ?? tasks });
  });
  return calls;
}

const banner = (page: Page) => page.getByRole("banner");
const badge = (page: Page) => banner(page).locator("[data-attention]");
const menu = (page: Page) => page.getByRole("menu", { name: "Waiting for you" });

test.beforeEach(async ({ page }) => {
  // The passkey offer is a dialog of its own; these tests are about the header.
  await page.addInitScript(() => localStorage.setItem("passkey-prompt-snoozed-at", String(Date.now())));
});

test("the header counts unanswered comments and tasks due, and each line opens its own list", async ({ page }) => {
  await signedIn(page);
  await page.goto("/posts");
  const count = banner(page).getByRole("button", { name: "Needs attention, 4: 2 comments waiting, 2 tasks due" });
  await expect(count).toBeVisible();
  await expect(count).toContainText("4");

  await count.click();
  await expect(menu(page)).toBeVisible();
  // Overdue counts with due today, and each line names the filter that opens that list.
  await expect(menu(page).getByRole("menuitem", { name: "2 comments waiting" })).toHaveAttribute("href", "/t/acme22/comments?answer=unanswered");
  await expect(menu(page).getByRole("menuitem", { name: "2 tasks due" })).toHaveAttribute("href", "/t/acme22/tasks?due=today");

  await menu(page).getByRole("menuitem", { name: "2 comments waiting" }).click();
  await expect(page).toHaveURL(/\/t\/acme22\/comments\?answer=unanswered$/);
});

test("the menu is a real menu: the arrow keys move, Escape closes it and gives the focus back", async ({ page }) => {
  await signedIn(page);
  await page.goto("/posts");
  await expect(badge(page)).toBeVisible();

  await badge(page).focus();
  await page.keyboard.press("Enter");
  await expect(menu(page)).toBeVisible();
  await expect(menu(page).getByRole("menuitem", { name: "2 comments waiting" })).toBeFocused();

  await page.keyboard.press("ArrowDown");
  await expect(menu(page).getByRole("menuitem", { name: "2 tasks due" })).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(menu(page).getByRole("menuitem", { name: "2 comments waiting" })).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(menu(page)).toBeHidden();
  await expect(badge(page)).toBeFocused();
});

test("nothing waiting hides the badge entirely", async ({ page }) => {
  const calls = await signedIn(page, none);
  await page.goto("/posts");
  await expect.poll(() => calls.comments + calls.tasks).toBe(2);
  await expect(badge(page)).toHaveCount(0);
});

test("a failed call shows no badge rather than a wrong number", async ({ page }) => {
  const calls = await signedIn(page, { commentsFail: true });
  await page.goto("/posts");
  await expect.poll(() => calls.comments + calls.tasks).toBe(2);
  await expect(badge(page)).toHaveCount(0);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  async function accountMenu(page: Page) {
    await page.getByRole("button", { name: "Menu" }).click();
    await page.locator("aside button[data-account]:visible").click();
  }

  test("the badge is hidden and the account menu holds the same two lines", async ({ page }) => {
    const calls = await signedIn(page);
    await page.goto("/posts");
    await expect.poll(() => calls.comments + calls.tasks).toBe(2);
    await expect(badge(page)).toBeHidden();

    await accountMenu(page);
    await expect(page.getByRole("link", { name: "2 comments waiting" })).toHaveAttribute("href", "/t/acme22/comments?answer=unanswered");
    await expect(page.getByRole("link", { name: "2 tasks due" })).toHaveAttribute("href", "/t/acme22/tasks?due=today");
  });

  test("with nothing waiting the account menu says so quietly", async ({ page }) => {
    const calls = await signedIn(page, none);
    await page.goto("/posts");
    await expect.poll(() => calls.comments + calls.tasks).toBe(2);
    await accountMenu(page);
    await expect(page.getByText("Nothing needs your attention.")).toBeVisible();
  });
});
