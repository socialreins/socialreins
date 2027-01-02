"use client";

import { useEffect, useRef, useState } from "react";
import { AssistantIcon, assistants } from "@/components/ai-icons";
import { Icon } from "@/components/ui";

// The "Copy page" menu on every docs page: the page as Markdown for people and for AI agents, in one flat list.
//   Copy the page, or open its Markdown.
//   Open the page in ChatGPT, Claude or Gemini (each with its own mark) with a ready sentence in the box (it names the page's
//   Markdown address), or copy that sentence to hand to any other agent.
// The Markdown itself is served at the page's address plus ".md" (modules/docs/markdown.ts), so a bot can read it with no menu.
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

  const item = "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-ink/5 focus-visible:bg-ink/5 max-sm:min-h-11";
  const rule = "my-1 border-t border-ink/10";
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
          <button role="menuitem" type="button" className={item} onClick={copyPage}>
            <Icon name="copy" className="size-4" />
            Copy page as Markdown
          </button>
          <a role="menuitem" href={md} target="_blank" rel="noopener noreferrer" className={item} onClick={() => setOpen(false)}>
            <Icon name="external" className="size-4" />
            View as Markdown
          </a>
          <div role="separator" className={rule} />
          {assistants(prompt).map((a) => (
            <a
              key={a.id}
              role="menuitem"
              href={a.href}
              target="_blank"
              rel="noopener noreferrer"
              className={item}
              onClick={() => {
                setOpen(false);
                if (a.copies) void copy(prompt, `Prompt copied. Paste it into ${a.name}.`);
              }}
            >
              <AssistantIcon name={a.id} />
              Open in {a.name}
            </a>
          ))}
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
            Copy prompt for another agent
          </button>
          <div role="separator" className={rule} />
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
