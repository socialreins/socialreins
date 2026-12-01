import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

test.use({ timezoneId: "Europe/Berlin" });

const me = { id: "u-me", email: "me@example.com", name: "Me", username: null, current_team: { id: "t1", name: "Acme", code: "acme22", role: "owner" } };
const account = { id: "bsky1", provider: "bluesky", external_id: "bsky1", handle: "alice", display_name: "Alice", avatar_url: null, token_expires_at: null, set_ids: ["sA"], dm_access: true, created_at: "2026-10-20T10:00:00Z" };
const sets = [{ id: "sA", name: "Acme", is_default: true, account_ids: ["bsky1"], account_count: 1, created_at: "", deleted_at: null }];
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const item = (id: string, kind: string, text: string, minutes: number) => ({
  id,
  number: Number(id.replace(/\D/g, "")) || 1,
  social_account_id: "bsky1",
  platform: "bluesky",
  kind,
  remote_id: `at://did:plc:x/app.bsky.feed.post/${id}`,
  remote_url: `https://example.test/${id}`,
  parent_remote_id: null,
  root_remote_id: null,
  convo_id: null,
  post_id: null,
  author: { id: `a-${id}`, handle: "fan.test", name: "Fan Test", avatar_url: null },
  text,
  received_at: ago(minutes),
  state: "open",
  replied_at: null,
  replies: [],
  assigned_to: null,
  contact_tags: [],
  ai_draft: null,
  conversation: null,
});
type Row = ReturnType<typeof item>;
type Testimonial = {
  id: string;
  inbox_item_id: string | null;
  contact_id: string | null;
  text: string;
  author_name: string | null;
  author_handle: string | null;
  platform: string | null;
  source_url: string | null;
  permission: string;
  published: boolean;
  published_at: string | null;
  note: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};
const testimonial = (id: string, over: Partial<Testimonial> = {}): Testimonial => ({
  id,
  inbox_item_id: "c1",
  contact_id: null,
  text: "Best shop I know",
  author_name: "Fan Test",
  author_handle: "fan.test",
  platform: "bluesky",
  source_url: "https://example.test/c1",
  permission: "not_asked",
  published: false,
  published_at: null,
  note: null,
  created_by: "u-me",
  created_at: "2026-11-28T10:00:00Z",
  updated_at: "2026-11-28T10:00:00Z",
  ...over,
});

