import { createServer, type Server } from "node:http";
import { expect, test, type Page } from "./brain";

// The public wall at /wall/<team> and a public post page at /p/<code>, read on the server from brain's public routes: no
// sign-in. page.route cannot answer the server, so this stands in for brain on the server's port. The browser asks only
// when the server could not (`away-team`). The addresses are this file's own: the web server remembers an answer for a while,
// and other files open /wall/acme, which gets a wall here too.
const wall = {
  team: "Acme Co.",
  items: [
    { text: "Best shop I know", author_name: "Fan Test", author_handle: "fan.test", platform: "bluesky", published_at: "2026-11-29T09:00:00Z" },
    { text: "They answered in minutes", author_name: null, author_handle: "quick.fan", platform: "x", published_at: "2026-11-28T09:00:00Z" },
  ],
};
const post = {
  team: "Acme",
  body: "The shop is open",
  media: [],
  thread: [],
  details: "",
  newsletter: true,
  published_at: "2026-11-03T08:00:00Z",
  links: [],
};
// Too much for the server to put in every visitor's page: the browser asks for it.
const long = { team: "Acme Co.", items: Array.from({ length: 41 }, () => ({ ...wall.items[0]!, text: "word ".repeat(500) })) };
const answers: Record<string, unknown> = { "long-team": long, "wall-team": wall, acme: wall, "empty-team": { team: "Acme Co.", items: [] }, srvpage234: post };
let standIn: Server | null = null;

// The stand-in server holds port 8080: keep this file's tests in one worker, in order.
test.describe.configure({ mode: "default" });

test.beforeAll(async () => {
  standIn = createServer((req, res) => {
    const name = decodeURIComponent((req.url ?? "").split("/").pop() ?? "");
    const found = answers[name];
    res.writeHead(found ? 200 : name === "away-team" ? 500 : 404, { "content-type": "application/json" });
    res.end(JSON.stringify(found ?? { error: "not_found" }));
  });
  // The slug-redirect spec binds the same port for its own server, so wait for it to be free.
  for (let tries = 0; ; tries++) {
    const taken = await new Promise<Error | null>((done) => {
      const failed = (e: Error) => {
        standIn!.off("listening", ok);
        done(e);
      };
      const ok = () => {
        standIn!.off("error", failed);
        done(null);
      };
      standIn!.once("error", failed);
      standIn!.once("listening", ok);
      standIn!.listen(8080);
    });
    if (!taken) break;
    if (tries > 120) throw new Error(`no stand-in for brain on 8080: ${taken.message}`);
    await new Promise((done) => setTimeout(done, 250));
  }
});
test.afterAll(async () => {
  if (standIn?.listening) await new Promise((done) => standIn!.close(done));
});

async function brain(page: Page, answer: { status: number; json: unknown }, asked: string[] = []) {
  await page.route("**/v1/public/testimonials/*", (route) => {
    asked.push(route.request().url());
    return route.fulfill(answer);
  });
  return asked;
}

test("a team's wall shows the quotes it published, with each author and network", async ({ page }) => {
  const asked = await brain(page, { status: 500, json: {} });
  await page.goto("/wall/wall-team");
  await expect(page.getByRole("heading", { name: "Acme Co.", level: 1 })).toBeVisible();
  // The server has read it, so the browser does not ask again.
  expect(asked).toEqual([]);
  await expect(page.getByText("2 quotes. Each is shown with its author's name and network because they agreed to it.")).toBeVisible();
  const quotes = page.locator('ul[aria-label="What people say about Acme Co."] > li');
  await expect(quotes).toHaveCount(2);
  await expect(quotes.first()).toContainText("Best shop I know");
  await expect(quotes.first()).toContainText("Fan Test (@fan.test) on Bluesky");
  await expect(quotes.first().locator("time")).toHaveAttribute("datetime", "2026-11-29T09:00:00Z");
  // A quote whose author has no name still says who it was.
  await expect(quotes.nth(1)).toContainText("@quick.fan on X");
  // Nothing of the team's own data is drawn: no link back to the original, no note.
  await expect(page.getByRole("link", { name: /View on|the original/ })).toHaveCount(0);
  // No Review or AggregateRating structured data, in anything on the page.
  const structured = await page.locator('script[type="application/ld+json"]').allTextContents();
  expect(structured.some((s) => /"Review"|AggregateRating/.test(s))).toBe(false);
  await expect(page.getByRole("link", { name: /Made with SocialReins/ })).toHaveAttribute("href", "/");
});

