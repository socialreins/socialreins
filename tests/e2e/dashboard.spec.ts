import { expect, test, type Page } from "@playwright/test";

// Home says "Today" and "Good afternoon" by the local clock: pin the zone so it reads the same everywhere.
test.use({ timezoneId: "Europe/Berlin" });

const me = { id: "u-me", email: "me@example.com", name: "Me", username: null, current_team: { id: "t1", name: "Acme", code: "acme22", role: "owner" } };
const post = (id: string, extra: Record<string, unknown>) => ({
  id, social_set_id: "d", platform: "bluesky", body: `Body of ${id}`, media: [], thread: [], status: "draft",
  scheduled_at: null, published_at: null, error: null, created_by: "u-me",
  created_at: "2026-11-01T10:00:00Z", updated_at: "2026-11-01T10:00:00Z", targets: [], lists: [], group_id: null, ...extra,
});
const sets = [{ id: "d", name: "All sets", is_default: true, account_ids: ["c1"], account_count: 1, created_at: "2026-10-01T10:00:00Z", deleted_at: null }];
const strip = (page: Page, label: string) => page.getByRole("list", { name: "This week" }).getByRole("link", { name: new RegExp(` ${label} `) });

// A mock brain at 13:00 in Berlin on Tuesday 10 November, with `posts` in the set "d". Everything else answers an empty list.
async function brain(page: Page, posts: unknown[] = []) {
  await page.clock.setFixedTime(new Date("2026-11-10T12:00:00Z"));
  await page.addInitScript(() => {
    localStorage.setItem("passkey-prompt-snoozed-at", String(Date.now()));
    localStorage.setItem("current-set:t1", "d");
  });
  await page.route("http://localhost:8080/**", (r) => r.fulfill({ json: [] }));
  await page.route("**/auth/me", (r) => r.fulfill({ json: me }));
  await page.route(/\/v1\/social-sets$/, (r) => r.fulfill({ json: sets }));
  await page.route(/\/v1\/posts(\?.*)?$/, (r) => r.fulfill({ json: posts }));
}

