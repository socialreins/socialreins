import { expect, test, type BrowserContext, type Page } from "./brain";
import { queueReplies } from "./reply-queue";

// Text typed and not saved: it outlives a page the browser threw away and a walk through the app, comes back only to the person,
// team and conversation it was typed for, and never without saying so.
const teams = {
  acme: { id: "t1", name: "Acme", code: "acme22", role: "owner", public_pages: true, newsletter: true, newsletter_sender: { name: "Acme", address: "12 Mill Lane" } },
  other: { id: "t2", name: "Other", code: "other2", role: "owner", public_pages: true, newsletter: true, newsletter_sender: { name: "Other", address: "13 Mill Lane" } },
};
const at = "2026-10-01T10:00:00Z";
const account = (id: string, provider: string) => ({ id, provider, external_id: id, handle: `acme.${provider}`, display_name: "Acme", avatar_url: null, token_expires_at: null, set_ids: ["d", "s1"], dm_access: true, created_at: at });
const item = (id: string, kind: "dm" | "comment", who: string, text: string) => ({
  id, social_account_id: "c1", platform: "bluesky", kind, remote_id: id, remote_url: null, parent_remote_id: null, root_remote_id: null, convo_id: null, post_id: null,
  author: { id: `did:${who}`, handle: `${who.toLowerCase()}.example`, name: who, avatar_url: null }, text, received_at: at, state: "open",
  replied_at: null as string | null, replies: [] as unknown[], read_by_them_at: null, reactions: [], assigned_to: null, contact_tags: [],
});
const post = (id: string, extra: Record<string, unknown> = {}) => ({
  id, social_set_id: "d", platform: "bluesky", body: `Body of ${id}`, media: [], thread: [], status: "draft", scheduled_at: null, published_at: null, error: null,
  created_by: "u-me", created_at: at, updated_at: at, targets: [], lists: [], group_id: null, ...extra,
});

// A small in-memory brain, shared by every tab of the test. `writes` is every call that is not a read.
function memory() {
  return {
    me: { id: "u-me", email: "me@example.com", name: "Me" },
    team: teams.acme as (typeof teams)["acme"],
    signedOut: false,
    writes: [] as { call: string; body: Record<string, unknown> | null }[],
    posts: [post("p1", { status: "draft" })] as ReturnType<typeof post>[],
    networks: ["bluesky"],
    sets: [["d", "All sets"], ["s1", "Clients"]],
    items: [item("i1", "dm", "Bob", "Can we talk?"), item("i2", "dm", "Cara", "Are you open?"), item("i3", "comment", "Dana", "What is the price?")],
    // What the next save of a post, broadcast or newsletter does instead of working.
    save: "works" as "works" | "refused" | "hangs",
  };
}
type Memory = ReturnType<typeof memory>;

