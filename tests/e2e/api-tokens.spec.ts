import { expect, test, type Page } from "@playwright/test";

type Role = "owner" | "admin" | "member";
const me = (role: Role) => ({
  id: "u-me",
  email: "me@example.com",
  name: "Me",
  username: null,
  current_team: { id: "t1", name: "Acme", code: "acme22", role },
});
const set = (id: string, name: string) => ({
  id,
  name,
  is_default: id === "d",
  account_ids: [],
  account_count: 0,
  created_at: "2026-10-01T10:00:00Z",
  deleted_at: null,
});
const token = (id: string, name: string, extra = {}) => ({
  id,
  name,
  social_set_id: null as string | null,
  prefix_hint: `sr_team_live_${id}`,
  created_by: "u-me",
  last_used_at: null as string | null,
  expires_at: null as string | null,
  created_at: "2026-10-01T10:00:00Z",
  ...extra,
});
const SECRET = "sr_set_live_k2abcdefghijklmnopqrstuvwxyz0123456789abcdefghijkl";

const items = (page: Page) => page.getByRole("region", { name: "Tokens" }).getByRole("listitem");

// A small in-memory brain for API tokens, so reloads see each change.
async function brain(page: Page, role: Role) {
  const state = {
    tokens: [
      token("k1", "Content Machine", { last_used_at: "2026-10-20T10:00:00Z" }),
      token("k0", "Clients bot", { social_set_id: "s1", expires_at: "2027-01-01T10:00:00Z" }),
    ],
    bodies: [] as unknown[],
    reauth: false,
  };
  await page.route("**/auth/me", (route) => route.fulfill({ json: me(role) }));
  await page.route(/\/v1\/social-sets$/, (route) => route.fulfill({ json: [set("d", "All sets"), set("s1", "Clients")] }));
  await page.route("**/v1/api-tokens", (route) => {
    const req = route.request();
    if (role === "member") return route.fulfill({ status: 403, json: { error: "forbidden" } });
    if (req.method() !== "POST") return route.fulfill({ json: state.tokens });
    state.bodies.push(req.postDataJSON());
    if (state.reauth) return route.fulfill({ status: 403, json: { error: "reauth_required" } });
    const body = req.postDataJSON();
    const made = token("k2", body.name, { social_set_id: body.social_set_id ?? null, read_only: body.read_only ?? false, prefix_hint: "sr_set_live_k2ab" });
    state.tokens.unshift(made);
    return route.fulfill({ status: 201, json: { token: made, secret: SECRET } });
  });
  await page.route(/\/v1\/api-tokens\/[^/]+$/, (route) => {
    const id = route.request().url().split("/").pop();
    state.tokens = state.tokens.filter((t) => t.id !== id);
    return route.fulfill({ status: 204 });
  });
  return state;
}

test("API tokens are in Settings in the sidebar", async ({ page }) => {
  await brain(page, "owner");
  await page.goto("/home");
  await page.getByRole("navigation", { name: "App" }).getByRole("link", { name: "Settings", exact: true }).click();
  await expect(page).toHaveURL("/t/acme22/settings");
  await expect(page.getByRole("heading", { name: "Tokens" })).toBeVisible();
});

test("lists tokens with scope, prefix and dates", async ({ page }) => {
  await brain(page, "admin");
  await page.goto("/api-tokens");
  const list = items(page);
  await expect(list).toHaveCount(2);
  await expect(list.first()).toContainText("Content Machine");
  await expect(list.first()).toContainText("Whole team. sr_team_live_k1...");
  await expect(list.first()).toContainText(/Created .+\. Last used .+2026\. Never expires\./);
  await expect(list.nth(1)).toContainText("Clients. sr_team_live_k0...");
  await expect(list.nth(1)).toContainText(/Last used never\. Expires .+2027\./);
});

