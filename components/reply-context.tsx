import type { Item } from "@/lib/inbox";
import { relativeTime } from "@/lib/inbox";

type Parent = NonNullable<Item["reply_to"]>;

// What was done to the comment a reply answers, said in two small words: answered from here, liked from here.
export function ParentStatus({ parent }: { parent: Parent }) {
  if (!parent.replied_at && !parent.liked) return null;
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 font-bold text-ink">
      {parent.replied_at && (
        <span className="rounded-full bg-ink/10 px-2 py-0.5" title={`Replied ${relativeTime(parent.replied_at)}`}>
          Replied
        </span>
      )}
      {parent.liked && <span className="rounded-full bg-ink/10 px-2 py-0.5">Liked</span>}
    </span>
  );
}

// One line on a list row: the comment this one answers, when that comment is not drawn above it.
export function ReplyLine({ parent }: { parent: Parent }) {
  return (
    <span className="flex min-w-0 items-baseline gap-1.5 text-xs text-ink-soft" data-testid="reply-line">
      <span className="shrink-0 font-bold">In reply to {parent.author_name ?? "a comment"}:</span>
      <span className="line-clamp-1 min-w-0">{parent.text}</span>
      <ParentStatus parent={parent} />
    </span>
  );
}

// In the reader: the comment the open reply answers, above it, with what was done to it. The open reply is the one in focus.
export function ReplyContext({ parent }: { parent: Parent }) {
  return (
    <li data-row="context" className="grid gap-1 rounded-2xl border border-ink/10 bg-ink/[0.03] px-4 py-3 text-sm">
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-soft">
        <span>In reply to {parent.author_name ?? "a comment"}</span>
        <ParentStatus parent={parent} />
      </span>
      <p className="whitespace-pre-wrap break-words">{parent.text}</p>
    </li>
  );
}
