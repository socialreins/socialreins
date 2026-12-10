import { getCommentCounts, type CommentCounts } from "@/lib/comments";
import { listInboxes } from "@/lib/inbox";
import { isProblem, taskCounts, taskQuery, type DueFilter } from "@/lib/tasks";

// What is waiting for a person, in one place: unanswered comments and mentions from the Comments
// counts, open direct messages from the All inbox's own count, and open tasks due today or overdue
// from the Tasks counts. All three numbers come from calls those pages already make, so the header
// adds no endpoint of its own.
export type Attention = { comments: number; messages: number; tasks: number; total: number };

const whole = (n: number) => (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);

// The sum of the two answers. Overdue and due today do not overlap: a task due today is due at the
// end of its day, so it only turns overdue the next morning.
export function attentionOf(comments: Pick<CommentCounts, "unanswered">, tasks: { due_today: number; overdue: number }, openMessages = 0): Attention {
  const waiting = whole(comments.unanswered);
  const messages = whole(openMessages);
  const due = whole(tasks.due_today) + whole(tasks.overdue);
  return { comments: waiting, messages, tasks: due, total: waiting + messages + due };
}

export const commentsWaiting = (n: number) => `${n} ${n === 1 ? "comment" : "comments"} waiting`;
export const messagesWaiting = (n: number) => `${n} ${n === 1 ? "message" : "messages"} waiting`;
export const tasksDue = (n: number) => `${n} ${n === 1 ? "task" : "tasks"} due`;

// The quiet line when nothing anywhere is waiting.
export const NOTHING_WAITING = "Nothing needs your attention.";

// The button's name: the number first, then what it is made of, so a screen reader hears both.
export const attentionName = (a: Attention) => `Needs attention, ${a.total}: ${commentsWaiting(a.comments)}, ${messagesWaiting(a.messages)}, ${tasksDue(a.tasks)}`;

// Where the two lines lead: the unanswered comments and the tasks due today, the same filters those
// pages' own chips set.
export const commentsWaitingHref = "/comments?answer=unanswered";
export const messagesWaitingHref = "/inbox";
export const tasksDueHref = `/tasks${taskQuery({ status: "open", assignee: "", due: "today" as DueFilter, order: "" })}`;

// The calls at once, for the shell's one read. Null when the comments or the tasks fail, so the
// header shows no badge rather than a number it cannot vouch for. The inboxes are the exception:
// when only they fail the badge still counts comments and tasks, as it did before messages joined.
export async function readAttention(): Promise<Attention | null> {
  const [comments, tasks, inboxes] = await Promise.all([getCommentCounts({}, [], "open"), taskCounts(), listInboxes()]);
  if (typeof comments === "string" || isProblem(tasks)) return null;
  const all = typeof inboxes === "string" || !Array.isArray(inboxes) ? undefined : inboxes.find((i) => i.is_all);
  return attentionOf(comments, tasks, all?.open_dm_count ?? 0);
}
