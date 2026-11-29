import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// axe-core on the public and sign-in surfaces, at the desktop width the site is designed at, and on the
// signed-in app at 390 with the system theme on dark. The whole file takes a few seconds: one browser, one page
// per address, no server of its own beyond Playwright's.
//
// A page fails on a serious or critical violation. Moderate and minor rules are reported by axe but do not
// fail the run, since those are judgement calls a person makes at review time.

// The pages the marketing site and the sign-in flow are made of. Each is scanned as a signed-out visitor sees it.
// They stay light in a dark browser: app/globals.css scopes the dark theme to the app shell (.app-root and
// .admin-root), so these pages draw the same markup in either theme and a second scan would read itself.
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
  ["docs comments", "/docs/self-hosted/comments"],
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
async function seriousViolations(page: Page, kept: Record<string, string> = allowlist) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  return results.violations
    .filter((v) => (v.impact === "serious" || v.impact === "critical") && !Object.hasOwn(kept, v.id))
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

// ---------------------------------------------------------------------------------------------------------
// Dark theme.

// Dark is the signed-in app's own theme: the root layout's inline script sets data-theme from the system
// preference (or the person's choice), and app/globals.css darkens only the app shell. The marketing and
// sign-in pages above keep their light look on purpose, so the sweep above already covers them. These runs put
// the app at 390, where the shell draws its phone layout, with prefers-color-scheme: dark and a mocked brain.

const team = { id: "t1", name: "Acme", code: "acme22", role: "owner" };
const me = { id: "u-me", email: "me@example.com", name: "Me", username: null, current_team: team, is_admin: false };
const sets = [
  { id: "d", name: "All sets", is_default: true, account_ids: ["c1", "c2"], account_count: 2, created_at: "2026-10-01T10:00:00Z", deleted_at: null },
];
const account = (id: string, provider: string, name: string) => ({
  id,
  provider,
  external_id: `ext-${id}`,
  handle: `${name.toLowerCase()}.test`,
  display_name: name,
  avatar_url: null,
  token_expires_at: null,
  set_ids: ["d"],
  dm_access: true,
  created_at: "2026-10-20T10:00:00Z",
});
const alice = account("c1", "bluesky", "Alice");
const bill = account("c2", "linkedin", "Bill");
const post = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  social_set_id: "d",
  platform: "bluesky",
  body: `Body of ${id}`,
  media: [],
  thread: [],
  status: "draft",
  scheduled_at: null as string | null,
  published_at: null as string | null,
  error: null as string | null,
  created_by: "u-me",
  created_at: "2026-11-01T10:00:00Z",
  updated_at: "2026-11-01T10:00:00Z",
  targets: [],
  lists: [],
  group_id: null,
  ...extra,
});
// One post per tone the lists draw: scheduled, queued, published, failed, draft and a half-published one.
const posts = [
  post("p-sched", { status: "scheduled", scheduled_at: "2026-11-12T09:30:00Z", approval: "pending", body: "Launch day for the new collection" }),
  post("p-queued", { status: "queued", body: "In the queue" }),
  post("p-pub", { status: "published", published_at: "2026-11-08T08:00:00Z", body: "Hello Bluesky" }),
  post("p-fail", { status: "failed", scheduled_at: "2026-11-09T09:00:00Z", error: "Bluesky refused the image", body: "Broken" }),
  post("p-draft", { status: "draft", body: "An unfinished thought" }),
  post("p-part", { status: "partial", body: "Half out" }),
];
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const item = (id: string, kind: string, text: string, minutes: number, extra: Record<string, unknown> = {}) => ({
  id,
  number: Number(id.replace(/\D/g, "")) || 1,
  social_account_id: "c1",
  platform: "bluesky",
  kind,
  remote_id: `r-${id}`,
  remote_url: kind === "dm" ? null : `https://example.test/${id}`,
  parent_remote_id: null,
  root_remote_id: null,
  convo_id: kind === "dm" ? "convo1" : null,
  post_id: null,
  author: { id: `a-${id}`, handle: `fan-${id}`, name: `Fan ${id}`, avatar_url: null },
  text,
  received_at: ago(minutes),
  state: "open",
  replied_at: null,
  replies: [],
  assigned_to: null,
  contact_tags: [],
  ai_draft: null,
  ...extra,
});
const rows = [item("c1", "comment", "Love this post, where can I get one?", 5), item("m1", "mention", "Thanks @alice for the tip", 25), item("d1", "dm", "Hi, can we talk about the order I placed last week?", 30)];
const conversation = Array.from({ length: 6 }, (_, n) => item(`d${n + 1}`, "dm", `Message ${n + 1} about the order.`, 120 - n * 5, { number: n + 1 }));
const inboxes = [
  { id: "all", name: "All", is_all: true, account_ids: [], filters: { kinds: [], keywords: [], unanswered: false }, created_at: "", updated_at: "" },
  { id: "i2", name: "Questions", is_all: false, account_ids: ["c1"], filters: { kinds: [], keywords: ["price"], unanswered: false }, created_at: "", updated_at: "" },
];
const testimonial = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  inbox_item_id: "c1",
  contact_id: null,
  text: "Best shop I know, and the packaging is lovely.",
  author_name: "Fan One",
  author_handle: "fan.test",
  platform: "bluesky",
  source_url: "https://example.test/c1",
  permission: "granted",
  published: false,
  published_at: null,
  note: null,
  created_by: "u-me",
  created_at: "2026-11-28T10:00:00Z",
  updated_at: "2026-11-28T10:00:00Z",
  ...extra,
});
const zero = { posts: 0, likes: 0, comments: 0, shares: 0, views: 0 };

