import { expect, test, type Page } from "@playwright/test";
import { openGroup } from "./nav";

// Where focus goes after a client-side navigation (components/route-focus.tsx). brain is not running under the e2e
// server, so every call is answered here; the catch-all goes first because Playwright uses the newest route that matches.

const user = { id: "u1", email: "me@example.com", name: "Mira", username: null, current_team: { id: "t1", name: "Acme", code: "acme22", role: "owner" } };
const sets = [{ id: "d", name: "All sets", is_default: true, account_ids: [], account_count: 0, created_at: "2026-10-01T10:00:00Z", deleted_at: null }];

async function brain(page: Page) {
  await page.addInitScript(() => localStorage.setItem("passkey-prompt-snoozed-at", String(Date.now())));
  await page.route("http://localhost:8080/**", (r) => r.fulfill({ json: [] }));
  await page.route("**/auth/me", (r) => r.fulfill({ json: user }));
  await page.route("**/auth/passkeys", (r) => r.fulfill({ json: [] }));
  await page.route("**/v1/teams", (r) => r.fulfill({ json: [user.current_team] }));
  await page.route(/\/v1\/social-sets$/, (r) => r.fulfill({ json: sets }));
  await page.route(/\/v1\/posts(\?.*)?$/, (r) => r.fulfill({ json: [] }));
  await page.route(/\/v1\/inboxes$/, (r) => r.fulfill({ json: [] }));
  await page.route(/\/v1\/analytics(\?.*)?$/, (r) => r.fulfill({ json: { by_day: [], supported: [], totals: {} } }));
}

const announcement = (page: Page) => page.locator("#route-announcement");
const heading = (page: Page, name: string) => page.getByRole("heading", { name, level: 1 });

test("following a nav link by keyboard lands on the new page's heading, which is said once", async ({ page }) => {
  await brain(page);
  await page.goto("/t/acme22/home");
  await openGroup(page, "Publish");
  const posts = page.getByRole("navigation", { name: "App" }).getByRole("link", { name: "Posts", exact: true });
  // The shell knows the team's address once its sign-in check answers, and the link leads there from then on.
  await expect(posts).toHaveAttribute("href", "/t/acme22/posts");
  // The keyboard's own way of following the link: focus it, then Enter.
  await posts.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/t\/acme22\/posts$/);
  await expect(posts).toHaveAttribute("aria-current", "page");
  await expect(heading(page, "Posts")).toBeFocused();
  await expect(announcement(page)).toHaveText("Posts");
  // The landing target only takes the focus put here, so it is no tab stop.
  expect(await page.evaluate(() => document.activeElement?.getAttribute("tabindex"))).toBe("-1");
});

test("a header link on the public site lands on the new page's heading too", async ({ page }) => {
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Site" });
  // The menu opens from the keyboard, and Docs is the first thing in it.
  await nav.locator("summary", { hasText: "More" }).focus();
  await page.keyboard.press("Enter");
  const docs = nav.getByRole("link", { name: /^Docs/ });
  await docs.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/docs$/);
  // A public page keeps its heading in main, so that is the one that takes the focus.
  await expect(page.getByRole("heading", { name: "Docs", level: 1 })).toBeFocused();
  await expect(announcement(page)).toHaveText("Docs");
});

test("the first load leaves focus where the browser put it", async ({ page }) => {
  await brain(page);
  await page.goto("/t/acme22/posts");
  await expect(heading(page, "Posts")).toBeVisible();
  expect(await page.evaluate(() => document.activeElement?.tagName)).toBe("BODY");
  await expect(heading(page, "Posts")).not.toBeFocused();
  await expect(announcement(page)).toBeEmpty();
});

test("an address the shell fixes on the first load does not move focus", async ({ page }) => {
  await brain(page);
  // /posts is not the team's own address: the shell puts /t/acme22/posts on it once the sign-in check answers.
  await page.goto("/posts");
  await expect(page).toHaveURL(/\/t\/acme22\/posts$/);
  expect(await page.evaluate(() => document.activeElement?.tagName)).toBe("BODY");
  await expect(announcement(page)).toBeEmpty();
});

test("a hash on the page already open does not move focus", async ({ page }) => {
  await brain(page);
  await page.goto("/t/acme22/posts");
  await expect(heading(page, "Posts")).toBeVisible();
  await page.evaluate(() => {
    location.hash = "#somewhere";
  });
  await expect(page).toHaveURL(/#somewhere$/);
  expect(await page.evaluate(() => document.activeElement?.tagName)).toBe("BODY");
  await expect(announcement(page)).toBeEmpty();
});

test("a navigation a dialog sends the page on leaves the focus it gave alone", async ({ page }) => {
  await brain(page);
  await page.route("**/v1/account", (r) => (r.request().method() === "DELETE" ? r.fulfill({ json: {} }) : r.fallback()));
  await page.goto("/profile");
  await page.getByRole("button", { name: "Delete my account..." }).click();
  const dialog = page.getByRole("dialog", { name: "Delete your account?" });
  await expect(dialog).toBeVisible();
  await page.locator("#delete-email").fill(user.email);
  await dialog.getByRole("button", { name: "Delete my account" }).click();
  // The dialog goes to the landing page itself.
  await expect.poll(() => new URL(page.url()).pathname).toBe("/");
  expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe("H1");
  await expect(announcement(page)).toBeEmpty();
});
