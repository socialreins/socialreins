import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_QUERY,
  dateOf,
  dueOf,
  dueWords,
  listTasks,
  readTaskQuery,
  taskCounts,
  taskQuery,
  taskTitle,
  itemTaskTitle,
  TASK_VIEWS,
  viewOf,
} from "@/lib/tasks";

const reply = (status: number, body?: unknown) =>
  vi.fn(async () => (body === undefined ? new Response(null, { status }) : Response.json(body, { status })));
const call = (fetch: ReturnType<typeof vi.fn>) => fetch.mock.calls[0] as unknown as [string, RequestInit];

afterEach(() => vi.unstubAllGlobals());

describe("the list's filters", () => {
  it("writes each view as the address that opens it", () => {
    expect(TASK_VIEWS.map((v) => [v.id, taskQuery(v.query)])).toEqual([
      ["open", ""],
      ["mine", "?assignee=me"],
      ["overdue", "?due=overdue"],
      ["today", "?due=today"],
      ["week", "?due=week"],
      ["done", "?status=done&order=newest"],
    ]);
  });

  it("words the due chips and sends each as brain's own due filter", () => {
    const due = TASK_VIEWS.filter((v) => v.query.due === "today" || v.query.due === "week");
    expect(due.map((v) => [v.label, v.query.due, taskQuery(v.query)])).toEqual([
      ["Due today", "today", "?due=today"],
      ["Due this week", "week", "?due=week"],
    ]);
    // The address read back presses the same chip.
    for (const v of due) expect(viewOf(readTaskQuery(new URLSearchParams(taskQuery(v.query))))).toBe(v.id);
  });

  it("reads the address back to the same view, and finds its chip", () => {
    for (const v of TASK_VIEWS) {
      const read = readTaskQuery(new URLSearchParams(taskQuery(v.query)));
      expect(read).toEqual(v.query);
      expect(viewOf(read)).toBe(v.id);
    }
    expect(readTaskQuery(new URLSearchParams(""))).toEqual(DEFAULT_QUERY);
    expect(viewOf(readTaskQuery(new URLSearchParams("")))).toBe("open");
  });

  it("puts anything unknown or unset back at its default", () => {
    expect(readTaskQuery(new URLSearchParams("status=later&assignee=you&due=soon&order=oldest"))).toEqual(DEFAULT_QUERY);
    expect(readTaskQuery(new URLSearchParams("status=all&due=none"))).toEqual({ ...DEFAULT_QUERY, status: "all", due: "none" });
    expect(tab("status=all&due=none")).toBe("?status=all&due=none");
  });

  it("asks brain for the counts in the reader's own zone", async () => {
    const fetch = reply(200, { open: 3, done: 1, overdue: 1, due_today: 0, mine_open: 2 });
    vi.stubGlobal("fetch", fetch);
    const counts = await taskCounts("Europe/Berlin");
    const [url] = call(fetch);
    expect(url).toContain("/v1/tasks/counts?tz=Europe%2FBerlin");
    expect(counts).toEqual({ open: 3, done: 1, overdue: 1, due_today: 0, mine_open: 2 });
  });

  it("asks brain for the page, the zone and the cursor it names", async () => {
    const fetch = reply(200, { items: [], next_cursor: null });
    vi.stubGlobal("fetch", fetch);
    await listTasks({ ...DEFAULT_QUERY, assignee: "me" }, "Europe/Berlin", "cursor-1");
    const [url] = call(fetch);
    expect(url).toContain("/v1/tasks?");
    const p = new URL(url, "http://brain.test").searchParams;
    expect(p.get("assignee")).toBe("me");
    expect(p.get("tz")).toBe("Europe/Berlin");
    expect(p.get("cursor")).toBe("cursor-1");
    expect(p.get("limit")).toBe("50");
    expect(p.has("status")).toBe(false);
  });
});

const tab = (text: string) => taskQuery(readTaskQuery(new URLSearchParams(text)));

const at = (iso: string) => new Date(`${iso}T10:00:00Z`);
const NOW = at("2026-11-30");

describe("a due date in words", () => {
  it("says Overdue once the day is past, and highlights only that", () => {
    const due = dueWords("2026-11-29T22:59:59.000Z", NOW, "Europe/Berlin");
    expect(due).toMatchObject({ text: "Overdue", overdue: true });
    expect(dueWords("2026-12-04T12:00:00.000Z", NOW, "Europe/Berlin")).toMatchObject({ text: "Due 4 Dec", overdue: false });
  });

  it("counts the day in the zone it is given, not UTC", () => {
    // 23:30 UTC on the 30th is already the 1st in Berlin.
    const late = new Date("2026-11-30T23:30:00Z");
    expect(dueWords(late.toISOString(), late, "UTC")?.text).toBe("Due today");
    expect(dueWords("2026-12-01T22:59:59.000Z", late, "Europe/Berlin")?.text).toBe("Due today");
    expect(dueWords("2026-12-01T22:59:59.000Z", late, "UTC")?.text).toBe("Due tomorrow");
  });

  it("has nothing to say about no due date or a broken one", () => {
    expect(dueWords(null, NOW)).toBeNull();
    expect(dueWords("not a date", NOW, "UTC")).toBeNull();
  });

  it("names the year when it is another one", () => {
    expect(dueWords("2027-01-05T12:00:00.000Z", NOW, "UTC")?.text).toBe("Due 5 Jan 2027");
  });
});

describe("a task's own words", () => {
  it("turns an item's summary into one short line", () => {
    expect(taskTitle("  Where\n is   my order?  ")).toBe("Where is my order?");
    expect([...taskTitle("word ".repeat(100))].length).toBeLessThanOrEqual(200);
    expect(taskTitle("x".repeat(300))).toMatch(/\.\.\.$/);
  });

  // YouTube's words stay out of tasks: they are deleted after 30 days, and API tokens read tasks.
  it("never copies a YouTube comment into the title", () => {
    expect(itemTaskTitle("youtube", "Where is part two?")).toBe("Reply to a YouTube comment");
    expect(itemTaskTitle("bluesky", " Where is\n part two? ")).toBe("Where is part two?");
  });

  it("reads a due date back into the date box and out as the end of its day", () => {
    expect(dateOf("2026-12-05T22:59:59.000Z", "UTC")).toBe("2026-12-05");
    expect(dateOf(null)).toBe("");
    expect(dueOf("")).toBeNull();
    expect(dueOf("12/05/2026")).toBeNull();
    const made = new Date(dueOf("2026-12-05")!);
    expect([made.getFullYear(), made.getMonth(), made.getDate()]).toEqual([2026, 11, 5]);
    expect([made.getHours(), made.getMinutes()]).toEqual([23, 59]);
  });
});
