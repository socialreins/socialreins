import { expect, test, type Page } from "@playwright/test";

test.use({ timezoneId: "Europe/Berlin" });

const me = { id: "u-me", email: "me@example.com", name: "Me", username: null, current_team: { id: "t1", name: "Acme", code: "acme22", role: "owner" } };
const members = [
  { id: "u-me", name: "Me", email: "me@example.com", role: "owner", joined_at: "2026-10-01T10:00:00Z" },
  { id: "u-max", name: "Max", email: "max@example.com", role: "member", joined_at: "2026-10-02T10:00:00Z" },
];
const account = { id: "bsky1", provider: "bluesky", external_id: "bsky1", handle: "alice", display_name: "Alice", avatar_url: null, token_expires_at: null, set_ids: ["sA"], dm_access: true, created_at: "2026-10-20T10:00:00Z" };
const sets = [{ id: "sA", name: "Acme", is_default: true, account_ids: ["bsky1"], account_count: 1, created_at: "", deleted_at: null }];
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const days = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
const comment = {
  id: "c1",
  number: 1,
  social_account_id: "bsky1",
  platform: "bluesky",
  kind: "comment",
  remote_id: "at://did:plc:x/app.bsky.feed.post/c1",
  remote_url: "https://example.test/c1",
  parent_remote_id: null,
  root_remote_id: null,
  convo_id: null,
  post_id: null,
  author: { id: "a-c1", handle: "fan.test", name: "Fan Test", avatar_url: null },
  text: "Where is my refund?",
  received_at: ago(5),
  state: "open",
  replied_at: null,
  replies: [],
  assigned_to: null,
  contact_tags: [],
  ai_draft: null,
  conversation: null,
};

// One row of the list, by its title.
const row = (page: Page, title: string) => page.getByRole("listitem").filter({ hasText: title });

type Task = {
  id: string;
  title: string;
  notes: string | null;
  status: "open" | "done";
  assignee_id: string | null;
  due_at: string | null;
  inbox_item_id: string | null;
  post_id: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
};
const task = (id: string, over: Partial<Task> = {}): Task => ({
  id,
  title: `Task ${id}`,
  notes: null,
  status: "open",
  assignee_id: null,
  due_at: null,
  inbox_item_id: null,
  post_id: null,
  created_by: "u-me",
  created_at: "2026-11-20T10:00:00Z",
  updated_at: "2026-11-20T10:00:00Z",
  completed_at: null,
  ...over,
});