test("home greets, and shows what failed, what waits in the inbox, what is next and a few counts for the current set", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-10T12:00:00Z"));
  await page.addInitScript(() => localStorage.setItem("passkey-prompt-snoozed-at", String(Date.now())));
  await page.route("http://localhost:8080/**", (r) => r.fulfill({ json: [] }));
  await page.route("**/auth/me", (r) => r.fulfill({ json: me }));
  await page.route(/\/v1\/social-sets$/, (r) => r.fulfill({ json: [{ id: "d", name: "All sets", is_default: true, account_ids: ["c1"], account_count: 1, created_at: "2026-10-01T10:00:00Z", deleted_at: null }] }));
  await page.route("**/v1/connections", (r) =>
    r.fulfill({ json: [{ id: "c1", provider: "bluesky", external_id: "did:plc:a", handle: "acme.bsky.social", display_name: "Acme", avatar_url: null, token_expires_at: null, set_ids: ["d"], created_at: "2026-10-20T10:00:00Z" }] }),
  );
  const queries: URLSearchParams[] = [];
  await page.route(/\/v1\/posts(\?.*)?$/, (r) => {
    const q = new URL(r.request().url()).searchParams;
    queries.push(q);
    return r.fulfill({
      json: [
        post("p-soon", { status: "scheduled", scheduled_at: "2026-11-12T09:00:00Z", body: "Launch day" }),
        post("p-later", { status: "scheduled", scheduled_at: "2026-11-30T09:00:00Z", body: "Month end" }),
        post("p-pub", { status: "published", scheduled_at: "2026-11-08T09:00:00Z", published_at: "2026-11-08T09:00:00Z", body: "Hello" }),
        post("p-fail", { status: "failed", scheduled_at: "2026-11-09T09:00:00Z", error: "Bluesky refused the image", body: "Broken" }),
        post("p-old-fail", { status: "failed", scheduled_at: "2026-11-01T09:00:00Z", error: "An old failure", body: "Old" }),
      ],
    });
  });
  await page.route("**/v1/inboxes", (r) => r.fulfill({ json: [{ id: "all", name: "All", is_all: true, open_count: 9, open_dm_count: 2, open_comment_count: 7, filters: { account_ids: [], kinds: [], platforms: [], keywords: [], unanswered: false }, created_at: "", updated_at: "" }] }));
  // Home reads the counts only: it never asks for a page of inbox items.
  let itemCalls = 0;
  await page.route(/\/v1\/inboxes\/all\/items/, (r) => {
    itemCalls += 1;
    return r.fulfill({ json: { items: [], next_cursor: null } });
  });
  await page.route("**/v1/automations", (r) => r.fulfill({ json: [{ id: "a1", name: "Guide", active: true, runs: { count: 3, last_at: null } }, { id: "a2", name: "Off", active: false, runs: { count: 9, last_at: null } }] }));

  await page.goto("/home");
  await expect(page.getByRole("heading", { name: "Home", level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: "Home", exact: true })).toHaveAttribute("aria-current", "page");
  // 12:00 UTC is 13:00 in Berlin.
  await expect(page.getByRole("heading", { name: "Good afternoon, Me", level: 2 })).toBeVisible();
  await expect(page.getByText("Tuesday, November 10")).toBeVisible();
  await expect(page.getByRole("link", { name: "New post" })).toHaveAttribute("href", "/t/acme22/posts/new");
  // One action: the CSV upload lives on the Posts page.
  await expect(page.getByRole("link", { name: "Upload CSV" })).toHaveCount(0);
  await expect(strip(page, "Scheduled")).toContainText("1");
  await expect(strip(page, "Scheduled")).toHaveAttribute("href", "/t/acme22/calendar");
  await expect(strip(page, "Published")).toContainText("1");

  // The next posts under their days, however far off.
  const next = page.getByRole("region", { name: "Going out next" });
  await expect(next.getByRole("link", { name: /Launch day/ })).toHaveAttribute("href", "/t/acme22/posts/p-soon");
  await expect(next.getByRole("listitem")).toHaveCount(2);
  await expect(next.getByRole("listitem").nth(1)).toContainText("Month end");
  await expect(next.getByRole("link", { name: "Open calendar" })).toHaveAttribute("href", "/t/acme22/calendar");
  const attention = page.getByRole("region", { name: "Needs attention" });
  await expect(attention).toContainText("Bluesky refused the image");
  // One failed post links straight to it.
  await expect(attention.getByRole("link", { name: "View the post that failed on Bluesky" })).toHaveAttribute("href", "/t/acme22/posts/p-fail");
  // Failures older than a week drop off Home.
  await expect(attention).not.toContainText("An old failure");
  // What waits for an answer is one line each, from the counts of "All inboxes".
  await expect(attention.getByRole("link", { name: /2 open messages/ })).toHaveAttribute("href", "/t/acme22/inbox");
  await expect(attention.getByRole("link", { name: /7 open comments/ })).toHaveAttribute("href", "/t/acme22/comments");
  expect(itemCalls).toBe(0);
  // The lists that live on their own pages are not on Home.
  for (const name of ["Recently published", "Inbox", "Comments", "Top post this week", "Automations"]) await expect(page.getByRole("region", { name })).toHaveCount(0);

  await page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("button", { name: "All sets" }).click();
  await page.locator("#set-menu").getByRole("button", { name: "All sets" }).click();
  await expect.poll(() => queries.some((q) => q.get("social_set_id") === "d")).toBe(true);
  // The week's numbers read a week back (the clock is 2026-11-10T12:00Z); the checklist asks for one published post.
  expect(queries.some((q) => q.get("from") === "2026-11-03T12:00:00.000Z" && q.get("to") === "2026-12-10T12:00:00.000Z" && !q.has("status"))).toBe(true);
  expect(queries.some((q) => q.get("status") === "published" && q.get("order") === "desc" && q.get("limit") === "1")).toBe(true);
});

