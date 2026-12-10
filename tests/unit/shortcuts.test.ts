import { describe, expect, it } from "vitest";
import { actOnKey, GO_TO, globalGroups } from "@/lib/shortcuts";

const key = (k: string, more: Partial<{ metaKey: boolean; ctrlKey: boolean; altKey: boolean }> = {}, target: EventTarget | null = null) => ({ key: k, metaKey: false, ctrlKey: false, altKey: false, target, ...more });

describe("the keys of every page", () => {
  it("G arms, a page letter then goes there, and N and ? act alone", () => {
    expect(actOnKey(key("g"), false)).toEqual({ type: "arm" });
    expect(actOnKey(key("p"), true)).toEqual({ type: "go", href: "/posts" });
    expect(actOnKey(key("P"), true)).toEqual({ type: "go", href: "/posts" });
    expect(actOnKey(key("z"), true)).toBeNull();
    expect(actOnKey(key("p"), false)).toBeNull();
    expect(actOnKey(key("n"), false)).toEqual({ type: "go", href: "/posts/new" });
    expect(actOnKey(key("?"), false)).toEqual({ type: "help" });
  });

  it("leaves Ctrl, Cmd and Alt to the browser and the page", () => {
    for (const more of [{ metaKey: true }, { ctrlKey: true }, { altKey: true }]) {
      expect(actOnKey(key("g", more), false)).toBeNull();
      expect(actOnKey(key("n", more), false)).toBeNull();
    }
  });

  it("gives every page letter once, and the help lists each", () => {
    expect(new Set(GO_TO.map((g) => g.key)).size).toBe(GO_TO.length);
    const rows = globalGroups().flatMap((g) => g.rows.map((r) => r.keys));
    for (const g of GO_TO) expect(rows).toContain(`G then ${g.key.toUpperCase()}`);
    expect(rows).toContain("N");
    expect(rows).toContain("?");
  });
});
