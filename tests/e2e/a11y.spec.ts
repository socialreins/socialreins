import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// axe-core on the public and sign-in surfaces, at the desktop width the site is designed at. The whole file
// takes a few seconds: one browser, one page per address, no server of its own beyond Playwright's.
//
// A page fails on a serious or critical violation. Moderate and minor rules are reported by axe but do not
// fail the run, since those are judgement calls a person makes at review time.

// The pages the marketing site and the sign-in flow are made of. Each is scanned as a signed-out visitor sees it.
const pages: [string, string][] = [
  ["landing", "/"],
  ["pricing", "/pricing"],
  ["features", "/features"],
  ["features inboxes", "/features/inboxes"],
  ["guides", "/guides"],
  ["guide article", "/guides/schedule-post-to-several-networks"],
  ["compare", "/compare"],
  ["compare buffer", "/compare/buffer"],
  ["docs", "/docs"],
  ["docs self-hosted", "/docs/self-hosted"],
  ["login", "/login"],
  ["login with an email link", "/login/email"],
  ["contact", "/contact"],
];

// The rules a page keeps on purpose, with the reason. Nothing belongs here without a written trade-off, and
// the rule is how a reader tells a kept problem from a missed one. Empty: every finding axe raised is fixed.
const allowlist: Record<string, string> = {};

// brain is not running under the e2e server, so every call these pages make is answered here. Turnstile is off
// (no site key): its own widget is Cloudflare's markup, not this app's, and nothing about it is ours to fix.
async function signedOut(page: Page) {
  await page.route("**/auth/me", (r) => r.fulfill({ status: 401, json: { error: "unauthorized" } }));
  await page.route("**/auth/providers", (r) => r.fulfill({ json: { google: true, turnstile_site_key: null } }));
  await page.route(/\/v1\//, (r) => r.fulfill({ json: {} }));
}

// A readable report: the rule, what it means, and every element axe pointed at.
async function seriousViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  return results.violations
    .filter((v) => (v.impact === "serious" || v.impact === "critical") && !Object.hasOwn(allowlist, v.id))
    .map((v) => ({
      rule: v.id,
      what: v.help,
      elements: v.nodes.map((n) => ({ target: n.target.join(" "), html: n.html, why: n.failureSummary?.replace(/\s+/g, " ") })),
    }));
}

// What proves the page has hydrated and settled: a control the browser renders after its own calls come back.
// Without it a scan would run on the server's HTML and miss the buttons hydration adds.
const settled: Record<string, (page: Page) => Promise<void>> = {
  "/login": async (page) => {
    await expect(page.getByRole("link", { name: "Continue with Google" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Login with a passkey" })).toBeVisible();
  },
};

for (const [name, path] of pages)
  test(`${name} has no serious accessibility violation`, async ({ page }) => {
    await signedOut(page);
    const response = await page.goto(path);
    expect(response?.status(), `${path} did not load`).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await settled[path]?.(page);
    // Firefox and WebKit measure line boxes differently, so the scan runs on the one project the config holds.
    expect(await seriousViolations(page), `${path} on ${test.info().project.name}`).toEqual([]);
  });

// The error state is the part of a form axe cannot see on a first load, and the part screen reader users rely
// on: the message has to be in the page, tied to its field, and the field marked invalid.
test("the contact form ties its error to the field it is about", async ({ page }) => {
  await signedOut(page);
  await page.route("**/v1/contact", (r) => r.fulfill({ status: 422, json: { error: "invalid_email" } }));
  await page.goto("/contact");
  await page.getByLabel("Name").fill("Ann Lee");
  await page.getByLabel("Email").fill("ann@example.com");
  await page.getByLabel("Message").fill("Hello from the contact form.");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("That email address doesn't look right. Check it and try again.")).toBeVisible();

  const email = page.getByLabel("Email");
  await expect(email).toHaveAttribute("aria-invalid", "true");
  const described = (await email.getAttribute("aria-describedby"))!.split(" ");
  const text = await page.evaluate((ids) => ids.map((id) => document.getElementById(id)?.textContent ?? "").join(" "), described);
  expect(text).toContain("That email address doesn't look right.");
  expect(await seriousViolations(page)).toEqual([]);
});