test("a section that fails to load says so with Retry while the others render", async ({ page }) => {
  await brain(page);
  let down = true;
  await page.route(/\/v1\/posts(\?.*)?$/, (r) =>
    down ? r.fulfill({ status: 500 }) : r.fulfill({ json: [post("p-today", { status: "scheduled", scheduled_at: "2026-11-10T15:00:00Z", body: "Back again" })] }),
  );
  await page.goto("/home");
  const next = page.getByRole("region", { name: "Going out next" });
  await expect(next.getByRole("alert")).toContainText("couldn't be loaded");
  await expect(page.getByRole("region", { name: "Needs attention" })).toHaveCount(0);
  // Nobody knows whether anything failed, so Home does not claim all is clear.
  await expect(page.getByText("All clear.")).toHaveCount(0);
  await expect(strip(page, "Scheduled")).toContainText("-");
  // The stats have their own call and are fine.
  await expect(strip(page, "Engagement")).toContainText("0");

  down = false;
  await next.getByRole("button", { name: "Retry the next posts" }).click();
  await expect(next.getByRole("link", { name: /Back again/ })).toBeVisible();
  await expect(next.getByRole("alert")).toHaveCount(0);
  await expect(strip(page, "Scheduled")).toContainText("1");
  await expect(page.getByText("All clear. Nothing needs your attention.")).toBeVisible();
});

test("the inbox counts failing says so with Retry, and Home does not claim all is clear", async ({ page }) => {
  await brain(page);
  let down = true;
  await page.route("**/v1/inboxes", (r) => (down ? r.fulfill({ status: 500 }) : r.fulfill({ json: [] })));
  await page.goto("/home");
  const attention = page.getByRole("region", { name: "Needs attention" });
  await expect(attention.getByRole("alert")).toContainText("The inbox counts couldn't be loaded.");
  await expect(page.getByText("All clear.")).toHaveCount(0);
  down = false;
  await attention.getByRole("button", { name: "Retry the inbox counts" }).click();
  await expect(page.getByText("All clear. Nothing needs your attention.")).toBeVisible();
});

test("the same failure on one network is one row with a count, the reason once and a link to the list", async ({ page }) => {
  const failed = (id: string, hour: string, extra: Record<string, unknown> = {}) =>
    post(id, { platform: "tiktok", status: "failed", scheduled_at: `2026-11-09T${hour}:00:00Z`, error: "TikTok refused the video", body: `Clip ${id}`, ...extra });
  await brain(page, [failed("f1", "08"), failed("f2", "09"), failed("f3", "10"), failed("f4", "11", { platform: "bluesky", error: "Bluesky refused the image" })]);
  await page.goto("/home");
  const attention = page.getByRole("region", { name: "Needs attention" });
  await expect(attention.getByRole("listitem")).toHaveCount(2);
  const tiktok = attention.getByRole("listitem").filter({ hasText: "3 posts failed on TikTok" });
  await expect(attention.getByText("TikTok refused the video")).toHaveCount(1);
  await expect(tiktok.getByRole("link", { name: "View failed posts on TikTok" })).toHaveAttribute("href", "/t/acme22/posts?status=failed&network=tiktok");
  await expect(attention.getByText("1 post failed on Bluesky")).toBeVisible();
  await expect(attention.getByRole("link", { name: "View the post that failed on Bluesky" })).toHaveAttribute("href", "/t/acme22/posts/f4");
  await expect(page.getByText("All clear.")).toHaveCount(0);
});

const metrics = (likes: number, comments: number) => ({ likes, comments, shares: 0, views: null, fetched_at: "2026-11-10T10:00:00Z" });
const sent = (id: string, day: string, extra: Record<string, unknown> = {}) =>
  post(id, { status: "published", scheduled_at: `2026-11-${day}T09:00:00Z`, published_at: `2026-11-${day}T09:00:00Z`, ...extra });