// A small in-memory brain: one comment, one mention and one DM, the Comments list and the
// testimonials made from them.
async function brain(page: Page, start: Testimonial[] = []) {
  const state = { rows: [item("c1", "comment", "Love this post", 5), item("c2", "comment", "Where is my refund?", 10), item("m1", "mention", "Thanks @alice for the tip", 25), item("d1", "dm", "Hi, can we talk?", 30)] as Row[], testimonials: start as Testimonial[], patched: [] as unknown[], added: [] as unknown[] };
  const quiet = (i: Row) => ["follow", "like", "repost"].includes(i.kind);
  const matching = (q: URLSearchParams) => {
    const kind = q.get("kind");
    return (i: Row) =>
      (kind === "comments" ? ["comment", "mention"].includes(i.kind) : kind ? i.kind === kind : !quiet(i)) && (!q.get("q") || i.text.toLowerCase().includes(q.get("q")!.toLowerCase()));
  };
  await page.route("**/auth/me", (route) => route.fulfill({ json: me }));
  await page.route("**/v1/connections", (route) => route.fulfill({ json: [account] }));
  await page.route(/\/v1\/social-sets$/, (route) => route.fulfill({ json: sets }));
  await page.route(/\/v1\/queues\/[^/]+$/, (route) => route.fulfill({ json: { time_zone: "Europe/Berlin", slots: [], updated_at: "" } }));
  await page.route(/\/v1\/inbox-items\/[^/]+\/automations$/, (route) => route.fulfill({ json: { automations: [] } }));
  await page.route(/\/v1\/inbox-items\/[^/]+\/(thread|actions)$/, (route) => route.fulfill({ status: 422, json: { error: "not_a_thread" } }));
  await page.route("**/v1/views?*", (route) => route.fulfill({ json: [] }));
  await page.route("**/v1/inboxes", (route) =>
    route.fulfill({ json: [{ id: "all", number: 1, name: "All", is_all: true, account_ids: [], filters: { kinds: [], keywords: [], unanswered: false }, created_at: "", updated_at: "", open_count: 3, open_dm_count: 1, open_comment_count: 2 }] }),
  );
  await page.route(/\/v1\/inboxes\/[^/]+\/items/, (route) => {
    const q = new URL(route.request().url()).searchParams;
    const match = matching(q);
    const rows = state.rows.filter((i) => match(i) && i.state === q.get("state"));
    return route.fulfill({ json: { items: rows.sort((a, b) => b.received_at.localeCompare(a.received_at)), next_cursor: null } });
  });
  await page.route(/\/v1\/inboxes\/[^/]+\/count/, (route) => {
    const q = new URL(route.request().url()).searchParams;
    return route.fulfill({ json: { count: state.rows.filter((i) => matching(q)(i) && i.state === q.get("state")).length } });
  });
  await page.route(/\/v1\/inbox-items\/[^/]+$/, (route) => {
    const id = new URL(route.request().url()).pathname.split("/")[3]!;
    const found = state.rows.find((i) => i.id === id);
    return found ? route.fulfill({ json: found }) : route.fulfill({ status: 404, json: { error: "not_found" } });
  });
  await page.route(/\/v1\/testimonials(\?.*)?$/, (route) => {
    if (route.request().method() !== "POST") return route.fulfill({ json: { items: state.testimonials, next_cursor: null } });
    const body = route.request().postDataJSON();
    state.added.push(body);
    const row = state.rows.find((i) => i.id === body.inbox_item_id);
    if (!row) return route.fulfill({ status: 404, json: { error: "not_found" } });
    if (row.kind !== "comment" && row.kind !== "mention") return route.fulfill({ status: 422, json: { error: "not_a_comment" } });
    if (state.testimonials.some((t) => t.inbox_item_id === row.id)) return route.fulfill({ status: 409, json: { error: "already_testimonial" } });
    const made = testimonial(`t${state.testimonials.length + 1}`, { inbox_item_id: row.id, text: body.text ?? row.text, author_name: row.author.name, author_handle: row.author.handle });
    state.testimonials = [made, ...state.testimonials];
    return route.fulfill({ status: 201, json: made });
  });
  await page.route(/\/v1\/testimonials\/[^/]+$/, (route) => {
    const id = new URL(route.request().url()).pathname.split("/")[3]!;
    const found = state.testimonials.find((t) => t.id === id);
    if (!found) return route.fulfill({ status: 404, json: { error: "not_found" } });
    if (route.request().method() === "DELETE") {
      state.testimonials = state.testimonials.filter((t) => t.id !== id);
      return route.fulfill({ status: 204 });
    }
    const body = route.request().postDataJSON();
    state.patched.push(body);
    // Brain's rule: nothing goes on the wall until its person said yes, and a permission that
    // moves away from granted takes it off by itself.
    const permission = body.permission ?? found.permission;
    if (body.published === true && permission !== "granted")
      return route.fulfill({ status: 422, json: { error: "not_granted" } });
    Object.assign(found, body);
    if (body.published !== undefined || body.permission !== undefined) {
      found.published = found.published && permission === "granted";
      found.published_at = found.published ? "2026-11-29T09:00:00Z" : null;
    }
    return route.fulfill({ json: found });
  });
  return state;
}

const list = (page: Page) => page.locator('ul[aria-label="Items"] > li:visible, ul[aria-label="Comments"] > li:visible');

test("a comment becomes a testimonial from the Comments reader", async ({ page }) => {
  const b = await brain(page);
  await page.goto("/comments?item=c1");
  await expect(page.getByRole("heading", { name: "Fan Test" })).toBeVisible();
  // Add as testimonial sits in the reader's Actions menu.
  await page.getByRole("region", { name: "Item" }).getByRole("button", { name: /^Actions for / }).click();
  await page.getByRole("button", { name: "Add as testimonial" }).click();
  await expect(page.getByText("Added to Testimonials.")).toBeVisible();
  await expect(page.getByRole("link", { name: "In Testimonials" })).toBeVisible();
  expect(b.added).toEqual([{ inbox_item_id: "c1" }]);

  await page.goto("/testimonials");
  const cards = page.locator('ul[aria-label="Testimonials"] > li');
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText("Love this post");
  await expect(cards.first()).toContainText("Fan Test (@fan.test) on Bluesky");
  await expect(cards.first().getByLabel("Permission")).toHaveValue("not_asked");
  await expect(cards.first().getByRole("link", { name: /View on Bluesky/ })).toHaveAttribute("href", "https://example.test/c1");
});

