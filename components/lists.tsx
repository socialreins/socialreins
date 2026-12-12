"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { TeamLink as Link } from "@/components/team-link";
import type { Failure } from "@/lib/auth";
import {
  addToList,
  createList,
  deleteList,
  editList,
  fitsList,
  getList,
  listLists,
  moved,
  removeFromList,
  renameList,
  reorderList,
  retryPlaylist,
  type ListDetail,
  type ListItem,
  type Playlist,
  type PostList,
  type Privacy,
} from "@/lib/lists";
import { platformName } from "@/components/platform-icons";
import { listPosts, postRef, type Post } from "@/lib/posts";
import { address, moveToNumber } from "@/lib/ref";
import { listSets, type SocialSet } from "@/lib/sets";
import { snippet, StatusBadge } from "@/components/posts";
import { isFailure, linkButton, problemText, Status, useAction } from "@/components/team-ui";
import { useCurrentSet } from "@/components/app-shell";
import { EmptyState, Icon, LoadFailed, Skeleton, SkeletonRows } from "@/components/ui";
import { Tip } from "@/components/tip";

const heading = "font-display text-xl font-extrabold tracking-tight";
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

export const listMessages: Partial<Record<Failure, ReactNode>> = {
  invalid_set: "That set no longer exists, or the post is in another set than the list.",
  invalid_post: "That post can't go in a list. Reload to see the latest.",
  invalid_order: "The list changed elsewhere, so it was reloaded. Try the move again.",
  invalid_name: "A list name is 1 to 60 characters, without < or >.",
  invalid_description: "A description is at most 1000 characters, without < or >.",
  not_found: "That list is no longer there. Reload the page to see the latest.",
};

const setLabel = (l: Pick<PostList, "social_set_id">, sets: SocialSet[]) =>
  l.social_set_id === null ? "Whole team" : (sets.find((s) => s.id === l.social_set_id)?.name ?? "A deleted set");

// A list of posts for several networks holds one post per network and part, so "Part" counts a post among those of its own network:
// the third Facebook post is Part 3 whatever sits between it and the second one in the list.
export function partOf(items: ListItem[], at: number) {
  if (items[at]!.part !== undefined) return items[at]!.part;
  const platform = items[at]!.post.platform;
  return items.slice(0, at + 1).filter((i) => i.post.platform === platform).length;
}

// The live address of a published post, when its network gave one.
const liveUrl = (p: Post) => p.targets.find((t) => t.status === "published" && t.remote_url)?.remote_url ?? null;

function useSets() {
  const [sets, setSets] = useState<SocialSet[]>([]);
  useEffect(() => {
    listSets().then((r) => Array.isArray(r) && setSets(r));
  }, []);
  return sets;
}

