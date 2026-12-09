import { afterEach, describe, expect, it, vi } from "vitest";
import {
  attentionName,
  attentionOf,
  commentsWaiting,
  commentsWaitingHref,
  NOTHING_WAITING,
  readAttention,
  tasksDue,
  tasksDueHref,
} from "@/lib/attention";

const answer = (body: unknown) => Response.json(body);

afterEach(() => vi.unstubAllGlobals());

describe("what is waiting", () => {
  it("adds unanswered comments to the open tasks due today and overdue", () => {
    expect(attentionOf({ unanswered: 3 }, { due_today: 2, overdue: 1 })).toEqual({ comments: 3, tasks: 3, total: 6 });
    // Overdue and due today never name the same task, so both count.
    expect(attentionOf({ unanswered: 0 }, { due_today: 4, overdue: 0 }).total).toBe(4);
    expect(attentionOf({ unanswered: 5 }, { due_today: 0, overdue: 2 })).toEqual({ comments: 5, tasks: 2, total: 7 });
  });

  it("says nothing waiting as zero, and never a negative or broken number", () => {
    expect(attentionOf({ unanswered: 0 }, { due_today: 0, overdue: 0 })).toEqual({ comments: 0, tasks: 0, total: 0 });
    // Brain sends whole numbers; anything else is left out rather than shown wrong.
    expect(attentionOf({ unanswered: -2 }, { due_today: Number.NaN, overdue: 1 })).toEqual({ comments: 0, tasks: 1, total: 1 });
  });
});

describe("the words", () => {
  it("counts comments and tasks in the singular and the plural", () => {
    expect([commentsWaiting(0), commentsWaiting(1), commentsWaiting(4)]).toEqual(["0 comments waiting", "1 comment waiting", "4 comments waiting"]);
    expect([tasksDue(0), tasksDue(1), tasksDue(3)]).toEqual(["0 tasks due", "1 task due", "3 tasks due"]);
    expect(NOTHING_WAITING).toBe("Nothing needs your attention.");
  });

  it("names the button with the number, then what it is made of", () => {
    expect(attentionName({ comments: 2, tasks: 1, total: 3 })).toBe("Needs attention, 3: 2 comments waiting, 1 task due");
  });

  it("links each line to the filter that opens that list", () => {
    expect(commentsWaitingHref).toBe("/comments?answer=unanswered");
    expect(tasksDueHref).toBe("/tasks?due=today");
  });
});

describe("the read", () => {
  const comments = { all: 6, unanswered: 2, assigned_to_me: 0, hidden: 0, by_network: {} };
  const tasks = { open: 5, done: 1, overdue: 1, due_today: 2, mine_open: 0 };

  it("asks both counts once and adds them", async () => {
    const fetch = vi.fn(async (url: string) =>
      String(url).includes("/v1/comments/counts") ? answer(comments) : answer(tasks),
    );
    vi.stubGlobal("fetch", fetch);
    expect(await readAttention()).toEqual({ comments: 2, tasks: 3, total: 5 });
    expect(fetch).toHaveBeenCalledTimes(2);
    for (const [url] of fetch.mock.calls as unknown as [string][]) {
      expect(url).toMatch(/\/(v1\/comments\/counts|v1\/tasks\/counts)\?/);
    }
  });

  it("gives no number when either call fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        String(url).includes("/v1/comments/counts") ? new Response(null, { status: 500 }) : answer(tasks),
      ),
    );
    expect(await readAttention()).toBeNull();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        String(url).includes("/v1/comments/counts") ? answer(comments) : new Response(null, { status: 500 }),
      ),
    );
    expect(await readAttention()).toBeNull();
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
