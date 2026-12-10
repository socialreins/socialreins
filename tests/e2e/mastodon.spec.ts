import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Mastodon: a server typed in a form, then brain's redirect to that server's own sign-in and back.
const me = { id: "u-me", email: "me@example.com", name: "Me", username: null, current_team: { id: "t1", name: "Acme", code: "acme22", role: "owner" } };
const alice = { id: "c1", provider: "bluesky", external_id: "did:plc:alice", handle: "alice.bsky.social", display_name: "Alice", avatar_url: null, token_expires_at: null, set_ids: ["d"], created_at: "2026-10-20T10:00:00Z" };
const ann = {
  ...alice,
  id: "m1",
  provider: "mastodon",
  external_id: "109@mastodon.social",
  handle: "@ann@mastodon.social",
  display_name: "Ann",
  reconnect: true,
  status: "reconnect",
  mastodon_limits: { max_characters: 500, max_media_attachments: 4, image_size_limit: 16_000_000, video_size_limit: 99_000_000 },
};
const sets = [{ id: "d", name: "All sets", is_default: true, account_ids: ["c1", "m1"], account_count: 2, created_at: "2026-10-01T10:00:00Z", deleted_at: null }];
const providers = [{ provider: "bluesky", configured: true }, { provider: "mastodon", configured: true }];

async function signedIn(page: Page, accounts: unknown[] = [alice], listed: unknown[] = providers) {
  await page.route("**/auth/me", (route) => route.fulfill({ json: me }));
  await page.route(/\/v1\/social-sets$/, (route) => route.fulfill({ json: sets }));
  await page.route("**/v1/connections", (route) => route.fulfill({ json: accounts }));
  await page.route("**/v1/connections/providers", (route) => route.fulfill({ json: listed }));
}
const openMastodon = async (page: Page) => {
  await page.getByRole("button", { name: "Add account" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Mastodon" }).click();
};
// brain's redirect, answered as brain would: the browser lands back on Accounts with what happened.
async function brainSends(page: Page, query: string, seen: string[] = []) {
  await page.route("**/connections/mastodon/redirect**", (route) => {
    seen.push(route.request().url());
    return route.fulfill({ status: 302, headers: { location: `${new URL(page.url()).origin}/t/acme22/connections?${query}` } });
  });
}

test("Add account asks for the server, then goes to brain with it", async ({ page }) => {
  await signedIn(page);
  const seen: string[] = [];
  await brainSends(page, "connected=mastodon", seen);
  await page.goto("/connections");
  await openMastodon(page);
  const dialog = page.getByRole("dialog", { name: "Connect Mastodon" });
  await expect(page.getByLabel("Your Mastodon server")).toBeFocused();
  await expect(dialog).toContainText("Your password never comes here.");
  await page.getByLabel("Your Mastodon server").fill(" mastodon.social ");
  await page.getByRole("button", { name: "Continue to Mastodon" }).click();
  await expect(page.getByText("Connected your Mastodon account.")).toBeVisible();
  expect(seen).toHaveLength(1);
  const url = new URL(seen[0]!);
  expect(url.pathname).toBe("/connections/mastodon/redirect");
  expect(url.searchParams.get("host")).toBe("mastodon.social");
  expect(url.searchParams.get("team")).toBe("acme22");
});

test("a server brain refuses lands back with the reason in words", async ({ page }) => {
  await signedIn(page);
  await brainSends(page, "connect_error=not_mastodon&provider=mastodon");
  await page.goto("/connections");
  await openMastodon(page);
  await page.getByLabel("Your Mastodon server").fill("example.com");
  await page.getByRole("button", { name: "Continue to Mastodon" }).click();
  await expect(page.getByText("That server doesn't answer as Mastodon does")).toBeVisible();
});

test("Back returns to the networks, on the Mastodon tile, and the tile is absent when brain does not list Mastodon", async ({ page }) => {
  await signedIn(page);
  await page.goto("/connections");
  await openMastodon(page);
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.getByRole("dialog").getByRole("button", { name: "Mastodon" })).toBeFocused();
  await page.reload();
  await page.unroute("**/v1/connections/providers");
  await page.route("**/v1/connections/providers", (route) => route.fulfill({ json: [{ provider: "bluesky", configured: true }] }));
  await page.reload();
  await page.getByRole("button", { name: "Add account" }).click();
  await expect(page.getByRole("dialog").getByRole("button", { name: "Mastodon" })).toHaveCount(0);
});

test("a Mastodon account that must be connected again reconnects on its own server", async ({ page }) => {
  await signedIn(page, [alice, ann]);
  await page.goto("/connections");
  await page.getByRole("tab", { name: /^Mastodon/ }).click();
  await expect(page.getByRole("tabpanel").getByText("Reconnect needed", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Settings for Ann" }).click();
  const link = page.getByRole("dialog", { name: "Settings for Ann" }).getByRole("link", { name: /^Reconnect/ });
  await expect(link).toBeVisible();
  const href = new URL((await link.getAttribute("href"))!);
  expect(href.pathname).toBe("/connections/mastodon/redirect");
  expect(href.searchParams.get("host")).toBe("mastodon.social");
});

test("the Mastodon form has no serious accessibility problem", async ({ page }) => {
  await signedIn(page);
  await page.goto("/connections");
  await openMastodon(page);
  const results = await new AxeBuilder({ page }).include("dialog").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]).analyze();
  expect(results.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => ({ rule: v.id, elements: v.nodes.map((n) => n.html) }))).toEqual([]);
});

