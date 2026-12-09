// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanSource, rememberSource, signupSource } from "@/lib/signup-source";

beforeEach(() => sessionStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("cleanSource", () => {
  it.each([
    ["bluesky", "bluesky"],
    ["  HN ", "hn"],
    ["show-hn_2026", "show-hn_2026"],
  ])("keeps the plain label %j as %j", (raw, label) => expect(cleanSource(raw)).toBe(label));

  it.each([null, undefined, "", " ", "-x", "a b", "a/b", "<script>", "é", "a".repeat(31), "https://x.com"])(
    "drops %j",
    (raw) => expect(cleanSource(raw)).toBeNull(),
  );
});

describe("rememberSource and signupSource", () => {
  it("sends the plain source when no tagged link was seen", () => {
    expect(signupSource()).toBe("landing");
  });

  it("sends landing:<label> after a tagged link", () => {
    rememberSource("?utm_source=Bluesky&utm_medium=social");
    expect(signupSource()).toBe("landing:bluesky");
  });

  it("keeps the first label of a visit", () => {
    rememberSource("?utm_source=hn");
    rememberSource("?utm_source=reddit");
    expect(signupSource()).toBe("landing:hn");
  });

  it("ignores a missing or unusable label", () => {
    rememberSource("");
    rememberSource("?utm_source=a%20b%3Cscript%3E");
    expect(signupSource()).toBe("landing");
  });

  it("falls back to the plain source when the browser blocks storage", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(() => rememberSource("?utm_source=hn")).not.toThrow();
    expect(signupSource()).toBe("landing");
  });
});
