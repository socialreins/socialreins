import { describe, expect, it } from "vitest";
import { changes, lastChange } from "@/lib/changelog";

describe("the changelog", () => {
  it("lists entries newest first, each with a real date", () => {
    expect(changes.length).toBeGreaterThan(5);
    for (const c of changes) {
      expect(c.date, c.title).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(Number.isNaN(Date.parse(c.date)), c.title).toBe(false);
    }
    const dates = changes.map((c) => c.date);
    expect(dates).toEqual([...dates].sort().reverse());
    expect(lastChange).toBe(dates[0]);
  });

  it("has unique titles, plain text and internal links only", () => {
    expect(new Set(changes.map((c) => c.date + c.title)).size).toBe(changes.length);
    for (const c of changes) {
      expect(c.title.trim().length, c.title).toBeGreaterThan(0);
      expect(c.body.length, c.title).toBeGreaterThan(40);
      expect(c.title + c.body, c.title).not.toMatch(/—|–/);
      if (c.link) expect(c.link.href, c.title).toMatch(/^\/[a-z]/);
    }
  });
});
