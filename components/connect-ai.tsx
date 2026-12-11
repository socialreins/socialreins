"use client";

import { useState, type FormEvent } from "react";
import { createToken, type ApiToken } from "@/lib/api-tokens";
import { claudeCodeCommand, connectPrompt, jsonConfig, mcpUrl, signInPrompt } from "@/lib/mcp-connect";
import type { SocialSet } from "@/lib/sets";
import { apiUrl } from "@/lib/waitlist";
import { closeDialog, Dialog } from "@/components/dialog";
import { Status, useAction } from "@/components/team-ui";

const overrides = {
  invalid_set: "That set no longer exists. Reload the page and pick another.",
  too_many_tokens: "This team already has 20 tokens, the most allowed. Revoke one first.",
};

// A block of text with its own Copy button.
function CopyBlock({ id, label, text, hint }: { id: string; label: string; text: string; hint?: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      document.getElementById(id)?.focus();
    }
  }
  return (
    <div className="grid gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="label">
          {label}
        </label>
        <button type="button" className="btn btn-secondary btn-sm" onClick={copy}>
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <textarea id={id} readOnly rows={Math.min(7, text.split("\n").length + 1)} value={text} className="field min-w-0 font-mono text-xs" onFocus={(e) => e.target.select()} />
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
}

// Connect an AI assistant: one click makes a token and shows it as an address (`/mcp/<token>`), with the lines to paste into
// Claude Code, Cursor and the like, and a prompt an AI agent can follow by itself. Claude and ChatGPT need no key: they sign in.
export function ConnectAiDialog({ sets, onCreated, onClose }: { sets: SocialSet[]; onCreated: (t: ApiToken) => void; onClose: () => void }) {
  const [name, setName] = useState("AI assistant");
  const [setId, setSetId] = useState("");
  const [readOnly, setReadOnly] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const { busy, problem, run } = useAction();

  function onCreate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const body = { name: name.trim(), ...(setId && { social_set_id: setId }), ...(readOnly && { read_only: true }) };
    run("create", () => createToken(body), (r) => {
      onCreated(r.token);
      setUrl(mcpUrl(apiUrl, r.secret));
    });
  }

  if (url)
    return (
      <Dialog title="Your assistant is ready to connect" onClose={onClose} sticky wide>
        <div className="grid gap-4">
          <CopyBlock id="connect-prompt" label="Prompt for your AI agent" text={connectPrompt(url)} hint="Paste this into Claude Code, Cursor, Codex or any agent. It connects itself and checks that it works." />
          <CopyBlock id="connect-address" label="Connection address" text={url} />
          <CopyBlock id="connect-claude-code" label="Claude Code" text={claudeCodeCommand(url)} />
          <CopyBlock id="connect-json" label="Cursor, VS Code, Windsurf and others (settings file)" text={jsonConfig(url)} />
          <p className="font-bold">Copy it now. The address holds a secret key and won&apos;t be shown again.</p>
          <p className="hint">
            Treat it like a password: anyone with it can use SocialReins as this token ({readOnly ? "read only" : "full access"}). Revoke it from the token list at any time.
          </p>
          <details>
            <summary className="cursor-pointer font-medium">Claude or ChatGPT? You need no key</summary>
            <div className="mt-2 grid gap-3">
              <p className="hint">They sign in through your browser instead. Add a custom connector with this address, then pick the team and allow it.</p>
              <CopyBlock id="connect-signin" label="Connector address" text={`${apiUrl.replace(/\/$/, "")}/mcp`} />
              <CopyBlock id="connect-signin-prompt" label="Or give this to your assistant" text={signInPrompt(apiUrl)} />
            </div>
          </details>
          <button type="button" className="btn btn-primary btn-sm justify-self-start" onClick={closeDialog}>
            Done
          </button>
        </div>
      </Dialog>
    );
  return (
    <Dialog title="Connect an AI assistant" onClose={onClose}>
      <form onSubmit={onCreate} className="grid grid-cols-1 gap-4">
        <p className="hint">One click makes a connection address with the key inside it, for assistants that are given an address (Claude Code, Cursor, VS Code, Windsurf).</p>
        <div className="grid gap-1.5">
          <label htmlFor="connect-name" className="label">
            Name
          </label>
          <input id="connect-name" className="field" required autoFocus maxLength={60} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="grid gap-1.5">
          <label htmlFor="connect-scope" className="label">
            What it can see
          </label>
          <select id="connect-scope" className="field" value={setId} onChange={(e) => setSetId(e.target.value)}>
            <option value="">Whole team</option>
            {sets.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1">
          <label className="flex cursor-pointer items-center gap-2 font-medium">
            <input type="checkbox" checked={readOnly} onChange={(e) => setReadOnly(e.target.checked)} />
            Read only
          </label>
          <p className="hint pl-6">It can look at posts and accounts, but not create, change or delete anything. Leave it off to let the assistant schedule posts.</p>
        </div>
        <p className="hint">Needs a sign-in from the last 10 minutes.</p>
        <Status problem={problem} done={null} overrides={overrides} />
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy !== null}>
            {busy ? "Creating..." : "Create connection"}
          </button>
          <button type="button" className="btn btn-quiet btn-sm" onClick={closeDialog}>
            Cancel
          </button>
        </div>
      </form>
    </Dialog>
  );
}
