// The command palette of the app's top bar (components/command-palette.tsx): what it lists and which keys open it.
export type Command = { id: string; group: "Pages" | "Actions" | "Posts"; label: string; href?: string; run?: "team" | "set" | "theme"; keywords?: string; manage?: true };

// Every word typed must be in the label or the keywords, in any order and any case. Nothing typed lists everything.
export function matchCommands(all: Command[], query: string): Command[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return all.filter((c) => {
    const text = `${c.label} ${c.keywords ?? ""}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

type KeyLike = { key: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean; target: EventTarget | null };
// Cmd+K on a Mac and Ctrl+K elsewhere, anywhere. "/" too, but never while typing or inside a dialog or menu,
// and not on the Inbox or the Comments page, where "/" already searches the list (lib/inbox.ts).
export function opensPalette(e: KeyLike, mac: boolean, page: string): boolean {
  if (e.altKey || e.shiftKey) return false;
  if (e.key.toLowerCase() === "k") return mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
  if (e.key !== "/" || e.metaKey || e.ctrlKey) return false;
  if (/^\/(inbox|comments)(\/|$)/.test(page)) return false;
  const el = e.target as (Partial<HTMLElement> & { closest?: (s: string) => unknown }) | null;
  return !(el?.isContentEditable || el?.closest?.("input:not([type=checkbox]):not([type=radio]), textarea, select, [contenteditable], dialog, [role=menu]"));
}
