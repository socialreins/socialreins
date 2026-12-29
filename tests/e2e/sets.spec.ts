import { expect, test, type Page } from "@playwright/test";
import { openGroup } from "./nav";

type Role = "owner" | "admin" | "member";
const me = (role: Role) => ({
  id: "u-me",
  email: "me@example.com",
  name: "Me",
  username: null,

  current_team: { id: "t1", name: "Acme", code: "acme22", role },
});
const account = (id: string, name: string) => ({
  id,
  provider: "bluesky",
  external_id: `did:plc:${id}`,
  handle: `${name.toLowerCase()}.bsky.social`,
  display_name: name,
  avatar_url: null,
  token_expires_at: null,
  set_ids: ["d"],
  created_at: "2026-10-20T10:00:00Z",
});
const set = (id: string, name: string, accountIds: string[], extra = {}) => ({
  id,
  name,
  is_default: id === "d",
  account_ids: accountIds,
  account_count: accountIds.length,
  created_at: "2026-10-01T10:00:00Z",
  deleted_at: null as string | null,
  ...extra,
});

// A small in-memory brain for sets, so reloads see each change.
async function brain(page: Page, role: Role) {
  const state = {
    live: [set("d", "All sets", ["c1", "c2"]), set("s1", "Clients", ["c1"])],
    deleted: [set("s9", "Old", [], { deleted_at: "2026-10-20T10:00:00Z" })] as ReturnType<typeof set>[],
    accounts: [{ ...account("c1", "Alice"), set_ids: ["d", "s1"] }, account("c2", "Bob")],
  };
  await page.route("**/auth/me", (route) => route.fulfill({ json: me(role) }));
  await page.route("**/v1/connections", (route) => route.fulfill({ json: state.accounts }));
  await page.route("**/v1/connections/providers", (route) => route.fulfill({ json: [{ provider: "bluesky", configured: true }] }));
  await page.route(/\/v1\/social-sets(\?deleted=true)?$/, (route) => {
    const req = route.request();
    if (req.method() === "POST") {
      const created = set("s2", req.postDataJSON().name, []);
      state.live.push(created);
      return route.fulfill({ status: 201, json: created });
    }
    return route.fulfill({ json: req.url().endsWith("?deleted=true") ? state.deleted : state.live });
  });
  return state;
}

test("app and connections link to sets", async ({ page }) => {
  await brain(page, "owner");
  await page.goto("/home");
  await openGroup(page, "Workspace");
  await expect(page.getByRole("link", { name: "Sets", exact: true })).toHaveAttribute("href", "/t/acme22/sets");
  await page.goto("/connections");
  await page.getByRole("button", { name: "Settings for Alice" }).click();
  await page.getByRole("link", { name: "Manage sets" }).click();
  await expect(page).toHaveURL("/t/acme22/sets");
});

test("sets sends a signed-out visitor to login", async ({ page }) => {
  await page.route("**/auth/me", (route) => route.fulfill({ status: 401, json: { error: "unauthorized" } }));
  await page.goto("/sets");
  await expect(page).toHaveURL("/login");
});

test("lists sets with All sets pinned and never deletable", { tag: "@cross-browser" }, async ({ page }) => {
  await brain(page, "owner");
  await page.goto("/sets");
  const items = page.getByRole("region", { name: "Sets" }).getByRole("listitem").filter({ has: page.getByRole("heading", { level: 3 }) });
  await expect(items.first().getByRole("heading")).toHaveText("All sets");
  await expect(items.first()).toContainText("Every account");
  await expect(items.first()).toContainText("2 accounts");
  // Each account says its network, so one name on two networks reads as two accounts.
  await expect(page.getByRole("list", { name: "Accounts in Clients" }).getByRole("listitem")).toHaveText(["AAliceBluesky, @alice.bsky.social"]);
  await expect(page.getByRole("button", { name: "Rename All sets" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete All sets" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Delete Clients" })).toBeVisible();
  const bin = page.getByRole("region", { name: "Recently deleted" });
  await expect(bin.getByRole("listitem")).toHaveText(/^Old0 accounts\. Gone for good on .*\.Restore$/);
});

