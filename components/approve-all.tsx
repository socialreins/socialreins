"use client";

import { useEffect, useState, type ReactNode } from "react";
import { closeDialog, Dialog } from "@/components/dialog";
import { platformName } from "@/components/platform-icons";
import { TeamLink as Link } from "@/components/team-link";
import { isFailure, Status, useAction } from "@/components/team-ui";
import type { Failure } from "@/lib/auth";
import { approvalState, decidePost, listPosts, postRef, type Post } from "@/lib/posts";

// Every post of the set that waits for approval, in any month, one entry for the versions of one post.
function waitingPosts(posts: Post[]): Post[][] {
  const groups = new Map<string, Post[]>();
  for (const p of posts.filter((p) => approvalState(p) === "pending")) {
    const key = p.group_id ?? p.id;
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  return [...groups.values()].sort((a, b) => (a[0]!.scheduled_at ?? "").localeCompare(b[0]!.scheduled_at ?? ""));
}

const many = (n: number) => (n === 1 ? "1 post" : `${n} posts`);
const title = (p: Post) => p.body.trim().split("\n")[0]!.slice(0, 80) || "(images only)";

// Owners and admins approve all the waiting posts at once, after seeing each of them. Shown while two or more wait.
export function ApproveAll({ setId, version, messages, onDone }: { setId: string | undefined; version: number; messages: Partial<Record<Failure, ReactNode>>; onDone: () => void }) {
  const [waiting, setWaiting] = useState<Post[][]>([]);
  const [open, setOpen] = useState(false);
  const { busy, problem, done, run } = useAction();

  useEffect(() => {
    let live = true;
    listPosts({ social_set_id: setId, approval: "pending" }).then((r) => live && !isFailure(r) && setWaiting(waitingPosts(r)));
    return () => {
      live = false;
    };
  }, [setId, version]);

  async function approve() {
    await run(
      "approve",
      async () => {
        for (const group of waiting) {
          const r = await decidePost(group[0]!, "approve");
          if (isFailure(r)) return r;
        }
        return { count: waiting.length };
      },
      ({ count }) => `Approved ${many(count)}. Each goes out at its scheduled time.`,
    );
    // Also after a refusal: some are approved and the list is stale.
    setOpen(false);
    onDone();
  }

  return (
    <>
      {waiting.length > 1 && (
        <button type="button" className="btn btn-primary btn-sm justify-self-start" onClick={() => setOpen(true)}>
          Approve all {waiting.length}
        </button>
      )}
      <Status problem={problem} done={done} overrides={messages} />
      {open && (
        <Dialog title={`Approve ${many(waiting.length)}?`} onClose={() => setOpen(false)}>
          <ul aria-label="Posts to approve" className="divide-y divide-[var(--line-soft)] text-sm">
            {waiting.map((group) => (
              <li key={group[0]!.id} className="py-2">
                <Link href={`/posts/${postRef(group[0]!)}`} className="font-bold underline">
                  {title(group[0]!)}
                </Link>
                <p className="text-ink-soft">
                  {group.map((p) => platformName(p.platform)).join(", ")}
                  {group[0]!.scheduled_at && ` · ${new Date(group[0]!.scheduled_at).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}`}
                </p>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary" disabled={busy !== null} onClick={approve}>
              {busy ? "Approving..." : `Approve ${many(waiting.length)}`}
            </button>
            <button type="button" className="btn btn-quiet" disabled={busy !== null} onClick={closeDialog}>
              Cancel
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
