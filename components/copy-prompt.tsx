"use client";

import { useState } from "react";
import { AssistantIcon, assistants } from "@/components/ai-icons";
import { Icon } from "@/components/ui";

// A prompt to copy and hand to an AI agent: a copy button (the icon alone, named for a screen reader) and a mark for each assistant it
// opens in. The quickest way to let an agent do the install or the connection.
// Left out of a page's Markdown twin (data-no-md): an agent reading that page does not need to be told to copy a prompt.
export function CopyPrompt({ title, prompt, hint }: { title: string; prompt: string; hint?: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard refused: the text stays selectable on the page.
    }
  }
  return (
    <aside data-no-md aria-label={title} className="not-prose grid min-w-0 gap-2 rounded-xl border border-ink/15 bg-ink/[0.03] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-bold">{title}</p>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            title={copied ? "Copied" : "Copy"}
            aria-label={copied ? "Copied" : "Copy prompt"}
            className="inline-grid size-9 place-items-center rounded-full border-2 border-ink hover:bg-ink hover:text-paper max-sm:size-11"
            onClick={copy}
          >
            <Icon name={copied ? "check" : "copy"} className="size-4" />
          </button>
          {assistants(prompt).map((a) => (
            <a
              key={a.id}
              href={a.href}
              target="_blank"
              rel="noopener noreferrer"
              title={`Open in ${a.name}`}
              aria-label={`Open in ${a.name}`}
              className="inline-grid size-9 place-items-center rounded-full border-2 border-ink/15 hover:border-ink max-sm:size-11"
              onClick={() => a.copies && void copy()}
            >
              <AssistantIcon name={a.id} className="size-[1.15rem]" />
            </a>
          ))}
        </div>
      </div>
      <p className="select-all rounded-md bg-paper p-3 font-mono text-xs leading-relaxed [overflow-wrap:anywhere]">{prompt}</p>
      {hint && <p className="hint">{hint}</p>}
      <span role="status" className="sr-only">
        {copied ? "Prompt copied" : ""}
      </span>
    </aside>
  );
}
