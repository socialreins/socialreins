import { describe, expect, it } from "vitest";
import { actOnKey, fieldToBlur, opensHelp, GO_TO, globalGroups, listGroup, nextRow } from "@/lib/shortcuts";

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

  it("C goes to Comments and Calendar has its own letter", () => {
    expect(actOnKey(key("c"), true)).toEqual({ type: "go", href: "/comments" });
    expect(actOnKey(key("d"), true)).toEqual({ type: "go", href: "/calendar" });
  });

  it("Escape in a box lets go of it, but not in a dialog or a menu, nor after the page used the key", () => {
    // closest() answers for the two selectors fieldToBlur asks: the dialog or menu one, and the box one.
    const el = (o: { box?: boolean; dialog?: boolean; editable?: boolean }) => ({ isContentEditable: !!o.editable, closest: (sel: string) => ((sel.startsWith("dialog") ? o.dialog : o.box) ? {} : null) });
    const esc = (target: unknown, more = {}) => ({ key: "Escape", defaultPrevented: false, target: target as EventTarget, ...more });
    const box = el({ box: true });
    expect(fieldToBlur(esc(box))).toBe(box);
    expect(fieldToBlur(esc(box, { key: "a" }))).toBeNull();
    expect(fieldToBlur(esc(box, { defaultPrevented: true }))).toBeNull();
    expect(fieldToBlur(esc(el({ box: true, dialog: true })))).toBeNull();
    const text = el({ editable: true });
    expect(fieldToBlur(esc(text))).toBe(text);
    expect(fieldToBlur(esc(el({})))).toBeNull();
    expect(fieldToBlur(esc(null))).toBeNull();
  });

  it("Ctrl or Cmd with / opens the help, a plain / does not", () => {
    expect(opensHelp(key("/", { ctrlKey: true }))).toBe(true);
    expect(opensHelp(key("/", { metaKey: true }))).toBe(true);
    expect(opensHelp(key("/"))).toBe(false);
    expect(opensHelp(key("/", { ctrlKey: true, altKey: true }))).toBe(false);
    expect(opensHelp(key("k", { ctrlKey: true }))).toBe(false);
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

  it("J and K step through rows; / is the palette's, not a list key", () => {
    expect(actOnKey(key("j"), false)).toEqual({ type: "step", by: 1 });
    expect(actOnKey(key("k"), false)).toEqual({ type: "step", by: -1 });
    expect(actOnKey(key("/"), false)).toBeNull();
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

  it("lists the row keys", () => {
    expect(listGroup().rows.map((x) => x.keys)).toEqual(["J or K", "Enter"]);
  });
});
