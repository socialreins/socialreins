import { afterEach, describe, expect, it, vi } from "vitest";
import {
  attentionName,
  attentionOf,
  commentsWaiting,
  commentsWaitingHref,
  messagesWaiting,
  messagesWaitingHref,
  NOTHING_WAITING,
  readAttention,
  tasksDue,
  tasksDueHref,
} from "@/lib/attention";

const answer = (body: unknown) => Response.json(body);

afterEach(() => vi.unstubAllGlobals());

describe("what is waiting", () => {
  it("adds unanswered comments to the open tasks due today and overdue", () => {
    expect(attentionOf({ unanswered: 3 }, { due_today: 2, overdue: 1 })).toEqual({ comments: 3, messages: 0, tasks: 3, total: 6 });
    // Open direct messages count too.
    expect(attentionOf({ unanswered: 3 }, { due_today: 2, overdue: 1 }, 4)).toEqual({ comments: 3, messages: 4, tasks: 3, total: 10 });
    // Overdue and due today never name the same task, so both count.
    expect(attentionOf({ unanswered: 0 }, { due_today: 4, overdue: 0 }).total).toBe(4);
    expect(attentionOf({ unanswered: 5 }, { due_today: 0, overdue: 2 })).toEqual({ comments: 5, messages: 0, tasks: 2, total: 7 });
  });

  it("says nothing waiting as zero, and never a negative or broken number", () => {
    expect(attentionOf({ unanswered: 0 }, { due_today: 0, overdue: 0 })).toEqual({ comments: 0, messages: 0, tasks: 0, total: 0 });
    // Brain sends whole numbers; anything else is left out rather than shown wrong.
    expect(attentionOf({ unanswered: -2 }, { due_today: Number.NaN, overdue: 1 }, -3)).toEqual({ comments: 0, messages: 0, tasks: 1, total: 1 });
  });
});

describe("the words", () => {
  it("counts comments and tasks in the singular and the plural", () => {
    expect([commentsWaiting(0), commentsWaiting(1), commentsWaiting(4)]).toEqual(["0 comments waiting", "1 comment waiting", "4 comments waiting"]);
    expect([tasksDue(0), tasksDue(1), tasksDue(3)]).toEqual(["0 tasks due", "1 task due", "3 tasks due"]);
    expect([messagesWaiting(1), messagesWaiting(2)]).toEqual(["1 message waiting", "2 messages waiting"]);
    expect(NOTHING_WAITING).toBe("Nothing needs your attention.");
  });

  it("names the button with the number, then what it is made of", () => {
    expect(attentionName({ comments: 2, messages: 1, tasks: 1, total: 4 })).toBe("Needs attention, 4: 2 comments waiting, 1 message waiting, 1 task due");
  });

  it("links each line to the filter that opens that list", () => {
    expect(commentsWaitingHref).toBe("/comments?answer=unanswered");
    expect(messagesWaitingHref).toBe("/inbox");
    expect(tasksDueHref).toBe("/tasks?due=today");
  });
});

describe("the read", () => {
  const comments = { all: 6, unanswered: 2, assigned_to_me: 0, hidden: 0, by_network: {} };
  const tasks = { open: 5, done: 1, overdue: 1, due_today: 2, mine_open: 0 };

  const inboxes = [
    { id: "i1", is_all: false, open_dm_count: 9 },
    { id: "all", is_all: true, open_dm_count: 3 },
  ];
  const reply = (url: string, list: unknown = inboxes) =>
    String(url).includes("/v1/comments/counts") ? answer(comments) : String(url).includes("/v1/inboxes") ? answer(list) : answer(tasks);

  it("asks the counts once and adds them, the All inbox's open DMs among them", async () => {
    const fetch = vi.fn(async (url: string) => reply(url));
    vi.stubGlobal("fetch", fetch);
    expect(await readAttention()).toEqual({ comments: 2, messages: 3, tasks: 3, total: 8 });
    expect(fetch).toHaveBeenCalledTimes(3);
    for (const [url] of fetch.mock.calls as unknown as [string][]) {
      expect(url).toMatch(/\/(v1\/comments\/counts|v1\/tasks\/counts|v1\/inboxes)(\?|$)/);
    }
  });

  it("still counts comments and tasks when only the inboxes fail", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => (String(url).includes("/v1/inboxes") ? new Response(null, { status: 500 }) : reply(url))),
    );
    expect(await readAttention()).toEqual({ comments: 2, messages: 0, tasks: 3, total: 5 });
  });

  it("gives no number when either call fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        String(url).includes("/v1/comments/counts") ? new Response(null, { status: 500 }) : reply(url),
      ),
    );
    expect(await readAttention()).toBeNull();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        String(url).includes("/v1/tasks/counts") ? new Response(null, { status: 500 }) : reply(url),
      ),
    );
    expect(await readAttention()).toBeNull();
  });
});

