"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { PlatformMark, platformName } from "@/components/platform-icons";
import { snippet } from "@/components/post-parts";
import { isFailure } from "@/components/team-ui";
import { Icon } from "@/components/ui";
import type { Connection } from "@/lib/connections";
import { MENTION, mentions, withoutMentions } from "@/lib/counts";
import { mentionLine, mentionOutcome, mentionThere, mentionWarning, withMention } from "@/lib/mentions";
import { getPost, listPosts, postRef, rows as groupRows, type Platform, type Post } from "@/lib/posts";

// A post's text with each mention as a small chip. `max` cuts the words, never a chip; `render` draws the words.
export function PostText({ text, max, render }: { text: string; max?: number; render?: (words: string) => ReactNode }) {
  // Words and numbers take turns.
  const parts = text.split(new RegExp(MENTION, "g"));
  let room = max ?? Infinity;
  if (parts.length === 1) return render ? render(text.slice(0, max)) : text.slice(0, max);
  return parts.map((part, i) => {
    if (i % 2)
      return (
        <span key={i} data-mention className="rounded px-1.5 text-xs font-bold text-ink-soft ring-1 ring-[var(--line)]">
          Post #{part}
        </span>
      );
    const words = part.slice(0, Math.max(room, 0));
    room -= words.length;
    return <span key={i}>{render ? render(words) : words}</span>;
  });
}

// A post in one short line, as `snippet` cuts it, with the chip.
export function PostSnippet({ body }: { body: string }) {
  const text = body.trim();
  if (!text) return "(images only)";
  return (
    <>
      <PostText text={text} max={60} />
      {withoutMentions(text).length > 60 && "..."}
    </>
  );
}

const MAX_LISTED = 100;

