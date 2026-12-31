import type { ReactNode } from "react";
import { namedMentions } from "@/lib/mentions";
import { platformName } from "@/components/platform-icons";
import { problemText } from "@/components/team-ui";
import type { Failure } from "@/lib/auth";
import type { Platform, Post } from "@/lib/posts";
import { unsure } from "@/lib/send-together";

export const postTitle = (p: Post) => namedMentions(p.body).trim().split("\n")[0]!.slice(0, 80) || "(images only)";

// One post a change to several did not reach. `why` is null when it was never sent; `on` names the versions meant, of a post on several networks.
export type NotDone = { post: Post; on?: Platform[]; why: Failure | null };
export const whyNot = (why: Failure | null, overrides?: Partial<Record<Failure, ReactNode>>) =>
  why === null ? (
    "Not sent, because an earlier one failed."
  ) : (
    <>
      {problemText(why, overrides)}
      {unsure(why) && " It may still have gone through."}
    </>
  );

// After a change to several posts: what was done, then every post it did not reach, each by name with its reason.
export function NotDoneList({ said, items, overrides }: { said: string; items: NotDone[]; overrides?: Partial<Record<Failure, ReactNode>> }) {
  return (
    <div role="alert" className="waitlist-error grid gap-1">
      <p>{said}</p>
      <ul className="max-h-40 list-disc overflow-y-auto pl-5 text-sm">
        {items.map(({ post, on, why }) => (
          <li key={post.id}>
            <strong>{postTitle(post)}</strong>
            {on && on.length > 0 && ` (${on.map(platformName).join(", ")})`}: {whyNot(why, overrides)}
          </li>
        ))}
      </ul>
    </div>
  );
}