// Two posts in the next week (one goes to two networks), three out in the last week and one before it.
const week = [
  post("s-b", { status: "scheduled", scheduled_at: "2026-11-10T15:00:00Z", body: "Launch day", group_id: "g1" }),
  post("s-x", { status: "scheduled", scheduled_at: "2026-11-10T15:00:00Z", body: "Launch day", group_id: "g1", platform: "x" }),
  post("s-2", { status: "scheduled", scheduled_at: "2026-11-11T08:00:00Z", body: "Morning tip" }),
  post("s-far", { status: "scheduled", scheduled_at: "2026-11-25T08:00:00Z", body: "Far away" }),
  sent("p-1", "09", { body: "With numbers", targets: [{ id: "tg1", social_account_id: "c1", status: "published", remote_id: "r", remote_url: null, error: null, published_at: "2026-11-09T09:00:00Z", parts: [], metrics: metrics(12, 1) }] }),
  sent("p-2", "08"),
  sent("p-3", "05"),
  sent("p-old", "01"),
];

test("the strip shows the week's numbers, each linking to its page", async ({ page }) => {
  await brain(page, week);
  const asked: URLSearchParams[] = [];
  await page.route(/\/v1\/analytics(\?.*)?$/, (r) => {
    asked.push(new URL(r.request().url()).searchParams);
    return r.fulfill({
      json: {
        supported: ["bluesky", "facebook", "instagram", "youtube"],
        totals: { posts: 3, likes: 1234, comments: 56, shares: 7, views: 8900 },
        by_platform: [],
        by_day: [
          { date: "2026-11-08", posts: 1, likes: 1200, comments: 50, shares: 7, views: 0 },
          { date: "2026-11-09", posts: 1, likes: 34, comments: 6, shares: 0, views: 8900 },
        ],
        top_posts: [sent("p-top", "08", { body: "The big launch", targets: [{ id: "tg2", social_account_id: "c1", status: "published", remote_id: "r", remote_url: null, error: null, published_at: "2026-11-08T09:00:00Z", parts: [], metrics: { ...metrics(1200, 50), shares: 7 } }] })],
      },
    });
  });
  await page.route("**/v1/inboxes", (r) => r.fulfill({ json: [{ id: "all", name: "All", is_all: true, open_count: 12, open_dm_count: 5, open_comment_count: 7, filters: { account_ids: [], kinds: [], platforms: [], keywords: [], unanswered: false }, created_at: "", updated_at: "" }] }));
  await page.route(/\/v1\/inboxes\/all\/items/, (r) => r.fulfill({ json: { items: [], next_cursor: null } }));
  await page.goto("/home");

  await expect(strip(page, "Scheduled")).toContainText("2");
  await expect(strip(page, "Published")).toContainText("3");
  await expect(strip(page, "Published")).toHaveAttribute("href", "/t/acme22/posts?status=published");
  // 1234 likes, 56 comments and 7 shares.
  const engagement = strip(page, "Engagement");
  await expect(engagement).toContainText("1.3K");
  await expect(engagement).toHaveAttribute("href", "/t/acme22/analytics?range=7");
  await expect(engagement).toHaveAttribute("title", "Stats cover Bluesky, Facebook, Instagram and YouTube");
  // Three numbers: what is open in the inbox is under Needs attention.
  await expect(page.getByRole("list", { name: "This week" }).getByRole("listitem")).toHaveCount(3);
  // The Inbox lists DMs: 5 of the 12 open items.
  await expect(page.getByRole("region", { name: "Needs attention" }).getByRole("link", { name: /5 open messages/ })).toBeVisible();
  expect(asked.some((q) => q.get("from") === "2026-11-04" && q.get("to") === "2026-11-10" && q.get("social_set_id") === "d")).toBe(true);

  await expect(page.getByText("All clear.")).toHaveCount(0);
});