async function brain(page: Page, state: Memory = memory()) {
  await page.addInitScript(() => {
    localStorage.setItem("passkey-prompt-snoozed-at", String(Date.now()));
    for (const g of ["Publish", "Engage", "Workspace", "Audience", "More"]) localStorage.setItem(`sidebar-group:${g}`, "open");
  });
  await page.route("**/auth/me", (r) => (state.signedOut ? r.fulfill({ status: 401, json: { error: "unauthorized" } }) : r.fulfill({ json: { ...state.me, username: null, current_team: state.team } })));
  await page.route("**/auth/logout", (r) => {
    state.signedOut = true;
    return r.fulfill({ status: 204 });
  });
  await page.route("**/auth/passkeys", (r) => r.fulfill({ json: [] }));
  await page.route(/\/v1\//, async (r) => {
    const { pathname, searchParams } = new URL(r.request().url());
    const method = r.request().method();
    const path = pathname.slice(pathname.indexOf("/v1/") + 3);
    if (method !== "GET") {
      state.writes.push({ call: `${method} ${path}`, body: r.request().postDataJSON() });
      if (method === "POST" && /^\/(posts|post-groups|broadcasts|newsletters)$/.test(path)) {
        const how = state.save;
        state.save = "works";
        if (how === "refused") return r.fulfill({ status: 500, json: { error: "server_error" } });
        if (how === "hangs") return;
        const body = r.request().postDataJSON();
        if (path === "/post-groups") {
          const made = (body.platforms as string[]).map((platform, i) => post(`p${state.posts.length + 1 + i}`, { ...body, platform, group_id: "g1" }));
          state.posts.push(...made);
          return r.fulfill({ status: 201, json: { id: "g1", posts: made } });
        }
        if (path === "/posts") {
          const made = post(`p${state.posts.length + 1}`, { ...body, status: body.scheduled_at || body.queue ? "scheduled" : "draft", scheduled_at: body.queue ? "2030-01-01T10:00:00Z" : body.scheduled_at });
          state.posts.push(made);
          return r.fulfill({ status: 201, json: made });
        }
        const counts = { total: 0, sent: 0, skipped: 0, failed: 0, pending: 0 };
        return r.fulfill({ status: 201, json: { id: "made", status: "draft", pause_reason: null, tested_at: null, counts, created_by: "u-me", created_at: at, started_at: null, finished_at: null, ...body } });
      }
    }
    if (path === "/social-sets") return r.fulfill({ json: state.sets.map(([id, name]) => ({ id, name, is_default: id === "d", account_ids: ["c1", "c2"], account_count: 2, created_at: at, deleted_at: null })) });
    if (path === "/connections") return r.fulfill({ json: state.networks.map((n, i) => account(`c${i + 1}`, n)) });
    if (path === "/teams") return r.fulfill({ json: Object.values(teams) });
    if (path === "/contact-tags") return r.fulfill({ json: [{ tag: "vip", count: 20 }] });
    if (path === "/subscribers") return r.fulfill({ json: { subscribers: [] } });
    if (/\/queue$/.test(path)) return r.fulfill({ json: { time_zone: "Europe/Berlin", slots: [{ day: 1, time: "10:00" }], next: ["2030-01-01T10:00:00Z"] } });
    if (path === "/inboxes") return r.fulfill({ json: [{ id: "all", name: "All", is_all: true, account_ids: [], filters: { kinds: [], keywords: [], unanswered: false }, created_at: at, updated_at: at, open_count: 3, open_dm_count: 2, open_comment_count: 1 }] });
    if (/^\/inboxes\/[^/]+\/count/.test(path)) return r.fulfill({ json: { count: 1 } });
    if (/^\/inboxes\/[^/]+\/items/.test(path)) {
      const dm = searchParams.get("kind") === "dm";
      const items = state.items.filter((i) => (i.kind === "dm") === dm && i.state === (searchParams.get("state") ?? "open"));
      return r.fulfill({ json: { items: items.map((i) => ({ ...i, conversation: dm ? { count: 1, open_count: 1, first_at: at, last_at: at } : null })), next_cursor: null } });
    }
    const [, id, what] = /^\/inbox-items\/([^/]+)(?:\/([^/]+))?$/.exec(path) ?? [];
    if (id) {
      const found = state.items.find((i) => i.id === id);
      if (!found) return r.fulfill({ status: 404, json: { error: "not_found" } });
      if (what === "conversation") return r.fulfill({ json: { items: [found], has_more: false } });
      if (what === "thread") return r.fulfill({ json: { posts: [], truncated: false } });
      if (what === "automations") return r.fulfill({ json: { automations: [] } });
      if (what === "actions") return r.fulfill({ json: { viewer: {}, viewer_error: null, convo: null, hidden: false, log: [] } });
      return r.fulfill({ json: found });
    }
    if (/^\/posts\/[^/]+\/publish$/.test(path)) return r.fulfill({ status: 429, json: { error: "publish_quota" } });
    if (/^\/posts\/[^/]+\/page$/.test(path)) return r.fulfill({ json: { enabled: false, details: "" } });
    const one = /^\/posts\/([^/]+)/.exec(path)?.[1];
    if (one) return r.fulfill({ json: state.posts.find((p) => p.id === one) ?? state.posts[0] });
    if (path === "/posts") return r.fulfill({ json: searchParams.get("group_id") ? [] : state.posts });
    if (/^\/(contacts|testimonials)/.test(path)) return r.fulfill({ json: { items: [], next_cursor: null } });
    if (/^\/newsletters\/|^\/broadcasts\//.test(path)) return r.fulfill({ status: 404, json: { error: "not_found" } });
    return r.fulfill({ json: [] });
  });
  await queueReplies(page, /\/v1\/inbox-items\/[^/]+\/reply-jobs$/, (r) => {
    const found = state.items.find((i) => i.id === new URL(r.request().url()).pathname.split("/").at(-2))!;
    state.writes.push({ call: `reply ${found.id}`, body: r.request().postDataJSON() });
    Object.assign(found, { state: "done", replied_at: at, replies: [{ id: "r1", kind: "dm", text: r.request().postDataJSON().text, remote_id: null, remote_url: null, sent_by: "u-me", automation_id: null, created_at: at }] });
    return r.fulfill({ status: 201, json: found });
  });
  return state;
}

