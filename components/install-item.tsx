"use client";

import { useState, useSyncExternalStore } from "react";
import { installMode, promptInstall, subscribeInstall, type InstallMode } from "@/lib/install";
import { store, useStored } from "@/components/app-shell";
import { Icon } from "@/components/ui";

const hints = {
  ios: "Tap the Share button, then Add to Home Screen.",
  safari: "In the menu bar choose File, then Add to Dock.",
};

// The install offer, shown only where the browser can install the app and it is not installed yet: Chrome and Edge
// run the browser's own prompt, Safari shows a short hint. `dismissible` is the small card above the account in the
// sidebar, which "Not now" hides for good on this device; the Profile page keeps the offer without it.
export function InstallApp({ dismissible = false }: { dismissible?: boolean }) {
  const mode = useSyncExternalStore<InstallMode>(subscribeInstall, installMode, () => "none");
  const dismissed = useStored("install-dismissed") === "1";
  const [hint, setHint] = useState(false);
  if (mode === "none" || (dismissible && dismissed)) return null;
  return (
    <section aria-label="Install app" className={dismissible ? "grid gap-1.5 rounded-lg border border-[var(--line)] p-2 text-sm" : "card grid gap-2 p-4"}>
      <p className="flex items-start gap-2">
        <Icon name="download" className="mt-0.5 size-4 shrink-0 text-signal-deep" />
        <span className="min-w-0 flex-1">Install SocialReins as an app, with its own window and icon.</span>
        {dismissible && (
          <button type="button" aria-label="Not now" title="Not now" className="grid size-5 shrink-0 place-items-center rounded text-[var(--faint)] hover:bg-ink/10 hover:text-ink" onClick={() => store("install-dismissed", "1")}>
            <Icon name="close" className="size-3" />
          </button>
        )}
      </p>
      <button type="button" className="btn btn-secondary btn-sm justify-self-start" aria-expanded={mode === "prompt" ? undefined : hint} onClick={() => (mode === "prompt" ? promptInstall() : setHint(!hint))}>
        Install app
      </button>
      {hint && mode !== "prompt" && <p className="text-xs text-ink-soft">{hints[mode]}</p>}
    </section>
  );
}