// Enough of brain that each page draws its real layout, chips and buttons rather than an empty state.
async function appBrain(page: Page) {
  await page.addInitScript(() => localStorage.setItem("passkey-prompt-snoozed-at", String(Date.now())));
  await page.route("**/auth/me", (r) => r.fulfill({ json: me }));
  await page.route("**/auth/passkeys", (r) => r.fulfill({ json: [] }));
  await page.route(/\/v1\//, (r) => {
    const req = r.request();
    const url = new URL(req.url());
    const p = url.pathname;
    if (req.method() !== "GET") return r.fulfill({ status: 204 });

    if (/\/v1\/social-sets$/.test(p)) return r.fulfill({ json: sets });
    if (/\/v1\/social-sets\/[^/]+\/queue$/.test(p)) return r.fulfill({ json: { time_zone: "Europe/Berlin", slots: [], next: [] } });
    if (/\/v1\/connections$/.test(p)) return r.fulfill({ json: [alice, bill] });
    if (/\/v1\/teams$/.test(p)) return r.fulfill({ json: [team] });
    if (/\/v1\/current-team$/.test(p)) return r.fulfill({ json: team });
    if (/\/v1\/team$/.test(p)) return r.fulfill({ json: team });
    if (/\/v1\/posts(\?.*)?$/.test(p)) return r.fulfill({ json: posts });
    if (/\/v1\/analytics$/.test(p)) return r.fulfill({ json: { supported: ["bluesky"], totals: { ...zero, posts: 6, likes: 12 }, by_platform: [], by_day: [{ date: "2026-11-08", engagement: 12 }], top_posts: [] } });
    if (/\/v1\/lists$/.test(p)) return r.fulfill({ json: [] });
    if (/\/v1\/media-library$/.test(p)) return r.fulfill({ json: { items: [], next_cursor: null } });
    if (/\/v1\/snippets$/.test(p)) return r.fulfill({ json: [] });
    if (/\/v1\/inboxes$/.test(p)) return r.fulfill({ json: inboxes });
    if (/\/v1\/inboxes\/[^/]+\/count$/.test(p)) return r.fulfill({ json: { count: 3 } });
    if (/\/v1\/inboxes\/[^/]+\/items/.test(p)) return r.fulfill({ json: { items: rows, next_cursor: null } });
    if (/\/v1\/inbox-items\/[^/]+\/actions$/.test(p)) return r.fulfill({ json: { viewer: null, viewer_error: null, convo: null, hidden: false, log: [] } });
    if (/\/v1\/inbox-items\/[^/]+\/thread/.test(p)) return r.fulfill({ json: { posts: [], truncated: false } });
    if (/\/v1\/inbox-items\/[^/]+\/conversation/.test(p)) return r.fulfill({ json: { items: conversation, has_more: false } });
    if (/\/v1\/inbox-items\/[^/]+$/.test(p)) {
      const id = p.split("/").pop();
      return r.fulfill({ json: [...rows, ...conversation].find((i) => i.id === id) ?? rows[0] });
    }
    if (/\/v1\/contact-tags$/.test(p)) return r.fulfill({ json: [{ tag: "vip", count: 2 }] });
    if (/\/v1\/contacts$/.test(p)) return r.fulfill({ json: { items: [], next_cursor: null } });
    if (/\/v1\/views$/.test(p)) return r.fulfill({ json: [] });
    if (/\/v1\/testimonials$/.test(p)) return r.fulfill({ json: { items: [testimonial("t1"), testimonial("t2", { permission: "not_asked", text: "Good value." }), testimonial("t3", { permission: "declined", text: "Fine, I suppose." })], next_cursor: null } });
    if (/\/v1\/automations$/.test(p)) return r.fulfill({ json: [] });
    return r.fulfill({ json: [] });
  });
}

