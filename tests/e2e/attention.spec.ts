import { expect, test, type Page } from "@playwright/test";

const me = { id: "u-me", email: "me@example.com", name: "Me", username: null, current_team: { id: "t1", name: "Acme", code: "acme22", role: "owner" } };

// Two unanswered comments, and two open tasks due (one today, one overdue).
const comments = { all: 3, unanswered: 2, assigned_to_me: 0, hidden: 0, by_network: {} };
const tasks = { open: 4, done: 1, overdue: 1, due_today: 1, mine_open: 0 };
const none = { comments: { all: 0, unanswered: 0, assigned_to_me: 0, hidden: 0, by_network: {} }, tasks: { open: 0, done: 0, overdue: 0, due_today: 0, mine_open: 0 } };

// A signed-in shell with the Posts page's own calls, and the two counts the header reads. `calls` counts
// those two, so a test can wait for the answer before saying what the header should show.
async function signedIn(page: Page, opts: { comments?: object; tasks?: object; commentsFail?: boolean; dms?: number } = {}) {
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
  await page.route(/\/v1\/inboxes(\?.*)?$/, (route) => route.fulfill({ json: [{ id: "all", number: 1, name: "All inboxes", is_all: true, account_ids: [], filters: {}, open_count: opts.dms ?? 0, open_dm_count: opts.dms ?? 0 }] }));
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
  const count = banner(page).getByRole("button", { name: "Needs attention, 4: 2 comments waiting, 0 messages waiting, 2 tasks due" });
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

test("open messages count in the header, and their line opens the Inbox", async ({ page }) => {
  await signedIn(page, { dms: 3 });
  await page.goto("/posts");
  const count = banner(page).getByRole("button", { name: "Needs attention, 7: 2 comments waiting, 3 messages waiting, 2 tasks due" });
  await expect(count).toBeVisible();
  await count.click();
  await expect(menu(page).getByRole("menuitem", { name: "3 messages waiting" })).toHaveAttribute("href", "/t/acme22/inbox");
});

const sidebar = (page: Page) => page.getByRole("navigation", { name: "App" });
// The Engage group starts closed away from its pages; these tests open it the way a person would, and it is remembered.
const openEngage = (page: Page) => page.addInitScript(() => localStorage.setItem("sidebar-group:Engage", "open"));

test("the sidebar lists Inbox, Automations, Comments, and the waiting comments count shows on Comments", async ({ page }) => {
  await openEngage(page);
  await signedIn(page);
  await page.goto("/posts");
  const engage = sidebar(page).getByRole("list").filter({ has: page.getByRole("link", { name: "Comments" }) });
  await expect(engage.getByRole("link")).toHaveText(["Inbox", "Automations", "Comments2"]);
  const link = sidebar(page).getByRole("link", { name: "Comments", exact: true });
  await expect(link).toContainText("2");
  // The name stays "Comments"; what is waiting is its description.
  await expect(link).toHaveAccessibleDescription("2 comments waiting");
  await expect(sidebar(page).getByRole("link", { name: "Inbox", exact: true })).not.toContainText(/\d/);
});

test("open messages show their count beside Inbox, as waiting comments do beside Comments", async ({ page }) => {
  await openEngage(page);
  await signedIn(page, { dms: 3 });
  await page.goto("/posts");
  const inbox = sidebar(page).getByRole("link", { name: "Inbox", exact: true });
  await expect(inbox).toContainText("3");
  await expect(inbox).toHaveAccessibleDescription("3 messages waiting");
  await expect(sidebar(page).getByRole("link", { name: "Comments", exact: true })).toContainText("2");
});

test("no count shows beside Comments when none wait, when the read fails, or when the team switched counts off", async ({ page }) => {
  await openEngage(page);
  await signedIn(page, { comments: none.comments });
  await page.goto("/posts");
  await expect(badge(page)).toHaveCount(0);
  await expect(sidebar(page).getByRole("link", { name: "Comments", exact: true })).not.toContainText(/\d/);

  const off = await page.context().newPage();
  await openEngage(off);
  const calls = await signedIn(off);
  await off.route("**/auth/me", (route) => route.fulfill({ json: { ...me, current_team: { ...me.current_team, nav_counts: false } } }));
  await off.goto("/posts");
  await expect.poll(() => calls.comments).toBeGreaterThan(0);
  await expect(badge(off)).toBeVisible();
  await expect(sidebar(off).getByRole("link", { name: "Comments", exact: true })).not.toContainText(/\d/);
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