test("create asks for a fresh sign-in, then shows the secret once", { tag: "@cross-browser" }, async ({ page, context, browserName }) => {
  // Only Chromium grants clipboard permissions. WebKit and Firefox copy from the click instead, and a page cannot
  // read the clipboard back there, so the read below is Chromium's and the button's Copied state is asserted everywhere.
  if (browserName === "chromium") await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const state = await brain(page, "owner");
  state.reauth = true;
  await page.goto("/api-tokens");
  await page.getByLabel("Token name").fill("Clients CM");
  await page.getByLabel("Scope").selectOption({ label: "Clients" });
  await page.getByLabel("Expires").selectOption({ label: "90 days" });
  await page.getByLabel(/^Read only/).check();
  await page.getByRole("button", { name: "Create token" }).click();
  const reauth = page.getByRole("alert").filter({ hasText: "needs a fresh sign-in" });
  await expect(reauth).toBeVisible();
  await expect(reauth.getByRole("button", { name: "an emailed link" })).toBeVisible();
  await expect(reauth.getByRole("link", { name: "Sign in again" })).toHaveCount(0);
  await expect(page.getByLabel(/Secret for/)).toHaveCount(0);

  // Confirming happens on this page: no trip to /login.
  let asked = 0;
  await page.route("**/auth/link/me", (route) => {
    asked += 1;
    return route.fulfill({ status: 202, json: { status: "sent" } });
  });
  await page.route("**/auth/passkeys/login/start", (route) => route.fulfill({ status: 429, json: { error: "rate_limited" } }));
  await reauth.getByRole("button", { name: "a passkey" }).click();
  await expect(reauth).toContainText("Too many attempts. Wait a minute, then try again.");
  await reauth.getByRole("button", { name: "an emailed link" }).click();
  await expect(page.getByText("We emailed you a sign-in link")).toBeFocused();
  expect(asked).toBe(1);
  await expect(page).toHaveURL(/\/settings$/);

  state.reauth = false;
  await page.getByRole("button", { name: "Create token" }).click();
  const secret = page.getByLabel("Secret for Clients CM");
  await expect(secret).toHaveValue(SECRET);
  await expect(secret).toHaveAttribute("readonly");
  await expect(secret).toBeFocused();
  await expect(page.getByText("It won't be shown again.")).toBeVisible();
  await expect(page.getByText(/curl -H "Authorization: Bearer <token>" http:\/\/\S+\/v1\/me/)).toBeVisible();
  await page.getByRole("button", { name: "Copy" }).click();
  await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
  if (browserName === "chromium") expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(SECRET);
  await page.getByRole("button", { name: "Done, hide the secret" }).click();
  await expect(page.getByLabel(/Secret for/)).toHaveCount(0);
  await expect(page.getByLabel("Token name")).toBeFocused();
  await expect(items(page).first()).toContainText("Clients CM");
  await expect(items(page).first()).toContainText("Clients. Read only. sr_set_live_k2ab...");
  await expect(items(page).nth(1)).not.toContainText("Read only");
  expect(state.bodies).toEqual([
    { name: "Clients CM", social_set_id: "s1", expires_in_days: 90, read_only: true },
    { name: "Clients CM", social_set_id: "s1", expires_in_days: 90, read_only: true },
  ]);
  // Never in the URL or storage, so a reload leaves only the hint.
  expect(page.url()).not.toContain(SECRET);
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))).not.toContain(SECRET);
  await page.reload();
  await expect(items(page).first()).toContainText("Clients CM");
  await expect(page.getByLabel(/Secret for/)).toHaveCount(0);
  await expect(page.getByText(SECRET)).toHaveCount(0);
});

test("explains the token limit", async ({ page }) => {
  await brain(page, "owner");
  await page.route("**/v1/api-tokens", (route) =>
    route.request().method() === "POST" ? route.fulfill({ status: 409, json: { error: "too_many_tokens" } }) : route.fallback(),
  );
  await page.goto("/api-tokens");
  await page.getByLabel("Token name").fill("One more");
  await page.getByRole("button", { name: "Create token" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "20 tokens" })).toBeVisible();
});

test("revoke asks first", async ({ page }) => {
  const state = await brain(page, "owner");
  await page.goto("/api-tokens");
  await page.getByRole("button", { name: "Revoke Content Machine" }).click();
  const yes = page.getByRole("button", { name: "Yes, revoke" });
  await expect(yes).toBeFocused();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("button", { name: "Revoke Content Machine" })).toBeFocused();
  expect(state.tokens).toHaveLength(2);
  await page.getByRole("button", { name: "Revoke Content Machine" }).click();
  await expect(yes).toHaveAccessibleDescription(/Revoke Content Machine\?/);
  await yes.click();
  await expect(page.getByText("Revoked Content Machine. It stops working at once.")).toBeFocused();
  await expect(items(page)).toHaveCount(1);
  expect(state.tokens.map((t) => t.id)).toEqual(["k0"]);
});

test("a member sees who manages tokens", async ({ page }) => {
  let listed = false;
  await brain(page, "member");
  await page.route("**/v1/api-tokens", (route) => {
    listed = true;
    return route.fallback();
  });
  await page.goto("/api-tokens");
  await expect(page.getByText("Only team owners and admins can manage API tokens and the webhook.")).toBeVisible();
  await expect(page.getByLabel("Token name")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Revoke/ })).toHaveCount(0);
  expect(listed).toBe(false);
});
