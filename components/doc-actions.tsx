"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui";

// The "Copy page" menu on every docs page: the page as Markdown for people and for AI agents, in one place.
//   For people: copy the page, or open its Markdown.
//   For AI agents: copy a ready sentence to hand to an agent (it names the page's Markdown address), or open the page in
//   ChatGPT or Claude with that sentence already in the box.
// The Markdown itself is served at the page's address plus ".md" (lib/doc-markdown.ts), so a bot can read it with no menu.
export function DocActions({ path, prompt }: { path: string; prompt: string }) {
  const [open, setOpen] = useState(false);
  const [said, setSaid] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const md = path === "/docs" ? "/docs.md" : `${path}.md`;

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        root.current?.querySelector<HTMLButtonElement>("[data-menu-button]")?.focus();
      }
    };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  useEffect(() => {
    if (!said) return;
    const t = setTimeout(() => setSaid(""), 2500);
    return () => clearTimeout(t);
  }, [said]);

  async function copy(text: string, done: string) {
    try {
      await navigator.clipboard.writeText(text);
      setSaid(done);
    } catch {
      setSaid("Could not copy. Open the Markdown instead.");
    }
  }
  async function copyPage() {
    setOpen(false);
    try {
      const res = await fetch(md);
      if (!res.ok) throw new Error(String(res.status));
      await copy(await res.text(), "Page copied as Markdown.");
    } catch {
      setSaid("Could not read the page. Open the Markdown instead.");
    }
  }

  const q = encodeURIComponent(prompt);
  const item = "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-ink/5 focus-visible:bg-ink/5 max-sm:min-h-11";
  const heading = "px-3 pt-2 pb-1 text-xs font-bold tracking-wide text-ink-soft uppercase";
  return (
    <div ref={root} data-no-md className="relative shrink-0">
      <div className="inline-flex overflow-hidden rounded-full border-2 border-ink text-sm font-bold">
        <button type="button" onClick={copyPage} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 hover:bg-ink hover:text-paper max-sm:min-h-11">
          <Icon name="copy" className="size-4" />
          Copy page
        </button>
        <button
          type="button"
          data-menu-button
          aria-label="More ways to share this page"
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          className="inline-flex items-center justify-center border-l-2 border-ink px-2 hover:bg-ink hover:text-paper max-sm:min-h-11 max-sm:min-w-11"
        >
          <Icon name="down" className="size-4" />
        </button>
      </div>
      {open && (
        <div role="menu" aria-label="Share this page" className="absolute right-0 z-20 mt-2 w-72 rounded-2xl border-2 border-ink bg-paper p-1.5 shadow-[4px_4px_0_var(--color-signal)]">
          <p className={heading}>For people</p>
          <button role="menuitem" type="button" className={item} onClick={copyPage}>
            <Icon name="copy" className="size-4" />
            Copy page as Markdown
          </button>
          <a role="menuitem" href={md} target="_blank" rel="noopener noreferrer" className={item} onClick={() => setOpen(false)}>
            <Icon name="external" className="size-4" />
            View as Markdown
          </a>
          <p className={heading}>For AI agents</p>
          <button
            role="menuitem"
            type="button"
            className={item}
            onClick={() => {
              setOpen(false);
              void copy(prompt, "Prompt copied. Paste it into your agent.");
            }}
          >
            <Icon name="sparkle" className="size-4" />
            Copy prompt for your agent
          </button>
          <a role="menuitem" href={`https://chatgpt.com/?q=${q}`} target="_blank" rel="noopener noreferrer" className={item} onClick={() => setOpen(false)}>
            <Icon name="external" className="size-4" />
            Open in ChatGPT
          </a>
          <a role="menuitem" href={`https://claude.ai/new?q=${q}`} target="_blank" rel="noopener noreferrer" className={item} onClick={() => setOpen(false)}>
            <Icon name="external" className="size-4" />
            Open in Claude
          </a>
          <p className={heading}>For everyone</p>
          <a role="menuitem" href="/llms.txt" target="_blank" rel="noopener noreferrer" className={item} onClick={() => setOpen(false)}>
            <Icon name="book" className="size-4" />
            All pages for bots (llms.txt)
          </a>
        </div>
      )}
      <p role="status" aria-live="polite" className={said ? "absolute right-0 z-20 mt-2 w-max max-w-64 rounded-xl border-2 border-ink bg-paper px-3 py-1.5 text-sm" : "sr-only"}>
        {said}
      </p>
    </div>
  );
}