describe("the counts within a set", () => {
  it("ask what the Comments page and the Inbox ask for the same accounts", async () => {
    const { getCommentCounts } = await import("@/lib/comments");
    const { countItems } = await import("@/lib/inbox");
    const { NOBODY, openCommentCounts, openDmCount } = await import("@/lib/waiting");
    const fetch = vi.fn(async (url: string) => (void url, answer({})));
    vi.stubGlobal("fetch", fetch);
    const asked = (n: number) => {
      const url = new URL(fetch.mock.calls[n]![0], "https://brain.test");
      return [url.pathname, Object.fromEntries(url.searchParams)];
    };
    await openCommentCounts();
    await getCommentCounts({}, [], "open");
    expect(asked(0)).toEqual(asked(1));
    await openDmCount("all", ["a", "b"]);
    await countItems("all", "open", "dm", "", { accountIds: ["a", "b"] });
    expect(asked(2)).toEqual(asked(3));
    await openCommentCounts([]);
    expect(asked(4)[1]).toMatchObject({ account_ids: NOBODY, state: "open" });
  });
});

describe("what moves the header's count", () => {
  it("is a change to a task or an inbox item, and not a read, and not the queueing of a reply", async () => {
    const { movesAttention } = await import("@/lib/attention-signal");
    expect(movesAttention("/v1/tasks", "POST")).toBe(true);
    expect(movesAttention("/v1/tasks/abc", "PATCH")).toBe(true);
    expect(movesAttention("/v1/tasks/abc", "DELETE")).toBe(true);
    expect(movesAttention("/v1/inbox-items/abc", "PATCH")).toBe(true);
    expect(movesAttention("/v1/inbox-items/bulk", "POST")).toBe(true);
    expect(movesAttention("/v1/tasks/counts", "GET")).toBe(false);
    expect(movesAttention("/v1/inbox-items/abc", "GET")).toBe(false);
    expect(movesAttention("/v1/inbox-items/abc/reply-jobs", "POST")).toBe(false);
    expect(movesAttention("/v1/posts", "POST")).toBe(false);
  });
});

describe("nudging the header's number", () => {
  it("tells the shell what changed, and stops when it stops listening", async () => {
    const { nudgeAttention, onNudgeAttention } = await import("@/lib/attention-signal");
    const heard: object[] = [];
    const target = new EventTarget();
    vi.stubGlobal("window", target);
    const off = onNudgeAttention((by) => heard.push(by));
    nudgeAttention({ comments: -1 });
    nudgeAttention({ messages: -2, comments: -1 });
    off();
    nudgeAttention({ comments: -5 });
    vi.unstubAllGlobals();
    expect(heard).toEqual([{ comments: -1 }, { messages: -2, comments: -1 }]);
  });

  describe("within the set picked in the top bar", () => {
    const comments = { all: 6, unanswered: 2, assigned_to_me: 0, hidden: 0, by_network: {} };
    const tasks = { open: 5, done: 1, overdue: 1, due_today: 2, mine_open: 0 };
    const inboxes = [{ id: "all", is_all: true, open_dm_count: 3 }];
    const reply = (url: string) => (String(url).includes("/v1/comments/counts") ? answer(comments) : String(url).includes("/v1/inboxes") ? answer(inboxes) : answer(tasks));
    const sets = [
      { id: "d", is_default: true, account_ids: ["a1", "a2"] },
      { id: "bn", is_default: false, account_ids: ["a1"] },
    ];
    const seen: string[] = [];
    const scoped = (url: string) => {
      seen.push(String(url));
      const u = String(url);
      if (u.includes("/v1/social-sets")) return answer(sets);
      if (u.includes("/v1/inboxes/all/count")) return answer({ count: 1 });
      return reply(url);
    };

    it("counts the set's comments and DMs, not the team's", async () => {
      seen.length = 0;
      vi.stubGlobal("fetch", vi.fn(async (url: string) => scoped(url)));
      const a = await readAttention("bn");
      expect(a).toEqual({ comments: 2, messages: 1, tasks: 3, total: 6 });
      const counts = seen.find((u) => u.includes("/v1/comments/counts"))!;
      expect(counts).toContain("account_ids=a1");
      expect(seen.find((u) => u.includes("/v1/inboxes/all/count"))).toContain("account_ids=a1");
      // The accounts come with the set: no read of them.
      expect(seen.some((u) => u.includes("/v1/connections"))).toBe(false);
    });

    it("keeps the team's totals for the default set", async () => {
      seen.length = 0;
      vi.stubGlobal("fetch", vi.fn(async (url: string) => scoped(url)));
      expect(await readAttention("d")).toEqual({ comments: 2, messages: 3, tasks: 3, total: 8 });
      expect(seen.find((u) => u.includes("/v1/comments/counts"))).not.toContain("account_ids");
    });
  });
});
