import { expect, test, type Page } from "@playwright/test";
import { queueReplies } from "./reply-queue";

// The Telegram inbox: the switch in the chat's settings, and a comment from the channel's discussion group answered and
// reacted to from Comments. brain is a mock.
const me = {
  id: "u-me",
  email: "me@example.com",
  name: "Me",
  username: null,
  current_team: { id: "t1", name: "Acme", code: "acme22", role: "owner" },
};
const chat = (extra = {}) => ({
  id: "tg1",
  provider: "telegram",
  external_id: "-1001234567890",
  handle: "@acme_news",
  display_name: "Acme News",
  avatar_url: null,
  token_expires_at: null,
  set_ids: ["d"],
  created_at: "2026-10-20T10:00:00Z",
  telegram_inbox: false,
  ...extra,
});
const sets = [{ id: "d", name: "All sets", is_default: true, account_ids: ["tg1"], account_count: 1, created_at: "2026-10-01T10:00:00Z", deleted_at: null }];
const all = { id: "all", name: "All", is_all: true, account_ids: [], filters: { kinds: [], keywords: [], unanswered: false }, created_at: "2026-10-20T10:00:00Z", updated_at: "2026-10-20T10:00:00Z" };
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const comment = (extra = {}) => ({
  id: "tc1",
  social_account_id: "tg1",
  platform: "telegram",
  kind: "comment",
  remote_id: "-1009876543210:55",
  remote_url: "https://t.me/acme_news/12?comment=55",
  parent_remote_id: "-1009876543210:54",
  root_remote_id: "-1009876543210:54",
  convo_id: null,
  post_id: null,
  author: { id: "777", handle: "dana", name: "Dana", avatar_url: null },
  text: "When does the next release land?",
  received_at: ago(5),
  state: "open",
  replied_at: null as string | null,
  replies: [] as unknown[],
  attachments: [],
  can_react: true,
  my_reaction: null as string | null,
  ...extra,
});

async function signedIn(page: Page, accounts: unknown[]) {
  await page.route("**/auth/me", (route) => route.fulfill({ json: me }));
  await page.route("**/v1/connections", (route) => route.fulfill({ json: accounts }));
  await page.route("**/v1/connections/providers", (route) => route.fulfill({ json: [{ provider: "telegram", configured: true }] }));
  await page.route(/\/v1\/social-sets$/, (route) => route.fulfill({ json: sets }));
}

test("the inbox switch of a Telegram chat turns on, and a brain with no public address says why", async ({ page }) => {
  await signedIn(page, [chat()]);
  const bodies: unknown[] = [];
  let refuse = true;
  await page.route("**/v1/connections/tg1/telegram-inbox", (route) => {
    bodies.push(route.request().postDataJSON());
    return refuse ? route.fulfill({ status: 422, json: { error: "inbox_needs_public_address" } }) : route.fulfill({ json: { enabled: true } });
  });
  await page.goto("/connections");
  await page.getByRole("tab", { name: /^Telegram/ }).click();
  await page.getByRole("button", { name: "Settings for Acme News" }).click();
  const settings = page.getByRole("dialog", { name: "Settings for Acme News" });
  const toggle = settings.getByRole("switch", { name: "Read this chat's inbox" });
  await expect(toggle).not.toBeChecked();
  await expect(settings).toContainText("Telegram keeps no history");
  await expect(settings).toContainText("administrator of the group");
  await toggle.click();
  await expect(settings.getByRole("alert")).toContainText("Needs a public address: this install is not reachable from the internet");
  await expect(toggle).not.toBeChecked();
  refuse = false;
  await toggle.click();
  await expect(toggle).toBeChecked();
  await expect(settings.getByRole("alert")).toHaveCount(0);
  expect(bodies).toEqual([{ enabled: true }, { enabled: true }]);
});

test("a chat with the inbox on offers to turn it off", async ({ page }) => {
  await signedIn(page, [chat({ telegram_inbox: true })]);
  const bodies: unknown[] = [];
  await page.route("**/v1/connections/tg1/telegram-inbox", (route) => {
    bodies.push(route.request().postDataJSON());
    return route.fulfill({ json: { enabled: false } });
  });
  await page.goto("/connections");
  await page.getByRole("tab", { name: /^Telegram/ }).click();
  await page.getByRole("button", { name: "Settings for Acme News" }).click();
  const toggle = page.getByRole("dialog", { name: "Settings for Acme News" }).getByRole("switch", { name: "Read this chat's inbox" });
  await expect(toggle).toBeChecked();
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  expect(bodies).toEqual([{ enabled: false }]);
});

