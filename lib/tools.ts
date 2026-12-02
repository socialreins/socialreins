import { BLUESKY_MAX_BYTES, YOUTUBE_DESCRIPTION_BYTES, charCount, limits, withinLimit, type Platform } from "@/lib/counts";

// The free tools of /tools: a small table for the hub page and the sitemap, and the splitting rule behind the
// thread splitter. Each tool counts text the way the composer does (lib/counts.ts), so what a tool says fits is
// what brain would accept. They run in the browser: nothing typed into one is sent anywhere.

export type Tool = {
  slug: string;
  name: string;
  // The one line under the name on /tools and the page's own first sentence after its heading.
  what: string;
  // Its own description in search results (110 to 160 characters, held by tests/unit/seo.test.ts).
  description: string;
  keywords: string[];
};

export const tools: Tool[] = [
  {
    slug: "character-counter",
    name: "Character counter",
    what: "Counts one piece of text against all nine networks at once, the way each network's own API counts it.",
    description: "Count a post against nine networks at once: X's weighted 280, Bluesky's 300, Instagram's 2200. See what is over its limit before you post.",
    keywords: ["social media character counter", "x character count", "bluesky character limit", "instagram caption character counter", "post length checker"],
  },
  {
    slug: "thread-splitter",
    name: "Thread splitter",
    what: "Cuts a long text into numbered parts that each fit X, Bluesky or Threads, breaking at a paragraph, then a sentence, then a word.",
    description: "Split a long post into numbered parts for X, Bluesky or Threads. Each part is counted the way that network counts, so none goes over its limit.",
    keywords: ["thread splitter", "split text into tweets", "x thread maker", "bluesky thread splitter", "long post splitter"],
  },
  {
    slug: "character-limits",
    name: "Character limits",
    what: "Every network's limit in one table, with the counting rule behind it and the first comment limit where there is one.",
    description: "Character limits for every network in one table: X 280 weighted, Bluesky 300, Instagram 2,200, YouTube 100, and what each limit counts.",
    keywords: ["social media character limits", "x character limit", "instagram caption limit", "linkedin character limit", "tiktok caption limit", "youtube title character limit"],
  },
];

// The reference table of /tools/character-limits, in the order the counter lists the networks. Every number comes from
// limits in lib/counts.ts, so the table cannot drift from what the composer and brain enforce; tests/unit/tools.test.ts
// checks that each network appears once and that its number is the one brain checks.
const count = (n: number) => n.toLocaleString("en-US");
export type LimitRow = { platform: Platform; limit: string; counts: string; comment: string };

export const limitRows: LimitRow[] = [
  { platform: "facebook", limit: `${count(limits.facebook.chars)}`, counts: "characters", comment: `${count(limits.facebook.comment!)} characters` },
  { platform: "instagram", limit: `${count(limits.instagram.chars)}`, counts: "characters", comment: `${count(limits.instagram.comment!)} characters` },
  { platform: "threads", limit: `${count(limits.threads.chars)}`, counts: "characters, with an emoji counting as its bytes", comment: "None" },
  { platform: "linkedin", limit: `${count(limits.linkedin.chars)}`, counts: "characters", comment: `${count(limits.linkedin.comment!)} characters` },
  {
    platform: "bluesky",
    limit: `${count(limits.bluesky.chars)}`,
    counts: `graphemes, so an emoji family is 1, and the post is also capped at ${count(BLUESKY_MAX_BYTES)} bytes`,
    comment: "None",
  },
  { platform: "x", limit: `${count(limits.x.chars)}`, counts: "weighted characters: most are 1, CJK and emoji are 2, and every link is 23", comment: "None" },
  { platform: "tiktok", limit: `${count(limits.tiktok.chars)}`, counts: "UTF-16 code units", comment: "None" },
  {
    platform: "youtube",
    limit: `${count(limits.youtube.chars)} for the title`,
    counts: `characters, of the first line only, which becomes the title, and ${count(YOUTUBE_DESCRIPTION_BYTES)} bytes for the description`,
    comment: `${count(limits.youtube.comment!)} characters`,
  },
  { platform: "pinterest", limit: `${count(limits.pinterest.chars)}`, counts: "characters, of the description", comment: "None" },
];

// One counter page per network, at /tools/<network>-character-counter. The slug is the search ("x character counter",
// "tweet character counter") and the page is the same counter with that network first and its own counting rule said in
// full, because the rule is the part that changes from one network to the next. Every number comes from limits.
export type NetworkCounter = {
  platform: Platform;
  slug: string;
  name: string;
  // The network's limit and counting rule, in one sentence, said the way the page needs it.
  rule: string;
  // What else the network takes, said only where it takes something: a first comment, a thread, media.
  more: string;
  description: string;
  keywords: string[];
};

