// How each network counts a post, and the numbers it counts against. This module has no imports on purpose: the
// composer (lib/posts.ts) and the public tools (components/character-counter.tsx, components/thread-splitter.tsx)
// both read it, so a count the tools show is the count brain enforces, and a public page never pulls the app's
// fetch and auth code into its bundle.
//
// Everything here mirrors brain's crates/core/src/post.rs. Change brain first, then this file, then lib/posts.ts
// re-exports it, so no caller changes.

export type Platform = "bluesky" | "threads" | "linkedin" | "facebook" | "instagram" | "youtube" | "x" | "tiktok" | "pinterest" | "telegram" | "mastodon";

// Each platform's limits, as brain's crates/core/src/post.rs checks them. `chars` counts graphemes
// on Bluesky, X's weighted count on X (`xWeight`), UTF-16 code units on TikTok and Telegram and Unicode code points elsewhere (on YouTube it is the
// title's, the body's first line); `media` is images or videos per post (on X 4 images, or one GIF or video; on TikTok
// one video or up to 35 photos). `comment` is the first comment's limit in characters, null where the
// platform can't post one (brain answers first_comment_not_supported). Meta, LinkedIn and Google document
// no comment limit through their APIs, so these are the widely reported figures. `cover` is whether the
// platform has an API for a video's cover image (brain answers cover_not_supported elsewhere; TikTok only
// picks a frame).
export const limits: Record<Platform, { chars: number; media: number; thread: boolean; comment: number | null; cover: boolean }> = {
  bluesky: { chars: 300, media: 4, thread: true, comment: null, cover: false },
  threads: { chars: 500, media: 20, thread: true, comment: null, cover: false },
  linkedin: { chars: 3000, media: 20, thread: false, comment: 1250, cover: false },
  facebook: { chars: 63_206, media: 10, thread: false, comment: 8000, cover: true },
  instagram: { chars: 2200, media: 20, thread: false, comment: 2200, cover: true },
  youtube: { chars: 100, media: 1, thread: false, comment: 10_000, cover: true },
  x: { chars: 280, media: 4, thread: true, comment: null, cover: false },
  tiktok: { chars: 2200, media: 35, thread: false, comment: null, cover: false },
  // The description; a pin takes 1 to 5 images (2 or more are a carousel) or one video.
  pinterest: { chars: 800, media: 5, thread: false, comment: null, cover: false },
  // A message; up to 10 photos and videos, mixed, as one album.
  telegram: { chars: 4096, media: 10, thread: false, comment: null, cover: false },
  // A status: a link counts 23 and a mention of someone on another server only its user part (`mastodonLength`); 4 images, or one
  // video or GIF. These are Mastodon's defaults: a server's own limits are held to when the post goes out.
  mastodon: { chars: 500, media: 4, thread: false, comment: null, cover: false },
};
// The networks the public pages and tools list (the landing page, /socials, /tools). Telegram and Mastodon are left out until they have had a
// live test: public copy states only confirmed facts. The app itself reads `limits` and lists every network.
export const PUBLIC_PLATFORMS = (Object.keys(limits) as Platform[]).filter((p) => p !== "telegram" && p !== "mastodon");
// With media a Telegram text is the caption, which takes this many UTF-16 code units; brain sends a longer one as its own
// message, a reply under the media (brain's TELEGRAM_MAX_CAPTION).
export const TELEGRAM_CAPTION_CHARS = 1024;
export const telegramTextApart = (text: string, mediaCount: number) => mediaCount > 0 && withoutMentions(text).length + linkRoom("telegram", text) > TELEGRAM_CAPTION_CHARS;

// A `{{post:<number>}}` token mentions one of the team's own posts. It is removed at publish on every network, so
// it takes no room in a length. Brain's `mentions` and `without_mentions`.
export const MENTION = /\{\{post:(\d+)\}\}/;
export const mentions = (text: string) => [...text.matchAll(new RegExp(MENTION, "g"))].map((m) => Number(m[1]));
// Brain's MENTION_LINK_ROOM: a Facebook Page and a Telegram channel have no share of their own, so publishing adds
// the mentioned post's link after the text, and that room is kept for it.
export const MENTION_LINK_ROOM = 70;
const linkRoom = (platform: Platform, body: string) => ((platform === "facebook" || platform === "telegram") && mentions(body).length && withoutMentions(body).trim() ? MENTION_LINK_ROOM : 0);