test("a visitor reports a wall with a reason and an optional email", async ({ page }) => {
  await page.route("**/auth/providers", (route) => route.fulfill({ json: { google: false, turnstile_site_key: null } }));
  const sent: unknown[] = [];
  await page.route("**/v1/public/testimonials/wall-team/report", (route) => {
    sent.push(route.request().postDataJSON());
    return route.fulfill({ status: 202, json: {} });
  });
  await page.goto("/wall/wall-team");
  await expect(page.getByRole("heading", { name: "Acme Co.", level: 1 })).toBeVisible();
  await page.getByText("Report this wall").click();
  await page.getByLabel("What is wrong with it?").selectOption("spam");
  await page.getByLabel("Email for an answer (optional)").fill("me@example.com");
  await page.getByRole("button", { name: "Send the report" }).click();
  await expect(page.getByText("Thank you. We read every report.")).toBeVisible();
  expect(sent).toEqual([{ reason: "spam", email: "me@example.com" }]);
});

test("a wall with nothing on it says so, and an address that is no team's says that instead", async ({ page }) => {
  await page.goto("/wall/empty-team");
  await expect(page.getByText("Nothing is on this wall yet.")).toBeVisible();
  await expect(page.getByText("The team has not put any testimonial on its wall.")).toBeVisible();
  await expect(page.locator('ul[aria-label^="What people say about"]')).toHaveCount(0);

  await brain(page, { status: 404, json: { error: "not_found" } });
  const missing = await page.goto("/wall/not-a-team");
  // A team that is none, or a wall an admin took down, is a real 404 rather than a 200 that says so.
  expect(missing?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "No wall at this address", level: 1 })).toBeVisible();
  await expect(page.getByText("Either the address is not a team's, or the team does not have a wall.")).toBeVisible();

  // brain down for the server and the browser: honest, and Retry reads it again.
  await page.route("**/v1/public/testimonials/*", (route) => route.fulfill({ status: 500, json: { error: "internal_error" } }));
  await page.goto("/wall/away-team");
  // Nothing that tells a crawler to drop a wall that is there.
  await expect(page).toHaveTitle(/A wall on SocialReins/);
  await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);
  await expect(page.getByRole("alert").filter({ hasText: "The wall couldn't be loaded." })).toBeVisible();
  await brain(page, { status: 200, json: wall });
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByRole("heading", { name: "Acme Co.", level: 1 })).toBeVisible();
});

test("a post page and a wall arrive with their words, before any script", async ({ request }) => {
  const post = await (await request.get("/p/srvpage234")).text();
  expect(post).toMatch(/<p[^>]*>The shop is open<\/p>/);
  // English and UTC in the HTML; the visitor's own language and time zone once the page runs.
  expect(post).toContain("November 3, 2026");
  expect(await (await request.get("/wall/wall-team")).text()).toMatch(/<blockquote[^>]*>Best shop I know<\/blockquote>/);
});

test("a very long wall is read by the browser", async ({ page, request }) => {
  expect((await (await request.get("/wall/long-team")).text()).length).toBeLessThan(100_000);
  await brain(page, { status: 200, json: long });
  await page.goto("/wall/long-team");
  await expect(page.locator("blockquote")).toHaveCount(41);
});

test("what a visitor types or opens before the scripts run is kept and works", async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>((done) => (release = done));
  await page.route("**/_next/static/**/*.js", async (route) => {
    await held;
    await route.continue();
  });
  await page.route("**/auth/providers", (route) => route.fulfill({ json: { google: false, turnstile_site_key: null } }));
  const sent: unknown[] = [];
  await page.route("**/v1/public/pages/srvpage234/*", (route) => {
    sent.push(route.request().postDataJSON());
    return route.fulfill({ status: 202, json: {} });
  });
  await page.goto("/p/srvpage234", { waitUntil: "commit" });
  const email = page.getByLabel("Your email, to get the newsletter of Acme");
  await email.fill("me@example.com");
  // Enter must not send the form by itself: that would load another page with the address in it.
  await email.press("Enter");
  await page.getByText("Report this page").click();
  await page.getByLabel("What is wrong with it?").selectOption("spam");
  await page.getByLabel("More detail (optional)").fill("It is spam");
  release();
  await page.getByRole("button", { name: "Send the report" }).click();
  await expect(page.getByText("Thank you. We read every report.")).toBeVisible();
  await expect(email).toHaveValue("me@example.com");
  await page.getByRole("button", { name: "Subscribe" }).click();
  await expect(page.getByText("Check your email: we sent a link to confirm your subscription.")).toBeVisible();
  expect(sent).toEqual([{ reason: "spam", message: "It is spam" }, { email: "me@example.com" }]);
  expect(new URL(page.url()).search).toBe("");
});

test("a wall's report opened before the scripts run still gets its form", async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>((done) => (release = done));
  await page.route("**/_next/static/**/*.js", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto("/wall/wall-team", { waitUntil: "commit" });
  await page.getByText("Report this wall").click();
  release();
  await expect(page.getByLabel("What is wrong with it?")).toBeVisible();
});