// A rule a page keeps in dark, with the reason. Empty: everything axe and the contrast check found is fixed.
const darkAllowlist: Record<string, string> = {};

// The app's surfaces that carry the four things this pass names: a primary button, links, muted text and status
// chips. Home and the lists draw all of them; the open reader and the composer add the rest.
const darkPages: { name: string; url: string; ready: (page: Page) => Promise<void> }[] = [
  { name: "Home", url: "/home", ready: async (page) => expect(page.getByRole("heading", { name: "Home", level: 1 })).toBeVisible() },
  { name: "Posts", url: "/posts", ready: async (page) => expect(page.getByRole("heading", { name: "Posts", level: 1 })).toBeVisible() },
  { name: "Comments", url: "/comments", ready: async (page) => expect(page.getByRole("heading", { name: "Comments", level: 1 })).toBeVisible() },
  { name: "Comments item", url: "/comments?item=c1", ready: async (page) => expect(page.getByRole("region", { name: "Item" })).toBeVisible() },
  { name: "Inbox", url: "/inbox/all", ready: async (page) => expect(page.getByRole("heading", { name: "Inbox", level: 1 })).toBeVisible() },
  { name: "Inbox conversation", url: "/inbox/all?item=d1", ready: async (page) => expect(page.getByRole("list", { name: "Conversation" })).toBeVisible() },
  { name: "Testimonials", url: "/testimonials", ready: async (page) => expect(page.getByRole("heading", { name: "Testimonials", level: 1 })).toBeVisible() },
  { name: "Composer", url: "/posts/new", ready: async (page) => expect(page.getByLabel("Post", { exact: true })).toBeVisible() },
];

test.describe("dark theme", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" });

  // A section fades in over 150 ms with .enter. A scan taken mid-fade reads every colour as mixed with the card,
  // which invents a contrast problem. The settled look is the end of that fade, so the scan draws without it.
  const painted = (page: Page) => page.addStyleTag({ content: ".enter { animation: none !important; }" });

  for (const p of darkPages)
    test(`${p.name} has no serious accessibility violation in dark`, async ({ page }) => {
      await appBrain(page);
      await page.goto(p.url);
      await p.ready(page);
      await expect(page.locator("html"), `${p.url} did not take the dark theme`).toHaveAttribute("data-theme", "dark");
      await painted(page);
      expect(await seriousViolations(page, darkAllowlist), `${p.url} at 390 in dark`).toEqual([]);
    });

  // axe covers most text, but it skips a colour it cannot resolve to a pair of solid layers (a translucent chip
  // fill, a colour on a card over another card). The four things this pass was asked about are read here from
  // the app's own CSS in the browser, the same way tests/e2e/contrast.spec.ts reads the tokens, so a chip that
  // passes by accident of compositing is still measured against what a person sees.
  test("the primary button, links, muted text and status chips meet AA in dark", async ({ page }) => {
    await appBrain(page);
    for (const p of darkPages) {
      await page.goto(p.url);
      await p.ready(page);
      await painted(page);
      const { failures, measured } = await contrastFailures(page);
      // A page that drew none of these would pass by measuring nothing: every surface here has links and muted
      // text, and the chips are measured wherever a page shows one.
      expect(measured.link, `${p.url}: no link measured`).toBeGreaterThan(0);
      expect(measured["muted text"], `${p.url}: no muted text measured`).toBeGreaterThan(0);
      expect(failures, `${p.url} at 390 in dark`).toEqual([]);
    }
  });
});


// The same Comments and Inbox surfaces in the light theme, at the width where the three panes sit side by side.
// The dark sweep above draws them one pane at a time at 390; this one covers the desktop layout and the light
// palette the same markup paints in.
test.describe("light theme", () => {
  test.use({ viewport: { width: 1280, height: 900 }, colorScheme: "light" });
  const painted = (page: Page) => page.addStyleTag({ content: ".enter { animation: none !important; }" });
  const lightPages = darkPages.filter((p) => ["Comments", "Comments item", "Inbox", "Inbox conversation"].includes(p.name));

  for (const p of lightPages)
    test(`${p.name} has no serious accessibility violation in light`, async ({ page }) => {
      await appBrain(page);
      await page.goto(p.url);
      await p.ready(page);
      await painted(page);
      expect(await seriousViolations(page), `${p.url} at 1280 in light`).toEqual([]);
    });
});

type Failure = { kind: string; where: string; ratio: number; fg: string; bg: string; needs: number };