// By role and visible: Next keeps pages that were left in the document, hidden, and a kept page's label can name the same id twice.
const seen = (page: Page, name: RegExp) => page.getByRole("textbox", { name }).filter({ visible: true });
const places = {
  "a new post": { url: "/posts/new", box: (p: Page) => seen(p, /^Post( Post)*$/), says: "Your unsaved post is back." },
  "a new broadcast": { url: "/broadcasts/new", box: (p: Page) => seen(p, /^(Message ?)+$/), says: "Your unsaved broadcast is back." },
  "a new newsletter": { url: "/newsletters/new", box: (p: Page) => seen(p, /^(Newsletter ?)+$/), says: "Your unsaved newsletter is back." },
  "a DM reply": { url: "/inbox?item=i1", box: (p: Page) => seen(p, /Send DM/), says: "Your unsent reply is back." },
  "a comment reply": { url: "/comments?item=i3", box: (p: Page) => seen(p, /Reply publicly/), says: "Your unsent reply is back." },
};
const back = (page: Page) => page.getByRole("status").filter({ visible: true, hasText: /^Your uns(aved|ent) \w+ is back/ });
const discard = (page: Page) => back(page).getByRole("button", { name: "Discard" });
const stored = (page: Page) => page.evaluate(() => Object.entries({ ...sessionStorage }).filter(([k]) => k.startsWith("kept:")));
const keeps = (page: Page, words: string) => expect.poll(async () => JSON.stringify(await stored(page))).toContain(words);
const link = (page: Page, to: string) => page.getByRole("navigation", { name: "App" }).locator(`a[href$="/${to}"]`).first();

// More pages than Next keeps.
async function away(page: Page) {
  for (const to of ["library", "lists", "tasks", "contacts"]) {
    await link(page, to).click();
    await expect(page).toHaveURL(new RegExp(`/${to}$`));
    await expect(page.locator("h1").filter({ visible: true }).first()).toBeVisible();
  }
}
async function andBack(page: Page) {
  for (const to of ["tasks", "lists", "library"]) {
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`/${to}$`));
  }
  await page.goBack();
}

for (const [name, place] of Object.entries(places)) {
  test(`${name}: what was typed is back after a reload, and says so`, async ({ page }) => {
    await brain(page);
    await page.goto(place.url);
    await place.box(page).fill("Typed for ten minutes");
    await expect(back(page)).toHaveCount(0);
    await page.reload();
    await expect(place.box(page)).toHaveValue("Typed for ten minutes");
    await expect(back(page)).toContainText(place.says);
  });

  test(`${name}: what was typed is back after four other pages, and says so`, async ({ page }) => {
    await brain(page);
    await page.goto(place.url);
    await place.box(page).fill("Typed for ten minutes");
    await away(page);
    await andBack(page);
    await expect(place.box(page)).toHaveValue("Typed for ten minutes");
    await expect(back(page)).toContainText(place.says);
  });
}

