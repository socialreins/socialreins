import { expect, test, type Page } from "./brain";

// Reads that get no answer (lib/recover.ts): a page opened during an outage, one lost read, and an open page that was offline.
const me = { id: "u-me", email: "me@example.com", name: "Me", username: null, current_team: { id: "t1", name: "Acme", code: "acme22", role: "member" } };
const at = "2026-10-20T10:00:00Z";
const item = (n: number, kind: "comment" | "dm") => ({
  id: `00000000-0000-7000-8000-00000000000${n}`, number: n, social_account_id: "c1", platform: "bluesky", kind, remote_id: `at://${n}`, remote_url: null, parent_remote_id: null, root_remote_id: null,
  convo_id: kind === "dm" ? `convo${n}` : null, post_id: null, author: { id: `did:${n}`, handle: `person${n}.example`, name: `Person ${n}`, avatar_url: null }, text: `Hello number ${n}`,
  received_at: new Date(Date.now() - (10 - n) * 60_000).toISOString(), state: "open", replied_at: null, replies: [], read_by_them_at: null, reactions: [], assigned_to: null, contact_tags: [],
});
const contact = { id: "00000000-0000-7000-8000-0000000000c1", number: 1, platform: "bluesky", external_id: "p1", handle: "ann.example", display_name: "Ann Example", email: null, avatar_url: null, tags: [], notes: null, item_count: 1, last_item_at: at, created_at: at, updated_at: at };
const post = { id: "p1", number: 1, social_set_id: "d", platform: "bluesky", body: "Post of today", media: [], thread: [], status: "scheduled", scheduled_at: new Date(Date.now() + 3_600_000).toISOString(), published_at: null, error: null, created_by: "u-me", created_at: at, updated_at: at, targets: [], lists: [], group_id: null };

// `down` cuts every read of brain but the sign-in check, which has a recovery of its own; `lose` cuts the next read it names, `gone` every one.
async function brain(page: Page, first = false) {
  const state = { down: false, lose: null as RegExp | null, gone: null as RegExp | null, asked: [] as string[], comments: [item(1, "comment"), item(2, "comment")] };
  await page.addInitScript((first) => {
    localStorage.setItem("passkey-prompt-snoozed-at", String(Date.now()));
    // Not the device's first visit, which reads a list again once the top bar has picked the Default set.
    if (first) localStorage.removeItem("current-set:t1");
    else localStorage.setItem("current-set:t1", "d");
  }, first);
  await page.route("**/auth/me", (r) => r.fulfill({ json: me }));
  await page.route(/\/v1\//, (r) => {
    const { pathname, search, searchParams } = new URL(r.request().url());
    state.asked.push(pathname + search);
    if (state.down || state.gone?.test(pathname)) return r.abort("connectionreset");
    if (state.lose?.test(pathname + search)) {
      state.lose = null;
      return r.abort("connectionreset");
    }
    if (pathname === "/v1/social-sets") return r.fulfill({ json: [{ id: "d", name: "All sets", is_default: true, account_ids: ["c1"], account_count: 1, created_at: at, deleted_at: null }] });
    if (pathname === "/v1/connections") return r.fulfill({ json: [{ id: "c1", provider: "bluesky", external_id: "c1", handle: "acme.example", display_name: "Acme", avatar_url: null, token_expires_at: null, set_ids: ["d"], dm_access: true, created_at: at }] });
    if (pathname === "/v1/inboxes") return r.fulfill({ json: [{ id: "all", number: 1, name: "All", is_all: true, account_ids: [], filters: { kinds: [], keywords: [], unanswered: false }, open_count: 2, open_dm_count: 1, open_comment_count: 2, created_at: at, updated_at: at }] });
    if (/\/items$/.test(pathname)) return r.fulfill({ json: { items: searchParams.get("kind") === "dm" ? [item(3, "dm")] : [...state.comments].reverse(), next_cursor: null } });
    if (/\/count$/.test(pathname)) return r.fulfill({ json: { count: state.comments.length } });
    if (pathname === "/v1/comments/counts") return r.fulfill({ json: { all: 2, unanswered: 2, assigned_to_me: 0, hidden: 0, by_network: { bluesky: 2 } } });
    if (pathname === "/v1/contacts") return r.fulfill({ json: { items: [contact], next_cursor: null } });
    if (pathname === "/v1/posts") return r.fulfill({ json: searchParams.get("status") === "draft" ? [] : [post] });
    if (/\/queue$/.test(pathname)) return r.fulfill({ json: { time_zone: "UTC", slots: [], next: [] } });
    const one = [...state.comments, item(3, "dm")].find((i) => pathname === `/v1/inbox-items/${i.id}` || pathname === `/v1/inbox-items/${i.number}`);
    if (one) return r.fulfill({ json: one });
    if (/\/conversation$/.test(pathname)) return r.fulfill({ json: { items: [item(3, "dm")], has_more: false } });
    if (/\/replies$/.test(pathname)) return r.fulfill({ json: { items: [] } });
    if (/\/thread$/.test(pathname)) return r.fulfill({ json: { posts: [], viewer: null } });
    if (pathname === "/v1/tasks/counts") return r.fulfill({ json: { open: 0, mine: 0, overdue: 0, due_today: 0 } });
    return r.fulfill({ json: [] });
  });
  return state;
}
// The browser itself says that the connection went and came back.
const offlineAndBack = async (page: Page, back: () => void) => {
  await page.context().setOffline(true);
  back();
  await page.context().setOffline(false);
};

