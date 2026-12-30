import type { Page } from "@playwright/test";
import { readAsBrain } from "../e2e/brain";

// A mock brain holding the heavy data the perf run measures: the same shapes tests/e2e uses, at the
// size the task names (Comments 200, the Inbox list 200, one conversation of 100 messages, 300 posts
// on the Posts list and 300 on the calendar).

const me = { id: "u-me", email: "me@example.com", name: "Me", username: null, current_team: { id: "t1", name: "Acme", code: "acme22", role: "owner" } };
const account = (id: string, provider: string, name: string) => ({
  id,
  provider,
  external_id: id,
  handle: id,
  display_name: name,
  avatar_url: null,
  token_expires_at: null,
  set_ids: ["d"],
  dm_access: true,
  created_at: "2026-10-20T10:00:00Z",
});
const accounts = [account("c1", "bluesky", "Alice"), account("c2", "facebook", "Acme Page"), account("c3", "youtube", "Acme Channel")];
const sets = [{ id: "d", name: "All sets", is_default: true, account_ids: accounts.map((a) => a.id), account_count: accounts.length, created_at: "2026-10-01T10:00:00Z", deleted_at: null }];
const inbox = (id: string, name: string, is_all: boolean) => ({
  id,
  number: is_all ? 1 : 2,
  name,
  is_all,
  account_ids: is_all ? [] : ["c1", "c2"],
  filters: { kinds: [], keywords: [], unanswered: false },
  created_at: "2026-10-20T10:00:00Z",
  updated_at: "2026-10-20T10:00:00Z",
});
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
// The month the run is in, so the calendar and the list always hold the whole set.
const NOW = new Date();
const monthIso = (day: number, hour: number) => new Date(NOW.getFullYear(), NOW.getMonth(), day, hour).toISOString();
const target = { id: "tg1", social_account_id: "c1", status: "published", remote_id: "at://x/1", remote_url: "https://bsky.app/profile/alice/post/1", error: null, published_at: monthIso(3, 8), parts: [], metrics: { likes: 12, comments: 3, shares: 1, views: null, fetched_at: monthIso(3, 9) } };
const post = (n: number, extra: Record<string, unknown> = {}) => ({
  id: `p-${n}`,
  number: 1000 + n,
  social_set_id: "d",
  platform: "bluesky",
  body: `Post number ${n}: a line of copy about the launch week and what comes next.`,
  media: [] as string[],
  thread: [] as { body: string; media: string[] }[],
  status: n % 5 === 0 ? "published" : "scheduled",
  scheduled_at: monthIso(1 + (n % 28), 8 + (n % 10)),
  published_at: n % 5 === 0 ? monthIso(1 + (n % 28), 8) : null,
  error: null,
  created_by: "u-me",
  created_at: "2026-11-01T10:00:00Z",
  updated_at: "2026-11-01T10:00:00Z",
  targets: n % 5 === 0 ? [target] : [],
  lists: [] as { id: string; name: string; position: number }[],
  group_id: null as string | null,
  repeat: n % 11 === 0 ? { every: "week", interval: 1, until: null, remaining: 3 } : null,
  approval: null as string | null,
  approval_note: null as string | null,
  ...extra,
});

const item = (n: number, kind: "comment" | "mention" | "dm", minutes: number) => ({
  id: `${kind === "dm" ? "d" : "c"}${n}`,
  number: 4000 + n,
  social_account_id: n % 3 === 0 ? "c2" : "c1",
  platform: n % 3 === 0 ? "facebook" : "bluesky",
  kind,
  remote_id: `r-${n}`,
  remote_url: kind === "dm" ? null : `https://example.test/${n}`,
  parent_remote_id: null,
  root_remote_id: null,
  convo_id: kind === "dm" ? "convo1" : null,
  post_id: kind === "dm" ? null : `p-${n % 280}`,
  author: { id: `a-${n}`, handle: `fan-${n}.bsky.social`, name: `Fan Number ${n}`, avatar_url: `https://cdn.bsky.app/img/avatar/plain/did:plc:fan${n}/bafy${n}@jpeg` },
  text: `Message number ${n}. Is the price still the same, and can you ship it this week?`,
  received_at: ago(minutes),
  state: "open",
  replied_at: null,
  replies: [] as unknown[],
  assigned_to: null as { id: string; name: string } | null,
  contact_tags: n % 10 === 0 ? ["customer"] : [],
  ai_draft: null,
  conversation: null as object | null,
});

