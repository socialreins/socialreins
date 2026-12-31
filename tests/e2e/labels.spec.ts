import { expect, test, type Page } from "./brain";

test.use({ timezoneId: "Europe/Berlin" });

type Role = "owner" | "admin" | "member";
const me = (role: Role) => ({ id: "u-me", email: "me@example.com", name: "Me", username: null, current_team: { id: "t1", name: "Acme", code: "acme22", role } });
const sets = [{ id: "d", name: "All sets", is_default: true, account_ids: [], account_count: 0, created_at: "2026-10-01T10:00:00Z", deleted_at: null }];
type Label = { id: string; name: string; color: string };
const spring: Label = { id: "l1", name: "Spring sale", color: "red" };
const evergreen: Label = { id: "l2", name: "Evergreen", color: "green" };
const post = (id: string, body: string, day: number, labels: Label[]) => ({
  id,
  number: Number(id.slice(1)),
  social_set_id: "d",
  platform: "bluesky",
  body,
  media: [],
  thread: [],
  status: "scheduled",
  scheduled_at: `2026-11-${day}T09:00:00Z`,
  published_at: null,
  error: null,
  created_by: "u-me",
  created_at: "2026-11-01T10:00:00Z",
  updated_at: "2026-11-01T10:00:00Z",
  targets: [],
  lists: [],
  group_id: null,
  labels,
});
const posts = () => [post("p1", "Spring teaser", 12, [spring]), post("p2", "Tips thread", 13, [evergreen]), post("p3", "Plain post", 14, [])];

// A small in-memory brain: the label list, and the posts a label filter reads.
async function brain(page: Page, role: Role, labels: Label[]) {
  const state = { labels, calls: [] as { method: string; url: string; body: unknown }[] };
  await page.clock.setFixedTime(new Date("2026-11-10T12:00:00Z"));
  await page.addInitScript(() => localStorage.setItem("passkey-prompt-snoozed-at", String(Date.now())));
  await page.route("http://localhost:8080/**", (r) => r.fulfill({ status: 404, json: { error: "not_found" } }));
  await page.route("**/auth/me", (r) => r.fulfill({ json: me(role) }));
  await page.route(/\/v1\/social-sets$/, (r) => r.fulfill({ json: sets }));
  await page.route("**/v1/connections", (r) => r.fulfill({ json: [] }));
  await page.route(/\/v1\/posts(\?.*)?$/, (r) => r.fulfill({ json: new URL(r.request().url()).searchParams.get("status") === "draft" ? [] : posts() }));
  await page.route(/\/v1\/labels(\/.*)?$/, (r) => {
    const req = r.request();
    const id = /labels\/([^/?]+)/.exec(req.url())?.[1];
    if (req.method() !== "GET") state.calls.push({ method: req.method(), url: req.url(), body: req.postDataJSON() });
    if (req.method() === "DELETE") {
      state.labels = state.labels.filter((l) => l.id !== id);
      return r.fulfill({ status: 204 });
    }
    if (req.method() === "POST") {
      const body = req.postDataJSON() as { name: string; color: string };
      if (state.labels.some((l) => l.name.toLowerCase() === body.name.toLowerCase())) return r.fulfill({ status: 409, json: { error: "label_name_taken" } });
      const made = { id: `l${state.labels.length + 10}`, ...body };
      state.labels = [...state.labels, made];
      return r.fulfill({ status: 201, json: made });
    }
    if (req.method() === "PUT") {
      const body = req.postDataJSON() as { name: string; color: string };
      state.labels = state.labels.map((l) => (l.id === id ? { ...l, ...body } : l));
      return r.fulfill({ json: state.labels.find((l) => l.id === id) });
    }
    return r.fulfill({ json: state.labels });
  });
  return state;
}