const pages = [
  { path: "/inbox", failed: "Items couldn't be loaded.", there: (p: Page) => p.getByRole("link", { name: /Person 3/ }).first() },
  { path: "/comments", failed: "Items couldn't be loaded.", there: (p: Page) => p.getByRole("link", { name: /Person 2/ }).first() },
  { path: "/contacts", failed: "Contacts couldn't be loaded.", there: (p: Page) => p.getByRole("link", { name: /Ann Example/ }).first() },
  { path: "/posts", failed: "Posts couldn't be loaded.", there: (p: Page) => p.getByRole("link", { name: /Post of today/ }).first() },
];

for (const { path, failed, there } of pages) {
  test(`${path} opened during an outage says so with Retry, and loads by itself when the connection is back`, async ({ page }) => {
    const state = await brain(page, true);
    state.down = true;
    await page.goto(path);
    const alert = page.getByRole("alert").filter({ hasText: failed });
    await expect(alert.getByRole("button", { name: /^Retry/ })).toBeVisible({ timeout: 15_000 });
    await offlineAndBack(page, () => (state.down = false));
    await expect(there(page)).toBeVisible();
    await expect(alert).toHaveCount(0);
  });
}

test("a page that failed tries again after a while when nothing says the connection is back", async ({ page }) => {
  const state = await brain(page);
  state.down = true;
  await page.goto("/contacts");
  await expect(page.getByRole("alert").filter({ hasText: "Contacts couldn't be loaded." })).toBeVisible({ timeout: 15_000 });
  state.down = false;
  await expect(page.getByRole("link", { name: /Ann Example/ }).first()).toBeVisible({ timeout: 20_000 });
});

test("one lost read is made good without a message, and an answered one is never sent twice", async ({ page }) => {
  const state = await brain(page);
  const list = /^\/v1\/contacts\?|^\/v1\/contacts$/;
  await page.goto("/contacts");
  await expect(page.getByRole("link", { name: /Ann Example/ }).first()).toBeVisible();
  // Longer than the waits before a repeat.
  await page.waitForTimeout(5_000);
  expect(state.asked.filter((u) => list.test(u))).toHaveLength(1);
  state.asked.length = 0;
  state.lose = list;
  await page.reload();
  await expect(page.getByRole("link", { name: /Ann Example/ }).first()).toBeVisible();
  await expect(page.getByRole("alert").filter({ hasText: "couldn't be loaded" })).toHaveCount(0);
  expect(state.asked.filter((u) => list.test(u))).toHaveLength(2);
});

test("Comments without its accounts says it could not load, never that there are no comments", async ({ page }) => {
  const state = await brain(page);
  state.gone = /^\/v1\/connections$/;
  await page.goto("/comments");
  const alert = page.getByRole("alert").filter({ hasText: "Items couldn't be loaded." });
  await expect(alert).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("No comments yet.")).toHaveCount(0);
  state.gone = null;
  await alert.getByRole("button", { name: /^Retry/ }).click();
  await expect(page.getByRole("link", { name: /Person 2/ }).first()).toBeVisible();
  await expect(alert).toHaveCount(0);
});

test("Comments that was offline reads at once when it is back, and keeps the open comment, the ticks and the typed reply", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  // Moved by hand, so the list's own 30 seconds never come: only the connection coming back can bring the new comment.
  await page.clock.install();
  const state = await brain(page);
  await page.goto("/comments?item=1");
  const box = page.getByRole("textbox", { name: /reply/i }).first();
  await box.fill("Half a reply");
  const tick = page.getByRole("checkbox", { name: /Person 2/ });
  await tick.check();
  await page.clock.runFor(12_000);
  state.down = true;
  await page.context().setOffline(true);
  state.comments.push(item(4, "comment"));
  await expect(page.getByRole("link", { name: /Person 4/ })).toHaveCount(0);
  state.down = false;
  state.asked.length = 0;
  await page.context().setOffline(false);
  await expect(page.getByRole("link", { name: /Person 4/ }).first()).toBeVisible();
  await expect(box).toHaveValue("Half a reply");
  await expect(tick).toBeChecked();
  await expect(page).toHaveURL(/item=1/);
  expect(state.asked.filter((u) => /\/items\?/.test(u))).toHaveLength(1);
});