export async function mockBrain(page: Page, opts: { comments?: number; inbox?: number; messages?: number; posts?: number } = {}) {
  const comments = Array.from({ length: opts.comments ?? 200 }, (_, i) => item(i + 1, i % 4 === 0 ? "mention" : "comment", 5 + i));
  const inboxRows = Array.from({ length: opts.inbox ?? 200 }, (_, i) => item(i + 1, "dm", 5 + i));
  // One conversation of 100 DMs: the open one, oldest first.
  const messages = Array.from({ length: opts.messages ?? 100 }, (_, i) => ({ ...item(i + 1, "dm", 600 - i * 3), convo_id: "convo1" })).sort((a, b) => a.received_at.localeCompare(b.received_at));
  const posts = Array.from({ length: opts.posts ?? 300 }, (_, i) => post(i + 1));
  readAsBrain(page);
  const state = { itemCalls: 0, conversationCalls: 0, postCalls: 0, listCalls: 0, images: 0 };

  await page.addInitScript(() => {
    localStorage.setItem("passkey-prompt-snoozed-at", String(Date.now()));
    localStorage.setItem("current-set:t1", "d");
  });
  // Anything else brain could be asked for answers an empty object, so no request leaves for a real host.
  await page.route(/\/v1\//, (r) => r.fulfill({ json: {} }));
  await page.route("**/auth/me", (r) => r.fulfill({ json: me }));
  await page.route("**/auth/passkeys", (r) => r.fulfill({ json: [] }));
  // A 1 by 1 PNG for every avatar, so a run can count how many the page fetched.
  await page.route("https://cdn.bsky.app/**", (r) => {
    state.images += 1;
    return r.fulfill({ status: 200, contentType: "image/png", body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==", "base64") });
  });
  await page.route(/\/v1\/connections$/, (r) => r.fulfill({ json: accounts }));
  await page.route(/\/v1\/social-sets$/, (r) => r.fulfill({ json: sets }));
  await page.route(/\/v1\/social-sets\/[^/]+\/queue$/, (r) => r.fulfill({ json: { time_zone: "Europe/Berlin", slots: [], next: [] } }));
  await page.route(/\/v1\/team\/billing$/, (r) => r.fulfill({ json: { enabled: false, plan: "free", limits: { inboxes: 3 } } }));
  await page.route(/\/v1\/team\/members$/, (r) => r.fulfill({ json: [{ id: "u-me", name: "Me", email: "me@example.com", role: "owner", joined_at: "2026-10-02T10:00:00Z" }] }));
  await page.route(/\/v1\/contact-tags$/, (r) => r.fulfill({ json: [{ tag: "customer", count: 20 }, { tag: "lead", count: 8 }] }));
  await page.route(/\/v1\/views(\?.*)?$/, (r) => r.fulfill({ json: [] }));
  await page.route(/\/v1\/inboxes$/, (r) => {
    const open = (i: { state: string; kind: string }) => i.state === "open";
    return r.fulfill({
      json: [inbox("all", "All", true), inbox("i2", "Questions", false)].map((i) => ({
        ...i,
        open_count: (i.is_all ? inboxRows : inboxRows.slice(0, 40)).filter(open).length,
        open_dm_count: (i.is_all ? inboxRows : inboxRows.slice(0, 40)).filter(open).length,
        open_comment_count: comments.filter(open).length,
      })),
    });
  });
  await page.route(/\/v1\/inboxes\/[^/]+\/items/, async (r) => {
    const q = new URL(r.request().url()).searchParams;
    state.listCalls += 1;
    const kind = q.get("kind");
    const rows =
      kind === "comments" ? comments
      : kind === "comment" || kind === "mention" ? comments.filter((i) => i.kind === kind)
      : kind === "activity" ? []
      : q.get("group") === "conversations" ? inboxRows.map((i) => ({ ...i, conversation: { count: 1, open_count: 1, first_at: i.received_at, last_at: i.received_at } }))
      : inboxRows;
    const search = q.get("q")?.toLowerCase();
    return r.fulfill({ json: { items: search ? rows.filter((i) => i.text.toLowerCase().includes(search)) : rows, next_cursor: null } });
  });
  await page.route(/\/v1\/inboxes\/[^/]+\/count(\?.*)?$/, (r) => r.fulfill({ json: { count: 200 } }));
  await page.route(/\/v1\/inbox-items\/[^/]+$/, (r) => {
    state.itemCalls += 1;
    const id = new URL(r.request().url()).pathname.split("/").at(-1)!;
    const found = [...messages, ...inboxRows, ...comments].find((i) => i.id === id || String(i.number) === id);
    if (!found) return r.fulfill({ status: 404, json: { error: "not_found" } });
    return r.fulfill({ json: found });
  });
  await page.route(/\/v1\/inbox-items\/[^/]+\/conversation(\?.*)?$/, (r) => {
    state.conversationCalls += 1;
    return r.fulfill({ json: { items: messages, has_more: false } });
  });
  await page.route(/\/v1\/inbox-items\/[^/]+\/thread$/, (r) => r.fulfill({ json: { posts: [], truncated: false } }));
  await page.route(/\/v1\/inbox-items\/[^/]+\/actions$/, (r) =>
    r.request().method() === "POST" ? r.fulfill({ json: { action: "like", remote_id: null } }) : r.fulfill({ json: { viewer: { liked: false, reposted: false, following: false, blocking: false, muted: false }, viewer_error: null, convo: null, hidden: false, log: [] } }),
  );
  await page.route(/\/v1\/inbox-items\/[^/]+\/automations$/, (r) => r.fulfill({ json: { automations: [] } }));
  await page.route(/\/v1\/posts\/(?!bulk)[^/?]+\/events(\?.*)?$/, (r) => r.fulfill({ json: { events: [], next_cursor: null } }));
  await page.route(/\/v1\/posts\/(?!bulk)[^/?]+\/page$/, (r) => r.fulfill({ json: { enabled: false, code: null, details: null } }));
  await page.route(/\/v1\/posts\/(?!bulk)[^/?]+$/, (r) => {
    state.postCalls += 1;
    const id = new URL(r.request().url()).pathname.split("/").at(-1)!;
    const found = posts.find((p) => p.id === id || String(p.number) === id);
    return found ? r.fulfill({ json: found }) : r.fulfill({ status: 404, json: { error: "not_found" } });
  });
  await page.route(/\/v1\/posts(\?.*)?$/, (r) => {
    state.postCalls += 1;
    const q = new URL(r.request().url()).searchParams;
    if (q.get("status") === "draft") return r.fulfill({ json: [] });
    return r.fulfill({ json: posts });
  });
  await page.route(/\/v1\/(lists|media-library|snippets|feeds)(\?.*)?$/, (r) => r.fulfill({ json: { items: [], next_cursor: null } }));
  return state;
}
