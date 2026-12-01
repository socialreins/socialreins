// Records the Comments and Inbox demo clip against a mocked brain.
//
//   BRAIN_URL=http://localhost:8080 npm run build
//   BRAIN_URL=http://localhost:8080 npx next start -p 3100
//   node tests/demo/record.mjs            (DEMO_BASE_URL to point elsewhere)
//
// The recording is 1280 by 800, the size tests/demo/clip.sh trims and encodes to 1280 by 720.
// Every person, handle and order below is made up: the clip has no real account or customer in it.
import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import path from "node:path";

const BASE = process.env.DEMO_BASE_URL ?? "http://localhost:3100";
const RAW = path.resolve("test-results/demo");
const SHOTS = process.env.DEMO_SHOTS === "1" ? path.resolve("test-results/demo-shots") : null;

const TEAM = { id: "t1", name: "Northlight Studio", code: "n8k2p1", slug: "northlight", role: "owner" };
const me = { id: "u-me", email: "sam@northlight.example", name: "Sam", username: null, current_team: TEAM };
const members = [
  { id: "u-me", name: "Sam", email: "sam@northlight.example", role: "owner", joined_at: "2026-09-02T09:00:00Z" },
  { id: "u-ada", name: "Ada", email: "ada@northlight.example", role: "member", joined_at: "2026-09-10T09:00:00Z" },
];

const account = (id, provider, handle, name) => ({
  id,
  provider,
  external_id: id,
  handle,
  display_name: name,
  avatar_url: null,
  token_expires_at: null,
  set_ids: ["studio"],
  dm_access: true,
  created_at: "2026-09-02T09:00:00Z",
});
const accounts = [
  account("ig1", "instagram", "northlight.studio", "Northlight Studio"),
  account("fb1", "facebook", "northlightstudio", "Northlight Studio"),
  account("bs1", "bluesky", "northlight.bsky.social", "Northlight Studio"),
];
const sets = [{ id: "studio", name: "Studio", is_default: true, account_ids: ["ig1", "fb1", "bs1"], account_count: 3, created_at: "", deleted_at: null }];

const ago = (minutes) => new Date(Date.now() - minutes * 60_000).toISOString();
let counter = 0;
const item = (id, accountId, platform, kind, author, text, minutes, extra = {}) => ({
  id,
  // Numbers are what an address may hold: one number per item, never shared between two.
  number: (counter += 1),
  social_account_id: accountId,
  platform,
  kind,
  remote_id: `demo-${id}`,
  remote_url: kind === "dm" ? null : `https://example.test/${id}`,
  parent_remote_id: null,
  root_remote_id: null,
  convo_id: kind === "dm" ? "convo-maya" : null,
  post_id: null,
  // One person keeps the same author id across their comments and DMs, as brain keeps it.
  author: { id: `a-${author[0]}`, handle: author[0], name: author[1], avatar_url: null },
  text,
  received_at: ago(minutes),
  state: "open",
  replied_at: null,
  replies: [],
  assigned_to: null,
  contact_tags: [],
  ai_draft: null,
  conversation: null,
  ...extra,
});

// The studio's open comments and DMs: a few of each, so the list reads like a small shop's day.
const seed = () => [
  item("c1", "ig1", "instagram", "comment", ["owen.marsh", "Owen Marsh"], "Do you ship to Ireland? I would love the olive tote for a birthday on the 14th.", 4, { post_id: "post-211" }),
  item("c2", "ig1", "instagram", "comment", ["priya.nair", "Priya Nair"], "The stoneware mugs are back? Ordering two tonight.", 11),
  item("c3", "fb1", "facebook", "comment", ["tomas.berg", "Tomas Berg"], "Collected my order this morning. The packaging is beautiful, thank you.", 27),
  item("c4", "bs1", "bluesky", "mention", ["june.okafor", "June Okafor"], "Picked up the linen tote at the Saturday market. Still using it every day.", 48),
  item("d1", "ig1", "instagram", "dm", ["maya.chen", "Maya Chen"], "Hi! I ordered the small stoneware mug last week. Could I add a second one to the same order?", 36, { convo_id: "convo-maya" }),
  item("d2", "ig1", "instagram", "dm", ["maya.chen", "Maya Chen"], "Happy to pay the difference, and there is no rush.", 34, { convo_id: "convo-maya" }),
  item("d3", "ig1", "instagram", "dm", ["leo.fischer", "Leo Fischer"], "Is the olive tote in the shop this weekend? I am nearby on Saturday.", 95, { convo_id: "convo-leo" }),
];

