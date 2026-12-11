"use client";

import { useState } from "react";

// A prompt to copy and hand to an AI agent, with a Copy button: the quickest way to let an agent do the install or the connection.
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
        <button type="button" className="btn btn-secondary btn-sm max-sm:min-h-11" onClick={copy}>
          {copied ? "Copied" : "Copy prompt"}
        </button>
      </div>
      <p className="select-all rounded-md bg-paper p-3 font-mono text-xs leading-relaxed [overflow-wrap:anywhere]">{prompt}</p>
      {hint && <p className="hint">{hint}</p>}
      <span role="status" className="sr-only">
        {copied ? "Prompt copied" : ""}
      </span>
    </aside>
  );
}
