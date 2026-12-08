import { expect, test, type Page } from "@playwright/test";
import { openGroup } from "./nav";

type Role = "owner" | "admin" | "member";
const me = (role: Role) => ({ id: "u-me", email: "me@example.com", name: "Me", username: null, current_team: { id: "t1", name: "Acme", code: "acme22", role } });
const limits = { accounts: 5, members: null, automation: true, contacts: null };
const noPlan = { enabled: true, plan: null, limits: { accounts: 0, members: 0, automation: false, contacts: 0 }, usage: { accounts: 0, members: 1 } };
const plan = { id: "scheduler", name: "Scheduler", status: "active", trial_ends_at: null, current_period_end: "2026-12-20T00:00:00Z", cancel_at_period_end: false };
const stripe = "https://checkout.stripe.com/c/pay_123";

// A brain with the session, the Posts page's own calls and the team's billing answer. `reads` counts the plan reads,
// since the header must ask once a session, not once a page.
async function signedIn(page: Page, role: Role, billing: object) {
  const reads = { plan: 0 };
  await page.route("**/auth/me", (route) => route.fulfill({ json: me(role) }));
  await page.route("**/auth/passkeys", (route) => route.fulfill({ json: [] }));
  await page.route("**/v1/teams", (route) => route.fulfill({ json: [me(role).current_team] }));
  await page.route(/\/v1\/posts(\?.*)?$/, (route) => route.fulfill({ json: [] }));
  await page.route(/\/v1\/social-sets(\?.*)?$/, (route) => route.fulfill({ json: [] }));
  await page.route(/\/v1\/lists(\?.*)?$/, (route) => route.fulfill({ json: [] }));
  await page.route("**/v1/connections", (route) => route.fulfill({ json: [] }));
  await page.route(/\/v1\/team\/billing$/, (route) => {
    reads.plan++;
    return route.fulfill({ json: billing });
  });
  return reads;
}

test.beforeEach(async ({ page }) => {
  // The passkey offer is a dialog of its own; this page is about the plan line.
  await page.addInitScript(() => localStorage.setItem("passkey-prompt-snoozed-at", String(Date.now())));
});

const header = (page: Page) => page.getByRole("banner");
// The tiny Upgrade beside the team's name, never the menu's link of the same name.
const upgrade = (page: Page) => header(page).getByRole("button", { name: "Upgrade", exact: true });
// The quiet line beside the team's name (the team menu says the plan too, so it is named by its own mark).
const planLine = (page: Page) => header(page).locator("[data-plan]");

test("Upgrade lists Agency too once brain says it can be bought", async ({ page }) => {
  await signedIn(page, "owner", { ...noPlan, offers: ["scheduler", "automation", "agency"] });
  await page.goto("/posts");
  await upgrade(page).click();
  const dialog = page.getByRole("dialog", { name: "Upgrade" });
  await expect(dialog).toContainText("Agency");
  await expect(dialog).toContainText("$990 a year");
  await expect(dialog.getByRole("button", { name: /Cancel|Upgrade to/ })).toHaveCount(4);
});

test("an owner sees the plan beside the team's name, and Upgrade lists the paid plans with the price of each interval", async ({ page }) => {
  await signedIn(page, "owner", noPlan);
  await page.goto("/posts");
  // The bar keeps its h-12 whether the plan line is there or not.
  await expect(planLine(page)).toContainText("No plan");
  expect((await header(page).boundingBox())!.height).toBe(48);
  // Two lines in the team button: the name, and the plan under it, both inside the bar and beside the team's mark.
  const bar = (await header(page).boundingBox())!;
  const plan = (await planLine(page).boundingBox())!;
  const name = (await header(page).getByRole("button", { name: /^Team:/ }).locator("[title=\"Acme\"]").boundingBox())!;
  expect(plan.y).toBeGreaterThanOrEqual(bar.y);
  expect(plan.y + plan.height).toBeLessThanOrEqual(bar.y + bar.height);
  expect(plan.y).toBeGreaterThanOrEqual(name.y + name.height - 2);
  expect(Math.abs(plan.x - name.x)).toBeLessThan(2);

  await upgrade(page).click();
  const dialog = page.getByRole("dialog", { name: "Upgrade" });
  await expect(dialog).toBeVisible();
  // Yearly, two months free, is the default: the same numbers as the pricing page.
  await expect(dialog.getByRole("radio", { name: "Yearly, 2 months free" })).toBeChecked();
  await expect(dialog).toContainText("Scheduler");
  await expect(dialog).toContainText("$190 a year");
  await expect(dialog).toContainText("$490 a year");
  await dialog.getByRole("radio", { name: "Monthly" }).check();
  await expect(dialog).toContainText("$19 a month");
  await expect(dialog).toContainText("$49 a month");
  // Everything else (cards, usage, downgrades) stays on the Billing page, which the dialog links to.
  await expect(dialog.getByRole("link", { name: "See billing and usage" })).toHaveAttribute("href", "/t/acme22/billing");
  await expect(dialog.getByRole("button", { name: /Cancel|Upgrade to/ })).toHaveCount(3);
  await expect(dialog).not.toContainText(/card number|Manage billing|Downgrade/i);
});