test("the permission control records an answer and only granted ones offer Post it", async ({ page }) => {
  const b = await brain(page, [testimonial("t1"), testimonial("t2", { id: "t2", inbox_item_id: "m1", text: "Thanks @acme", permission: "declined" })]);
  await page.goto("/testimonials");
  const cards = page.locator('ul[aria-label="Testimonials"] > li');
  const first = cards.first();
  await expect(first.getByRole("button", { name: "Post it" })).toHaveCount(0);
  await expect(first).toContainText("Ask before you reuse it.");
  await first.getByLabel("Permission").selectOption("granted");
  await expect(page.getByText("Marked granted.")).toBeVisible();
  expect(b.patched).toEqual([{ permission: "granted" }]);
  await expect(first).toContainText("They said yes to it being reused.");
  await expect(first.getByRole("button", { name: "Post it" })).toBeVisible();

  // The filter says what each answer holds.
  await expect(cards).toHaveCount(2);
  await page.getByRole("button", { name: "Declined", exact: true }).click();
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText("Thanks @acme");
  await page.getByRole("button", { name: "Not asked", exact: true }).click();
  await expect(page.getByText("No testimonial is waiting for an answer.")).toBeVisible();
  await page.getByRole("button", { name: "All", exact: true }).click();
  await expect(cards).toHaveCount(2);
});

test("Post it opens the composer with the quote and the attribution, and sends nothing", async ({ page }) => {
  const b = await brain(page, [testimonial("t1", { permission: "granted" })]);
  const posts: unknown[] = [];
  await page.route("**/v1/posts", (route) => {
    posts.push(route.request().postDataJSON());
    return route.fulfill({ status: 201, json: { id: "p1" } });
  });
  await page.goto("/testimonials");
  await page.getByRole("button", { name: "Post it" }).click();
  await expect(page).toHaveURL(/\/posts\/new\?testimonial=t1$/);
  const body = page.getByLabel("Post", { exact: true });
  await expect(body).toHaveValue('"Best shop I know"\nFan Test (@fan.test) on Bluesky');
  expect(b.patched).toEqual([]);
  expect(posts).toEqual([]);
});

test("an empty Testimonials page says where one comes from", async ({ page }) => {
  await brain(page);
  await page.goto("/testimonials");
  await expect(page.getByText("No testimonials yet")).toBeVisible();
  await expect(page.getByRole("link", { name: "Open Comments" })).toHaveAttribute("href", "/t/acme22/comments");
  // The empty page says the permission rule too, in the page's own words.
  await expect(page.locator("p.hint").filter({ hasText: "Only use a testimonial in your own posts once its person has said yes." })).toHaveCount(1);
  await expect(list(page)).toHaveCount(0);
});

test("the export downloads the granted ones by default, and the whole filter only when asked", async ({ page }) => {
  const b = await brain(page, [
    testimonial("t1", { permission: "granted" }),
    testimonial("t2", { inbox_item_id: "m1", text: 'Great, "really"\nthanks', permission: "not_asked" }),
    testimonial("t3", { inbox_item_id: "c2", text: "Refund denied", permission: "declined" }),
  ]);
  await page.goto("/testimonials");
  const header = "quote,author_name,author_handle,platform,source_url,permission,note,created_at";

  // The default file: granted only, though the page shows all three.
  const first = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export granted to CSV" }).click();
  const file = await first;
  expect(file.suggestedFilename()).toBe("testimonials-granted.csv");
  expect(readFileSync((await file.path())!, "utf8")).toBe(
    `${header}\r\nBest shop I know,Fan Test,fan.test,bluesky,https://example.test/c1,granted,,2026-11-28T10:00:00Z\r\n`,
  );

  // The asked-for file: every row the filter shows, its name saying so.
  const second = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export shown to CSV, including not-asked and declined" }).click();
  const whole = await second;
  expect(whole.suggestedFilename()).toBe("testimonials-including-not-asked-and-declined.csv");
  const rows = readFileSync((await whole.path())!, "utf8").trimEnd().split("\r\n");
  expect(rows).toHaveLength(4);
  expect(rows[0]).toBe(header);
  // A comma, a newline and a double quote survive as one quoted cell.
  expect(rows[2]).toBe('"Great, ""really""\nthanks",Fan Test,fan.test,bluesky,https://example.test/c1,not_asked,,2026-11-28T10:00:00Z');
  expect(rows[3]).toContain("Refund denied");

  // A filter narrows both files.
  await page.getByRole("button", { name: "Not asked", exact: true }).click();
  await expect(page.getByRole("button", { name: "Export granted to CSV" })).toBeDisabled();
  const third = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export shown to CSV, including not-asked and declined" }).click();
  const narrowed = readFileSync((await (await third).path())!, "utf8").trimEnd().split("\r\n");
  expect(narrowed).toHaveLength(2);
  expect(narrowed[1]).toContain("Great, ");
  expect(b.patched).toEqual([]);
});