const forms = {
  "a new post": { ...places["a new post"], save: "Save draft", call: "POST /posts", saved: /\/posts\/p2$/ },
  "a new broadcast": { ...places["a new broadcast"], save: "Save draft", call: "POST /broadcasts", saved: /\/broadcasts\/made$/ },
  "a new newsletter": { ...places["a new newsletter"], save: "Save draft", call: "POST /newsletters", saved: /\/newsletters\/made$/ },
};
for (const [name, form] of Object.entries(forms)) {
  test(`${name}: Discard and a save each end it, and nothing is sent by itself`, async ({ page }) => {
    const b = await brain(page);
    const button = page.getByRole("button", { name: form.save }).filter({ visible: true });
    await page.goto(form.url);
    await form.box(page).fill("Old words");
    await page.reload();
    await expect(form.box(page)).toHaveValue("Old words");
    await discard(page).click();
    await expect(form.box(page)).toHaveValue("");
    await expect(back(page)).toHaveCount(0);
    expect(await stored(page)).toEqual([]);
    await page.reload();
    await expect(form.box(page)).toBeVisible();
    await expect(form.box(page)).toHaveValue("");

    await form.box(page).fill("New words");
    if (name === "a new broadcast") {
      await seen(page, /^Name/).fill("Offer");
      await page.getByRole("combobox", { name: "Send to everyone tagged" }).selectOption("vip");
    }
    if (name === "a new newsletter") await seen(page, /^Subject/).fill("Offer");
    await page.reload();
    await expect(form.box(page)).toHaveValue("New words");
    if (name === "a new broadcast") {
      await expect(seen(page, /^Name/)).toHaveValue("Offer");
      await expect(page.getByRole("combobox", { name: "Send to everyone tagged" })).toHaveValue("vip");
    }
    if (name === "a new newsletter") await expect(seen(page, /^Subject/)).toHaveValue("Offer");
    expect(b.writes).toEqual([]);

    // Refused: still kept. Saved: gone.
    b.save = "refused";
    await button.click();
    await expect.poll(() => b.writes.length).toBe(1);
    await expect(button).toBeEnabled();
    await page.reload();
    await expect(form.box(page)).toHaveValue("New words");
    await expect(back(page)).toContainText(form.says);
    await button.click();
    await expect(page).toHaveURL(form.saved);
    expect(b.writes.map((w) => w.call)).toEqual([form.call, form.call]);
    expect(await stored(page)).toEqual([]);
    await page.goto(form.url);
    await expect(form.box(page)).toBeVisible();
    await expect(form.box(page)).toHaveValue("");
    await expect(back(page)).toHaveCount(0);
  });
}

test("a new post comes back with its set, accounts, thread, first comment and time, and goes out as it was", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-10T12:00:00Z"));
  const b = await brain(page);
  b.networks = ["bluesky", "threads"];
  await page.addInitScript(() => localStorage.getItem("current-set:t1") ?? localStorage.setItem("current-set:t1", "s1"));
  await page.goto("/posts/new");
  await places["a new post"].box(page).fill("Only for Threads");
  await page.getByRole("checkbox", { name: /bluesky/i }).filter({ visible: true }).first().uncheck();
  await page.getByLabel("Publish at").fill("2026-11-20T09:30");
  await page.evaluate(() => localStorage.setItem("current-set:t1", "d"));
  await page.reload();
  await expect(places["a new post"].box(page)).toHaveValue("Only for Threads");
  await expect(page.getByLabel("Publish at")).toHaveValue("2026-11-20T09:30");
  await expect(page.getByRole("checkbox", { name: /bluesky/i }).filter({ visible: true }).first()).not.toBeChecked();
  await expect(page.getByText("This post is still in Clients.")).toBeVisible();
  await page.getByRole("button", { name: "Schedule", exact: true }).filter({ visible: true }).click();
  await expect(page).toHaveURL(/\/posts\/p2$/);
  expect(b.writes).toEqual([{ call: "POST /posts", body: expect.objectContaining({ platform: "threads", social_set_id: "s1", body: "Only for Threads", scheduled_at: "2026-11-20T08:30:00.000Z" }) }]);
  expect(await stored(page)).toEqual([]);
});

test("a post whose set is gone ticks nothing in another set by itself", async ({ page }) => {
  const b = await brain(page);
  await page.addInitScript(() => localStorage.setItem("current-set:t1", "s1"));
  await page.goto("/posts/new");
  await places["a new post"].box(page).fill("For a client");
  await expect(page.getByRole("checkbox", { name: /bluesky/i }).filter({ visible: true }).first()).toBeChecked();
  b.sets = [["d", "All sets"]];
  await page.reload();
  await expect(places["a new post"].box(page)).toHaveValue("For a client");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Pick at least one platform to post to.")).toBeVisible();
  expect(b.writes).toEqual([]);
});