test("a set with many accounts stays folded and the page fits a phone", async ({ page }) => {
  const state = await brain(page, "owner");
  const networks = ["facebook", "instagram", "threads", "linkedin", "bluesky", "x", "tiktok", "youtube"];
  state.accounts = Array.from({ length: 14 }, (_, i) => ({
    ...account(`m${i}`, i === 0 ? "A very long account name that would never fit on one line of a phone screen" : "Same Name"),
    provider: networks[i % networks.length]!,
  }));
  const ids = state.accounts.map((a) => a.id);
  state.live = [set("d", "All sets", ids), set("s1", "A set with a name as long as the sixty characters brain allows", ids.slice(0, 6))];
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/sets");
  const all = page.getByRole("list", { name: "Accounts in All sets" });
  await expect(page.getByText("Show all 14")).toBeVisible();
  await expect(all).toBeHidden();
  await expect(page.getByRole("list", { name: /^Accounts in A set/ }).getByRole("listitem")).toHaveCount(6);
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
  expect(await fits()).toBe(true);
  // The fold is a native disclosure, so the keyboard opens it.
  await page.locator("summary:not([aria-label])").press("Enter");
  await expect(all.getByRole("listitem")).toHaveCount(14);
  // By network, in the order the networks are listed everywhere else.
  await expect(all.getByRole("listitem").first()).toContainText("Facebook");
  await expect(all.getByRole("listitem").last()).toContainText("YouTube");
  expect(await fits()).toBe(true);
  // A long set name gives way to its buttons, which stay on screen.
  const del = page.getByRole("button", { name: /^Delete A set/ });
  await del.scrollIntoViewIfNeeded();
  await expect(del).toBeInViewport({ ratio: 1 });
});

test("create explains a taken name, then creates", async ({ page }) => {
  const state = await brain(page, "admin");
  let first = true;
  await page.route("**/v1/social-sets", (route) => {
    if (route.request().method() !== "POST" || !first) return route.fallback();
    first = false;
    return route.fulfill({ status: 409, json: { error: "name_taken" } });
  });
  await page.goto("/sets");
  await page.getByLabel("New set name").fill("Clients");
  await page.getByRole("button", { name: "Create set" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "already has that name" })).toBeVisible();
  await page.getByLabel("New set name").fill("Friends");
  await page.getByRole("button", { name: "Create set" }).click();
  await expect(page.getByText("Created Friends.")).toBeFocused();
  expect(state.live.map((s) => s.name)).toEqual(["All sets", "Clients", "Friends"]);
});

test("rename the default set", async ({ page }) => {
  await brain(page, "owner");
  let body: unknown;
  await page.route("**/v1/social-sets/d", (route) => {
    body = route.request().postDataJSON();
    return body && (body as { name: string }).name === "Clients"
      ? route.fulfill({ status: 409, json: { error: "name_taken" } })
      : route.fulfill({ json: set("d", "Everything", ["c1", "c2"]) });
  });
  await page.goto("/sets");
  await page.getByRole("button", { name: "Rename All sets" }).click();
  const input = page.getByLabel("New name for All sets");
  await expect(input).toBeFocused();
  await input.fill("Clients");
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "already has that name" })).toBeVisible();
  // The failure belongs to the rename, so the create field stays unmarked.
  await expect(page.getByLabel("New set name")).not.toHaveAttribute("aria-invalid");
  await input.fill("Everything");
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(page.getByText("Renamed to Everything.")).toBeFocused();
  expect(body).toEqual({ name: "Everything" });
});

test("delete asks first, asks to sign in again when needed, then moves the set to Recently deleted", async ({ page }) => {
  const state = await brain(page, "owner");
  const bodies: unknown[] = [];
  await page.route("**/v1/social-sets/s1", (route) => {
    if (route.request().method() !== "DELETE") return route.fallback();
    bodies.push(route.request().postDataJSON());
    if (bodies.length === 1) return route.fulfill({ status: 403, json: { error: "reauth_required" } });
    const [gone] = state.live.splice(1, 1);
    state.deleted.unshift({ ...gone!, deleted_at: new Date().toISOString() });
    return route.fulfill({ status: 204 });
  });
  await page.goto("/sets");
  await page.getByRole("button", { name: "Delete Clients" }).click();
  const yes = page.getByRole("button", { name: "Yes, delete" });
  await expect(yes).toBeFocused();
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("button", { name: "Delete Clients" })).toBeFocused();
  await page.getByRole("button", { name: "Delete Clients" }).click();
  await expect(yes).toHaveAccessibleDescription(/Delete Clients\?/);
  await yes.click();
  // brain wants a fresh sign-in: the Confirm it's you dialog asks, and the same call goes again by itself once confirmed.
  await page.route("**/auth/link/me", (route) => route.fulfill({ status: 202, json: { status: "sent" } }));
  const confirmYou = page.getByRole("dialog", { name: "Confirm it's you" });
  await confirmYou.getByRole("button", { name: "Email me a link" }).click();
  await expect(confirmYou.getByRole("status")).toContainText("We emailed you a sign-in link.");
  await confirmYou.getByRole("button", { name: "I opened the link" }).click();
  await expect(page.getByText("Deleted Clients. You can restore it for 30 days.")).toBeFocused();
  await expect(page.getByRole("button", { name: "Restore Clients" })).toBeVisible();
  expect(bodies).toEqual([{}, {}]);
});

