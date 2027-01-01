import { failure, request, type Failure } from "@/lib/auth";
import { dateFormat } from "@/lib/date-format";
import { browserZone } from "@/lib/queue";

// A task on the team's to-do list: a title, an optional note, an assignee from the team, an optional
// due date and, when it came from one, the comment, message or post it was made from.
export type Task = {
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
export type TaskPage = { items: Task[]; next_cursor: string | null };
export type TaskInput = {
  title: string;
  notes?: string | null;
  assignee_id?: string | null;
  due_at?: string | null;
  inbox_item_id?: string | null;
  post_id?: string | null;
};
export type TaskChange = Partial<TaskInput & { status: Task["status"] }>;

// A refusal with the field brain names (`invalid_task`), or a task id that is not a member (`invalid_assignee`).
export type Problem = { code: Failure; field?: string };
export const isProblem = (r: unknown): r is Problem => typeof r === "object" && r !== null && "code" in r;

const enc = encodeURIComponent;

async function call<T = "ok">(path: string, method = "GET", body?: unknown): Promise<T | Problem> {
  const res = await request(path, method, body);
  if (typeof res === "string") return { code: res };
  if (res.ok) return (res.status === 204 ? "ok" : await res.json()) as T;
  const code = await failure(res.clone());
  const extra = await res.json().catch(() => null);
  return { code, ...(typeof extra?.field === "string" && { field: extra.field }) };
}

// The status, assignee, due and order a list call asks for. `due` and `order` left empty take brain's
// own defaults, which are no due filter and due first.
export type TaskStatus = "open" | "done" | "all";
export type DueFilter = "overdue" | "today" | "week" | "none";
export type TaskOrder = "due" | "newest";
export type TaskQuery = { status: TaskStatus; assignee: "" | "me"; due: "" | DueFilter; order: "" | TaskOrder };

export const DEFAULT_QUERY: TaskQuery = { status: "open", assignee: "", due: "", order: "" };

// The views as chips. Each one is entirely its query, so the address can hold it and a link
// opens the same list for a teammate. The two due chips are brain's own `today` and `week`
// filters, counted by the days of the reader's zone, which `listTasks` sends.
export const TASK_VIEWS = [
  { id: "open", label: "Open", query: { status: "open", assignee: "", due: "", order: "" } },
  { id: "mine", label: "Mine", query: { status: "open", assignee: "me", due: "", order: "" } },
  { id: "overdue", label: "Overdue", query: { status: "open", assignee: "", due: "overdue", order: "" } },
  { id: "today", label: "Due today", query: { status: "open", assignee: "", due: "today", order: "" } },
  { id: "week", label: "Due this week", query: { status: "open", assignee: "", due: "week", order: "" } },
  { id: "done", label: "Done", query: { status: "done", assignee: "", due: "", order: "newest" } },
] as const satisfies readonly { id: string; label: string; query: TaskQuery }[];
export type TaskView = (typeof TASK_VIEWS)[number]["id"];

export const sameQuery = (a: TaskQuery, b: TaskQuery) =>
  a.status === b.status && a.assignee === b.assignee && a.due === b.due && a.order === b.order;

// The chip pressed for this query, if any: a saved link with its own filters presses none.
export const viewOf = (q: TaskQuery): TaskView | null => TASK_VIEWS.find((v) => sameQuery(v.query, q))?.id ?? null;

// The address of a list: `?status=open&assignee=me`, with only what is set.
export function taskQuery(q: TaskQuery): string {
  const p = new URLSearchParams();
  if (q.status !== "open") p.set("status", q.status);
  if (q.assignee) p.set("assignee", q.assignee);
  if (q.due) p.set("due", q.due);
  if (q.order) p.set("order", q.order);
  const text = p.toString();
  return text ? `?${text}` : "";
}

// A list address as the page reads it, with anything unknown or unset back at its default.
export function readTaskQuery(params: URLSearchParams): TaskQuery {
  const status = params.get("status");
  const due = params.get("due") as DueFilter | null;
  return {
    status: status === "done" || status === "all" ? status : "open",
    assignee: params.get("assignee") === "me" ? "me" : "",
    due: due === "overdue" || due === "today" || due === "week" || due === "none" ? due : "",
    order: params.get("order") === "newest" ? "newest" : "",
  };
}

// One page, due first unless asked otherwise. The zone is where brain counts today and this week.
export function listTasks(q: TaskQuery, zone = browserZone(), cursor: string | null = null, limit = 50) {
  const p = new URLSearchParams(taskQuery(q).replace(/^\?/, ""));
  p.set("tz", zone);
  p.set("limit", String(limit));
  if (cursor) p.set("cursor", cursor);
  return call<TaskPage>(`/v1/tasks?${p}`);
}

// The numbers beside the chips, in one call. Each is the length of the list its chip opens, in
// the reader's own days like `listTasks`.
export type TaskCounts = { open: number; done: number; overdue: number; due_today: number; mine_open: number };
export function taskCounts(zone = browserZone()) {
  return call<TaskCounts>(`/v1/tasks/counts?tz=${enc(zone)}`);
}
export const createTask = (input: TaskInput) => call<Task>("/v1/tasks", "POST", input);
export const changeTask = (id: string, change: TaskChange) => call<Task>(`/v1/tasks/${enc(id)}`, "PATCH", change);
export const deleteTask = (id: string) => call(`/v1/tasks/${enc(id)}`, "DELETE");

// A due date's own words: Overdue once its moment has passed, Due today and Due tomorrow by the
// calendar day in `zone`, and the date after that.
export type DueWords = { text: string; overdue: boolean; at: Date };
const dayKey = (at: Date, zone: string) =>
  // en-CA writes a sortable date (2026-11-30), which compares as text and parses as UTC midnight.
  dateFormat({ timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }, "en-CA").format(at);

export function dueWords(dueAt: string | null, now = new Date(), zone = browserZone()): DueWords | null {
  if (!dueAt) return null;
  const at = new Date(dueAt);
  if (Number.isNaN(at.getTime())) return null;
  const overdue = at.getTime() < now.getTime();
  const days = Math.round((Date.parse(dayKey(at, zone)) - Date.parse(dayKey(now, zone))) / 86_400_000);
  const sameYear = dayKey(at, zone).slice(0, 4) === dayKey(now, zone).slice(0, 4);
  const date = dateFormat({ timeZone: zone, day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) }, "en-GB").format(at);
  const text = overdue ? "Overdue" : days === 0 ? "Due today" : days === 1 ? "Due tomorrow" : `Due ${date}`;
  return { text, overdue, at };
}

// A comment or message's words as a task's first title: one line, trimmed, and no longer than
// brain keeps (200 characters), cut between whole code points rather than mid-letter.
export function taskTitle(text: string, max = 200): string {
  const line = text.replace(/\s+/g, " ").trim();
  const points = [...line];
  return points.length > max ? `${points.slice(0, max - 3).join("").trimEnd()}...` : line;
}

// The first title of a task made from an inbox item. A YouTube comment's words are not copied: they
// are deleted after 30 days, and API tokens read tasks.
export function itemTaskTitle(platform: string, summary: string): string {
  return platform === "youtube" ? "Reply to a YouTube comment" : taskTitle(summary);
}

// The date box's value (`YYYY-MM-DD`) for a due time, in the reader's own zone.
export const dateOf = (dueAt: string | null, zone = browserZone()) => (dueAt ? dayKey(new Date(dueAt), zone) : "");

// A chosen day as the moment it is due: the end of that day where the reader is, so a task due today
// is not overdue at nine in the morning. An empty box is no due date.
export function dueOf(date: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const at = new Date(`${date}T23:59:59.999`);
  return Number.isNaN(at.getTime()) ? null : at.toISOString();
}