// "Mention a post" beside a text box (by id): a menu of the team's published posts; a choice puts its token in.
// `except`: this post and its group, which it cannot mention.
export function MentionMenu({ target, label, value, onChange, except }: { target: string; label: string; value: string; onChange: (v: string) => void; except: { id?: string; group?: string | null } }) {
  const [open, setOpen] = useState(false);
  const [posts, setPosts] = useState<Post[] | "loading" | "failed">("loading");
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !wrap.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open]);

  const items = () => [...(wrap.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];

  async function show() {
    flushSync(() => setOpen(true));
    const got = await listPosts({ status: "published", order: "desc", limit: 500 });
    flushSync(() => setPosts(isFailure(got) ? "failed" : got));
    (items()[0] ?? wrap.current?.querySelector<HTMLElement>('[role="menu"]'))?.focus();
  }

  function close() {
    flushSync(() => setOpen(false));
    button.current?.focus();
  }

  function pick(number: number) {
    const el = document.getElementById(target) as HTMLTextAreaElement | null;
    const r = withMention(value, number, el?.selectionStart ?? value.length, el?.selectionEnd ?? value.length);
    flushSync(() => {
      onChange(r.text);
      setOpen(false);
    });
    el?.focus();
    el?.setSelectionRange(r.caret, r.caret);
  }

  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    const all = items();
    const at = all.indexOf(document.activeElement as HTMLElement);
    const go = (i: number) => {
      e.preventDefault();
      all[(i + all.length) % all.length]?.focus();
    };
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === "Tab") setOpen(false);
    else if (e.key === "ArrowDown") go(at + 1);
    else if (e.key === "ArrowUp") go(at - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(-1);
  }

  // One row a post: the versions of a group stand for each other.
  const rows = Array.isArray(posts)
    ? groupRows(
        posts.filter((p) => p.id !== except.id && (!except.group || p.group_id !== except.group)),
        () => "",
      ).slice(0, MAX_LISTED)
    : [];

  return (
    <div ref={wrap} className="relative" onKeyDown={open ? onKey : undefined}>
      <button ref={button} type="button" className="btn btn-quiet btn-sm" aria-haspopup="menu" aria-expanded={open} aria-controls={open ? menuId : undefined} onClick={() => (open ? close() : show())}>
        Mention a post<span className="sr-only"> in {label}</span>
        <Icon name="down" className="size-3.5" />
      </button>
      {open && (
        <div id={menuId} tabIndex={-1} role="menu" aria-label={`Posts to mention in ${label}`} className="absolute right-0 z-20 mt-1 grid max-h-80 w-72 max-w-[calc(100vw-2rem)] gap-0.5 overflow-y-auto rounded-xl border border-[var(--line)] bg-paper p-1.5 shadow-lg">
          {posts === "loading" ? (
            <p className="p-2 text-sm text-ink-soft">Loading posts...</p>
          ) : posts === "failed" ? (
            <p role="alert" className="p-2 text-sm text-danger">
              The posts couldn&apos;t be loaded.
            </p>
          ) : rows.length === 0 ? (
            <p className="p-2 text-sm text-ink-soft">No published posts yet.</p>
          ) : (
            rows.map((group) => {
              const p = group[0]!;
              return (
                <button key={p.id} type="button" role="menuitem" tabIndex={-1} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-ink/[0.05] focus:bg-ink/[0.07] focus:outline-none" onClick={() => pick(p.number)}>
                  <strong>#{postRef(p)}</strong>
                  <span className="min-w-0 flex-1 truncate">{snippet(p)}</span>
                  {group.map((v) => (
                    <PlatformMark key={v.id} platform={v.platform} className="size-3.5" named />
                  ))}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

export type MentionTarget = { platform: Platform; text: string; bare: boolean; media: boolean; accounts: Connection[] };

type Picked = Post[] | "missing";

// The picked post and the rest of its group, by number; nothing while it loads or can't be read.
function usePicked(numbers: number[]) {
  const [found, setFound] = useState<Record<number, Picked>>({});
  const asked = useRef(new Set<number>());
  const key = numbers.join(",");
  useEffect(() => {
    for (const n of key.split(",").filter(Boolean).map(Number)) {
      if (asked.current.has(n)) continue;
      asked.current.add(n);
      void getPost(String(n)).then(async (p) => {
        if (isFailure(p)) {
          if (p === "not_found") setFound((f) => ({ ...f, [n]: "missing" }));
          else asked.current.delete(n);
          return;
        }
        const group = p.group_id ? await listPosts({ group_id: p.group_id }) : null;
        setFound((f) => ({ ...f, [n]: Array.isArray(group) && group.length ? group : [p] }));
      });
    }
  }, [key]);
  return found;
}

// What each network will do with the mention, and why when it can't. `at` is when this post goes out.
export function MentionNote({ targets, at }: { targets: MentionTarget[]; at: string }) {
  const [now] = useState(() => Date.now());
  const time = at ? Date.parse(at) : now;
  const rows = targets.flatMap((t) => {
    const [number] = mentions(t.text);
    return number === undefined ? [] : [{ ...t, number, bare: t.bare && !withoutMentions(t.text).trim() }];
  });
  const numbers = [...new Set(rows.map((r) => r.number))];
  const found = usePicked(numbers);
  return numbers.map((n) => {
    const members = found[n];
    if (!members) return null;
    if (members === "missing")
      return (
        <p key={n} className="waitlist-error">
          There is no post #{n}.
        </p>
      );
    const line = mentionLine(
      n,
      rows
        .filter((r) => r.number === n)
        .map((r) => ({ name: platformName(r.platform), platform: r.platform, media: r.media, outcome: mentionOutcome(r.platform, r.bare, r.accounts.some((a) => mentionThere(members, a, r.platform, time)), r.media) })),
    );
    const warning = mentionWarning(n, members, time);
    return (
      <div key={n} role="status" className="grid gap-0.5" data-mention-note>
        <p className="hint">{line}</p>
        {warning && <p className="waitlist-error">{warning}</p>}
      </div>
    );
  });
}
