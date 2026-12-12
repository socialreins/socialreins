import { describe, expect, it } from "vitest";
import { entityCommands, matchCommands, opensPalette, searchRows, type Command } from "@/lib/palette";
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

describe("what the team has, and the searches", () => {
  const things = entityCommands({
    accounts: [
      { id: "a1", provider: "bluesky", handle: "alice.bsky.social", display_name: "Alice" },
      { id: "a2", provider: "youtube", handle: null, display_name: "Docs channel" },
    ],
    sets: [
      { id: "d", name: "All sets", is_default: true },
      { id: "s1", name: "Bangla", is_default: false },
    ],
    lists: [{ id: "l1", number: 4, name: "Security series" }],
    automations: [{ id: "x1", name: "Price to DM" }],
  });
  it("names an account by its network and handle, or its name when it has no handle", () => {
    expect(things.find((c) => c.id === "acc-a1")?.label).toBe("Bluesky @alice.bsky.social");
    expect(things.find((c) => c.id === "acc-a2")?.label).toBe("YouTube Docs channel");
    expect(matchCommands(things, "alice")[0]?.id).toBe("acc-a1");
    expect(matchCommands(things, "youtube docs")[0]?.id).toBe("acc-a2");
  });
  it("picks a set by value (the default set clears the pick) and opens lists and automations by number, else by id", () => {
    expect(things.find((c) => c.id === "set-s1")).toMatchObject({ run: "pickset", value: "s1", label: "Switch to set Bangla" });
    expect(things.find((c) => c.id === "set-d")).toMatchObject({ run: "pickset", value: "" });
    expect(things.find((c) => c.id === "list-l1")?.href).toBe("/lists/4");
    expect(things.find((c) => c.id === "auto-x1")?.href).toBe("/automations/x1");
  });
  it("adds a search of posts, comments, the inbox and contacts, the words encoded", () => {
    expect(searchRows("a & b").map((c) => c.href)).toEqual(["/posts?q=a%20%26%20b", "/comments?q=a%20%26%20b", "/inbox?q=a%20%26%20b", "/contacts?q=a%20%26%20b"]);
  });
});