// Not `/[ \t]+$/`: that tries again from every space of a long run, and the web server does this for a public page's title.
const withoutEndSpaces = (text: string) => {
  let end = text.length;
  while (end > 0 && (text[end - 1] === " " || text[end - 1] === "\t")) end--;
  return text.slice(0, end);
};
export function withoutMentions(text: string) {
  let out = text;
  for (let m = MENTION.exec(out); m; m = MENTION.exec(out)) {
    const head = out.slice(0, m.index);
    const before = withoutEndSpaces(head);
    const after = out.slice(m.index + m[0].length).replace(/^[ \t]+/, "");
    if ((before === "" || before.endsWith("\n")) && (after === "" || /^[\r\n]/.test(after))) {
      // The token's own line goes; a blank line on either side stays as one.
      const lines = (gap: string) => gap.split("\n").length - 1;
      const [top, bottom] = [before.trimEnd(), after.trimStart()];
      const gap = Math.max(lines(before.slice(top.length)), lines(after.slice(0, after.length - bottom.length))) > 1 ? "\n\n" : "\n";
      out = top && bottom ? `${top}${gap}${bottom}` : `${top}${bottom}`;
    } else {
      const joined = before === "" || before.endsWith("\n") || after === "" || /^[\r\n.,!?:;)]/.test(after);
      out = `${before}${/[ \t]$/.test(head) && !joined ? " " : ""}${after}`;
    }
  }
  return out;
}

