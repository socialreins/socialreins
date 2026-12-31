import { expect, test, type Page } from "./brain";

const me = { id: "u-me", email: "me@example.com", name: "Me", username: null, current_team: { id: "t1", name: "Acme", code: "acme22", role: "owner" } };
const account = (id: string, provider: string) => ({ id, provider, external_id: id, handle: `acme.${provider}`, display_name: "Acme", avatar_url: null, token_expires_at: null, set_ids: ["d"], created_at: "2026-10-20T10:00:00Z" });
const post = (over: Record<string, unknown>) => ({
  id: "p7", number: 7, social_set_id: "d", platform: "bluesky", body: "The big launch", media: [], thread: [], status: "published", scheduled_at: null, published_at: "2026-11-01T10:00:00Z", error: null,
  created_by: "u-me", created_at: "2026-11-01T10:00:00Z", updated_at: "2026-11-01T10:00:00Z", targets: [{ id: "t", social_account_id: "c0", status: "published", remote_id: "r", remote_url: null, error: null, published_at: "2026-11-01T10:00:00Z", parts: [] }], lists: [], group_id: null, ...over,
});

// A mock brain with one published Bluesky post, #7, and accounts on Bluesky and LinkedIn.
async function brain(page: Page) {
  await page.addInitScript(() => localStorage.setItem("passkey-prompt-snoozed-at", String(Date.now())));
  await page.route("**/auth/me", (r) => r.fulfill({ json: me }));
  await page.route("**/auth/passkeys", (r) => r.fulfill({ json: [] }));
  await page.route(/\/v1\//, (r) => {
    const { pathname } = new URL(r.request().url());
    if (/\/v1\/social-sets$/.test(pathname)) return r.fulfill({ json: [{ id: "d", name: "All sets", is_default: true, account_ids: ["c0", "c1"], account_count: 2, created_at: "2026-10-01T10:00:00Z", deleted_at: null }] });
    if (/\/v1\/connections$/.test(pathname)) return r.fulfill({ json: [account("c0", "bluesky"), account("c1", "linkedin")] });
    if (/\/v1\/teams$/.test(pathname)) return r.fulfill({ json: [me.current_team] });
    if (/\/queue$/.test(pathname)) return r.fulfill({ json: { time_zone: "UTC", slots: [], next: [] } });
    if (/\/v1\/posts\/7$/.test(pathname)) return r.fulfill({ json: post({}) });
    if (/\/v1\/posts$/.test(pathname)) return r.fulfill({ json: [post({})] });
    return r.fulfill({ json: [] });
  });
}

test("Mention a post puts its token in, says what each network does, and counts without it", async ({ page }) => {
  await brain(page);
  await page.goto("/posts/new");
  const text = page.getByLabel("Post", { exact: true });
  await text.fill("Again:");
  await page.getByRole("button", { name: "Mention a post in Post" }).click();
  await page.getByRole("menuitem", { name: /The big launch/ }).click();
  await expect(text).toHaveValue("Again: {{post:7}}");
  await expect(page.locator("[data-mention-note]")).toContainText("Post #7: quoted on Bluesky, removed on LinkedIn.");
  await expect(page.locator("#post-count")).toContainText("6/300");
  await text.fill("{{post:7}}");
  await expect(page.locator("[data-mention-note]")).toContainText("reposted on Bluesky, nothing to post on LinkedIn.");
});
