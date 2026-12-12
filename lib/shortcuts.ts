// The keys that work on every page of the app, and what the help dialog lists for them. A page adds its own groups
// (components/shortcuts.tsx, useShortcutGroups); the Inbox and Comments keys are in lib/inbox.ts.
export type ShortcutRow = { keys: string; what: string };
export type ShortcutGroup = { title: string; rows: ShortcutRow[] };

// G, then a letter, goes to a page. The letters follow the page names where they can.
export const GO_TO: { key: string; href: string; what: string }[] = [
  { key: "h", href: "/home", what: "Home" },
  { key: "p", href: "/posts", what: "Posts" },
  { key: "d", href: "/calendar", what: "Calendar" },
  { key: "l", href: "/lists", what: "Lists" },
  { key: "b", href: "/library", what: "Library" },
  { key: "y", href: "/analytics", what: "Analytics" },
  { key: "i", href: "/inbox", what: "Inbox" },
  { key: "c", href: "/comments", what: "Comments" },
  { key: "u", href: "/automations", what: "Automations" },
  { key: "a", href: "/connections", what: "Accounts" },
  { key: "s", href: "/sets", what: "Sets" },
  { key: "t", href: "/team", what: "Team" },
];

export const globalGroups = (): ShortcutGroup[] => [
  {
    title: "Go to",
    rows: GO_TO.map((g) => ({ keys: `G then ${g.key.toUpperCase()}`, what: g.what })),
  },
  {
    title: "Everywhere",
    rows: [
      { keys: "N", what: "Write a new post" },
      { keys: "Ctrl or Cmd + K", what: "Search pages and actions" },
      { keys: "?", what: "Show these shortcuts" },
      { keys: "Ctrl or Cmd + /", what: "Show these shortcuts, also while typing" },
    ],
  },
];

// A key press that is for a box, a menu or a dialog is never a shortcut.
export function typing(target: EventTarget | null): boolean {
  const el = target as (Partial<HTMLElement> & { closest?: (s: string) => unknown }) | null;
  return Boolean(el?.isContentEditable || el?.closest?.("input:not([type=checkbox]):not([type=radio]), textarea, select, [contenteditable], dialog, [role=menu]"));
}

// Ctrl or Cmd with / opens the help from anywhere, a box included: the plain ? is a letter there.
export const opensHelp = (e: { key: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean }) => e.key === "/" && (e.metaKey || e.ctrlKey) && !e.altKey;

// Escape in a box hands the keyboard back: the box loses focus, so G, N and ? are shortcuts again. Not in a dialog or a menu, where
// Escape closes that, and not when the page already used the key (it closed a popover, say): the next Escape then leaves the box.
export function fieldToBlur(e: { key: string; defaultPrevented: boolean; target: EventTarget | null }): HTMLElement | null {
  if (e.key !== "Escape" || e.defaultPrevented) return null;
  const el = e.target as (HTMLElement & { closest?: (s: string) => unknown }) | null;
  if (!el?.closest || el.closest("dialog, [role=menu]")) return null;
  return el.isContentEditable || el.closest("input:not([type=checkbox]):not([type=radio]), textarea, select") ? el : null;
}

type KeyLike = { key: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean; target: EventTarget | null };
// What a key means given whether G was pressed just before: "g" arms the next key, a letter after it picks a page,
// "n" and "?" act alone. Anything with Ctrl, Cmd or Alt is left to the browser and the page.
export type KeyAct = { type: "arm" } | { type: "go"; href: string } | { type: "help" } | { type: "step"; by: 1 | -1 } | null;
export function actOnKey(e: KeyLike, armed: boolean): KeyAct {
  if (e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return null;
  if (armed) {
    const to = GO_TO.find((g) => g.key === e.key.toLowerCase());
    return to ? { type: "go", href: to.href } : null;
  }
  if (e.key === "g") return { type: "arm" };
  if (e.key === "n") return { type: "go", href: "/posts/new" };
  if (e.key === "?") return { type: "help" };
  if (e.key === "j" || e.key === "k") return { type: "step", by: e.key === "j" ? 1 : -1 };
  return null;
}

// What a page with a list of rows adds to the help: J and K walk the rows marked data-nav, Enter opens the one in focus. ("/" is the palette's.)
export const listGroup = (): ShortcutGroup => ({
  title: "In the list",
  rows: [
    { keys: "J or K", what: "Next or previous row" },
    { keys: "Enter", what: "Open the row" },
  ],
});

// The row to move to from the one in focus: the next or previous of `rows`, the first on J and the last on K when none is.
export function nextRow<T>(rows: T[], from: number, by: 1 | -1): T | undefined {
  if (!rows.length) return undefined;
  if (from < 0) return by === 1 ? rows[0] : rows[rows.length - 1];
  return rows[Math.min(rows.length - 1, Math.max(0, from + by))];
}