test("an owner adds, recolours and deletes a label under Publishing rules, Labels; a member sees no controls", async ({ page }) => {
  const state = await brain(page, "owner", [spring]);
  await page.goto("/t/acme22/team/labels");
  const list = page.getByRole("list", { name: "Labels" });
  await expect(list).toContainText("Spring sale");
  await page.getByRole("button", { name: "Add label" }).first().click();
  const add = page.getByRole("dialog", { name: "Add label" });
  await add.getByLabel("Name").fill("spring SALE");
  await add.getByRole("button", { name: "Save" }).click();
  await expect(add.getByRole("alert")).toContainText("already has a label with that name");
  await add.getByLabel("Name").fill("Evergreen");
  await add.locator("label", { hasText: "Green" }).click();
  await add.getByRole("button", { name: "Save" }).click();
  await expect(add).toHaveCount(0);
  await expect(list).toContainText("Evergreen");
  expect(state.calls.at(-1)?.body).toEqual({ name: "Evergreen", color: "green" });

  await list.getByRole("listitem").filter({ hasText: "Evergreen" }).getByRole("button", { name: "Edit" }).click();
  const edit = page.getByRole("dialog", { name: "Edit label" });
  await edit.locator("label", { hasText: "Purple" }).click();
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(list.getByRole("listitem").filter({ hasText: "Evergreen" })).toContainText("Purple");

  await list.getByRole("listitem").filter({ hasText: "Spring sale" }).getByRole("button", { name: "Delete" }).click();
  const sure = page.getByRole("dialog", { name: "Delete label" });
  await expect(sure).toContainText("The posts keep their text, time and status.");
  await sure.getByRole("button", { name: "Yes, delete" }).click();
  await expect(list).not.toContainText("Spring sale");

  await page.route("**/auth/me", (r) => r.fulfill({ json: me("member") }));
  await page.reload();
  await expect(page.getByText("Only team owners and admins can manage labels.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Add label" })).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Publishing rules" }).getByRole("link", { name: "Labels" })).toHaveCount(0);
});

test("the post list shows labels and filters by one, kept in the address", async ({ page }) => {
  await brain(page, "member", [spring, evergreen]);
  await page.goto("/t/acme22/posts");
  const list = page.getByRole("list", { name: "Posts in November 2026" });
  const row = (text: string) => list.getByRole("listitem").filter({ hasText: text }).last();
  await expect(row("Plain post")).toBeVisible();
  await expect(row("Spring teaser")).toContainText("Spring sale");
  const filter = page.getByRole("list", { name: "Label" });
  await expect(filter).toContainText("Evergreen");
  await filter.getByRole("button", { name: /Evergreen/ }).click();
  await expect(list).toContainText("Tips thread");
  await expect(list).not.toContainText("Spring teaser");
  await expect(list).not.toContainText("Plain post");
  expect(page.url()).toContain("label=l2");
  await filter.getByRole("button", { name: /All labels/ }).click();
  await expect(list).toContainText("Plain post");
  await expect(list).toContainText("Spring teaser");
});

test("the calendar filters by label too, and names a post's labels for screen readers", async ({ page }) => {
  await brain(page, "member", [spring, evergreen]);
  await page.goto("/t/acme22/calendar");
  await expect(page.getByRole("link", { name: /Spring teaser/ }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: /Plain post/ }).first()).toBeVisible();
  await expect(page.getByText("Labels: Spring sale.").first()).toBeAttached();
  await page.getByRole("list", { name: "Label" }).getByRole("button", { name: /Spring sale/ }).click();
  await expect(page.getByRole("link", { name: /Spring teaser/ }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: /Plain post/ })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Tips thread/ })).toHaveCount(0);
});