test("deleting a set that is already gone closes the confirm and reloads", async ({ page }) => {
  const state = await brain(page, "owner");
  await page.route("**/v1/social-sets/s1", (route) => {
    const [gone] = state.live.splice(1, 1);
    state.deleted.unshift({ ...gone!, deleted_at: new Date().toISOString() });
    return route.fulfill({ status: 404, json: { error: "not_found" } });
  });
  await page.goto("/sets");
  await page.getByRole("button", { name: "Delete Clients" }).click();
  await page.getByRole("button", { name: "Yes, delete" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "no longer there" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Sets", level: 2 })).toBeFocused();
  await expect(page.getByRole("button", { name: "Yes, delete" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Restore Clients" })).toBeVisible();
});

test("restore explains a taken name and the cap, then restores", async ({ page }) => {
  const state = await brain(page, "owner");
  let tries = 0;
  await page.route("**/v1/social-sets/s9/restore", (route) => {
    tries++;
    if (tries === 1) return route.fulfill({ status: 409, json: { error: "name_taken" } });
    if (tries === 2) return route.fulfill({ status: 409, json: { error: "too_many_sets" } });
    const [back] = state.deleted.splice(0, 1);
    state.live.push({ ...back!, deleted_at: null });
    return route.fulfill({ json: { ...back, deleted_at: null } });
  });
  await page.goto("/sets");
  const restore = page.getByRole("button", { name: "Restore Old" });
  await restore.click();
  await expect(page.getByRole("alert").filter({ hasText: "already has that name" })).toBeVisible();
  await restore.click();
  await expect(page.getByRole("alert").filter({ hasText: "50 sets" })).toBeVisible();
  await restore.click();
  await expect(page.getByText("Restored Old.")).toBeFocused();
  await expect(page.getByText("No recently deleted sets.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete Old" })).toBeVisible();
});

test("a member sees sets read-only", async ({ page }) => {
  await brain(page, "member");
  await page.goto("/sets");
  await expect(page.getByText("Only team owners and admins can change sets.")).toBeVisible();
  await expect(page.getByLabel("New set name")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^(Rename|Delete|Restore)/ })).toHaveCount(0);
  await page.goto("/connections");
  await expect(page.getByRole("list", { name: "Sets for Alice" }).getByRole("listitem")).toHaveText(["Clients"]);
  await page.getByRole("button", { name: "Settings for Alice" }).click();
  await expect(page.getByRole("button", { name: "Save", exact: true })).toHaveCount(0);
});

test("connections edits an account's sets and never lists the default set", async ({ page }) => {
  const state = await brain(page, "owner");
  const bodies: unknown[] = [];
  let setLoads = 0;
  await page.route(/\/v1\/social-sets$/, (route) => {
    setLoads++;
    return route.fallback();
  });
  await page.route("**/v1/connections/c2/sets", (route) => {
    bodies.push(route.request().postDataJSON());
    if (bodies.length === 1) return route.fulfill({ status: 422, json: { error: "invalid_sets" } });
    return route.fulfill({ json: { ...state.accounts[1], set_ids: ["d", "s1"] } });
  });
  await page.goto("/connections");
  await expect(page.getByRole("list", { name: "Sets for Alice" }).getByRole("listitem")).toHaveText(["Clients"]);
  await expect(page.getByRole("list", { name: "Sets for Bob" })).toHaveCount(0);
  await page.getByRole("button", { name: "Settings for Bob" }).click();
  const group = page.getByRole("group", { name: "Sets" });
  await expect(group.getByRole("checkbox", { name: /All sets/ })).toHaveCount(0);
  await group.getByRole("checkbox", { name: "Clients" }).check();
  // The top bar loads sets too; the page reloads them once after the error.
  const before = setLoads;
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "no longer exists" })).toBeVisible();
  await expect.poll(() => setLoads).toBe(before + 1);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Sets saved for Bob.")).toBeFocused();
  await expect(page.getByRole("list", { name: "Sets for Bob" }).getByRole("listitem")).toHaveText(["Clients"]);
  expect(bodies).toEqual([{ set_ids: ["d", "s1"] }, { set_ids: ["d", "s1"] }]);
});
