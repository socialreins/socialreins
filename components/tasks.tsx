"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { TeamLink as Link, useTeamRouter as useRouter } from "@/components/team-link";
import { useSession } from "@/components/app-shell";
import { ActionMenu, menuItem } from "@/components/menu";
import { problemText } from "@/components/team-ui";
import { EmptyState, Icon, LoadFailed, PageHeader, SkeletonRows } from "@/components/ui";
import type { Failure } from "@/lib/auth";
import { Tip } from "@/components/tip";
import type { Member } from "@/lib/teams";
import { listMembers } from "@/lib/teams";
import {
  changeTask,
  createTask,
  dateOf,
  deleteTask,
  dueOf,
  dueWords,
  isProblem,
  listTasks,
  readTaskQuery,
  taskCounts,
  taskQuery,
  TASK_VIEWS,
  viewOf,
  type Problem,
  type Task,
  type TaskCounts,
  type TaskQuery,
  type TaskView,
} from "@/lib/tasks";

const taskMessages: Partial<Record<Failure, ReactNode>> = {
  invalid_assignee: "That person is not in this team any more. Reload, then pick someone else.",
  not_found: "That task is gone. Reload the list.",
  forbidden: "Only the member who made this task, an owner or an admin can delete it.",
  invalid_task: "That task was not saved. Check the title and the due date.",
  rate_limited: "That is a lot of changes at once. Wait a minute, then try again.",
};

// Every task, whatever the chips say, to tell an empty list from a filter that hides everything.
const ALL: TaskQuery = { status: "all", assignee: "", due: "", order: "" };

// The four main chips carry a count, the way the Posts and Comments filters do. Due today and Due
// this week do not: their own list is already open, so the taller row stays plain.
const CHIP_COUNTS: Partial<Record<TaskView, keyof TaskCounts>> = {
  open: "open",
  mine: "mine_open",
  overdue: "overdue",
  done: "done",
};

const linkText = "font-bold underline decoration-signal decoration-2 underline-offset-4";

// One task's due date in the reader's own zone, highlighted once it has passed.
function Due({ task }: { task: Task }) {
  const due = dueWords(task.due_at);
  if (!due) return null;
  const words = task.status === "done" ? due.at.toLocaleDateString(undefined, { day: "numeric", month: "short" }) : due.text;
  return (
    <span className={due.overdue && task.status === "open" ? "font-bold text-danger" : ""} title={due.at.toLocaleString()}>
      {words}
    </span>
  );
}

function Source({ task }: { task: Task }) {
  if (task.inbox_item_id) {
    return (
      <Link href={`/inbox?item=${task.inbox_item_id}`} className={linkText}>
        Open the message
      </Link>
    );
  }
  if (task.post_id) {
    return (
      <Link href={`/posts/${task.post_id}`} className={linkText}>
        Open the post
      </Link>
    );
  }
  return null;
}