export const networkCounters: NetworkCounter[] = [
  {
    platform: "facebook",
    slug: "facebook-character-counter",
    name: "Facebook",
    rule: `A Facebook Page post takes ${count(limits.facebook.chars)} characters, counted as code points, so almost every character is 1.`,
    more: `Its first comment takes ${count(limits.facebook.comment!)} characters.`,
    description: "Count a Facebook Page post against its 63,206 character limit, and see the same text against the other eight networks at once.",
    keywords: ["facebook character limit", "facebook post character counter", "facebook caption length"],
  },
  {
    platform: "instagram",
    slug: "instagram-character-counter",
    name: "Instagram",
    rule: `An Instagram caption takes ${count(limits.instagram.chars)} characters, counted as code points.`,
    more: `Its first comment takes the same ${count(limits.instagram.comment!)} characters.`,
    description: "Count an Instagram caption against its 2,200 character limit, and see the same caption against the other eight networks at once.",
    keywords: ["instagram character counter", "instagram caption character limit", "instagram caption length"],
  },
  {
    platform: "threads",
    slug: "threads-character-counter",
    name: "Threads",
    rule: `A Threads post takes ${count(limits.threads.chars)} characters, and an emoji counts as its UTF-8 bytes, so most emoji take 4.`,
    more: "A Threads post can be a reply chain, so a long one can be split into parts.",
    description: "Count a Threads post against its 500 character limit, with an emoji counted as its bytes, and see it against every other network.",
    keywords: ["threads character counter", "threads character limit", "threads post length"],
  },
  {
    platform: "linkedin",
    slug: "linkedin-character-counter",
    name: "LinkedIn",
    rule: `A LinkedIn post takes ${count(limits.linkedin.chars)} characters, counted as code points.`,
    more: `Its first comment takes ${count(limits.linkedin.comment!)} characters.`,
    description: "Count a LinkedIn post against its 3,000 character limit, and see the same text against the other eight networks at once.",
    keywords: ["linkedin character counter", "linkedin post character limit", "linkedin post length"],
  },
  {
    platform: "bluesky",
    slug: "bluesky-character-counter",
    name: "Bluesky",
    rule: `A Bluesky post takes ${count(limits.bluesky.chars)} graphemes, so an emoji family is one character, and it is also capped at ${count(BLUESKY_MAX_BYTES)} bytes.`,
    more: "A Bluesky post can be a reply chain, so a long one can be split into parts.",
    description: "Count a Bluesky post against its 300 graphemes and its 3,000 byte cap, and see the same text against the other eight networks.",
    keywords: ["bluesky character counter", "bluesky character limit", "bluesky post length"],
  },
  {
    platform: "x",
    slug: "x-character-counter",
    name: "X",
    rule: `X takes ${count(limits.x.chars)} weighted characters: most characters count 1, CJK and emoji count 2, and every link counts as 23 whatever its length.`,
    more: "An X post can be a reply chain, so a long one can be split into parts.",
    description: "Count a post against the 280 weighted characters X allows, with links at 23, and see the same text against the other eight networks.",
    keywords: ["x character counter", "tweet character counter", "twitter character counter", "x character limit"],
  },
  {
    platform: "tiktok",
    slug: "tiktok-character-counter",
    name: "TikTok",
    rule: `A TikTok caption takes ${count(limits.tiktok.chars)} UTF-16 code units, where an emoji is usually 2.`,
    more: "A TikTok post needs a video and a person to choose its privacy, so it is not part of a thread.",
    description: "Count a TikTok caption against its 2,200 UTF-16 code units, and see the same text against the other eight networks at once.",
    keywords: ["tiktok character counter", "tiktok caption limit", "tiktok caption length"],
  },
  {
    platform: "youtube",
    slug: "youtube-character-counter",
    name: "YouTube",
    rule: `A YouTube title takes ${count(limits.youtube.chars)} characters and is the first line of the post; the description after it is capped at ${count(YOUTUBE_DESCRIPTION_BYTES)} bytes.`,
    more: `Its comments take ${count(limits.youtube.comment!)} characters.`,
    description: "Count a YouTube title against its 100 characters and its description against 5,000 bytes, with the other eight networks beside it.",
    keywords: ["youtube title character counter", "youtube title character limit", "youtube description length"],
  },
  {
    platform: "pinterest",
    slug: "pinterest-character-counter",
    name: "Pinterest",
    rule: `A pin's description takes ${count(limits.pinterest.chars)} characters, counted as code points.`,
    more: "A pin needs one to five images, or one video.",
    description: "Count a Pinterest description against its 800 character limit, and see the same text against the other eight networks at once.",
    keywords: ["pinterest description character limit", "pinterest character counter", "pinterest description length"],
  },
];

export const networkCounter = (slug: string) => networkCounters.find((n) => n.slug === slug);

// The questions each tool page answers, word for word, for FAQPage structured data.
export const counterQuestions: [string, string][] = [
  [
    "How do I know if my post is too long?",
    "Paste it into the counter and every network is counted at once. A network the text is too long for says how far over it is, or that it is over the network's byte cap, and the line above the table says how many networks it fits.",
  ],
  [
    "Does the counter count links?",
    "It counts them the way each network does. X counts every link as 23 characters, so one link can take a tenth of a post. The other networks count the characters you typed.",
  ],
  [
    "Is the text I paste sent anywhere?",
    "No. The counter runs in your browser and nothing is sent to a server or saved, so a draft can be checked before it exists anywhere.",
  ],
];

