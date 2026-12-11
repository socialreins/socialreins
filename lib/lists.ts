import { api } from "@/lib/auth";
import type { Post } from "@/lib/posts";

export type PostList = {
  id: string;
  // The number in its address; the UUID `id` still works in brain's API and in old links.
  number: number;
  // null for a team-wide list.
  social_set_id: string | null;
  name: string;
  // Of the list's playlists. Absent from a brain older than playlists.
  description?: string;
  privacy?: Privacy;
  created_at: string;
  updated_at: string;
};
// position is 1-based: the post is "Part N" of the list.
// part: "Part N" among the list's posts of the same network (absent from a brain older than that); position counts them all.
export type ListItem = { post_id: string; position: number; part?: number; post: Post };
export type Privacy = "public" | "unlisted" | "private";
// The list's playlist on one account. `pending`: made when the first post of the list publishes there.
export type Playlist = {
  social_account_id: string;
  platform: string;
  handle: string | null;
  display_name: string | null;
  status: "created" | "pending" | "failed" | "unsupported";
  url: string | null;
  error: string | null;
  videos: number;
};
export type ListDetail = PostList & { items: ListItem[]; playlists?: Playlist[] };

const enc = encodeURIComponent;

export const listLists = () => api<PostList[]>("/v1/lists");
export const getList = (id: string) => api<ListDetail>(`/v1/lists/${enc(id)}`);
export const createList = (name: string, socialSetId: string | null) =>
  api<ListDetail>("/v1/lists", "POST", { name, social_set_id: socialSetId });
export const renameList = (id: string, name: string) => api<ListDetail>(`/v1/lists/${enc(id)}`, "PATCH", { name });
export const editList = (id: string, changes: { description?: string; privacy?: Privacy }) =>
  api<ListDetail>(`/v1/lists/${enc(id)}`, "PATCH", changes);
// Brain tries the failed playlist before it answers, for up to 10 seconds.
export const retryPlaylist = (id: string, accountId: string) =>
  api<ListDetail>(`/v1/lists/${enc(id)}/playlists/${enc(accountId)}/retry`, "POST", {}, 20_000);
export const deleteList = (id: string) => api(`/v1/lists/${enc(id)}`, "DELETE");
// Appends; a post already in the list moves to the end.
export const addToList = (id: string, postId: string) => api<ListDetail>(`/v1/lists/${enc(id)}/posts`, "POST", { post_id: postId });
export const removeFromList = (id: string, postId: string) => api(`/v1/lists/${enc(id)}/posts/${enc(postId)}`, "DELETE");
// Every post of the list, each once, in the new order.
export const reorderList = (id: string, postIds: string[]) => api<ListDetail>(`/v1/lists/${enc(id)}/order`, "PUT", { post_ids: postIds });

// The ids with the one at `from` swapped with its neighbour `by` (-1 up, 1 down); unchanged at an end.
export function moved(ids: string[], from: number, by: -1 | 1): string[] {
  const to = from + by;
  if (from < 0 || from >= ids.length || to < 0 || to >= ids.length) return ids;
  const next = [...ids];
  [next[from], next[to]] = [next[to]!, next[from]!];
  return next;
}

// A set-tied list holds only its set's posts; a team-wide one any set's.
export const fitsList = (list: Pick<PostList, "social_set_id">, setId: string) =>
  list.social_set_id === null || list.social_set_id === setId;

export const partLabel = (l: { name: string; position: number; part?: number }) => `Part ${l.part ?? l.position} · ${l.name}`;