async function brain(page: Page) {
  const state = { item: comment(), replies: [] as unknown[], reactions: [] as unknown[], refuseReaction: false };
  await signedIn(page, [chat({ telegram_inbox: true })]);
  await page.route("**/v1/inboxes", (route) => route.fulfill({ json: [{ ...all, open_count: 1 }] }));
  await page.route(/\/v1\/inboxes\/[^/]+\/items/, (route) => route.fulfill({ json: { items: [{ ...state.item, conversation: null }], next_cursor: null } }));
  await page.route(/\/v1\/inbox-items\/tc1$/, (route) => route.fulfill({ json: state.item }));
  await page.route(/\/v1\/inbox-items\/tc1\/replies$/, (route) => route.fulfill({ json: { items: [] } }));
  await page.route(/\/v1\/inbox-items\/tc1\/actions$/, (route) => route.fulfill({ json: { viewer: null, viewer_error: "unsupported_platform", convo: null, hidden: false, log: [] } }));
  await page.route(/\/v1\/inbox-items\/tc1\/reaction$/, (route) => {
    const body = route.request().postDataJSON() as { emoji: string | null };
    state.reactions.push(body);
    if (state.refuseReaction) return route.fulfill({ status: 422, json: { error: "telegram_failed", message: "Telegram would not take that reaction: the bot is not an administrator of this chat." } });
    state.item = comment({ my_reaction: body.emoji });
    return route.fulfill({ json: state.item });
  });
  await queueReplies(page, /\/v1\/inbox-items\/tc1\/reply-jobs$/, (route) => {
    const body = route.request().postDataJSON();
    state.replies.push(body);
    state.item = comment({ replied_at: new Date().toISOString(), replies: [{ id: "r1", kind: "public", text: body.text, remote_id: "-1009876543210:56", remote_url: null, sent_by: "u-me", automation_id: null, created_at: new Date().toISOString() }] });
    return route.fulfill({ status: 201, json: state.item });
  });
  return state;
}

test("a comment in a Telegram discussion group is answered in 4096 characters and takes a reaction", async ({ page }) => {
  const state = await brain(page);
  await page.goto("/comments?item=tc1");
  const detail = page.getByRole("region", { name: "Item" });
  await expect(detail.getByRole("heading", { name: "Dana" })).toBeVisible();
  await expect(detail.getByText("When does the next release land?")).toBeVisible();
  await expect(detail.getByRole("link", { name: "View on Telegram" })).toHaveAttribute("href", "https://t.me/acme_news/12?comment=55");
  // A comment on Telegram takes a reaction, as a message does elsewhere.
  const group = detail.getByRole("group", { name: "React to this message" });
  // Telegram's own list: 😂 and 😮 are not offered to a bot.
  await expect(group.getByRole("button", { name: "React 😂" })).toHaveCount(0);
  await expect(group.getByRole("button", { name: "React 🔥" })).toBeVisible();
  await group.getByRole("button", { name: "React 👍" }).click();
  await expect(group.getByRole("button", { name: "Remove your 👍 reaction", pressed: true })).toBeVisible();
  await group.getByRole("button", { name: "Remove your 👍 reaction" }).click();
  await expect(group.getByRole("button", { pressed: true })).toHaveCount(0);
  expect(state.reactions).toEqual([{ emoji: "👍" }, { emoji: null }]);
  const box = detail.getByLabel("Reply publicly");
  await expect(box).toHaveAttribute("placeholder", "Reply to Dana on Telegram");
  await box.fill("a".repeat(4097));
  await expect(detail.getByText("4097 of 4096 characters")).toBeVisible();
  await expect(detail.getByRole("button", { name: "Reply", exact: true })).toBeDisabled();
  await box.fill("Friday, if the checks stay green.");
  await detail.getByRole("button", { name: "Reply", exact: true }).click();
  await expect.poll(() => state.replies).toEqual([{ text: "Friday, if the checks stay green." }]);
});

test("a refused Telegram reaction says why and puts the emoji back", async ({ page }) => {
  const state = await brain(page);
  state.refuseReaction = true;
  await page.goto("/comments?item=tc1");
  const group = page.getByRole("region", { name: "Item" }).getByRole("group", { name: "React to this message" });
  await group.getByRole("button", { name: "React ❤" }).click();
  await expect(group.getByRole("alert")).toContainText("the bot is not an administrator of this chat");
  await expect(group.getByRole("button", { pressed: true })).toHaveCount(0);
});