export function Lists() {
  const [lists, setLists] = useState<PostList[] | Failure | null>(null);
  const sets = useSets();
  const [name, setName] = useState("");
  // A new list starts in the set picked in the top bar.
  // Follows the top bar until picked here, since the top bar may still be choosing Default.
  const [current] = useCurrentSet();
  const [chosenSet, setSetId] = useState<string | null>(null);
  const picked = chosenSet ?? current;
  // The set may be gone; then the new list starts with all sets.
  const setId = sets.some((s) => s.id === picked) ? picked : "";
  const [open, setOpen] = useState<{ kind: "rename" | "delete"; id: string } | null>(null);
  const [newName, setNewName] = useState("");
  const { busy, problem, failedKey, done, run } = useAction();
  const openRef = useRef<HTMLInputElement | HTMLButtonElement | null>(null);
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const links = useRef(new Map<string, HTMLAnchorElement>());
  const nameRef = useRef<HTMLInputElement>(null);
  // Rename and delete are announced here rather than in Status, which would take focus.
  const [note, setNote] = useState("");

  const [tries, setTries] = useState(0);
  useEffect(() => {
    listLists().then(setLists);
  }, [tries]);
  // The set picked in the top bar filters the page: its own lists and the team-wide ones. Without a pick, or with the
  // default set (named All sets until renamed, it holds every account), every list.
  // A list made on this visit stays in view even when it went to another set.
  const [made, setMade] = useState<string[]>([]);
  const narrowed = sets.some((s) => s.id === current && !s.is_default);
  const shown = Array.isArray(lists) && narrowed ? lists.filter((l) => fitsList(l, current) || made.includes(l.id)) : lists;

  function show(kind: "rename" | "delete", l: PostList) {
    flushSync(() => {
      setOpen({ kind, id: l.id });
      setNewName(l.name);
    });
    openRef.current?.focus();
  }

  function close(key: string) {
    flushSync(() => setOpen(null));
    buttons.current.get(key)?.focus();
  }

  const replace = (l: PostList) => setLists((ls) => (Array.isArray(ls) ? ls.map((x) => (x.id === l.id ? l : x)) : ls));

  function onCreate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    run("create", () => createList(name, setId || null), (l) => {
      setLists((ls) => (Array.isArray(ls) ? [...ls, l] : [l]));
      setMade((m) => [...m, l.id]);
      setName("");
      return `Created ${l.name}.`;
    });
  }

  async function onRename(e: FormEvent<HTMLFormElement>, l: PostList) {
    e.preventDefault();
    const ok = await run("rename", () => renameList(l.id, newName), (r) => {
      flushSync(() => {
        replace(r);
        setOpen(null);
      });
      setNote(`Renamed to ${r.name}.`);
    });
    if (ok) buttons.current.get(`rename:${l.id}`)?.focus();
    else openRef.current?.focus();
  }

  async function onDelete(l: PostList) {
    const all = Array.isArray(lists) ? lists : [];
    const next = all[all.findIndex((x) => x.id === l.id) + 1];
    const ok = await run("delete", () => deleteList(l.id), () => {
      flushSync(() => {
        setLists((ls) => (Array.isArray(ls) ? ls.filter((x) => x.id !== l.id) : ls));
        setOpen(null);
      });
      setNote(`Deleted ${l.name}. Its posts stay.`);
    });
    if (ok) (next ? links.current.get(next.id) : nameRef.current)?.focus();
    else openRef.current?.focus();
  }

  const keep = (key: string) => (el: HTMLButtonElement | null) => {
    if (el) buttons.current.set(key, el);
    else buttons.current.delete(key);
  };
  const focusOpen = (el: HTMLInputElement | HTMLButtonElement | null) => {
    openRef.current = el;
  };

  return (
    <section aria-labelledby="lists-heading" className="grid gap-4">
      <h2 id="lists-heading" className="sr-only">
        Your lists
      </h2>
      <form onSubmit={onCreate} className="card flex flex-wrap items-end gap-3 p-5">
        <label className="grid min-w-0 flex-1 basis-56 gap-1.5">
          <span className="label flex items-center gap-1">
            New list name
            <Tip label="lists">
              <p>A list puts posts in order, such as a series. Each post shows as Part 1, Part 2 and so on. On YouTube a list also becomes a playlist of the channel, made once a post of the list is scheduled there.</p>
            </Tip>
          </span>
          <input
            ref={nameRef}
            className="field"
            required
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-invalid={(failedKey === "create" && problem === "invalid_name") || undefined}
          />
        </label>
        <label className="grid gap-1.5">
          <span className="label">Set</span>
          <select className="field w-auto" value={setId} onChange={(e) => setSetId(e.target.value)}>
            <option value="">Whole team</option>
            {sets.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="btn btn-primary" disabled={busy !== null}>
          <Icon name="plus" className="size-4" />
          {busy === "create" ? "Creating..." : "Create list"}
        </button>
      </form>
      <Status problem={problem} done={done} overrides={listMessages} />
      <p role="status" className="sr-only">
        {note}
      </p>
      {lists === null ? (
        <div role="status" className="grid gap-3">
          <span className="sr-only">Loading lists...</span>
          {[0, 1, 2].map((i) => (
            <div key={i} className="card flex items-start gap-4 p-5">
              <Skeleton className="size-10 shrink-0 rounded-xl" />
              <span className="grid flex-1 gap-2.5 py-0.5">
                <Skeleton className={`h-3.5 ${i % 2 ? "w-1/4" : "w-1/3"}`} />
                <Skeleton className="h-3 w-1/5" />
              </span>
            </div>
          ))}
        </div>
      ) : isFailure(lists) ? (
        <LoadFailed
          what="lists"
          retry={() => {
            setLists(null);
            setTries((n) => n + 1);
          }}
        >
          Lists couldn&apos;t be loaded. {problemText(lists, listMessages)}
        </LoadFailed>
      ) : (shown as PostList[]).length === 0 ? (
        <EmptyState
          title={lists.length === 0 ? "No lists yet." : "No lists in this set."}
          action={
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => nameRef.current?.focus()}>
              Name a list
            </button>
          }
        >
          {lists.length === 0 ? "Create one above, then add posts to it." : "Lists of other sets are hidden. Pick another set in the top bar, or create one above."}
        </EmptyState>
      ) : (
        <ul className="enter grid gap-3">
          {(shown as PostList[]).map((l) => (
            <li key={l.id} className="card flex flex-wrap items-start gap-4 p-5">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-ink/5 text-ink-soft">
                <Icon name="lists" />
              </span>
              <div className="grid min-w-0 flex-1 basis-64 gap-2">
                <div>
                  <Link
                    ref={(el) => {
                      if (el) links.current.set(l.id, el);
                      else links.current.delete(l.id);
                    }}
                    href={`/lists/${address(l)}`}
                    className="font-bold hover:underline">
                    {l.name}
                  </Link>
                  <p className="text-sm text-ink-soft">{setLabel(l, sets)}</p>
                </div>
                {open?.kind === "rename" && open.id === l.id ? (
                  <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => onRename(e, l)}>
                    <label className="grid gap-1 text-sm font-bold">
                      New name for {l.name}
                      <input ref={focusOpen} required maxLength={60} value={newName} onChange={(e) => setNewName(e.target.value)} className="field font-normal" />
                    </label>
                    <button type="submit" className={linkButton} disabled={busy !== null}>
                      {busy === "rename" ? "Saving..." : "Save name"}
                    </button>
                    <button type="button" className={linkButton} disabled={busy !== null} onClick={() => close(`rename:${l.id}`)}>
                      Cancel
                    </button>
                  </form>
                ) : open?.kind === "delete" && open.id === l.id ? (
                  <div className="grid gap-2">
                    <p id={`delete-q-${l.id}`}>Delete {l.name}? Its posts stay, only the list goes.</p>
                    <div className="flex flex-wrap gap-x-4 gap-y-2">
                      <button ref={focusOpen} type="button" className={linkButton} aria-describedby={`delete-q-${l.id}`} disabled={busy !== null} onClick={() => onDelete(l)}>
                        {busy === "delete" ? "Deleting..." : "Yes, delete"}
                      </button>
                      <button type="button" className={linkButton} disabled={busy !== null} onClick={() => close(`delete:${l.id}`)}>
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-x-4 gap-y-2">
                    <button ref={keep(`rename:${l.id}`)} type="button" className={linkButton} disabled={busy !== null} aria-label={`Rename ${l.name}`} onClick={() => show("rename", l)}>
                      Rename
                    </button>
                    <button ref={keep(`delete:${l.id}`)} type="button" className={linkButton} disabled={busy !== null} aria-label={`Delete ${l.name}`} onClick={() => show("delete", l)}>
                      Delete
                    </button>
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// "9 parts on Facebook, Instagram and YouTube. 27 posts, from Dec 26, 2026 to Jan 3, 2027."
function summary(items: ListItem[]) {
  const names = [...new Set(items.map((i) => platformName(i.post.platform)))];
  const parts = Math.max(...names.map((n) => items.filter((i) => platformName(i.post.platform) === n).length));
  const times = items.flatMap((i) => (i.post.scheduled_at ? [new Date(i.post.scheduled_at).getTime()] : []));
  const day = (t: number) => new Date(t).toLocaleDateString(undefined, { dateStyle: "medium" });
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0]!;
  const span = times.length ? `, ${day(Math.min(...times))} to ${day(Math.max(...times))}` : "";
  return `${parts} ${parts === 1 ? "part" : "parts"} on ${list}. ${items.length} ${items.length === 1 ? "post" : "posts"}${span}.`;
}

const privacyNames: Record<Privacy, string> = { public: "Public", unlisted: "Unlisted", private: "Private" };

const playlistState = (pl: Playlist) =>
  pl.status === "unsupported"
    ? `Playlists are not available on ${platformName(pl.platform)}.`
    : pl.status === "pending"
      ? "Not made yet. It is made within a minute of a post of this list being scheduled here."
      : pl.status === "failed"
        ? `Failed: ${pl.error ?? "no reason given."}`
        : `${pl.videos} ${pl.videos === 1 ? "video" : "videos"} in the playlist.`;

// The list's playlist on each account, and the description and privacy they are made with.
function Playlists({ list, onChange }: { list: ListDetail; onChange: (l: ListDetail) => void }) {
  const [description, setDescription] = useState(list.description ?? "");
  const [privacy, setPrivacy] = useState<Privacy>(list.privacy ?? "public");
  const { busy, problem, done, run } = useAction();
  const playlists = list.playlists ?? [];
  const supported = playlists.filter((pl) => pl.status !== "unsupported");
  const others = [...new Set(playlists.filter((pl) => pl.status === "unsupported").map((pl) => platformName(pl.platform)))];
  const changed = description !== (list.description ?? "") || privacy !== (list.privacy ?? "public");

  function onSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    run("save", () => editList(list.id, { description, privacy }), (r) => {
      onChange(r);
      return "Saved. Playlists that exist follow within a minute.";
    });
  }

  const retry = (pl: Playlist) =>
    run(`retry:${pl.social_account_id}`, () => retryPlaylist(list.id, pl.social_account_id), (r) => {
      onChange(r);
      const now = r.playlists?.find((x) => x.social_account_id === pl.social_account_id);
      return now?.status === "failed" ? "It failed again. The reason is below." : "The playlist is up to date.";
    });

  return (
    <section aria-labelledby="playlists-heading" className="grid gap-4">
      <div>
        <h2 id="playlists-heading" className={heading}>
          Playlists
        </h2>
        <p className="text-sm text-ink-soft">
          On a network with playlists (YouTube), this list becomes a playlist of each account its posts publish on, made as soon as a post is scheduled, with the
          videos added in list order as they publish. Deleting the list here keeps the playlists.
        </p>
      </div>
      <Status problem={problem} done={done} overrides={listMessages} />
      {playlists.length === 0 ? (
        <p className="text-ink-soft">No accounts in this set yet.</p>
      ) : (
        <>
          {supported.length === 0 ? (
            <p className="text-ink-soft">No account of this set is on a network with playlists, so there is nothing to make.</p>
          ) : (
            <ul aria-label="Playlist on each account" className="card divide-y divide-ink/10">
              {supported.map((pl) => (
                <li key={pl.social_account_id} className="flex flex-wrap items-center gap-3 p-4">
                  <div className="grid min-w-0 flex-1 basis-48 gap-1">
                    <strong className="truncate">
                      {pl.display_name ?? pl.handle ?? "Account"} <span className="font-normal text-ink-soft">· {platformName(pl.platform)}</span>
                    </strong>
                    <p className={`text-sm ${pl.status === "failed" ? "text-ink" : "text-ink-soft"}`}>{playlistState(pl)}</p>
                  </div>
                  {pl.url && pl.status !== "failed" && (
                    <a href={pl.url} target="_blank" rel="noreferrer" className="btn btn-quiet btn-sm" aria-label={`Open the playlist of ${pl.display_name ?? pl.handle ?? "the account"}`}>
                      Open playlist
                    </a>
                  )}
                  {pl.status === "failed" && (
                    <button type="button" className="btn btn-secondary btn-sm" disabled={busy !== null} onClick={() => retry(pl)} aria-label={`Retry the playlist of ${pl.display_name ?? pl.handle ?? "the account"}`}>
                      {busy === `retry:${pl.social_account_id}` ? "Retrying..." : "Retry"}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {others.length > 0 && (
            <p className="text-sm text-ink-soft">
              No native list on {others.join(", ")}: those networks offer apps no way to make one. The order of their posts is kept here, as Part 1, Part 2 and so on.
            </p>
          )}
        </>
      )}
      <form onSubmit={onSave} className="card grid gap-3 p-5">
        <label className="grid gap-1.5">
          <span className="label">Playlist description</span>
          <textarea className="field resize-y" rows={3} maxLength={1000} value={description} onChange={(e) => setDescription(e.target.value)} />
        </label>
        <div className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1.5">
            <span className="label">Playlist privacy</span>
            <select className="field w-auto" value={privacy} onChange={(e) => setPrivacy(e.target.value as Privacy)}>
              {(Object.keys(privacyNames) as Privacy[]).map((p) => (
                <option key={p} value={p}>
                  {privacyNames[p]}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className="btn btn-primary" disabled={busy !== null || !changed}>
            {busy === "save" ? "Saving..." : "Save playlist settings"}
          </button>
        </div>
      </form>
    </section>
  );
}

export function ListView({ id }: { id: string }) {
  const [list, setList] = useState<ListDetail | Failure | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [adding, setAdding] = useState("");
  // Moves and removals are announced here rather than in Status, which would take focus.
  const [note, setNote] = useState("");
  const sets = useSets();
  const { busy, problem, done, run } = useAction();
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const addRef = useRef<HTMLSelectElement>(null);
  const setId = list && !isFailure(list) ? list.social_set_id : undefined;

  const [tries, setTries] = useState(0);
  useEffect(() => {
    getList(id).then((r) => {
      if (!isFailure(r)) moveToNumber(id, r);
      setList(r);
    });
  }, [id, tries]);

  useEffect(() => {
    if (setId === undefined) return;
    listPosts({ ...(setId ? { social_set_id: setId } : {}), order: "desc", limit: 500 }).then((r) => Array.isArray(r) && setPosts(r));
  }, [setId]);

  if (list === null) return <SkeletonRows label="Loading the list..." rows={5} tall />;
  if (isFailure(list))
    return (
      <LoadFailed
        what="this list"
        retry={() => {
          setList(null);
          setTries((n) => n + 1);
        }}
      >
        This list couldn&apos;t be loaded. {problemText(list, listMessages)}
      </LoadFailed>
    );

  const l = list;
  const ids = l.items.map((i) => i.post_id);
  const mixed = new Set(l.items.map((i) => i.post.platform)).size > 1;
  const addable = posts.filter((p) => p.status !== "deleted" && fitsList(l, p.social_set_id) && !ids.includes(p.id));

  // Keeps focus on the moved post's button, or its other move button once it reaches an end.
  async function move(from: number, by: -1 | 1) {
    const postId = ids[from]!;
    const call = async () => {
      const r = await reorderList(l.id, moved(ids, from, by));
      if (r === "invalid_order") getList(l.id).then((x) => !isFailure(x) && setList(x));
      return r;
    };
    const ok = await run("move", call, (r) => {
      flushSync(() => setList(r));
      setNote(`Moved to Part ${partOf(r.items, r.items.findIndex((i) => i.post_id === postId))}.`);
    });
    if (!ok) return;
    const same = buttons.current.get(`${by}:${postId}`);
    (same && !same.disabled ? same : buttons.current.get(`${-by}:${postId}`))?.focus();
  }

  // Focus goes to the next post's Remove, else the previous one's, else Add post.
  async function remove(at: number) {
    const postId = ids[at]!;
    const after = ids[at + 1] ?? ids[at - 1];
    const ok = await run("remove", () => removeFromList(l.id, postId), () => {
      flushSync(() => setList({ ...l, items: l.items.filter((i) => i.post_id !== postId).map((i, n) => ({ ...i, position: n + 1, part: undefined })) }));
      setNote("Removed from the list. The post stays.");
    });
    if (ok) (after ? buttons.current.get(`remove:${after}`) : addRef.current)?.focus();
  }

  function onAdd(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!adding) return;
    run("add", () => addToList(l.id, adding), (r) => {
      setList(r);
      setAdding("");
      return `Added as Part ${partOf(r.items, r.items.length - 1)}.`;
    });
  }

  const keep = (key: string) => (el: HTMLButtonElement | null) => {
    if (el) buttons.current.set(key, el);
    else buttons.current.delete(key);
  };

  return (
    <div className="grid gap-6">
      <section aria-labelledby="list-heading" className="grid gap-4">
        <div>
          <h2 id="list-heading" className={heading}>
            {l.name}
          </h2>
          <p className="text-sm text-ink-soft">{setLabel(l, sets)}</p>
          {l.items.length > 0 && <p className="text-sm text-ink-soft">{summary(l.items)}</p>}
        </div>
        <Status problem={problem} done={done} overrides={listMessages} />
        <p role="status" className="sr-only">
          {note}
        </p>
        {l.items.length === 0 ? (
          <EmptyState title="No posts in this list yet.">Add one below.</EmptyState>
        ) : (
          <ol aria-label={`Posts in ${l.name}`} className="card divide-y divide-ink/10">
            {l.items.map((item, i) => {
              const p = item.post;
              const part = partOf(l.items, i);
              // The buttons say which network's post they mean only when the list holds more than one.
              const name = mixed ? `Part ${part} on ${platformName(p.platform)}` : `Part ${part}`;
              const live = liveUrl(p);
              return (
                <li key={item.post_id} className="flex flex-wrap items-center gap-3 p-4">
                  <strong className="w-16 shrink-0">Part {part}</strong>
                  <div className="grid min-w-0 flex-1 basis-48 gap-1">
                    <Link href={`/posts/${postRef(p)}`} className="truncate hover:underline">
                      {snippet(p)}
                    </Link>
                    <p className="flex flex-wrap items-center gap-2 text-sm text-ink-soft">
                      <span className="font-bold text-ink">{platformName(p.platform)}</span>
                      <StatusBadge status={p.status} />
                      {p.scheduled_at ? when(p.scheduled_at) : "Not scheduled"}
                      {live && (
                        <a href={live} target="_blank" rel="noreferrer" className="font-bold underline">
                          View on {platformName(p.platform)}
                          <span className="sr-only"> (opens in a new tab)</span>
                        </a>
                      )}
                    </p>
                    {p.status === "failed" && p.error && <p className="text-sm text-ink">Failed: {p.error}</p>}
                  </div>
                  <div className="flex items-center gap-1">
                    <button ref={keep(`-1:${p.id}`)} type="button" className="btn btn-quiet btn-sm" aria-label={`Move ${name} up`} disabled={busy !== null || i === 0} onClick={() => move(i, -1)}>
                      Move up
                    </button>
                    <button
                      ref={keep(`1:${p.id}`)}
                      type="button"
                      className="btn btn-quiet btn-sm"
                      aria-label={`Move ${name} down`}
                      disabled={busy !== null || i === l.items.length - 1}
                      onClick={() => move(i, 1)}
                    >
                      Move down
                    </button>
                    <button
                      ref={keep(`remove:${p.id}`)}
                      type="button"
                      className="btn btn-quiet btn-danger btn-sm"
                      aria-label={`Remove ${name} from the list`}
                      disabled={busy !== null}
                      onClick={() => remove(i)}
                    >
                      Remove
                    </button>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>
      <form onSubmit={onAdd} className="card flex flex-wrap items-end gap-3 p-5">
        <label className="grid min-w-0 flex-1 basis-56 gap-1.5">
          <span className="label">Add post</span>
          <select ref={addRef} className="field" value={adding} onChange={(e) => setAdding(e.target.value)}>
            <option value="">{addable.length ? "Pick a post" : "No other posts to add"}</option>
            {addable.map((p) => (
              <option key={p.id} value={p.id}>
                {snippet(p)}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="btn btn-primary" disabled={busy !== null || !adding}>
          <Icon name="plus" className="size-4" />
          {busy === "add" ? "Adding..." : "Add to list"}
        </button>
      </form>
      {/* A brain older than playlists sends none: the section is left out. */}
      {l.playlists && <Playlists list={l} onChange={setList} />}
    </div>
  );
}