const post = {
  id: "post-211",
  number: 211,
  body: "New in: the olive tote, in washed linen.",
  platform: "instagram",
};

const quiet = (i) => ["follow", "like", "repost"].includes(i.kind);
const threadOf = (i) => (i.kind === "dm" ? `${i.social_account_id}:${i.author.id}` : i.id);

async function brain(page) {
  const state = { rows: seed(), tasks: [], asked: [], replies: [] };
  const matches = (q) => {
    const kind = q.get("kind");
    // Comments sends networks and accounts as lists, the Inbox menues send one of each.
    const networks = (q.get("platforms") ?? q.get("platform"))?.split(",");
    const accountIds = (q.get("account_ids") ?? q.get("account_id"))?.split(",");
    const search = q.get("q")?.toLowerCase();
    return (i) =>
      (kind === "activity" ? quiet(i) : kind === "comments" ? ["comment", "mention"].includes(i.kind) : kind ? i.kind === kind : !quiet(i)) &&
      (!networks || networks.includes(i.platform)) &&
      (!accountIds || accountIds.includes(i.social_account_id)) &&
      (!search || i.text.toLowerCase().includes(search));
  };
  const dms = (i) => state.rows.filter((r) => r.kind === "dm" && threadOf(r) === threadOf(i)).sort((a, b) => a.received_at.localeCompare(b.received_at));

  await page.route("**/auth/me", (route) => route.fulfill({ json: me }));
  await page.route("**/v1/team/members", (route) => route.fulfill({ json: members }));
  await page.route("**/v1/connections", (route) => route.fulfill({ json: accounts }));
  await page.route(/\/v1\/social-sets$/, (route) => route.fulfill({ json: sets }));
  await page.route(/\/v1\/posts\/[^/]+$/, (route) => route.fulfill({ json: post }));
  await page.route("**/v1/views?*", (route) => route.fulfill({ json: [] }));
  await page.route("**/v1/contact-tags", (route) => route.fulfill({ json: [] }));
  await page.route("**/v1/automations", (route) => route.fulfill({ json: [] }));
  await page.route(/\/v1\/inbox-items\/[^/]+\/automations$/, (route) => route.fulfill({ json: { automations: [] } }));

  await page.route("**/v1/inboxes", (route) => {
    if (route.request().method() === "POST") return route.fulfill({ status: 201, json: {} });
    const open = (i) => state.rows.filter((r) => r.state === "open" && !quiet(r) && i(r)).length;
    return route.fulfill({
      json: [
        {
          id: "all",
          number: 1,
          name: "All",
          is_all: true,
          account_ids: [],
          filters: { kinds: [], keywords: [], unanswered: false },
          created_at: "",
          updated_at: "",
          open_count: open(() => true),
          open_dm_count: open((r) => r.kind === "dm"),
          open_comment_count: open((r) => r.kind !== "dm"),
        },
      ],
    });
  });

  await page.route(/\/v1\/inboxes\/[^/]+\/items/, (route) => {
    const q = new URL(route.request().url()).searchParams;
    state.asked.push(q);
    const match = matches(q);
    if (q.get("kind") === "activity") return route.fulfill({ json: { items: [], next_cursor: null } });
    const rows = state.rows.filter(match).flatMap((i) => {
      if (i.kind !== "dm" || q.get("group") !== "conversations") return i.state === q.get("state") ? [{ ...i, conversation: null }] : [];
      const all = dms(i);
      const open = all.filter((r) => r.state === "open").length;
      if (all.at(-1) !== i || (open > 0 ? "open" : "done") !== q.get("state")) return [];
      return [{ ...i, conversation: { count: all.length, open_count: open, first_at: all[0].received_at, last_at: i.received_at } }];
    });
    return route.fulfill({ json: { items: rows.sort((a, b) => b.received_at.localeCompare(a.received_at)), next_cursor: null } });
  });
  await page.route(/\/v1\/inboxes\/[^/]+\/count(\?.*)?$/, (route) => {
    const q = new URL(route.request().url()).searchParams;
    const match = matches(q);
    const wanted = q.get("state");
    return route.fulfill({ json: { count: state.rows.filter((i) => match(i) && (!wanted || i.state === wanted)).length } });
  });

  const idOf = (url) => new URL(url).pathname.split("/")[3];
  // An address may name the item by its id or by its number.
  const find = (url) => {
    const id = idOf(url);
    return state.rows.find((i) => i.id === id || String(i.number) === id);
  };
  await page.route(/\/v1\/inbox-items\/[^/]+$/, (route) => {
    const found = find(route.request().url());
    if (!found) return route.fulfill({ status: 404, json: { error: "not_found" } });
    if (route.request().method() === "PATCH") {
      const body = route.request().postDataJSON();
      if ("state" in body) found.state = body.state;
      if ("assigned_to" in body) found.assigned_to = body.assigned_to ? { id: body.assigned_to, name: "Sam" } : null;
    }
    return route.fulfill({ json: found });
  });
  await page.route(/\/v1\/inbox-items\/[^/]+\/conversation(\?.*)?$/, (route) => {
    const found = find(route.request().url());
    if (!found || found.kind !== "dm") return route.fulfill({ status: 422, json: { error: "not_a_conversation" } });
    return route.fulfill({ json: { items: dms(found), has_more: false } });
  });
  await page.route(/\/v1\/inbox-items\/[^/]+\/thread$/, (route) => route.fulfill({ json: { posts: [], truncated: false } }));
  await page.route(/\/v1\/inbox-items\/[^/]+\/actions$/, (route) =>
    route.fulfill({ json: { viewer: { liked: false, reposted: false, following: false, blocking: false, muted: false, thread_muted: false }, viewer_error: null, convo: null, hidden: false, log: [] } }),
  );
  await page.route(/\/v1\/inbox-items\/[^/]+\/reply$/, (route) => {
    const found = find(route.request().url());
    const body = route.request().postDataJSON();
    state.replies.push({ id: found.id, body });
    found.replied_at = new Date().toISOString();
    found.replies = [...found.replies, { id: `r${state.replies.length}`, kind: found.kind === "dm" ? "dm" : "public", text: body.text, remote_id: null, remote_url: null, sent_by: "u-me", automation_id: null, created_at: found.replied_at }];
    return route.fulfill({ status: 201, json: found });
  });

  await page.route(/\/v1\/tasks(\?.*)?$/, (route) => {
    if (route.request().method() === "POST") {
      const body = route.request().postDataJSON();
      const made = {
        id: `task${state.tasks.length + 1}`,
        title: body.title,
        notes: body.notes ?? null,
        status: "open",
        assignee_id: body.assignee_id ?? null,
        due_at: body.due_at ?? null,
        inbox_item_id: body.inbox_item_id ?? null,
        post_id: null,
        created_by: "u-me",
        created_at: ago(0),
        updated_at: ago(0),
        completed_at: null,
      };
      state.tasks = [made, ...state.tasks];
      return route.fulfill({ status: 201, json: made });
    }
    return route.fulfill({ json: { items: state.tasks, next_cursor: null } });
  });
  return state;
}