test("the next five posts sit under their days, and a post on several networks is one row", async ({ page }) => {
  const later = (n: number) => post(`s-l${n}`, { status: "scheduled", scheduled_at: `2026-11-1${n}T08:00:00Z`, body: `Later ${n}` });
  await brain(page, [...week, later(2), later(3), later(4), later(5)]);
  await page.goto("/home");
  const next = page.getByRole("region", { name: "Going out next" });
  await expect(next.getByRole("heading", { level: 3 })).toHaveText(["Today", "Tomorrow", "Thu, Nov 12", "Fri, Nov 13", "Sat, Nov 14"]);
  await expect(next.getByRole("listitem")).toHaveCount(5);
  const launch = next.getByRole("link", { name: /Launch day/ });
  await expect(launch).toHaveCount(1);
  await expect(launch).toContainText("4:00 PM");
  await expect(launch).toContainText("Bluesky");
  await expect(launch).toContainText("X:");
  // The sixth and later are on the calendar.
  await expect(next).not.toContainText("Later 5");
  await expect(next).not.toContainText("Far away");
});

test("a team with nothing scheduled is asked to schedule a post", async ({ page }) => {
  await brain(page);
  await page.goto("/home");
  const next = page.getByRole("region", { name: "Going out next" });
  await expect(next).toContainText("Nothing is scheduled.");
  await expect(next.getByRole("link", { name: "Schedule a post" })).toHaveAttribute("href", "/t/acme22/posts/new");
});

test("home has no sideways scroll on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await brain(page, [...week, post("f1", { platform: "tiktok", status: "failed", scheduled_at: "2026-11-09T08:00:00Z", error: "TikTok refused the video because the file is longer than the account may post", body: "A clip with a long caption that has to be cut short on a narrow screen" })]);
  await page.goto("/home");
  await expect(page.getByRole("region", { name: "Needs attention" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  // The three numbers sit in one row.
  const boxes = await Promise.all(["Scheduled", "Published", "Engagement"].map((l) => strip(page, l).boundingBox()));
  expect(boxes[1]!.y).toBe(boxes[0]!.y);
  expect(boxes[2]!.y).toBe(boxes[0]!.y);
});

test("home warns about accounts to reconnect, with a Reconnect link for owners", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("passkey-prompt-snoozed-at", String(Date.now())));
  await page.route("http://localhost:8080/**", (r) => r.fulfill({ json: [] }));
  await page.route("**/auth/me", (r) => r.fulfill({ json: me }));
  const li = { id: "c2", provider: "linkedin", external_id: "abc", handle: null, avatar_url: null, set_ids: [], created_at: "2026-10-20T10:00:00Z" };
  await page.route("**/v1/connections", (r) =>
    r.fulfill({
      json: [
        { id: "c1", provider: "bluesky", external_id: "did:plc:a", handle: "acme.bsky.social", display_name: "Acme", avatar_url: null, token_expires_at: null, set_ids: [], created_at: "2026-10-20T10:00:00Z", status: "ok" },
        { ...li, display_name: "Soon Sam", status: "expiring", token_expires_at: "2026-11-20T10:00:00Z" },
        { ...li, id: "c3", display_name: "Gone Gia", status: "reconnect", token_expires_at: "2026-11-01T10:00:00Z" },
      ],
    }),
  );
  await page.goto("/home");
  const warning = page.getByRole("region", { name: "Accounts need reconnecting" });
  await expect(warning.getByRole("listitem")).toHaveCount(2);
  await expect(warning.getByRole("listitem").nth(0)).toContainText("Soon Sam");
  await expect(warning.getByRole("listitem").nth(0)).toContainText("stops working on");
  await expect(warning.getByRole("listitem").nth(1)).toContainText("LinkedIn Gone Gia needs reconnecting");
  await expect(warning.getByRole("link", { name: "Reconnect Gone Gia" })).toHaveAttribute("href", /\/connections\/linkedin\/redirect\?team=acme22$/);
});