test("a time that has gone by meanwhile is not put back: brain would publish the post at once", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-10T12:00:00Z"));
  const b = await brain(page);
  await page.goto("/posts/new");
  await places["a new post"].box(page).fill("For this morning");
  await page.getByLabel("Publish at").fill("2026-11-10T14:00");
  await page.clock.setFixedTime(new Date("2026-11-10T14:00:00Z"));
  await page.reload();
  await expect(places["a new post"].box(page)).toHaveValue("For this morning");
  await expect(page.getByLabel("Publish at")).toHaveValue("");
  expect(b.writes).toEqual([]);
});

for (const [how, says, networks, call] of [
  ["Add to queue", "Added to the queue", ["bluesky"], "POST /posts"],
  ["Publish now", "limit of 100", ["bluesky"], "POST /posts"],
  ["Publish now", "limit of 100", ["bluesky", "threads"], "POST /post-groups"],
] as const)
  test(`${how} on ${networks.length} ends what was kept of a new post, once brain has it`, async ({ page }) => {
    const b = await brain(page);
    b.networks = [...networks];
    await page.goto("/posts/new");
    await places["a new post"].box(page).fill("Going out");
    await keeps(page, "Going out");
    await page.getByRole("button", { name: how }).filter({ visible: true }).first().click();
    await expect(page.getByText(new RegExp(says)).filter({ visible: true }).first()).toBeVisible();
    expect(b.writes[0]!.call).toBe(call);
    expect(await stored(page)).toEqual([]);
  });

test("a page closed in the middle of a save says that the post may be there already", async ({ page }) => {
  const b = await brain(page);
  await page.goto("/posts/new");
  await places["a new post"].box(page).fill("On its way");
  b.save = "hangs";
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect.poll(() => b.writes.length).toBe(1);
  await page.reload();
  await expect(places["a new post"].box(page)).toHaveValue("On its way");
  await expect(back(page)).toContainText("look in Posts first");
  expect(b.writes).toHaveLength(1);
});

test("each conversation gets its own reply back, a sent one is gone, and nothing is sent by itself", async ({ page }) => {
  const b = await brain(page);
  const box = places["a DM reply"].box(page);
  const open = (who: string) => page.getByRole("list", { name: "Items" }).filter({ visible: true }).getByRole("link", { name: new RegExp(who) }).click();
  await page.goto("/inbox?item=i1");
  await box.fill("For Bob");
  await open("Cara");
  await expect(page.getByRole("heading", { name: "Cara" })).toBeVisible();
  await expect(box).toHaveValue("");
  await box.fill("For Cara");
  await page.reload();
  await expect(page.getByRole("heading", { name: "Cara" })).toBeVisible();
  await expect(box).toHaveValue("For Cara");
  await expect(back(page)).toContainText("Your unsent reply is back.");
  await open("Bob");
  await expect(box).toHaveValue("For Bob");
  await expect(back(page)).toBeVisible();
  expect(b.writes).toEqual([]);

  await page.getByRole("button", { name: "Send DM" }).click();
  await expect.poll(() => b.writes).toEqual([{ call: "reply i1", body: expect.objectContaining({ text: "For Bob" }) }]);
  await expect(back(page)).toHaveCount(0);
  await expect.poll(async () => (await stored(page)).map(([k]) => k)).toEqual(["kept:u-me:t1:reply:dm:c1:did:Cara"]);
  await page.goto("/inbox?item=i2");
  await expect(box).toHaveValue("For Cara");
  await discard(page).click();
  await expect(box).toHaveValue("");
  await expect(box).toBeFocused();
  expect(await stored(page)).toEqual([]);
  await page.reload();
  await expect(box).toBeVisible();
  await expect(box).toHaveValue("");
  expect(b.writes).toHaveLength(1);
});

test("a comment answered is not in its box again", async ({ page }) => {
  const b = await brain(page);
  await page.goto("/comments?item=i3");
  const box = places["a comment reply"].box(page);
  await box.fill("Ten euros");
  await keeps(page, "Ten euros");
  await page.getByRole("button", { name: "Reply", exact: true }).filter({ visible: true }).click();
  await expect.poll(() => b.writes.length).toBe(1);
  await expect.poll(() => stored(page)).toEqual([]);
  await page.goto("/comments?item=i3&state=done");
  await expect(box).toBeVisible();
  await expect(box).toHaveValue("");
});