// A small in-memory brain: the team's tasks filtered the way brain does, plus the Comments reader
// this page's "Create task" action sits in.
async function brain(page: Page, start: Task[] = []) {
  const state = { tasks: start, queries: [] as URLSearchParams[], countQueries: [] as URLSearchParams[], post: [] as unknown[], patched: [] as unknown[], deleted: [] as string[] };
  await page.route("**/auth/me", (route) => route.fulfill({ json: me }));
  await page.route("**/v1/team/members", (route) => route.fulfill({ json: members }));
  await page.route("**/v1/connections", (route) => route.fulfill({ json: [account] }));
  await page.route(/\/v1\/social-sets$/, (route) => route.fulfill({ json: sets }));
  await page.route("**/v1/views?*", (route) => route.fulfill({ json: [] }));
  await page.route(/\/v1\/queues\/[^/]+$/, (route) => route.fulfill({ json: { time_zone: "Europe/Berlin", slots: [], updated_at: "" } }));
  await page.route(/\/v1\/inbox-items\/[^/]+\/automations$/, (route) => route.fulfill({ json: { automations: [] } }));
  await page.route(/\/v1\/inbox-items\/[^/]+\/(thread|actions)$/, (route) => route.fulfill({ status: 422, json: { error: "not_a_thread" } }));
  await page.route("**/v1/inboxes", (route) =>
    route.fulfill({ json: [{ id: "all", number: 1, name: "All", is_all: true, account_ids: [], filters: { kinds: [], keywords: [], unanswered: false }, created_at: "", updated_at: "", open_count: 1, open_dm_count: 0, open_comment_count: 1 }] }),
  );
  await page.route(/\/v1\/inboxes\/[^/]+\/items/, (route) => route.fulfill({ json: { items: [comment], next_cursor: null } }));
  await page.route(/\/v1\/inboxes\/[^/]+\/count/, (route) => route.fulfill({ json: { count: 1 } }));
  await page.route(/\/v1\/inbox-items\/[^/]+$/, (route) => route.fulfill({ json: comment }));

  await page.route(/\/v1\/tasks(\?.*)?$/, (route) => {
    const request = route.request();
    const q = new URL(request.url()).searchParams;
    if (request.method() === "POST") {
      const body = request.postDataJSON() as Partial<Task>;
      state.post.push(body);
      if (body.assignee_id && !members.some((m) => m.id === body.assignee_id)) {
        return route.fulfill({ status: 422, json: { error: "invalid_assignee" } });
      }
      const made = task(`t${state.tasks.length + 1}`, {
        title: String(body.title).trim(),
        notes: body.notes ?? null,
        assignee_id: body.assignee_id ?? null,
        due_at: body.due_at ?? null,
        inbox_item_id: body.inbox_item_id ?? null,
        created_at: ago(0),
        updated_at: ago(0),
      });
      state.tasks = [made, ...state.tasks];
      return route.fulfill({ status: 201, json: made });
    }
    state.queries.push(q);
    const status = q.get("status") ?? "open";
    const due = q.get("due");
    const assignee = q.get("assignee");
    const now = Date.now();
    // The day starts in the test's own zone (Europe/Berlin), as brain counts it there.
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const from = today.getTime();
    const within = (t: Task, days: number) => Boolean(t.due_at && Date.parse(t.due_at) >= from && Date.parse(t.due_at) < from + days * 86_400_000);
    const items = state.tasks
      .filter((t) => status === "all" || t.status === status)
      .filter((t) => !assignee || t.assignee_id === (assignee === "me" ? "u-me" : assignee))
      .filter((t) =>
        !due
          ? true
          : due === "overdue"
            ? Boolean(t.due_at && Date.parse(t.due_at) < now)
            : due === "today"
              ? within(t, 1)
              : due === "week"
                ? within(t, 7)
                : due === "none"
                  ? !t.due_at
                  : true,
      )
      .sort((a, b) =>
        q.get("order") === "newest"
          ? b.created_at.localeCompare(a.created_at)
          : (a.due_at ?? "9999").localeCompare(b.due_at ?? "9999"),
      );
    return route.fulfill({ json: { items, next_cursor: null } });
  });

  await page.route(/\/v1\/tasks\/[^/]+$/, (route) => {    const id = new URL(route.request().url()).pathname.split("/")[3]!;
    const found = state.tasks.find((t) => t.id === id);
    if (!found) return route.fulfill({ status: 404, json: { error: "not_found" } });
    if (route.request().method() === "DELETE") {
      if (me.current_team.role === "member" && found.created_by !== me.id) {
        return route.fulfill({ status: 403, json: { error: "forbidden" } });
      }
      state.tasks = state.tasks.filter((t) => t.id !== id);
      state.deleted.push(id);
      return route.fulfill({ status: 204 });
    }
    const change = route.request().postDataJSON() as Partial<Task>;
    state.patched.push({ id, change });
    if (change.assignee_id && !members.some((m) => m.id === change.assignee_id)) {
      return route.fulfill({ status: 422, json: { error: "invalid_assignee" } });
    }
    const updated: Task = {
      ...found,
      ...change,
      updated_at: ago(0),
      completed_at: change.status === "done" ? ago(0) : change.status === "open" ? null : found.completed_at,
    };
    state.tasks = state.tasks.map((t) => (t.id === id ? updated : t));
    return route.fulfill({ json: updated });
  });
  // The chips' numbers, as brain's one statement reads them: the reader's days, open or done.
  await page.route(/\/v1\/tasks\/counts(\?.*)?$/, (route) => {
    state.countQueries.push(new URL(route.request().url()).searchParams);
    const now = Date.now();
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const from = today.getTime();
    const within = (t: Task, days: number) => Boolean(t.due_at && Date.parse(t.due_at) >= from && Date.parse(t.due_at) < from + days * 86_400_000);
    const open = state.tasks.filter((t) => t.status === "open");
    return route.fulfill({
      json: {
        open: open.length,
        done: state.tasks.filter((t) => t.status === "done").length,
        overdue: open.filter((t) => t.due_at && Date.parse(t.due_at) < now).length,
        due_today: open.filter((t) => within(t, 1)).length,
        mine_open: open.filter((t) => t.assignee_id === "u-me").length,
      },
    });
  });
  return state;
}

