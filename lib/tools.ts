import { charCount, withinLimit, type Platform } from "@/lib/counts";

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