test("home warns about only the picked set's accounts", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("passkey-prompt-snoozed-at", String(Date.now()));
    localStorage.setItem("current-set:t1", "s2");
  });
  await page.route("http://localhost:8080/**", (r) => r.fulfill({ json: [] }));
  await page.route("**/auth/me", (r) => r.fulfill({ json: me }));
  const set = (id: string, name: string) => ({ id, name, is_default: id === "d", account_ids: [], account_count: 0, created_at: "2026-10-01T10:00:00Z", deleted_at: null });
  await page.route(/\/v1\/social-sets$/, (r) => r.fulfill({ json: [set("d", "All sets"), set("s2", "English")] }));
  const account = { id: "c1", provider: "bluesky", external_id: "did:plc:a", handle: "acme.bsky.social", display_name: "Acme", avatar_url: null, token_expires_at: null, set_ids: ["d", "s2"], created_at: "2026-10-20T10:00:00Z", status: "ok" };
  await page.route("**/v1/connections", (r) =>
    r.fulfill({ json: [account, { ...account, id: "c2", provider: "linkedin", handle: null, display_name: "Gone Gia", set_ids: ["d"], status: "reconnect", token_expires_at: "2026-11-01T10:00:00Z" }] }),
  );
  await page.goto("/home");
  await expect(page.getByText("All clear. Nothing needs your attention.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Accounts need reconnecting" })).toHaveCount(0);
  // The default set holds every account, the one to reconnect included.
  await page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("button", { name: "English" }).click();
  await page.locator("#set-menu").getByRole("button", { name: "All sets" }).click();
  await expect(page.getByRole("region", { name: "Accounts need reconnecting" }).getByRole("listitem")).toHaveCount(1);
});

test("home says all is clear when every account is fine and nothing failed", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("passkey-prompt-snoozed-at", String(Date.now())));
  await page.route("http://localhost:8080/**", (r) => r.fulfill({ json: [] }));
  await page.route("**/auth/me", (r) => r.fulfill({ json: me }));
  await page.route("**/v1/connections", (r) =>
    r.fulfill({ json: [{ id: "c1", provider: "bluesky", external_id: "did:plc:a", handle: "acme.bsky.social", display_name: "Acme", avatar_url: null, token_expires_at: null, set_ids: [], created_at: "2026-10-20T10:00:00Z", status: "ok" }] }),
  );
  await page.goto("/home");
  await expect(page.getByText("All clear. Nothing needs your attention.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Accounts need reconnecting" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Needs attention" })).toHaveCount(0);
});

const allInbox = (counts: Record<string, number>) => [{ id: "all", name: "All", is_all: true, ...counts, filters: { account_ids: [], kinds: [], platforms: [], keywords: [], unanswered: false }, created_at: "", updated_at: "" }];

test("a brain that sends no DM count leaves the inbox rows unknown, never the total and never all clear", async ({ page }) => {
  await brain(page);
  // `open_count` holds the comments too, so it is not a DM count.
  await page.route("**/v1/inboxes", (r) => r.fulfill({ json: allInbox({ open_count: 12 }) }));
  await page.goto("/home");
  const attention = page.getByRole("region", { name: "Needs attention" });
  await expect(attention.getByRole("alert")).toContainText("The inbox counts couldn't be loaded.");
  await expect(attention.getByRole("link", { name: /open messages/ })).toHaveCount(0);
  await expect(page.getByText("All clear.")).toHaveCount(0);
});