// A deliberate pause, so the clip reads like someone using the product rather than a speed run.
const beat = (page, ms = 700) => page.waitForTimeout(ms);
const shot = async (page, name) => {
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
};

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1280, height: 800 },
  recordVideo: { dir: RAW, size: { width: 1280, height: 800 } },
  timezoneId: "Europe/Berlin",
  colorScheme: "light",
});
if (SHOTS) await mkdir(SHOTS, { recursive: true });
const page = await context.newPage();
await brain(page);

// The 1280 by 800 frame keeps the app's own proportions, then the bottom 80 pixels (empty canvas)
// are cropped away when the clip is encoded. zoom fits the whole app in the 1280 by 720 that stays.
await page.addInitScript(() => {
  const style = document.createElement("style");
  style.textContent = "html { zoom: 0.9; }";
  document.documentElement.appendChild(style);
});
// Only comments and mentions, so the Comments page is the page being shown.
await page.goto(`${BASE}/t/northlight/comments?kind=comments`);
await page.getByRole("listitem").first().waitFor();
await beat(page, 2400);
await shot(page, "01-comments");

// Filter by one network: the panel's Networks group, then Instagram.
const panel = page.getByRole("complementary", { name: "Views and filters" });
await panel.getByText("Networks", { exact: true }).click();
await beat(page, 900);
await page.getByRole("checkbox", { name: "Instagram" }).click();
await page.waitForURL(/network=instagram/);
await beat(page, 2100);
await shot(page, "02-filtered");