test("another team and another person never see it, and each finds their own", async ({ page }) => {
  const b = await brain(page);
  const box = places["a new post"].box(page);
  await page.goto("/posts/new");
  await box.fill("Acme only");
  await keeps(page, "Acme only");
  b.team = teams.other;
  await page.goto("/t/other2/posts/new");
  await expect(box).toBeVisible();
  await expect(box).toHaveValue("");
  await expect(back(page)).toHaveCount(0);
  await box.fill("Other only");
  await keeps(page, "Other only");
  b.team = teams.acme;
  await page.goto("/t/acme22/posts/new");
  await expect(box).toHaveValue("Acme only");
  // Someone else signs in on this tab without a sign-out here: nothing shows, and nothing of the person before stays.
  b.me = { id: "u-two", email: "two@example.com", name: "Two" };
  await page.goto("/t/acme22/posts/new");
  await expect(box).toBeVisible();
  await expect(box).toHaveValue("");
  await expect.poll(() => stored(page)).toEqual([]);
});

test("Sign out removes it, in this tab and in the others, for the same person too", async ({ page, context }) => {
  const b = await brain(page);
  const box = places["a new post"].box(page);
  const other = await context.newPage();
  await brain(other, b);
  await other.goto("/broadcasts/new");
  await places["a new broadcast"].box(other).fill("In the other tab");
  await keeps(other, "In the other tab");
  await page.goto("/posts/new");
  await box.fill("Before I go");
  await keeps(page, "Before I go");
  // Typed just now, not written yet: the closing page must not write it after the sign-out.
  await box.fill("Before I go home");
  await page.getByRole("button", { name: /^(Account|Me)/ }).filter({ visible: true }).first().click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL("/");
  expect(await stored(page)).toEqual([]);
  b.signedOut = false;
  await page.goto("/posts/new");
  await expect(box).toBeVisible();
  await expect(box).toHaveValue("");
  await other.reload();
  await expect(places["a new broadcast"].box(other)).toBeVisible();
  await expect(places["a new broadcast"].box(other)).toHaveValue("");
  expect(await stored(other)).toEqual([]);
});

test("Back after a sign-out does not show the next person what the one before typed", async ({ page }) => {
  const b = await brain(page);
  const box = places["a new post"].box(page);
  await page.goto("/posts/new");
  await box.fill("Mine");
  await page.getByRole("button", { name: /^Me/ }).filter({ visible: true }).first().click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL("/");
  Object.assign(b, { signedOut: false, me: { id: "u-two", email: "two@example.com", name: "Two" } });
  await page.goBack();
  await expect(page).toHaveURL(/\/posts\/new$/);
  await expect(box).toHaveValue("");
  await expect(back(page)).toHaveCount(0);
});

for (const how of ["full", "blocked"])
  test(`a ${how} storage changes nothing: the post is written and saved as before`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const b = await brain(page);
    await page.addInitScript((how) => {
      const no = () => {
        throw new DOMException("no", how === "full" ? "QuotaExceededError" : "SecurityError");
      };
      if (how === "blocked") return void Object.defineProperty(window, "sessionStorage", { get: no });
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k: string, v: string) {
        return this === window.sessionStorage ? no() : set.call(this, k, v);
      };
    }, how);
    await page.goto("/posts/new");
    const box = places["a new post"].box(page);
    await box.fill("Still works");
    await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
    await expect(box).toHaveValue("Still works");
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page).toHaveURL(/\/posts\/p2$/);
    expect(b.writes).toHaveLength(1);
    expect(errors).toEqual([]);
  });

test("a duplicated tab has a copy of its own, and neither changes the other", async ({ page, context }) => {
  const b = await brain(page);
  const box = (p: Page) => places["a new post"].box(p);
  await page.goto("/posts/new");
  await box(page).fill("One");
  await keeps(page, "One");
  // A window opened by a page starts with a copy of its sessionStorage, as Duplicate tab does.
  const second = await twin(page, context, b);
  await expect(box(second)).toHaveValue("One");
  await expect(back(second)).toBeVisible();
  await box(second).fill("Two");
  await keeps(second, "Two");
  await page.reload();
  await expect(box(page)).toHaveValue("One");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page).toHaveURL(/\/posts\/p2$/);
  expect(await stored(page)).toEqual([]);
  await second.reload();
  await expect(box(second)).toHaveValue("Two");
  await expect(back(second)).toBeVisible();
  expect(b.writes).toHaveLength(1);
});
async function twin(page: Page, context: BrowserContext, b: Memory) {
  const opened = context.waitForEvent("page");
  await page.evaluate(() => void window.open("/robots.txt"));
  const second = await opened;
  await brain(second, b);
  await second.goto("/posts/new");
  return second;
}