test("a granted testimonial copies a paragraph for a newsletter", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await brain(page, [
    testimonial("t1", { permission: "granted" }),
    testimonial("t2", { inbox_item_id: "m1", text: "Thanks @acme", permission: "declined" }),
  ]);
  await page.goto("/testimonials");
  const cards = page.locator('ul[aria-label="Testimonials"] > li');
  await expect(cards.first().getByRole("button", { name: "Copy for newsletter" })).toBeVisible();
  await expect(cards.nth(1).getByRole("button", { name: "Copy for newsletter" })).toHaveCount(0);

  await cards.first().getByRole("button", { name: "Copy for newsletter" }).click();
  await expect(page.getByText("Newsletter paragraph copied.")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    'Fan Test (@fan.test) on Bluesky said it: "Best shop I know"',
  );
});

test("a granted testimonial goes on the public wall and off again", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const b = await brain(page, [
    testimonial("t1", { permission: "granted" }),
    testimonial("t2", { inbox_item_id: "m1", text: "Thanks @acme", permission: "declined" }),
  ]);
  await page.goto("/testimonials");
  const cards = page.locator('ul[aria-label="Testimonials"] > li');
  const granted = cards.first();
  const declined = cards.nth(1);

  // The wall of this team: its code, since it has no address of its own.
  await expect(page.getByRole("link", { name: "View your wall" })).toHaveAttribute("href", "/wall/acme22");
  await expect(granted.getByRole("link", { name: /See your wall/ })).toHaveAttribute("href", "/wall/acme22");
  await page.getByRole("button", { name: "Copy wall link" }).click();
  await expect(page.getByText("Wall link copied.")).toBeVisible();
  // The origin comes from the page, so a suite on another port (another checkout holding 3000) still passes.
  const origin = new URL(page.url()).origin;
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`${origin}/wall/acme22`);

  // Off the wall until the box is ticked.
  const box = granted.getByRole("checkbox", { name: "Show on your public wall" });
  await expect(box).not.toBeChecked();
  await expect(granted).toContainText("Off your wall. Tick it to show the quote, their name and their network there.");
  await box.click();
  await expect(page.getByText("On your public wall.")).toBeVisible();
  expect(b.patched).toEqual([{ published: true }]);
  await expect(box).toBeChecked();
  await expect(granted).toContainText("On your wall now, with their name and network.");

  // A quote whose person said no cannot go on it, and says so.
  await expect(declined.getByRole("checkbox", { name: "Show on your public wall" })).toBeDisabled();
  await expect(declined).toContainText("Not on your wall: only a quote they agreed to can be.");

  // Revoked: the permission takes it off the wall by itself, and the switch stops.
  await granted.getByLabel("Permission").selectOption("declined");
  await expect(page.getByText("Marked declined.")).toBeVisible();
  await expect(box).not.toBeChecked();
  await expect(box).toBeDisabled();
  await expect(granted).toContainText("Not on your wall: only a quote they agreed to can be.");
  expect(b.patched.at(-1)).toEqual({ permission: "declined" });

  // Off again by hand.
  await granted.getByLabel("Permission").selectOption("granted");
  await expect(box).toBeEnabled();
  await box.click();
  await expect(page.getByText("On your public wall.")).toBeVisible();
  await box.click();
  await expect(page.getByText("Off your wall.", { exact: true })).toBeVisible();
  expect(b.patched.slice(-3)).toEqual([{ permission: "granted" }, { published: true }, { published: false }]);
});
