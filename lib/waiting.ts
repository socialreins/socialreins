import { api } from "@/lib/auth";
import type { CommentCounts } from "@/lib/comments";
import { browserZone } from "@/lib/date-format";
import type { Inbox } from "@/lib/inbox";

// The reads behind the header's number, in a file of their own: every page makes them, and few need all of lib/inbox.ts and lib/comments.ts.

// An account id no account has: a pick that matches no account lists nothing instead of everything.
export const NOBODY = "00000000-0000-0000-0000-000000000000";
export const MAX_ACCOUNTS = 100;

export const listInboxes = () => api<Inbox[]>("/v1/inboxes");

// The Comments counts of the open list, of every account or of the ones given by id (those of the set picked in the top bar).
export function openCommentCounts(accountIds?: string[]) {
  const ids = accountIds && { account_ids: accountIds.slice(0, MAX_ACCOUNTS).join(",") || NOBODY };
  return api<CommentCounts>(`/v1/comments/counts?${new URLSearchParams({ ...ids, state: "open", tz: browserZone() })}`);
}

// The open direct messages of these accounts in an inbox.
export const openDmCount = (inboxId: string, accountIds: string[]) =>
  api<{ count: number }>(`/v1/inboxes/${encodeURIComponent(inboxId)}/count?${new URLSearchParams({ state: "open", kind: "dm", account_ids: accountIds.join(",") })}`);