test("what an older version kept is ignored, whatever it looks like", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await brain(page);
  await page.goto("/posts/new");
  for (const old of ['{"body":"Old shape"}', '{"shape":0,"at":9999999999999,"value":{"body":"Old shape"}}', '{"shape":1,"at":9999999999999,"value":null}', "not json"]) {
    await page.evaluate((v) => sessionStorage.setItem("kept:u-me:t1:post", v), old);
    await page.reload();
    await expect(places["a new post"].box(page)).toBeVisible();
    await expect(places["a new post"].box(page)).toHaveValue("");
    await expect(back(page)).toHaveCount(0);
  }
  expect(errors).toEqual([]);
});

test("a copy from before a field was added brings the text back, with that field as an empty form has it", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const b = await brain(page);
  const box = places["a new post"].box(page);
  await page.goto("/posts/new");
  await box.fill("From an older version");
  await keeps(page, "From an older version");
  // Read by this page load only: leaving the page writes the whole copy again.
  await page.addInitScript(() => {
    const key = "kept:u-me:t1:post";
    const kept = JSON.parse(sessionStorage.getItem(key) ?? "null");
    if (!kept) return;
    for (const field of ["slotPick", "repeat", "thread", "alts"]) delete kept.value[field];
    sessionStorage.setItem(key, JSON.stringify(kept));
  });
  await page.reload();
  await expect(box).toHaveValue("From an older version");
  await expect(back(page)).toBeVisible();
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page).toHaveURL(/\/posts\/p2$/);
  expect(b.writes).toEqual([{ call: "POST /posts", body: expect.objectContaining({ body: "From an older version" }) }]);
  expect(errors).toEqual([]);
});

test("a copy of a post and a testimonial's quote win over kept text, which waits for the next plain new post", async ({ page }) => {
  const b = await brain(page);
  const box = places["a new post"].box(page);
  await page.goto("/posts/new");
  await box.fill("My own words");
  await page.reload();
  await expect(back(page)).toBeVisible();
  // The copy opens in the form Next still has, words and all, and must not be kept as them.
  await link(page, "posts").click();
  await page.getByRole("link", { name: "Body of p1" }).filter({ visible: true }).first().click();
  await page.getByRole("link", { name: "Duplicate" }).filter({ visible: true }).first().click();
  await expect(page).toHaveURL(/\/posts\/new\?from=p1$/);
  await expect(box).toHaveValue("Body of p1");
  await expect(back(page)).toHaveCount(0);
  await box.fill("Body of p1, changed");
  await expect(back(page)).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  expect(JSON.stringify(await stored(page))).not.toContain("Body of p1");
  await keeps(page, "My own words");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page).toHaveURL(/\/posts\/p2$/);
  expect(b.writes.map((w) => w.body?.body)).toEqual(["Body of p1, changed"]);

  await page.evaluate(() => sessionStorage.setItem("testimonial-draft", "A kind quote"));
  await page.goto("/posts/new?testimonial=q1");
  await expect(box).toHaveValue("A kind quote");
  await expect(back(page)).toHaveCount(0);
  await box.fill("A kind quote, changed");
  await page.goto("/posts/new");
  await expect(box).toHaveValue("My own words");
  await expect(back(page)).toBeVisible();
});

test("text that is back still asks before a reload, once, and text removed by hand is not kept", async ({ page }) => {
  await brain(page);
  const box = places["a new post"].box(page);
  const asks = () =>
    page.evaluate(() => {
      let times = 0;
      const e = new Event("beforeunload", { cancelable: true });
      const no = e.preventDefault.bind(e);
      e.preventDefault = () => (times++, no());
      window.dispatchEvent(e);
      return times;
    });
  await page.goto("/posts/new");
  await box.fill("Half a thought");
  await page.reload();
  await expect(box).toHaveValue("Half a thought");
  expect(await asks()).toBe(1);
  await box.fill("");
  await expect.poll(() => stored(page)).toEqual([]);
  expect(await asks()).toBe(0);
});
