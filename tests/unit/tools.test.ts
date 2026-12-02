import { describe, expect, it } from "vitest";
import { BLUESKY_MAX_BYTES, charCount, limits, utf8Bytes, withinLimit, type Platform } from "@/lib/counts";
import { limitQuestions, limitRows, networkCounter, networkCounters, partName, splitThread, threadPlatforms, tools } from "@/lib/tools";

// The splitter behind /tools/thread-splitter. Its promise is narrow and testable: every part fits the network's own
// count, no word is lost, and a text that already fits comes back as one part.

const long =
  "A small team writes one update and needs it everywhere at once. " +
  "That is the work this tool does in the browser, without a sign-up, an account or anything sent to a server. ".repeat(6);

describe("the thread splitter", () => {
  it("gives each part a count the chosen network accepts", () => {
    for (const platform of threadPlatforms) {
      const parts = splitThread(long, platform);
      expect(parts.length, platform).toBeGreaterThan(1);
      for (const part of parts) expect(charCount(platform, part), `${platform}: ${part.slice(0, 40)}`).toBeLessThanOrEqual(limits[platform].chars);
    }
  });

  it("keeps every word, in order", () => {
    const words = (text: string) => text.split(/\s+/).filter(Boolean);
    const parts = splitThread(long, "x");
    expect(words(parts.join(" "))).toEqual(words(long));
  });

  it("returns a text that already fits as one part, untouched", () => {
    expect(splitThread("Short and sweet.", "bluesky")).toEqual(["Short and sweet."]);
    expect(splitThread("   ", "x")).toEqual([]);
  });

  it("counts a link as 23 on X, so a link alone can fill a part", () => {
    // Each link is 23 weighted characters, so 13 of them are 311 and cannot fit one 280 part.
    const thirteen = Array.from({ length: 13 }, () => "https://socialreins.com").join(" ");
    expect(splitThread("https://socialreins.com", "x")).toEqual(["https://socialreins.com"]);
    const parts = splitThread(thirteen, "x");
    expect(parts.length).toBeGreaterThan(1);
    for (const part of parts) expect(charCount("x", part)).toBeLessThanOrEqual(280);
  });

  it("breaks a word longer than the whole limit by characters", () => {
    const parts = splitThread("x".repeat(600), "bluesky");
    expect(parts.length).toBeGreaterThan(1);
    for (const part of parts) expect(charCount("bluesky", part)).toBeLessThanOrEqual(300);
    expect(parts.join("")).toBe("x".repeat(600));
  });

  it("keeps a paragraph that fits a part whole", () => {
    const parts = splitThread(`${"a".repeat(200)}\n\n${"b".repeat(200)}`, "bluesky");
    expect(parts).toEqual(["a".repeat(200), "b".repeat(200)]);
  });

  it("cuts a Bluesky part that is over the byte cap but inside 300 graphemes", () => {
    // A family emoji is one grapheme and about 25 bytes, so 200 of them are 200 characters and far over 3,000 bytes.
    const family = "👨‍👩‍👧‍👦".repeat(200);
    expect(charCount("bluesky", family)).toBe(200);
    expect(utf8Bytes(family)).toBeGreaterThan(BLUESKY_MAX_BYTES);
    expect(withinLimit("bluesky", family)).toBe(false);

    const parts = splitThread(family, "bluesky");
    expect(parts.length).toBeGreaterThan(1);
    for (const part of parts) {
      expect(charCount("bluesky", part)).toBeLessThanOrEqual(limits.bluesky.chars);
      expect(utf8Bytes(part)).toBeLessThanOrEqual(BLUESKY_MAX_BYTES);
    }
  });

  it("names a part by its place", () => {
    expect(partName(0, 4)).toBe("Part 1 of 4");
    expect(partName(3, 4)).toBe("Part 4 of 4");
  });
});

describe("what the tools call a fit", () => {
  it("matches brain for the two byte caps, not only the character count", () => {
    expect(withinLimit("bluesky", "a".repeat(300))).toBe(true);
    expect(withinLimit("bluesky", "a".repeat(301))).toBe(false);
    // 300 graphemes, 7,500 bytes: over brain's 3,000 byte cap.
    expect(withinLimit("bluesky", "👨‍👩‍👧‍👦".repeat(300))).toBe(false);
    // A YouTube title of 90 characters with a description over 5,000 bytes is refused.
    const video = `${"t".repeat(90)}\n${"d".repeat(5001)}`;
    expect(withinLimit("youtube", video)).toBe(false);
    expect(withinLimit("youtube", `${"t".repeat(90)}\n${"d".repeat(5000)}`)).toBe(true);
  });
});

describe("the character limits table", () => {
  it("lists every network once, with the number brain checks", () => {
    expect(limitRows.map((r) => r.platform).sort()).toEqual((Object.keys(limits) as Platform[]).sort());
    for (const row of limitRows) {
      expect(row.limit.replace(/,/g, ""), row.platform).toContain(String(limits[row.platform].chars));
      expect(row.counts.length, row.platform).toBeGreaterThan(8);
    }
  });

  it("says None for a first comment only where the network takes none", () => {
    for (const row of limitRows) expect(row.comment === "None", row.platform).toBe(limits[row.platform].comment === null);
  });

  it("answers its questions with the same numbers", () => {
    const answers = limitQuestions.map(([, a]) => a).join(" ");
    for (const row of limitRows) expect(answers).toContain(row.limit.split(" ")[0]);
    expect(limitQuestions.length).toBeGreaterThanOrEqual(3);
  });
});

describe("the counters, one per network", () => {
  it("gives every network exactly one page, at its own address", () => {
    expect(networkCounters.map((n) => n.platform).sort()).toEqual((Object.keys(limits) as Platform[]).sort());
    expect(new Set(networkCounters.map((n) => n.slug)).size).toBe(networkCounters.length);
    for (const n of networkCounters) {
      expect(n.slug, n.platform).toBe(`${n.platform}-character-counter`);
      expect(networkCounter(n.slug)?.platform).toBe(n.platform);
      expect(n.rule.replace(/,/g, ""), n.platform).toContain(String(limits[n.platform].chars));
    }
  });

  it("knows no other address", () => {
    expect(networkCounter("facebook")).toBeUndefined();
    expect(networkCounter("signal-character-counter")).toBeUndefined();
  });

  it("says what else the network takes only where it takes something", () => {
    const x = networkCounters.find((n) => n.platform === "x")!;
    expect(x.more).toMatch(/reply chain/);
    const tiktok = networkCounters.find((n) => n.platform === "tiktok")!;
    expect(tiktok.more).toMatch(/video/);
    for (const n of networkCounters) expect(n.more.length, n.platform).toBeGreaterThan(20);
  });
});

describe("the tools table", () => {
  it("gives every tool a page under /tools and its own words", () => {
    expect(tools.map((t) => t.slug)).toEqual(["character-counter", "thread-splitter", "character-limits"]);
    for (const t of tools) {
      expect(t.what.length).toBeGreaterThan(40);
      expect(t.keywords.length).toBeGreaterThanOrEqual(2);
    }
  });

  it("splits only on the networks that take a reply chain", () => {
    expect(threadPlatforms).toEqual(["x", "bluesky", "threads"]);
    for (const platform of threadPlatforms) expect(limits[platform].thread).toBe(true);
  });
});
