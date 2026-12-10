import { describe, expect, it } from "vitest";
import { actOnKey, GO_TO, globalGroups, listGroup, nextRow } from "@/lib/shortcuts";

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

  it("J and K step through rows and / finds the search", () => {
    expect(actOnKey(key("j"), false)).toEqual({ type: "step", by: 1 });
    expect(actOnKey(key("k"), false)).toEqual({ type: "step", by: -1 });
    expect(actOnKey(key("/"), false)).toEqual({ type: "search" });
    expect(actOnKey(key("j"), true)).toBeNull();
    expect(actOnKey(key("j", { ctrlKey: true }), false)).toBeNull();
  });

  it("moves from the row in focus, stopping at the ends, and starts at the first on J and the last on K", () => {
    const r = ["a", "b", "c"];
    expect(nextRow(r, -1, 1)).toBe("a");
    expect(nextRow(r, -1, -1)).toBe("c");
    expect(nextRow(r, 0, 1)).toBe("b");
    expect(nextRow(r, 2, 1)).toBe("c");
    expect(nextRow(r, 0, -1)).toBe("a");
    expect(nextRow([], 0, 1)).toBeUndefined();
  });

  it("lists the search key only where a page has a search box", () => {
    expect(listGroup().rows.map((x) => x.keys)).toEqual(["J or K", "Enter", "/"]);
    expect(listGroup(false).rows.map((x) => x.keys)).toEqual(["J or K", "Enter"]);
  });
});
