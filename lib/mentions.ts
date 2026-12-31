// "Mention one of your own posts": what the composer says each network will do with a `{{post:<number>}}` token.
// brain decides at publish time (services/publish.rs); this mirrors it so the person knows beforehand.
import { MENTION, MENTION_LINK_ROOM, type Platform } from "@/lib/counts";
import type { Post } from "@/lib/posts";

const TOKEN = new RegExp(MENTION, "g");

// Where only a string fits (a label, a title): the token in words.
export const namedMentions = (text: string) => text.replace(TOKEN, "[post #$1]");

// The text with the mention of post `number`: in the place of the mention it has (one a post), else at the cursor.
export function withMention(text: string, number: number, start: number, end: number) {
  const token = `{{post:${number}}}`;
  const old = MENTION.exec(text);
  if (old) return { text: text.slice(0, old.index) + token + text.slice(old.index + old[0].length), caret: old.index + token.length };
  const before = text.slice(0, start);
  const after = text.slice(end);
  const lead = before && !/\s$/.test(before) ? " " : "";
  const trail = after && !/^\s/.test(after) ? " " : "";
  return { text: before + lead + token + trail + after, caret: before.length + lead.length + token.length };
}

export type Outcome = "quote" | "repost" | "reshare" | "link" | "removed" | "nothing";

const QUOTES: Platform[] = ["bluesky", "mastodon", "threads"];
const REPOSTS: Platform[] = ["bluesky", "mastodon", "threads", "x"];

const LINKS: Platform[] = ["facebook", "telegram"];

// `there`: the picked post will be on the account. `bare`: the mention is all the post says, with no media or thread.
// `media`: the post has images or a video, which LinkedIn can't send with a reshare.
export function mentionOutcome(platform: Platform, bare: boolean, there: boolean, media = false): Outcome {
  if (there && (bare ? REPOSTS : QUOTES).includes(platform)) return bare ? "repost" : "quote";
  if (there && platform === "linkedin" && !media) return "reshare";
  if (there && LINKS.includes(platform)) return "link";
  return bare ? "nothing" : "removed";
}

// Whether the picked post (`members`: it and the rest of its group) is, or by `at` will be, on the account.
export function mentionThere(members: Post[], account: { id: string; set_ids: string[]; handle?: string | null }, platform: string, at: number) {
  // A private Telegram channel (brain keeps no @name for it) has no public link to add.
  if (platform === "telegram" && !account.handle) return false;
  return members.some(
    (m) =>
      m.targets.some((t) => t.social_account_id === account.id && t.status === "published") ||
      (m.status === "scheduled" &&
        m.platform === platform &&
        !!m.scheduled_at &&
        Date.parse(m.scheduled_at) <= at &&
        (m.account_ids ? m.account_ids.includes(account.id) : account.set_ids.includes(m.social_set_id))),
  );
}

// Why nothing of the picked post is there to share, or null when it is (or will be in time).
export function mentionWarning(number: number, members: Post[], at: number): string | null {
  if (members.some((m) => m.targets.some((t) => t.status === "published"))) return null;
  const times = members.flatMap((m) => (m.status === "scheduled" && m.scheduled_at ? [Date.parse(m.scheduled_at)] : []));
  if (times.some((t) => t <= at)) return null;
  return times.length ? `Post #${number} goes out after this one, so it won't be shared.` : `Post #${number} isn't published, so it won't be shared.`;
}

const list = (names: string[]) => new Intl.ListFormat("en", { type: "conjunction" }).format(names);

// One line for the chosen post: what happens on which network.
export function mentionLine(number: number, rows: { name: string; platform: Platform; outcome: Outcome; media?: boolean }[]) {
  const by = (o: Outcome) => rows.filter((r) => r.outcome === o).map((r) => r.name);
  const parts = [
    by("quote").length && `quoted on ${list(by("quote"))}`,
    by("repost").length && `reposted on ${list(by("repost"))}`,
    by("reshare").length && `reshared on ${list(by("reshare"))}`,
    by("link").length && `linked on ${list(by("link"))}`,
    by("removed").length && `removed on ${list(by("removed"))}`,
    by("nothing").length && `nothing to post on ${list(by("nothing"))}`,
  ].filter((p): p is string => !!p);
  const old = rows.some((r) => r.platform === "mastodon" && r.outcome === "quote") ? " Mastodon quotes need server 4.5 or later." : "";
  const link = rows.some((r) => r.outcome === "link") ? ` The link keeps ${MENTION_LINK_ROOM} characters of the limit.` : "";
  const beside = rows.some((r) => r.platform === "linkedin" && r.outcome === "removed" && r.media) ? " LinkedIn can't reshare beside media." : "";
  return `Post #${number}: ${parts.join(", ")}.${old}${link}${beside}`;
}
