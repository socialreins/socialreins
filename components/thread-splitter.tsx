"use client";

import { useState, type FormEvent } from "react";
import { platformName } from "@/components/platform-icons";
import { charCount, limits, type Platform } from "@/lib/counts";
import { partName, splitThread, threadPlatforms } from "@/lib/tools";

// The thread splitter of /tools/thread-splitter. A long text becomes numbered parts for X, Bluesky or Threads, each
// within that network's limit, with the parts left editable nowhere: the person copies what they want. Nothing is
// sent anywhere; lib/tools.ts does the splitting in the browser.

const field = "grid gap-1.5";

export function ThreadSplitter() {
  const [platform, setPlatform] = useState<Platform>("x");
  const [text, setText] = useState("");
  const [parts, setParts] = useState<string[] | null>(null);
  const [copied, setCopied] = useState<number | null>(null);
  const [copyProblem, setCopyProblem] = useState(false);

  const limit = limits[platform].chars;

  function onSplit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setCopied(null);
    setCopyProblem(false);
    setParts(splitThread(text, platform));
  }

  async function copy(part: string, index: number) {
    try {
      await navigator.clipboard.writeText(part);
      setCopied(index);
      setCopyProblem(false);
    } catch {
      // A denied clipboard leaves the text on screen to select by hand.
      setCopyProblem(true);
    }
  }

  return (
    <form onSubmit={onSplit} className="grid gap-5">
      <div className="grid gap-4">
        <div className={`${field} max-w-xs`}>
          <label htmlFor="thread-platform" className="label">
            Network
          </label>
          <select
            id="thread-platform"
            className="field"
            value={platform}
            onChange={(e) => {
              setPlatform(e.target.value as Platform);
              setParts(null);
            }}
          >
            {threadPlatforms.map((p) => (
              <option key={p} value={p}>
                {platformName(p)} ({limits[p].chars} characters)
              </option>
            ))}
          </select>
        </div>
        <div className={field}>
          <label htmlFor="thread-text" className="label">
            Your text
          </label>
          <textarea
            id="thread-text"
            className="field resize-y"
            rows={10}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setParts(null);
            }}
            placeholder="Paste the long post here."
            aria-describedby="thread-hint"
          />
        </div>
      </div>
      <p id="thread-hint" className="hint">
        The text stays in this browser. A part breaks at a paragraph first, then a sentence, then a word. It counts characters the way{" "}
        {platformName(platform)} counts them{platform === "x" ? ", where every link counts as 23" : ""}.
      </p>
      {text.trim() !== "" && (
        <p className="hint tabular-nums">
          {charCount(platform, text).toLocaleString("en-US")} characters on {platformName(platform)}, and the limit is {limit.toLocaleString("en-US")}.
        </p>
      )}
      <button type="submit" className="btn btn-primary justify-self-start" disabled={!text.trim()}>
        Split into parts
      </button>

      {parts !== null && (
        <section aria-labelledby="thread-parts" className="grid gap-3">
          <h2 id="thread-parts" className="font-display text-2xl font-extrabold tracking-tight">
            {parts.length === 0 ? "Nothing to split" : parts.length === 1 ? "This fits in one post" : `${parts.length} parts`}
          </h2>
          {parts.length <= 1 ? (
            <p className="text-ink-soft">
              {parts.length === 0
                ? "Type or paste a post first."
                : `Your text is ${charCount(platform, parts[0])} characters on ${platformName(platform)}, and the limit is ${limit}. There is nothing to split.`}
            </p>
          ) : (
            <ol className="grid gap-3">
              {parts.map((part, i) => (
                <li key={i} className="rounded-lg border border-ink/10 bg-paper p-4">
                  <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="font-display font-extrabold">{partName(i, parts.length)}</h3>
                    <span className="text-sm text-ink-soft tabular-nums">
                      {charCount(platform, part).toLocaleString("en-US")} of {limit.toLocaleString("en-US")}
                    </span>
                  </div>
                  <p className="whitespace-pre-wrap break-words">{part}</p>
                  <button type="button" className="btn btn-secondary mt-3" onClick={() => copy(part, i)}>
                    {copied === i ? "Copied" : "Copy this part"}
                  </button>
                </li>
              ))}
            </ol>
          )}
          <p role="status" aria-live="polite" className="hint">
            {copyProblem ? "The browser would not copy for us. Select the text and copy it yourself." : copied !== null ? `${partName(copied, parts.length)} copied.` : ""}
          </p>
        </section>
      )}
    </form>
  );
}
