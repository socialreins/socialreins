import { describe, expect, it } from "vitest";
import { reviewSummary, reviewUrl, tokenShape } from "@/lib/review";

describe("client review links", () => {
  it("only asks brain about a token of the shape brain makes", () => {
    expect(tokenShape.test("a1".repeat(32))).toBe(true);
    expect(tokenShape.test("A1".repeat(32))).toBe(false);
    expect(tokenShape.test("a1".repeat(31))).toBe(false);
    expect(tokenShape.test("../".repeat(22))).toBe(false);
    expect(tokenShape.test("")).toBe(false);
  });
  it("words the counts of a link", () => {
    expect(reviewSummary({ posts: 4, approved: 2, changes: 1 })).toBe("2 approved, 1 asked for changes, 1 waiting");
    expect(reviewSummary({ posts: 2, approved: 0, changes: 0 })).toBe("2 waiting");
    expect(reviewSummary({ posts: 0, approved: 0, changes: 0 })).toBe("No posts");
  });
  it("builds the address from the site's own origin", () => {
    expect(reviewUrl("https://socialreins.com", "ab")).toBe("https://socialreins.com/r/ab");
  });
});
