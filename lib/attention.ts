import { getCommentCounts, type CommentCounts } from "@/lib/comments";
import { isProblem, taskCounts, taskQuery, type DueFilter } from "@/lib/tasks";

// What is waiting for a person, in one place: unanswered comments and mentions from the Comments
// counts, and open tasks due today or overdue from the Tasks counts. Both numbers come from calls
// those pages already make, so the header adds no endpoint of its own.
export type Attention = { comments: number; tasks: number; total: number };

const whole = (n: number) => (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);

// The sum of the two answers. Overdue and due today do not overlap: a task due today is due at the
// end of its day, so it only turns overdue the next morning.
export function attentionOf(comments: Pick<CommentCounts, "unanswered">, tasks: { due_today: number; overdue: number }): Attention {
  const waiting = whole(comments.unanswered);
  const due = whole(tasks.due_today) + whole(tasks.overdue);
  return { comments: waiting, tasks: due, total: waiting + due };
}

export const commentsWaiting = (n: number) => `${n} ${n === 1 ? "comment" : "comments"} waiting`;
export const tasksDue = (n: number) => `${n} ${n === 1 ? "task" : "tasks"} due`;

// The quiet line when nothing anywhere is waiting.
export const NOTHING_WAITING = "Nothing needs your attention.";

// The button's name: the number first, then what it is made of, so a screen reader hears both.
export const attentionName = (a: Attention) => `Needs attention, ${a.total}: ${commentsWaiting(a.comments)}, ${tasksDue(a.tasks)}`;

// Where the two lines lead: the unanswered comments and the tasks due today, the same filters those
// pages' own chips set.
export const commentsWaitingHref = "/comments?answer=unanswered";
export const tasksDueHref = `/tasks${taskQuery({ status: "open", assignee: "", due: "today" as DueFilter, order: "" })}`;

// Both calls at once, for the shell's one read. Null when either fails, so the header shows no badge
// rather than a number it cannot vouch for.
export async function readAttention(): Promise<Attention | null> {
  const [comments, tasks] = await Promise.all([getCommentCounts({}, [], "open"), taskCounts()]);
  if (typeof comments === "string" || isProblem(tasks)) return null;
  return attentionOf(comments, tasks);
}
