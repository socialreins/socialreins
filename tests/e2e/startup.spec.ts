import { expect, test, type Page } from "@playwright/test";

// A signed-in page whose start loses a request (lib/startup.ts, components/app-shell.tsx).
const me = { id: "u-me", email: "me@example.com", name: "Me", username: null, current_team: { id: "t1", name: "Acme", code: "acme22", role: "owner" } };
const missing = { status: 404, json: { error: "not_found" } };

async function brain(page: Page) {
  await page.addInitScript(() => localStorage.setItem("passkey-prompt-snoozed-at", String(Date.now())));
  await page.route("http://localhost:8080/**", (route) => route.fulfill(new URL(route.request().url()).pathname === "/auth/me" ? { json: me } : missing));
}
const heading = (page: Page) => page.getByRole("heading", { name: "Sign-in and security", level: 1 });
const note = (page: Page) => page.getByRole("alert").filter({ hasText: "This page didn't finish loading." });

test("one lost sign-in check is asked again by itself", async ({ page }) => {
  await brain(page);
  let asked = 0;
  await page.route("**/auth/me", (route) => (++asked === 1 ? route.abort("connectionreset") : route.fulfill({ json: me })));
  await page.goto("/security");
  await expect(heading(page)).toBeVisible();
  expect(asked).toBe(2);
});

test("a server that stays away gets a message, and Try again asks at once", async ({ page }) => {
  await brain(page);
  let down = true;
  await page.route("**/auth/me", (route) => (down ? route.fulfill({ status: 503 }) : route.fulfill({ json: me })));
  await page.goto("/security");
  await expect(page.getByRole("alert").filter({ hasText: "SocialReins can't be reached." })).toBeVisible();
  down = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(heading(page)).toBeVisible();
  await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(0);
});

test("a script file that fails to load leaves a message with a reload, under the site's CSP", async ({ page }) => {
  await brain(page);
  const refused: string[] = [];
  page.on("console", (m) => /content security policy/i.test(m.text()) && refused.push(m.text()));
  let lost = "";
  await page.route("**/_next/static/chunks/*.js*", (route) => {
    lost ||= route.request().url();
    return route.request().url() === lost ? route.abort("connectionreset") : route.continue();
  });
  let loads = 0;
  page.on("domcontentloaded", () => loads++);
  await page.goto("/security");
  await expect(note(page)).toBeVisible();
  expect(loads).toBe(1);
  lost = "done";
  await page.getByRole("button", { name: "Reload the page" }).click();
  await expect(heading(page)).toBeVisible();
  await expect(note(page)).toHaveCount(0);
  expect(refused).toEqual([]);
});

test("a page that lost a script file reloads once when the connection is back", async ({ page }) => {
  await brain(page);
  let down = true;
  await page.route("**/config.js", (route) => (down ? route.abort("internetdisconnected") : route.continue()));
  // Without config.js the page asks brain at its default address, which is the stand-in's here: it must be away too, or the page starts.
  await page.route("**/auth/me", (route) => (down ? route.abort("internetdisconnected") : route.fulfill({ json: me })));
  let loads = 0;
  page.on("domcontentloaded", () => loads++);
  await page.goto("/security");
  await expect(note(page).or(page.getByRole("button", { name: "Try again" })).first()).toBeVisible();
  down = false;
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(heading(page)).toBeVisible();
  await expect(note(page)).toHaveCount(0);
  // Not the shell's own next try, which would leave the page without config.js.
  expect(loads).toBe(2);
});

// The shell sends these on by client navigation, so the document that began as an app page lives on under another page.
const signedOut = { status: 401, json: { error: "unauthorized" } };
const newTerms = { json: { ...me, terms: { accepted: false, version: null, current: "2026-11-29" } } };
for (const [who, answer, to] of [
  ["signed-out visitor", signedOut, "/login"],
  ["person who has not agreed to the Terms", newTerms, "/welcome/terms?next=%2Fsecurity"],
] as const)
  test(`a ${who} sent on from an app page is never reloaded when a script file is lost there`, async ({ page }) => {
    await brain(page);
    await page.route("**/auth/me", (route) => route.fulfill(answer));
    let loads = 0;
    page.on("domcontentloaded", () => loads++);
    await page.goto("/security");
    await expect(page).toHaveURL(to);
    const email = page.locator("input[type=email]");
    if (to === "/login") {
      await page.locator('a[href^="/login/email"]').click();
      await expect(page).toHaveURL(/\/login\/email/);
      await email.fill("someone@example.com");
    }
    await page.route("**/_next/static/chunks/lost.js", (route) => route.abort("connectionreset"));
    await page.evaluate(
      () =>
        new Promise((lost) => {
          const script = document.createElement("script");
          script.src = "/_next/static/chunks/lost.js";
          script.onerror = lost;
          document.head.append(script);
        }),
    );
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    // Long enough for a reload to have begun and landed.
    await page.waitForTimeout(1500);
    expect(loads).toBe(1);
    if (to === "/login") await expect(email).toHaveValue("someone@example.com");
  });

test("a signed-in page asks who is there before its scripts have loaded, once @cross-browser", async ({ page }) => {
  await brain(page);
  const refused: string[] = [];
  page.on("console", (m) => /content security policy/i.test(m.text()) && refused.push(m.text()));
  const asked: (string | undefined)[] = [];
  let scripts: () => void = () => {};
  const held = new Promise<void>((go) => (scripts = go));
  await page.route("**/_next/static/chunks/*.js*", async (route) => (await held, route.continue()));
  await page.route("**/auth/me", (route) => (asked.push(route.request().headers()["x-team"]), route.fulfill({ json: me })));
  await page.goto("/t/ACME22/posts", { waitUntil: "commit" });
  await expect.poll(() => asked).toEqual(["acme22"]);
  scripts();
  await expect(page.locator("aside").getByRole("link", { name: "Calendar" })).toHaveAttribute("href", "/t/acme22/calendar");
  await expect(page.getByRole("button", { name: /Acme/ }).first()).toBeVisible();
  expect(asked).toEqual(["acme22"]);
  // Another page of the app keeps the session it has.
  await page.locator("aside").getByRole("link", { name: "Calendar" }).click();
  await expect(page).toHaveURL("/t/acme22/calendar");
  expect(asked).toHaveLength(1);
  expect(refused).toEqual([]);
});

test("a public page and the page of an unknown address ask nothing", async ({ page }) => {
  for (const path of ["/docs", "/no-such-page"]) {
    await page.goto(path);
    expect([path, await page.evaluate(() => "__earlyMe" in window)]).toEqual([path, false]);
  }
});
