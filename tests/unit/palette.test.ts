import { describe, expect, it } from "vitest";
import { matchCommands, opensPalette, type Command } from "@/lib/palette";
import { statusUrl } from "@/lib/status";

const all: Command[] = [
  { id: "1", group: "Pages", label: "Posts", href: "/posts" },
  { id: "2", group: "Pages", label: "Calendar", href: "/calendar" },
  { id: "3", group: "Actions", label: "New post", href: "/posts/new", keywords: "write compose" },
  { id: "4", group: "Actions", label: "Toggle theme", run: "theme", keywords: "dark light" },
];
const key = (k: Partial<Parameters<typeof opensPalette>[0]>) => ({ key: "k", metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, target: null, ...k });

describe("matchCommands", () => {
  it("lists everything until something is typed", () => expect(matchCommands(all, "  ")).toEqual(all));
  it("matches every word, in the label or the keywords, in any case", () => {
    expect(matchCommands(all, "POST").map((c) => c.label)).toEqual(["Posts", "New post"]);
    expect(matchCommands(all, "post new").map((c) => c.label)).toEqual(["New post"]);
    expect(matchCommands(all, "dark").map((c) => c.label)).toEqual(["Toggle theme"]);
    expect(matchCommands(all, "zebra")).toEqual([]);
  });
});

describe("opensPalette", () => {
  it("takes Cmd+K on a Mac and Ctrl+K elsewhere, never the other one", () => {
    expect(opensPalette(key({ metaKey: true }), true, "/posts")).toBe(true);
    expect(opensPalette(key({ ctrlKey: true }), true, "/posts")).toBe(false);
    expect(opensPalette(key({ ctrlKey: true }), false, "/posts")).toBe(true);
    expect(opensPalette(key({ metaKey: true }), false, "/posts")).toBe(false);
    expect(opensPalette(key({}), false, "/posts")).toBe(false);
    expect(opensPalette(key({ ctrlKey: true, shiftKey: true }), false, "/posts")).toBe(false);
  });
  it("takes / only away from a text box, and leaves it to the Inbox and Comments pages", () => {
    const typing = { closest: (s: string) => (s.includes("input") ? {} : null) } as unknown as EventTarget;
    expect(opensPalette(key({ key: "/" }), false, "/posts")).toBe(true);
    expect(opensPalette(key({ key: "/", target: typing }), false, "/posts")).toBe(false);
    expect(opensPalette(key({ key: "/" }), false, "/inbox/all")).toBe(false);
    expect(opensPalette(key({ key: "/" }), false, "/comments")).toBe(false);
    expect(opensPalette(key({ key: "k", ctrlKey: true, target: typing }), false, "/inbox")).toBe(true);
  });
});

describe("statusUrl", () => {
  it("is an https address or nothing", () => {
    expect(statusUrl("https://status.example.com")).toBe("https://status.example.com/");
    for (const bad of [undefined, "", "status.example.com", "http://status.example.com", "javascript:alert(1)"]) expect(statusUrl(bad)).toBeNull();
  });
});