test("a task is made from a comment, linked to it and saved", async ({ page }) => {
  const state = await brain(page);
  await page.goto("/comments?item=c1");
  // Create task sits in the reader's Details tab, beside the rest of what is not replying.
  await page.getByRole("region", { name: "Item" }).getByRole("tab", { name: /^Details/ }).click();
  await page.getByRole("button", { name: "Create task" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Title")).toHaveValue("Where is my refund?");
  await dialog.getByLabel("Title").fill("Answer the refund question");
  await dialog.getByLabel("Assignee").selectOption("u-max");
  await dialog.getByRole("button", { name: "Create task" }).click();
  await expect(page.getByText("Task created.")).toBeVisible();
  expect(state.post[0]).toMatchObject({ title: "Answer the refund question", assignee_id: "u-max", inbox_item_id: "c1" });

  await page.getByRole("link", { name: "In Tasks" }).click();
  await expect(page.getByRole("heading", { name: "Tasks", level: 1 })).toBeVisible();
  await expect(row(page, "Answer the refund question")).toBeVisible();
  await expect(row(page, "Answer the refund question").getByText("For Max")).toBeVisible();
  await expect(page.getByRole("link", { name: "Open the message" })).toHaveAttribute("href", /\/inbox\?item=c1$/);
});

test("a tick completes a task, and the chips filter the list", async ({ page }) => {
  await brain(page, [
    task("a1", { title: "Late invoice", due_at: days(-2), created_at: "2026-11-20T10:00:00Z" }),
    task("a2", { title: "Mine tomorrow", assignee_id: "u-me", due_at: days(1), created_at: "2026-11-21T10:00:00Z" }),
    task("a3", { title: "Someone else's", assignee_id: "u-max", created_at: "2026-11-22T10:00:00Z" }),
  ]);
  await page.goto("/tasks");
  await expect(row(page, "Late invoice")).toBeVisible();
  const late = row(page, "Late invoice");
  await expect(late.getByText("Overdue", { exact: true })).toBeVisible();

  // A chip's number is the length of the list it opens.
  const chip = (label: string) => page.getByRole("button", { name: new RegExp(`^${label}\\b`) });
  await expect(chip("Open")).toContainText("3");
  await expect(chip("Mine")).toContainText("1");
  await expect(chip("Overdue")).toContainText("1");
  await expect(chip("Done")).toContainText("0");

  await page.getByRole("checkbox", { name: "Complete Late invoice" }).click();
  await expect(page.getByText("Marked done.")).toBeVisible();
  await expect(page.getByText("Late invoice", { exact: true })).toHaveCount(0);
  await expect(chip("Open")).toContainText("2");
  await expect(chip("Done")).toContainText("1");
  await expect(chip("Overdue")).toContainText("0");

  await page.getByRole("button", { name: /^Done\b/ }).click();
  await expect(page).toHaveURL(/status=done/);
  await expect(row(page, "Late invoice")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "Open Late invoice" })).toBeChecked();

  await page.getByRole("button", { name: /^Mine\b/ }).click();
  await expect(page).toHaveURL(/assignee=me/);
  await expect(row(page, "Mine tomorrow")).toBeVisible();
  await expect(page.getByText("Someone else's", { exact: true })).toHaveCount(0);

  await page.getByRole("button", { name: /^Overdue\b/ }).click();
  await expect(page).toHaveURL(/due=overdue/);
  await expect(page.getByText("Nothing in this view")).toBeVisible();
});