// Open a comment. Clicking the row's link, not a keyboard shortcut, reads as a person using it.
const row = page.getByRole("listitem").filter({ hasText: "Do you ship to Ireland?" });
await row.getByRole("link").first().click();
await page.getByRole("region", { name: "Item" }).getByText("Do you ship to Ireland?").first().waitFor();
await beat(page, 2300);
await shot(page, "03-comment-open");

// Reply publicly, typed at a human pace.
const reply = page.getByRole("textbox", { name: "Reply publicly" });
await reply.click();
await beat(page, 500);
await reply.pressSequentially("Hi Owen, yes, we ship to Ireland. Orders placed before noon go out the same day, so it will arrive well before the 14th.", { delay: 16 });
await beat(page, 1200);
await shot(page, "04-reply-typed");
await page.getByRole("button", { name: "Reply publicly" }).click();
await page.getByText("Reply sent.").waitFor();
await beat(page, 2000);
await shot(page, "05-replied");

// A task from the comment, from the reader's Actions menu: the dialog opens with the comment's own words.
await page.getByRole("region", { name: "Item" }).getByRole("button", { name: /^Actions for / }).click();
await beat(page, 900);
await page.getByRole("button", { name: "Create task" }).click();
const dialog = page.getByRole("dialog");
await dialog.getByLabel("Title").waitFor();
await beat(page, 1000);
// The dialog starts with the comment's own words; the title becomes the job to do.
await dialog.getByLabel("Title").fill("Reserve the olive tote for Owen");
await beat(page, 900);
await shot(page, "06-task-dialog");
await dialog.getByLabel("Assignee").selectOption({ label: "Ada" });
await beat(page, 900);
await dialog.getByRole("button", { name: "Create task" }).click();
await page.getByText("Task created.").waitFor();
await beat(page, 2100);
await shot(page, "07-task-created");

// Then the Inbox, a DM conversation, and a reply in it.
await page.getByRole("navigation", { name: "App" }).getByRole("link", { name: "Inbox" }).click();
await page.waitForURL(/\/inbox/);
const dmRow = page.getByRole("listitem").filter({ hasText: "Maya Chen" });
await dmRow.waitFor();
await beat(page, 2300);
await shot(page, "08-inbox");
await dmRow.getByRole("link").first().click();
await page.getByRole("region", { name: "Item" }).getByText("Could I add a second one").first().waitFor();
await beat(page, 2600);
await shot(page, "09-dm-open");

const dm = page.getByRole("textbox", { name: "Send DM" });
await dm.click();
await beat(page, 500);
await dm.pressSequentially("Of course, Maya. I have added a second mug to your order and sent a payment link for the difference. It ships tomorrow morning.", { delay: 16 });
await beat(page, 1300);
await shot(page, "10-dm-typed");
await page.getByRole("button", { name: "Send DM" }).click();
await page.getByText("Sending...").waitFor();
await beat(page, 2400);
await shot(page, "11-dm-sent");
await beat(page, 2600);

const video = page.video();
await context.close();
await browser.close();
if (video) console.log(await video.path());
