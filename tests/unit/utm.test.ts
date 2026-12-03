import { describe, expect, it } from "vitest";
import { linksOf, utmOut, utmSlug, utmValueOk } from "@/lib/utm";

describe("utmSlug, as brain keeps a tag value", () => {
  it("lower-cases and dashes", () => {
    expect(utmSlug("  Spring Launch 2027! ")).toBe("spring-launch-2027");
    expect(utmSlug("a--b")).toBe("a-b");
    expect(utmSlug("বাংলা")).toBe("বাংলা");
  });
  it("is empty when nothing is left, and cut at 100", () => {
    expect(utmSlug("___")).toBe("");
    expect(utmSlug("a".repeat(300))).toHaveLength(100);
  });
  it("accepts blank, refuses what no tag can carry", () => {
    expect(utmValueOk("")).toBe(true);
    expect(utmValueOk("  ")).toBe(true);
    expect(utmValueOk("Summer Sale")).toBe(true);
    expect(utmValueOk("!!!")).toBe(false);
  });
});

describe("utmOut for a post that already has a template", () => {
  it("sends it whole, so the API's source and medium survive an edit", () => {
    const kept = { on: true, source: "newsletter", medium: "email", campaign: "old" };
    expect(utmOut(true, "old", { on: true }, kept)).toEqual({ on: true, campaign: "old", source: "newsletter", medium: "email" });
  });
  it("keeps a switch that matches the team's today as the post's own", () => {
    expect(utmOut(true, "", { on: true }, { on: false })).toEqual({ on: true, campaign: undefined });
  });
});

describe("utmOut", () => {
  it("sends nothing while the post matches the team's setting", () => {
    expect(utmOut(false, "", {})).toBeUndefined();
    expect(utmOut(true, "  ", { on: true })).toBeUndefined();
  });
  it("sends the post's own choice when it differs or names a campaign", () => {
    expect(utmOut(true, "", {})).toEqual({ on: true, campaign: undefined });
    expect(utmOut(false, "", { on: true })).toEqual({ on: false, campaign: undefined });
    expect(utmOut(true, " Summer ", { on: true })).toEqual({ on: true, campaign: "Summer" });
  });
});

describe("linksOf", () => {
  it("lists http and https links without their trailing punctuation", () => {
    expect(linksOf("Read https://a.com/x?y=1#f, then (http://b.com/z). Not mailto:a@b.c or a.com.")).toEqual(["https://a.com/x?y=1#f", "http://b.com/z"]);
    expect(linksOf("none here")).toEqual([]);
    expect(linksOf("https://")).toEqual([]);
  });
});