test("the due chips filter today and this week, and the address keeps them", async ({ page }) => {
  const state = await brain(page, [
    task("a1", { title: "Due today", due_at: days(0), created_at: "2026-11-20T10:00:00Z" }),
    task("a2", { title: "Due in three days", due_at: days(3), created_at: "2026-11-21T10:00:00Z" }),
    task("a3", { title: "Due next month", due_at: days(30), created_at: "2026-11-22T10:00:00Z" }),
  ]);
  await page.goto("/tasks");

  await page.getByRole("button", { name: "Due today", exact: true }).click();
  await expect(page).toHaveURL(/due=today/);
  await expect(page.getByRole("button", { name: "Due today", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(row(page, "Due today")).toBeVisible();
  await expect(page.getByText("Due in three days", { exact: true })).toHaveCount(0);
  expect(state.queries.at(-1)?.get("due")).toBe("today");

  await page.getByRole("button", { name: "Due this week", exact: true }).click();
  await expect(page).toHaveURL(/due=week/);
  await expect(row(page, "Due today")).toBeVisible();
  await expect(row(page, "Due in three days")).toBeVisible();
  await expect(page.getByText("Due next month", { exact: true })).toHaveCount(0);
  expect(state.queries.at(-1)?.get("due")).toBe("week");

  // A reload keeps the chip and the list it shows.
  await page.reload();
  await expect(page.getByRole("button", { name: "Due this week", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(row(page, "Due in three days")).toBeVisible();
  expect(state.queries.at(-1)?.get("due")).toBe("week");
});

test("the view is in the address and presses its chip on a reload", async ({ page }) => {
  const state = await brain(page, [task("a1", { title: "A task", status: "done", completed_at: ago(60) })]);
  await page.goto("/tasks?status=done&order=newest");
  await expect(page.getByRole("button", { name: /^Done\b/ })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: /^Open\b/ })).toHaveAttribute("aria-pressed", "false");
  // The zone the days count in goes with every call.
  expect(state.queries.map((q) => q.get("tz") ?? "none")).toEqual(state.queries.map(() => "Europe/Berlin"));
  expect(state.countQueries.length).toBeGreaterThan(0);
  expect(state.countQueries.every((q) => q.get("tz") === "Europe/Berlin")).toBe(true);
  expect(state.queries.at(-1)?.get("status")).toBe("done");

  await page.getByRole("button", { name: /^Open\b/ }).click();
  await expect(page).toHaveURL(/\/tasks$/);
  // Open is the default, so its address carries no status at all. The click updates the address before
  // the list has asked again, so wait for that call instead of reading the log at once.
  await expect.poll(() => state.queries.some((q) => q.get("status") === null)).toBe(true);
  await page.getByRole("button", { name: /^Done\b/ }).click();
  await expect(page).toHaveURL(/status=done/);
  await page.reload();
  await expect(row(page, "A task")).toBeVisible();
});

test("editing saves, and deleting asks first", async ({ page }) => {
  const state = await brain(page, [task("a1", { title: "Fix the draft" })]);
  await page.goto("/tasks");
  await page.getByLabel("Actions for Fix the draft").click();
  await page.getByRole("button", { name: "Edit" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Title").fill("Fix the draft properly");
  await dialog.getByRole("button", { name: "Save task" }).click();
  await expect(row(page, "Fix the draft properly")).toBeVisible();
  expect(state.patched[0]).toMatchObject({ id: "a1", change: { title: "Fix the draft properly" } });

  await page.getByLabel("Actions for Fix the draft properly").click();
  await page.getByRole("button", { name: "Delete" }).click();
  const confirm = page.getByRole("dialog");
  await expect(confirm.getByText("Delete this task?")).toBeVisible();
  await confirm.getByRole("button", { name: "Delete task" }).click();
  await expect(page.getByText("Task deleted.")).toBeVisible();
  await expect(page.getByText("No tasks yet")).toBeVisible();
  expect(state.deleted).toEqual(["a1"]);
});

test("a team with no tasks and a filter that hides them say different things", async ({ page }) => {
  const state = await brain(page);
  await page.goto("/tasks");
  await expect(page.getByText("No tasks yet")).toBeVisible();

  state.tasks = [task("a1", { title: "Later", due_at: days(20) })];
  await page.goto("/tasks?due=overdue");
  await expect(page.getByText("Nothing in this view")).toBeVisible();
  await page.getByRole("link", { name: "Show the open tasks" }).click();
  await expect(page).toHaveURL(/\/tasks$/);
  await expect(row(page, "Later")).toBeVisible();
});

test("completing a task updates the header's count at once, not at its next minute", async ({ page }) => {
  await brain(page, [task("a1", { title: "Late invoice", due_at: days(-2) })]);
  await page.route(/\/v1\/comments\/counts/, (route) => route.fulfill({ json: { all: 0, unanswered: 0, assigned_to_me: 0, hidden: 0, by_network: {} } }));
  await page.goto("/tasks");
  const badge = page.getByRole("banner").getByRole("button", { name: /^Needs attention/ });
  await expect(badge).toHaveAccessibleName("Needs attention, 1: 0 comments waiting, 0 messages waiting, 1 task due");
  await page.getByRole("checkbox", { name: "Complete Late invoice" }).click();
  await expect(page.getByText("Marked done.")).toBeVisible();
  await expect(badge).toHaveCount(0);
});