// The composer.
// 4 + 23 + 5 + 4: a link is 23 and @bob@example.social is @bob.
const healthy = { ...ann, reconnect: undefined, status: "ok" };
test("a Mastodon post counts a link as 23, takes 500 characters and four images, and has no thread, first comment or cover", async ({ page }) => {
  await signedIn(page, [healthy]);
  let sent: Record<string, unknown> | undefined;
  await page.route("**/v1/posts", (route) => {
    sent = route.request().postDataJSON();
    return route.fulfill({ status: 201, json: { id: "p1", social_set_id: "d", status: "draft", media: [], thread: [], targets: [], lists: [], group_id: null, scheduled_at: null, published_at: null, error: null, created_by: "u-me", created_at: "2026-11-01T10:00:00Z", updated_at: "2026-11-01T10:00:00Z", ...sent } });
  });
  await page.goto("/posts/new");
  const body = page.getByLabel("Post", { exact: true });
  await body.fill("see https://example.com/a/very/long/address/that/would/count/a/lot/of/characters for @bob@example.social");
  await expect(page.getByText("Mastodon 36/500")).toBeVisible();
  await body.fill("a".repeat(501));
  await expect(page.getByRole("alert").filter({ hasText: "1 over Mastodon's limit of 500" })).toBeVisible();
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Mastodon takes at most 500 characters, where a link counts as 23" })).toBeVisible();
  expect(sent).toBeUndefined();
  await expect(page.getByRole("button", { name: "Add to thread" })).toHaveCount(0);
  await expect(page.getByLabel("First comment", { exact: true })).toHaveCount(0);
  await body.fill("hello");
  await page.getByRole("button", { name: "Add image" }).click();
  await page.getByLabel("Image 1 link").fill("https://example.com/pic.png");
  await expect(page.getByText("Add alt text to each image below:", { exact: false })).toContainText("Mastodon");
  await expect(page.getByLabel("Cover image link")).toHaveCount(0);
  await page.getByLabel("About images").click();
  await expect(page.getByText("Mastodon takes up to 4 JPEG, PNG, WebP or GIF images, or one MP4 or MOV video or GIF on its own.")).toBeVisible();
  await expect(page.getByText(/a video up to 99 MB on Mastodon/)).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page).toHaveURL("/t/acme22/posts/p1");
  expect(sent).toMatchObject({ platform: "mastodon", body: "hello", media: ["https://example.com/pic.png"] });
});