test("with no labels the lists show no label filter", async ({ page }) => {
  await brain(page, "member", []);
  await page.goto("/t/acme22/posts");
  await expect(page.getByRole("list", { name: "Posts in November 2026" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Label" })).toHaveCount(0);
});

test("a post's page sets its labels without editing the post", async ({ page }) => {
  await brain(page, "member", [spring, evergreen]);
  const sent: unknown[] = [];
  const done = { ...post("p9", "Sent already", 9, [spring]), status: "published", published_at: "2026-11-09T09:00:00Z" };
  await page.route(/\/v1\/posts\/p9$/, (r) => r.fulfill({ json: done }));
  await page.route(/\/v1\/posts\/p9\/events/, (r) => r.fulfill({ json: { events: [], next_cursor: null } }));
  await page.route(/\/v1\/posts\/p9\/labels$/, (r) => {
    const body = r.request().postDataJSON() as { label_ids: string[] };
    sent.push(r.request().method(), body);
    return r.fulfill({ json: { ...done, labels: [spring, evergreen].filter((l) => body.label_ids.includes(l.id)) } });
  });
  await page.goto("/t/acme22/posts/p9");
  const block = page.getByRole("region", { name: "Labels" });
  await expect(block.getByLabel("Spring sale")).toBeChecked();
  const save = block.getByRole("button", { name: "Save labels" });
  await expect(save).toBeDisabled();
  await block.locator("label", { hasText: "Evergreen" }).click();
  await save.click();
  await expect(block.getByText("Labels saved. The post itself is unchanged.")).toBeVisible();
  expect(sent).toEqual(["PUT", { label_ids: ["l1", "l2"] }]);
});

test("several posts are picked in the list and labelled at once, and a full post is left as it was", async ({ page }) => {
  await brain(page, "member", [spring, evergreen]);
  const full = Array.from({ length: 10 }, (_, i) => ({ id: `f${i}`, name: `F${i}`, color: "gray" }));
  const month = [...posts(), post("p4", "Full post", 15, full)];
  await page.route(/\/v1\/posts(\?.*)?$/, (r) => r.fulfill({ json: new URL(r.request().url()).searchParams.get("status") === "draft" ? [] : month }));
  const sent: [string, string[]][] = [];
  await page.route(/\/v1\/posts\/p\d\/labels$/, (r) => {
    const id = /posts\/(p\d)/.exec(r.request().url())![1]!;
    const { label_ids } = r.request().postDataJSON() as { label_ids: string[] };
    sent.push([id, label_ids]);
    return r.fulfill({ json: { ...month.find((p) => p.id === id)!, labels: [spring, evergreen].filter((l) => label_ids.includes(l.id)) } });
  });
  await page.goto("/t/acme22/posts");
  const list = page.getByRole("list", { name: "Posts in November 2026" });
  await expect(list).toContainText("Plain post");
  await expect(list.getByRole("checkbox")).toHaveCount(0);
  await page.getByRole("button", { name: "Label posts" }).click();
  const bar = page.getByRole("region", { name: "Label posts" });
  await expect(bar.getByRole("button", { name: "Add" })).toBeDisabled();
  await list.getByRole("checkbox", { name: /Plain post/ }).check();
  await expect(bar).toContainText("1 post picked");
  await bar.getByRole("button", { name: "Pick all 4" }).click();
  await expect(bar).toContainText("4 posts picked");
  await bar.getByLabel("Label to add or remove").selectOption({ label: "Evergreen" });
  await bar.getByRole("button", { name: "Add" }).click();
  // The one that has it already is not written to.
  await expect(bar.getByRole("status")).toContainText('Put "Evergreen" on 2 posts.');
  await expect(bar).toContainText("1 post already had 10 labels");
  expect(sent).toEqual([["p1", ["l1", "l2"]], ["p3", ["l2"]]]);
  await expect(list.getByRole("listitem").filter({ hasText: "Plain post" }).last()).toContainText("Evergreen");
  await bar.getByRole("button", { name: "Remove" }).click();
  await expect(bar.getByRole("status")).toContainText('Took "Evergreen" off 3 posts.');
  await bar.getByRole("button", { name: "Done" }).click();
  await expect(list.getByRole("checkbox")).toHaveCount(0);
});

// 20 posts to label. `answer` says what each PUT does: true saves, false refuses, "drop" cuts the connection, "lost" saves and cuts it.
async function twenty(page: Page, answer: (id: string) => true | false | "drop" | "lost") {
  await brain(page, "member", [evergreen]);
  const month = Array.from({ length: 20 }, (_, i) => post(`p${i + 1}`, `Post number ${i + 1}.`, 12, []));
  const seen = { most: 0, sent: [] as string[], reads: 0, down: false };
  let going = 0;
  await page.route(/\/v1\/posts(\?.*)?$/, (r) => {
    if (new URL(r.request().url()).searchParams.get("status") === "draft") return r.fulfill({ json: [] });
    seen.reads++;
    return seen.down ? r.abort("connectionreset") : r.fulfill({ json: month });
  });
  await page.route(/\/v1\/posts\/p\d+\/labels$/, async (r) => {
    const id = /posts\/(p\d+)/.exec(r.request().url())![1]!;
    seen.sent.push(id);
    seen.most = Math.max(seen.most, ++going);
    await new Promise((done) => setTimeout(done, 40));
    going--;
    const what = answer(id);
    if (what === false) return r.fulfill({ status: 404, json: { error: "not_found" } });
    if (what === "drop") return r.abort("connectionreset");
    const p = month.find((x) => x.id === id)!;
    p.labels = [evergreen];
    return what === "lost" ? r.abort("connectionreset") : r.fulfill({ json: p });
  });
  await page.goto("/t/acme22/posts");
  await page.getByRole("button", { name: "Label posts" }).click();
  const bar = page.getByRole("region", { name: "Label posts" });
  await bar.getByRole("button", { name: "Pick all 20" }).click();
  const add = () => bar.getByRole("button", { name: "Add" }).click();
  return { seen, bar, add };
}

test("20 posts are labelled at most 6 at a time", async ({ page }) => {
  const { seen, bar, add } = await twenty(page, () => true);
  await add();
  await expect(bar.getByRole("status")).toContainText('Put "Evergreen" on 20 posts.');
  expect(seen.sent).toHaveLength(20);
  expect(seen.most).toBeGreaterThan(1);
  expect(seen.most).toBeLessThanOrEqual(6);
});

test("a post that can't be labelled is named, the others are done, and Add again sends only that one", async ({ page }) => {
  let gone = true;
  const { seen, bar, add } = await twenty(page, (id) => id !== "p3" || !gone);
  await add();
  const alert = bar.getByRole("alert");
  await expect(alert).toContainText('Put "Evergreen" on 19 posts. Not changed, 1 post:');
  await expect(alert.getByRole("listitem")).toHaveText(["Post number 3.: This post is no longer there."]);
  gone = false;
  seen.sent.length = 0;
  await add();
  await expect(bar.getByRole("status")).toContainText('Put "Evergreen" on 1 post.');
  await expect(alert).toHaveCount(0);
  expect(seen.sent).toEqual(["p3"]);
});

test("when no post can be labelled each one is named and none is called done", async ({ page }) => {
  const { bar, add } = await twenty(page, () => false);
  await add();
  const alert = bar.getByRole("alert");
  await expect(alert.getByRole("listitem")).toHaveCount(20);
  await expect(alert).toContainText("Not changed, 20 posts:");
  await expect(alert).not.toContainText("Put ");
  await expect(bar.getByRole("status")).toHaveCount(0);
});

test("a connection that drops in the middle stops, names every post left, and the list shows what brain has", async ({ page }) => {
  let sent = 0;
  const { seen, bar, add } = await twenty(page, () => (++sent <= 8 ? true : sent === 9 ? "lost" : "drop"));
  const reads = seen.reads;
  await add();
  const alert = bar.getByRole("alert");
  await expect(alert).toContainText('Put "Evergreen" on 8 posts. Not changed, 12 posts:');
  await expect(alert.getByRole("listitem")).toHaveCount(12);
  await expect(alert).toContainText("Post number 9.: Something went wrong. Try again in a moment. It may still have gone through.");
  await expect(alert).toContainText("Not sent, because an earlier one failed.");
  expect(seen.sent.length).toBeLessThanOrEqual(14);
  // Read again: the ninth was saved although its answer never came, so only 11 are left to label.
  await expect.poll(() => seen.reads).toBeGreaterThan(reads);
  await expect(page.getByRole("listitem").filter({ has: page.getByRole("checkbox") }).filter({ hasText: "Evergreen" }).filter({ hasNot: page.getByRole("list") })).toHaveCount(9);
  sent = -100;
  seen.sent.length = 0;
  await add();
  await expect(bar.getByRole("status")).toContainText('Put "Evergreen" on 11 posts.');
  expect(seen.sent).toHaveLength(11);
});

test("with the connection still down after the drop the list and the names stay on the screen", async ({ page }) => {
  let sent = 0;
  const { seen, bar, add } = await twenty(page, () => (++sent <= 3 ? true : "drop"));
  seen.down = true;
  const reads = seen.reads;
  await add();
  await expect.poll(() => seen.reads).toBeGreaterThan(reads);
  await expect(bar.getByRole("alert").getByRole("listitem")).toHaveCount(17);
  await expect(page.getByText("Posts couldn't be loaded.")).toHaveCount(0);
  await expect(page.getByRole("checkbox", { name: /Post number 20/ })).toBeVisible();
});