export const splitterQuestions: [string, string][] = [
  [
    "How do I split a long post into a thread?",
    "Paste the text, choose the network and split it. The parts break at a paragraph first, then at a sentence, then at a word, and each one is counted the way that network counts.",
  ],
  [
    "Does the splitter number the parts?",
    "No. Each part is labelled on screen, as Part 2 of 5, but the text itself is left as you wrote it, so nothing is added to what gets posted.",
  ],
  [
    "Which networks take a thread?",
    "X, Bluesky and Threads. SocialReins posts a thread of up to 25 follow-up posts on those three, each with its own images and alt text.",
  ],
];

// The questions the character limits page answers, word for word, for FAQPage structured data.
export const limitQuestions: [string, string][] = [
  [
    "How many characters can I post on each social network?",
    "X takes 280 weighted characters, Bluesky 300 graphemes, Threads 500, Pinterest 800 for the description, YouTube 100 for the title, Instagram 2,200, TikTok 2,200, LinkedIn 3,000 and a Facebook Page 63,206. A Bluesky post is also capped at 3,000 bytes, and a YouTube description at 5,000.",
  ],
  [
    "Do links count as one character?",
    "On X every link counts as 23 characters, whatever its real length. On the other networks a link counts as the characters you typed, so a long address takes the same room it takes anywhere.",
  ],
  [
    "Why does the same text count differently on two networks?",
    "The networks count different things. Bluesky counts what a reader sees as one character, so an emoji family is 1. X counts most characters as 1, Chinese, Japanese and Korean characters and emoji as 2, and a link as 23. TikTok counts UTF-16 code units, where an emoji is usually 2. Threads counts an emoji as its bytes, so most are 4. The rest count Unicode code points.",
  ],
  [
    "Is there a limit on a YouTube description?",
    "Yes, 5,000 UTF-8 bytes for the description. The title is the first line of the post, limited to 100 characters, so a long first line is what usually needs cutting.",
  ],
  [
    "How long can an Instagram caption or a first comment be?",
    "An Instagram caption is 2,200 characters, and so is its first comment. Facebook Page posts take 63,206 characters with a first comment of 8,000, LinkedIn 3,000 with a first comment of 1,250, and YouTube comments take 10,000.",
  ],
];

export const tool = (slug: string) => tools.find((t) => t.slug === slug);

// The networks a post can be a reply chain on, the ones whose limits say `thread: true`; these get a splitter.

export const threadPlatforms: Platform[] = ["x", "bluesky", "threads"];

// Splits `text` into parts that each fit `platform`'s limit. A paragraph that fits a part stays whole, then a
// sentence, then a single word, and only a word longer than a whole part is cut by characters. A text that already
// fits comes back as one part, so a caller can say there is nothing to split.
//
// "Fits" is brain's test, not the character count alone: a Bluesky post is also capped at 3,000 bytes, so a part full
// of emoji can pass 300 graphemes and still be refused.
export function splitThread(text: string, platform: Platform): string[] {
  const clean = text.replace(/\r\n/g, "\n").trim();
  if (!clean) return [];
  const fits = (part: string) => withinLimit(platform, part);
  if (fits(clean)) return [clean];

  const parts: string[] = [];
  let current = "";

  const flush = () => {
    if (current) parts.push(current.trim());
    current = "";
  };

  // Adds one unit to the current part, or starts a new part with it. `glue` is what goes before it in a part.
  const place = (unit: string, glue: string) => {
    const candidate = current ? `${current}${glue}${unit}` : unit;
    if (fits(candidate)) {
      current = candidate;
      return;
    }
    flush();
    if (fits(unit)) {
      current = unit;
      return;
    }
    // One sentence too long even alone: pack it word by word, and only then cut a word that cannot fit at all.
    for (const word of unit.split(/\s+/).filter(Boolean)) {
      const next = current ? `${current} ${word}` : word;
      if (fits(next)) current = next;
      else {
        flush();
        if (fits(word)) current = word;
        else {
          for (const ch of word) {
            const grown = current ? `${current}${ch}` : ch;
            if (fits(grown)) current = grown;
            else {
              flush();
              current = ch;
            }
          }
        }
      }
    }
  };

  for (const block of clean.split(/\n{2,}/)) {
    const paragraph = block.replace(/[ \t]+/g, " ").replace(/\n/g, " ").trim();
    if (!paragraph) continue;
    if (fits(current ? `${current}\n\n${paragraph}` : paragraph)) {
      current = current ? `${current}\n\n${paragraph}` : paragraph;
      continue;
    }
    for (const sentence of paragraph.split(/(?<=[.!?…])\s+/).filter(Boolean)) place(sentence, " ");
  }
  flush();
  return parts;
}

// What a part is called in the list: "Part 2 of 4".
export const partName = (index: number, total: number) => `Part ${index + 1} of ${total}`;