// What Mastodon counts against its 500: every character 1, an http or https link 23 (trailing punctuation stays out of it), and a mention of
// someone on another server (`@user@example.social`) only as `@user`. Brain's mastodon_length, word by word.
const MASTODON_LINK_CHARS = 23;
const mastodonMention = (word: string) => {
  const m = /^@([^@]*)@([^@]*)$/.exec(word);
  if (!m) return null;
  const [, user, domain] = m as unknown as [string, string, string];
  const userOk = user.length > 0 && /^[A-Za-z0-9_.-]+$/.test(user);
  const domainOk = domain.includes(".") && /^[\p{L}\p{N}.-]+$/u.test(domain);
  return userOk && domainOk ? user : null;
};
export const mastodonLength = (text: string) => {
  let total = 0;
  for (const part of text.split(/(\s+)/)) {
    if (part === "") continue;
    if (/^\s+$/.test(part)) {
      total += [...part].length;
      continue;
    }
    const bare = part.replace(/[.,;:!?)"']+$/, "");
    const tail = [...part.slice(bare.length)].length;
    const lower = bare.toLowerCase();
    const user = mastodonMention(bare);
    if ((lower.startsWith("https://") || lower.startsWith("http://")) && bare.length > "http://".length) total += MASTODON_LINK_CHARS + tail;
    else if (user !== null) total += 1 + [...user].length + tail;
    else total += [...part].length;
  }
  return total;
};

const segmenter = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;
// What Bluesky counts as characters: user-perceived graphemes, so an emoji family is one.
export const graphemes = (text: string) => (segmenter ? [...segmenter.segment(text)].length : [...text].length);
export const utf8Bytes = (text: string) => new TextEncoder().encode(text).length;

// What Threads counts against its 500 limit, as brain's threads_length does: each character 1, except an emoji, which
// counts its UTF-8 bytes whole (4 for most). A grapheme is an emoji when it holds a character that shows as an emoji on
// its own (the list is brain's emoji_base, kept the same by hand), a variation selector or a keycap; a zero width joiner
// alone is not enough, since Bangla conjuncts use one. Text-style symbols like a check mark stay 1.
const EMOJI =
  /[\u{1F300}-\u{1FAFF}\u{1F1E6}-\u{1F1FF}\u{1F004}\u{1F0CF}\u{1F18E}\u{1F191}-\u{1F19A}\u{1F201}\u{1F21A}\u{1F22F}\u{1F232}-\u{1F23A}\u{1F250}-\u{1F251}\u{231A}-\u{231B}\u{23E9}-\u{23EC}\u{23F0}\u{23F3}\u{25FD}-\u{25FE}\u{2614}-\u{2615}\u{2648}-\u{2653}\u{267F}\u{2693}\u{26A1}\u{26AA}-\u{26AB}\u{26BD}-\u{26BE}\u{26C4}-\u{26C5}\u{26CE}\u{26D4}\u{26EA}\u{26F2}-\u{26F3}\u{26F5}\u{26FA}\u{26FD}\u{2705}\u{270A}-\u{270B}\u{2728}\u{274C}\u{274E}\u{2753}-\u{2755}\u{2757}\u{2795}-\u{2797}\u{27B0}\u{27BF}\u{2B1B}-\u{2B1C}\u{2B50}\u{2B55}\u{FE0F}\u{20E3}]/u;
// Without Intl.Segmenter the text is split by code point, so a symbol joined to a variation selector counts 1, not its bytes.
export const threadsLength = (text: string) => {
  const parts = segmenter ? [...segmenter.segment(text)].map((s) => s.segment) : [...text];
  return parts.reduce((n, g) => n + (EMOJI.test(g) ? utf8Bytes(g) : [...g].length), 0);
};

// A YouTube post's title (the body's first line) and description (the rest), as brain's youtube_text splits them.
export function youtubeText(body: string) {
  const text = withoutMentions(body).trim();
  const at = text.indexOf("\n");
  return at < 0 ? { title: text, description: "" } : { title: text.slice(0, at).trim(), description: text.slice(at + 1).trim() };
}

// What X counts a post as, as brain's x_weight does: most Latin, Greek, Cyrillic and punctuation characters 1,
// everything else (CJK, emoji) 2, and every link (http(s):// or a bare domain) 23. Conservative: a bare domain
// counts as a link even where X would not, so a post may be refused that X would take, never the reverse.
const X_LINK = 23;
const xLink = (word: string) => {
  if (/^https?:\/\//.test(word)) return true;
  const labels = (word.split(/[/?#]/)[0] ?? "").split(".");
  const tld = labels[labels.length - 1] ?? "";
  return labels.length >= 2 && labels.every((l) => /^[A-Za-z0-9-]+$/.test(l)) && /^[A-Za-z]{2,}$/.test(tld);
};
const xCharWeight = (c: string) => {
  const n = c.codePointAt(0)!;
  return n <= 0x10ff || (n >= 0x2000 && n <= 0x200d) || (n >= 0x2010 && n <= 0x201f) || (n >= 0x2032 && n <= 0x2037) ? 1 : 2;
};
export function xWeight(text: string) {
  let total = 0;
  for (const piece of text.split(/(\s+)/)) {
    // Trailing punctuation stays out of the link, as X does.
    const bare = piece.replace(/[.,;:!?)"']+$/, "");
    if (!/^\s*$/.test(piece) && xLink(bare)) total += X_LINK + [...piece.slice(bare.length)].reduce((n, c) => n + xCharWeight(c), 0);
    else total += [...piece].reduce((n, c) => n + xCharWeight(c), 0);
  }
  return total;
}

// What X takes when every X account of the post's set is on a paid plan (brain's X_MAX_LONG_WEIGHT).
export const X_LONG_CHARS = 25_000;
// The most characters a post may have on `platform`; `xLong`: every X account of the set takes long posts.
export const charLimit = (platform: Platform, xLong = false) => (platform === "x" && xLong ? X_LONG_CHARS : limits[platform].chars);

// A YouTube video's description (the body after its first line) is limited in UTF-8 bytes.
export const YOUTUBE_DESCRIPTION_BYTES = 5000;

// brain's MAX_BYTES (crates/core/src/post.rs): a Bluesky post is also capped in UTF-8 bytes, because one grapheme
// can be many bytes (a family emoji is about 25), so 300 graphemes can be far over 3000 bytes and be refused.
export const BLUESKY_MAX_BYTES = 3000;

// The length brain checks against limits[platform].chars.
export const charCount = (platform: Platform, body: string): number => {
  const text = withoutMentions(body);
  return linkRoom(platform, body) + (platform === "bluesky"
    ? graphemes(text)
    : platform === "x"
      ? xWeight(text)
      : platform === "tiktok" || platform === "telegram"
        ? text.length
        : platform === "threads"
          ? threadsLength(text)
          : platform === "mastodon"
            ? mastodonLength(text)
            : [...(platform === "youtube" ? youtubeText(text).title : text)].length);
};

// Whether the text is over the platform's limit; YouTube also limits its description's bytes.
export const overLimit = (platform: Platform, text: string, xLong = false) =>
  charCount(platform, text) > charLimit(platform, xLong) ||
  (platform === "youtube" && utf8Bytes(youtubeText(text).description) > YOUTUBE_DESCRIPTION_BYTES);

// Everything brain refuses for length, in one test: the character count above, and the byte caps it checks beside it
// (a Bluesky post's UTF-8 bytes, a YouTube description's). A tool that offers to check a post uses this, not charCount
// alone, or it would say a post fits that brain refuses.
export const withinLimit = (platform: Platform, text: string, xLong = false) =>
  !overLimit(platform, text, xLong) && !(platform === "bluesky" && utf8Bytes(withoutMentions(text)) > BLUESKY_MAX_BYTES);