// Every measured pair: the text's colour against the layers it sits on, painted in order on a canvas so a
// translucent fill lands on the card under it. Large text is held to 3:1, everything else to 4.5:1.
async function contrastFailures(page: Page): Promise<{ failures: Failure[]; measured: Record<string, number> }> {
  return page.evaluate(() => {
    const shown = (el: Element) => {
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return s.display !== "none" && s.visibility !== "hidden" && r.width > 1 && r.height > 1 && !el.closest(".sr-only, [aria-hidden='true']");
    };
    const describe = (el: Element) => {
      const cls = typeof el.className === "string" && el.className.trim() ? `.${el.className.trim().split(/\s+/).slice(0, 2).join(".")}` : "";
      const text = (el.getAttribute("aria-label") ?? el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 30);
      return `${el.tagName.toLowerCase()}${cls} "${text}"`;
    };
    const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    const paint = (layers: string[]) => {
      ctx.clearRect(0, 0, 1, 1);
      for (const layer of layers) {
        ctx.fillStyle = layer;
        ctx.fillRect(0, 0, 1, 1);
      }
      return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
    };
    // The text laid over its surface at the opacity it is drawn with, as the eye sees it.
    const overText = (layers: string[], fg: string, alpha: number) => {
      paint(layers);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = fg;
      ctx.fillRect(0, 0, 1, 1);
      ctx.globalAlpha = 1;
      return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
    };
    const luminance = (rgb: number[]) => {
      const [r, g, b] = rgb.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const opaque = (color: string) => !/^(transparent|rgba\(0, 0, 0, 0\))$/.test(color);
    // A faded card or a disabled row dims its text too: the opacity on it and its parents multiplies.
    const opacity = (el: Element) => {
      let a = 1;
      for (let n: Element | null = el; n; n = n.parentElement) a *= Number(getComputedStyle(n).opacity);
      return a;
    };
    // The layers under and including the element, bottom first. The page's own background is the floor.
    const surface = (el: Element) => {
      const layers: string[] = [];
      for (let n: Element | null = el; n; n = n.parentElement) {
        const color = getComputedStyle(n).backgroundColor;
        if (opaque(color)) layers.unshift(color);
      }
      layers.unshift(getComputedStyle(document.documentElement).backgroundColor);
      return layers;
    };
    const app = document.querySelector(".app-root")!;
    const token = (name: string) => {
      const probe = app.appendChild(document.createElement("span"));
      probe.style.color = `var(${name})`;
      const color = getComputedStyle(probe).color;
      probe.remove();
      return color;
    };
    // Muted text is whatever the app paints in its own muted tokens, wherever it is used, rather than a class list.
    const muted = new Set([token("--faint"), token("--color-ink-soft")]);

    const groups: { kind: string; elements: Element[] }[] = [
      { kind: "primary button", elements: [...document.querySelectorAll(".app-root .btn-primary")] },
      { kind: "link", elements: [...document.querySelectorAll(".app-root a[href]")].filter((a) => !a.classList.contains("btn")) },
      { kind: "status chip", elements: [...document.querySelectorAll(".app-root :is(.badge, .tone)")] },
      { kind: "muted text", elements: [...document.querySelectorAll(".app-root, .app-root *")].filter((el) => muted.has(getComputedStyle(el).color)) },
    ];

    const failures: Failure[] = [];
    const seen = new Set<string>();
    const measured: Record<string, number> = {};
    for (const group of groups)
      for (const el of group.elements) {
        if (!shown(el)) continue;
        // WCAG 1.4.3 leaves inactive controls out: a disabled button is meant to look unavailable.
        if (el.matches(":disabled, [aria-disabled='true']")) continue;
        const text = (el.textContent ?? "").trim();
        if (!text) continue;
        const s = getComputedStyle(el);
        const layers = surface(el);
        const fg = s.color;
        const bg = paint(layers);
        const over = overText(layers, fg, opacity(el));
        const [a, b] = [luminance(bg), luminance(over)];
        const ratio = Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100;
        const size = parseFloat(s.fontSize);
        const bold = Number(s.fontWeight) >= 700;
        const needs = size >= 24 || (bold && size >= 18.66) ? 3 : 4.5;
        measured[group.kind] = (measured[group.kind] ?? 0) + 1;
        if (ratio >= needs) continue;
        const key = `${group.kind}|${fg}|${bg.join(",")}|${needs}`;
        if (seen.has(key)) continue;
        seen.add(key);
        failures.push({ kind: group.kind, where: describe(el), ratio, fg, bg: `rgb(${bg.join(", ")})`, needs });
      }
    return { failures, measured };
  });
}