test("the dialog keeps the focus inside, and Escape closes it and gives the focus back to Upgrade", async ({ page }) => {
  await signedIn(page, "owner", noPlan);
  await page.goto("/posts");
  await upgrade(page).click();
  const dialog = page.getByRole("dialog", { name: "Upgrade" });
  await expect(dialog).toBeVisible();
  expect(await page.evaluate(() => !!document.activeElement?.closest("dialog")), "the focus lands in the dialog").toBe(true);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(upgrade(page)).toBeFocused();
});

test("Upgrade starts checkout for the plan and interval picked", async ({ page }) => {
  await signedIn(page, "owner", noPlan);
  const sent: unknown[] = [];
  await page.route(/\/v1\/team\/billing\/checkout$/, (route) => {
    sent.push(route.request().postDataJSON());
    return route.fulfill({ json: { url: stripe } });
  });
  await page.route(stripe, (route) => route.fulfill({ contentType: "text/html", body: "<title>Stripe</title>" }));
  await page.goto("/posts");
  await upgrade(page).click();
  const dialog = page.getByRole("dialog", { name: "Upgrade" });
  await dialog.getByRole("radio", { name: "Monthly" }).check();
  await dialog.getByRole("button", { name: "Upgrade to Scheduler and Automation" }).click();
  await expect(page).toHaveURL(stripe);
  expect(sent).toEqual([{ plan: "automation", interval: "month" }]);
});

test("a member sees the plan and no Upgrade", async ({ page }) => {
  await signedIn(page, "member", noPlan);
  await page.goto("/posts");
  await expect(planLine(page)).toContainText("No plan");
  await expect(upgrade(page)).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("a team already on a live paid plan sees its name and no Upgrade", async ({ page }) => {
  await signedIn(page, "owner", { enabled: true, plan, limits, usage: { accounts: 1, members: 1 } });
  await page.goto("/posts");
  await expect(planLine(page)).toContainText("Scheduler");
  await expect(upgrade(page)).toHaveCount(0);
});

test("with billing off the header says no plan and offers nothing to buy", async ({ page }) => {
  await signedIn(page, "owner", { enabled: false, plan: null, limits: {}, usage: { accounts: 0, members: 1 } });
  await page.goto("/posts");
  await expect(planLine(page)).toHaveCount(0);
  await expect(upgrade(page)).toHaveCount(0);
  // The team menu's own Upgrade goes too: there is no plan to buy.
  await header(page).locator("button[popovertarget=team-menu]").click();
  await expect(page.locator("#team-menu").getByRole("link", { name: "Upgrade" })).toHaveCount(0);
});

test("the plan is read once a session, not once a page", async ({ page }) => {
  const reads = await signedIn(page, "owner", noPlan);
  await page.goto("/posts");
  await expect(planLine(page)).toContainText("No plan");
  expect(reads.plan).toBe(1);
  // A client-side move to another page keeps the same answer.
  await openGroup(page, "Workspace");
  await page.getByRole("navigation", { name: "App" }).getByRole("link", { name: "Sets", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Sets", level: 1 })).toBeVisible();
  expect(reads.plan).toBe(1);
});

test("a phone has no room for the line: the account menu says the plan instead", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signedIn(page, "owner", noPlan);
  await page.goto("/posts");
  await expect(planLine(page)).toBeHidden();
  await page.getByRole("button", { name: "Menu" }).click();
  await page.locator("aside button[data-account]:visible").click();
  await expect(page.locator(".account-menu")).toContainText("Plan: No plan");
});