// The New task and Edit dialog: a title, an optional note, an assignee from the team and a due date.
function TaskDialog({
  task,
  preset,
  onClose,
  onSaved,
}: {
  task: Task | null;
  // A new task's first title and the item it is being made from.
  preset?: { title?: string; inbox_item_id?: string; post_id?: string };
  onClose: () => void;
  onSaved: (t: Task) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const id = useId();
  const [members, setMembers] = useState<Member[] | null>(null);
  const [title, setTitle] = useState(task?.title ?? preset?.title ?? "");
  const [notes, setNotes] = useState(task?.notes ?? "");
  const [assignee, setAssignee] = useState(task?.assignee_id ?? "");
  const [due, setDue] = useState(dateOf(task?.due_at ?? null));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);

  useEffect(() => {
    ref.current?.showModal();
    titleRef.current?.focus();
    listMembers().then((r) => Array.isArray(r) && setMembers(r));
  }, []);

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setProblem(null);
    const change = {
      title: title.trim(),
      notes: notes.trim() || null,
      assignee_id: assignee || null,
      due_at: dueOf(due),
    };
    const r = task ? await changeTask(task.id, change) : await createTask({ ...preset, ...change });
    setBusy(false);
    if (isProblem(r)) return setProblem(r);
    onSaved(r);
    ref.current?.close();
  }

  return (
    <dialog ref={ref} aria-labelledby={id} onClose={onClose} className="m-auto w-[min(28rem,calc(100vw-1rem))] rounded-2xl bg-paper p-0 text-ink shadow-2xl backdrop:bg-ink/40">
      <form onSubmit={save} className="grid max-h-[calc(100dvh-2rem)] gap-4 overflow-y-auto p-5">
        <h2 id={id} className="font-display text-lg font-extrabold tracking-tight">
          {task ? "Edit task" : "New task"}
        </h2>
        <div className="grid gap-1.5">
          <label htmlFor={`${id}-title`} className="label font-bold">
            Title
          </label>
          <input
            ref={titleRef}
            id={`${id}-title`}
            className="field"
            value={title}
            maxLength={200}
            required
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>
        <div className="grid gap-1.5">
          <label htmlFor={`${id}-notes`} className="label font-bold">
            Notes (optional)
          </label>
          <textarea id={`${id}-notes`} className="field min-h-24" maxLength={5000} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <label htmlFor={`${id}-assignee`} className="label font-bold">
              Assignee
            </label>
            <select id={`${id}-assignee`} className="field" value={assignee} onChange={(e) => setAssignee(e.target.value)}>
              <option value="">Nobody</option>
              {(members ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-1.5">
            <label htmlFor={`${id}-due`} className="label font-bold">
              Due date (optional)
            </label>
            <input id={`${id}-due`} type="date" className="field" value={due} onChange={(e) => setDue(e.target.value)} />
          </div>
        </div>
        {preset?.inbox_item_id && <p className="hint">The comment or message stays linked to this task.</p>}
        {problem && (
          <p role="alert" className="waitlist-error">
            {problemText(problem.code, taskMessages)}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !title.trim()}>
            {busy ? "Saving..." : task ? "Save task" : "Create task"}
          </button>
          <button type="button" className="btn btn-quiet btn-sm" onClick={() => ref.current?.close()}>
            Cancel
          </button>
        </div>
      </form>
    </dialog>
  );
}

// "Delete task?" before a task goes.
function ConfirmDelete({ task, onClose, onDelete }: { task: Task; onClose: () => void; onDelete: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => ref.current?.showModal(), []);
  return (
    <dialog ref={ref} aria-labelledby={id} onClose={onClose} className="m-auto w-[min(26rem,calc(100vw-1rem))] rounded-2xl bg-paper p-0 text-ink shadow-2xl backdrop:bg-ink/40">
      <div className="grid gap-3 p-5">
        <h2 id={id} className="font-display text-lg font-extrabold tracking-tight">
          Delete this task?
        </h2>
        <p className="text-sm text-ink-soft">&ldquo;{task.title}&rdquo; goes for everyone in the team. This cannot be undone.</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-danger-solid btn-sm" onClick={onDelete}>
            Delete task
          </button>
          <button type="button" className="btn btn-quiet btn-sm" onClick={() => ref.current?.close()}>
            Cancel
          </button>
        </div>
      </div>
    </dialog>
  );
}

// The page: the chips, the list, and one dialog for New task and for editing.
export function TasksPage() {
  const params = useSearchParams();
  const query = readTaskQuery(params);
  const key = taskQuery(query);
  const view = viewOf(query);
  const router = useRouter();
  const { user } = useSession();
  const [members, setMembers] = useState<Member[]>([]);
  // The list remembers which query it answers, so a new view shows loading, never the old rows.
  const [list, setList] = useState<{ key: string; items: Task[]; next: string | null } | null>(null);
  const [failedKey, setFailedKey] = useState<string | null>(null);
  // Whether the team has any task at all, for an empty view: told apart from an empty team.
  const [teamHas, setTeamHas] = useState<{ key: string; any: boolean } | null>(null);
  const [reloads, setReloads] = useState(0);
  // The chips' numbers, read again whenever a change could move one.
  const [counts, setCounts] = useState<TaskCounts | null>(null);
  const [countReads, setCountReads] = useState(0);
  const [editing, setEditing] = useState<Task | "new" | null>(null);
  const [deleting, setDeleting] = useState<Task | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    listMembers().then((r) => Array.isArray(r) && setMembers(r));
  }, []);

  // The chips' numbers. A failed read leaves them off rather than blocking the list.
  useEffect(() => {
    let live = true;
    taskCounts().then((r) => {
      if (live && !isProblem(r)) setCounts(r);
    });
    return () => {
      live = false;
    };
  }, [countReads]);

  useEffect(() => {
    let live = true;
    listTasks(query).then((r) => {
      if (!live) return;
      if (isProblem(r)) {
        setFailedKey(key);
        return setList({ key, items: [], next: null });
      }
      setFailedKey(null);
      setList({ key, items: r.items, next: r.next_cursor });
      if (r.items.length) return setTeamHas({ key, any: true });
      // Nothing here: whether the team has no tasks at all, or this view hides them.
      listTasks(ALL).then((all) => {
        if (live && !isProblem(all)) setTeamHas({ key, any: all.items.length > 0 });
      });
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` is the query
  }, [key, reloads]);

  // The rows only while they answer the query on screen.
  const shown = list?.key === key ? list : null;
  const rows = shown?.items ?? null;
  const next = shown?.next ?? null;
  const failed = failedKey === key;
  const anywhere = teamHas?.key === key && teamHas.any;

  const name = (id: string | null) => members.find((m) => m.id === id)?.name;

  async function more() {
    if (!next) return;
    setBusy("more");
    const r = await listTasks(query, undefined, next);
    setBusy(null);
    if (isProblem(r)) return setProblem(r);
    setList((l) =>
      l && l.key === key
        ? { key, items: [...l.items, ...r.items.filter((t) => !l.items.some((x) => x.id === t.id))], next: r.next_cursor }
        : l,
    );
  }

  // A tick completes a task; a second one opens it again. A row the view no longer holds leaves it.
  async function toggle(t: Task) {
    setBusy(t.id);
    setProblem(null);
    setDone(null);
    const r = await changeTask(t.id, { status: t.status === "done" ? "open" : "done" });
    setBusy(null);
    if (isProblem(r)) return setProblem(r);
    setDone(r.status === "done" ? "Marked done." : "Opened again.");
    setCountReads((n) => n + 1);
    setList((l) =>
      l && l.key === key
        ? {
            ...l,
            items:
              query.status !== "all" && r.status !== query.status
                ? l.items.filter((x) => x.id !== r.id)
                : l.items.map((x) => (x.id === r.id ? r : x)),
          }
        : l,
    );
  }

  async function remove(t: Task) {
    setBusy(t.id);
    setProblem(null);
    setDone(null);
    const r = await deleteTask(t.id);
    setBusy(null);
    setDeleting(null);
    if (isProblem(r)) return setProblem(r);
    setDone("Task deleted.");
    setCountReads((n) => n + 1);
    const left = (rows ?? []).filter((x) => x.id !== t.id);
    setList((l) => (l && l.key === key ? { ...l, items: left } : l));
    // The last one gone: say whether the team has none at all or another view does.
    if (!left.length) listTasks(ALL).then((all) => !isProblem(all) && setTeamHas({ key, any: all.items.length > 0 }));
  }

  const saved = (t: Task) => {
    setEditing(null);
    setDone("Task saved.");
    setCountReads((n) => n + 1);
    setList((l) => {
      if (!l || l.key !== key) return l;
      if (query.status !== "all" && t.status !== query.status) return { ...l, items: l.items.filter((x) => x.id !== t.id) };
      const items = l.items.some((x) => x.id === t.id) ? l.items.map((x) => (x.id === t.id ? t : x)) : [t, ...l.items];
      return { ...l, items };
    });
  };

  const manager = user.current_team.role === "owner" || user.current_team.role === "admin";

  return (
    <div className="grid max-w-3xl gap-5">
      <PageHeader title="Tasks">
        <Tip label="tasks" className="mr-1">
          <p>What the team owes each other: a title, who has it, and when it is due. Everyone in the team sees and edits the list.</p>
        </Tip>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setEditing("new")}>
          New task
        </button>
      </PageHeader>

      <div role="group" aria-label="Task views" className="flex flex-wrap gap-1">
        {TASK_VIEWS.map((v) => {
          const count = CHIP_COUNTS[v.id];
          const n = count && counts ? counts[count] : undefined;
          return (
            <button
              key={v.id}
              type="button"
              aria-pressed={view === v.id}
              onClick={() => router.push(`/tasks${taskQuery(v.query)}`)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-bold ${view === v.id ? "border-ink bg-ink text-paper" : "border-ink/15 text-ink-soft hover:border-ink hover:text-ink"}`}
            >
              {v.label}
              {n !== undefined && (
                <span className={`tabular-nums ${view === v.id ? "opacity-75" : "font-normal"}`}>{n}</span>
              )}
            </button>
          );
        })}
      </div>

      <p role="status" className={done ? "waitlist-done" : "sr-only"}>
        {done ?? ""}
      </p>
      {problem && (
        <p role="alert" className="waitlist-error">
          {problemText(problem.code, taskMessages)}
        </p>
      )}

      {rows === null ? (
        <SkeletonRows label="Loading tasks..." rows={4} />
      ) : failed ? (
        <LoadFailed what="tasks" retry={() => setReloads((n) => n + 1)}>
          The tasks could not be loaded.
        </LoadFailed>
      ) : rows.length === 0 ? (
        anywhere ? (
          <EmptyState
            title="Nothing in this view"
            action={
              <Link href="/tasks" className={linkText}>
                Show the open tasks
              </Link>
            }
          >
            The team has tasks, but none match this view. Pick another one above, or clear it.
          </EmptyState>
        ) : (
          <EmptyState title="No tasks yet">Add the first one with New task, or make one from a comment or a message.</EmptyState>
        )
      ) : (
        <ul aria-label="Tasks" className="grid gap-2">
          {rows.map((t) => (
            <li key={t.id} className="card grid gap-2 p-3 sm:p-4">
              <div className="flex items-start gap-3">
                <label className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-lg hover:bg-ink/5">
                  <input
                    type="checkbox"
                    className="size-5 accent-[var(--color-signal-deep)]"
                    checked={t.status === "done"}
                    disabled={busy === t.id}
                    onChange={() => toggle(t)}
                  />
                  <span className="sr-only">{t.status === "done" ? `Open ${t.title}` : `Complete ${t.title}`}</span>
                </label>
                <div className="grid min-w-0 flex-1 gap-1">
                  <p className={`break-words font-bold ${t.status === "done" ? "text-ink-soft line-through" : ""}`}>{t.title}</p>
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-soft">
                    <span>{t.assignee_id ? `For ${name(t.assignee_id) ?? "someone who left the team"}` : "Nobody"}</span>
                    <Due task={t} />
                    <Source task={t} />
                  </p>
                  {t.notes && <p className="text-sm whitespace-pre-wrap break-words text-ink-soft">{t.notes}</p>}
                </div>
                <ActionMenu label={`Actions for ${t.title}`} className="icon-btn" trigger={<Icon name="more" />}>
                  <button type="button" className={menuItem} onClick={() => setEditing(t)}>
                    <Icon name="edit" className="size-4 text-ink-soft" />
                    Edit
                  </button>
                  {(manager || t.created_by === user.id) && (
                    <button type="button" className={`${menuItem} hover:text-danger`} onClick={() => setDeleting(t)}>
                      <Icon name="close" className="size-4 text-ink-soft" />
                      Delete
                    </button>
                  )}
                </ActionMenu>
              </div>
            </li>
          ))}
          {next && (
            <li className="justify-self-start">
              <button type="button" className="btn btn-secondary btn-sm" disabled={busy === "more"} onClick={more}>
                {busy === "more" ? "Loading..." : "Load more"}
              </button>
            </li>
          )}
        </ul>
      )}

      {editing && (
        <TaskDialog task={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={saved} />
      )}
      {deleting && <ConfirmDelete task={deleting} onClose={() => setDeleting(null)} onDelete={() => remove(deleting)} />}
    </div>
  );
}

// "Create task" in the Comments and Inbox readers: the dialog opens with the item's own words and the
// item linked, and a short line says when it is saved.
export function CreateTask({ itemId, summary }: { itemId: string; summary: string }) {
  const [open, setOpen] = useState(false);
  const [made, setMade] = useState<Task | null>(null);
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
      {made ? (
        <>
          <Link href="/tasks" className={linkText}>
            In Tasks
          </Link>
          <span role="status" className="text-sm text-ink-soft">
            Task created.
          </span>
        </>
      ) : (
        <button id="create-task" type="button" className="btn btn-quiet btn-sm" onClick={() => setOpen(true)}>
          Create task
        </button>
      )}
      {open && (
        <TaskDialog
          task={null}
          preset={{ title: summary, inbox_item_id: itemId }}
          onClose={() => setOpen(false)}
          onSaved={(t) => {
            setMade(t);
            setOpen(false);
          }}
        />
      )}
    </span>
  );
}