test("the accounts failing to load is a row with Retry, never all clear", async ({ page }) => {
  await brain(page);
  let down = true;
  const gone = { id: "c3", provider: "linkedin", external_id: "abc", handle: null, display_name: "Gone Gia", avatar_url: null, set_ids: ["d"], created_at: "2026-10-20T10:00:00Z", status: "reconnect", token_expires_at: "2026-11-01T10:00:00Z" };
  await page.route("**/v1/connections", (r) => (down ? r.fulfill({ status: 500 }) : r.fulfill({ json: [gone] })));
  await page.goto("/home");
  const attention = page.getByRole("region", { name: "Needs attention" });
  await expect(attention.getByRole("alert")).toContainText("The accounts couldn't be loaded.");
  await expect(page.getByText("All clear.")).toHaveCount(0);
  down = false;
  await attention.getByRole("button", { name: "Retry the accounts" }).click();
  await expect(page.getByRole("region", { name: "Accounts need reconnecting" })).toContainText("Gone Gia");
  await expect(page.getByRole("alert").filter({ hasText: "accounts couldn't" })).toHaveCount(0);
});

test("the open messages and comments are those of the picked set's accounts", async ({ page }) => {
  await brain(page);
  await page.addInitScript(() => localStorage.setItem("current-set:t1", "s2"));
  const set = (id: string, name: string) => ({ id, name, is_default: id === "d", account_ids: [], account_count: 0, created_at: "2026-10-01T10:00:00Z", deleted_at: null });
  await page.route(/\/v1\/social-sets$/, (r) => r.fulfill({ json: [set("d", "All sets"), set("s2", "English")] }));
  const account = { id: "c1", provider: "bluesky", external_id: "did:plc:a", handle: "acme.bsky.social", display_name: "Acme", avatar_url: null, token_expires_at: null, set_ids: ["d", "s2"], created_at: "2026-10-20T10:00:00Z", status: "ok" };
  await page.route("**/v1/connections", (r) => r.fulfill({ json: [account, { ...account, id: "c2", set_ids: ["d"] }] }));
  await page.route("**/v1/inboxes", (r) => r.fulfill({ json: allInbox({ open_count: 12, open_dm_count: 5, open_comment_count: 7 }) }));
  // The counts of one set: the same call the Inbox page makes, narrowed to the set's accounts.
  await page.route(/\/v1\/inboxes\/all\/count/, (r) => {
    const q = new URL(r.request().url()).searchParams;
    const count = q.get("account_ids") !== "c1" || q.get("state") !== "open" ? 99 : q.get("kind") === "dm" ? 2 : 3;
    return r.fulfill({ json: { count } });
  });
  await page.goto("/home");
  const attention = page.getByRole("region", { name: "Needs attention" });
  await expect(attention.getByRole("link", { name: /2 open messages/ })).toBeVisible();
  await expect(attention.getByRole("link", { name: /3 open comments/ })).toBeVisible();
  // The default set holds every account: the team's totals, with no extra call.
  await page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("button", { name: "English" }).click();
  await page.locator("#set-menu").getByRole("button", { name: "All sets" }).click();
  await expect(attention.getByRole("link", { name: /5 open messages/ })).toBeVisible();
  await expect(attention.getByRole("link", { name: /7 open comments/ })).toBeVisible();
});

test("on a wide screen the week's numbers and the setup sit to the right of what goes out next, and one column below that", async ({ page }) => {
  await brain(page, [post("a1", { status: "scheduled", scheduled_at: "2026-11-10T15:00:00Z" })]);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/home");
  const next = page.getByRole("region", { name: "Going out next" });
  const week = page.getByRole("list", { name: "This week" });
  await expect(next).toBeVisible();
  const [n, w] = [(await next.boundingBox())!, (await week.boundingBox())!];
  expect(w.x).toBeGreaterThan(n.x + n.width - 1);
  // Level with the first section, not pushed below it.
  expect(w.y).toBeLessThan(n.y + n.height);
  await page.setViewportSize({ width: 900, height: 900 });
  const [n2, w2] = [(await next.boundingBox())!, (await week.boundingBox())!];
  expect(w2.y).toBeGreaterThan(n2.y + n2.height - 1);
  expect(Math.abs(w2.x - n2.x)).toBeLessThan(2);
});
