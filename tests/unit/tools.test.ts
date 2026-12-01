import { describe, expect, it } from "vitest";
import { charCount, limits } from "@/lib/counts";
import { partName, splitThread, threadPlatforms, tools } from "@/lib/tools";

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

  it("names a part by its place", () => {
    expect(partName(0, 4)).toBe("Part 1 of 4");
    expect(partName(3, 4)).toBe("Part 4 of 4");
  });
});

describe("the tools table", () => {
  it("gives every tool a page under /tools and its own words", () => {
    expect(tools.map((t) => t.slug)).toEqual(["character-counter", "thread-splitter"]);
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
