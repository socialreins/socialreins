"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { browserOf, installMode, promptInstall, subscribeInstall, type Browser, type InstallMode } from "@/lib/install";
import { store, useStored } from "@/components/app-shell";
import { Icon } from "@/components/ui";

// How each browser installs the app, in its own words. Firefox cannot, and says so.
const guides: { browser: Browser; name: string; steps: string[] }[] = [
  { browser: "safari", name: "Safari on a Mac", steps: ["In the menu bar, choose File, then Add to Dock. Or click the Share button in the toolbar and choose Add to Dock.", "Click Add."] },
  { browser: "ios", name: "iPhone and iPad", steps: ["Tap the Share button (the square with an arrow).", "Scroll down and tap Add to Home Screen.", "Tap Add."] },
  { browser: "chrome", name: "Chrome", steps: ["Click the install icon at the right end of the address bar. Or open the menu (three dots) and choose Install SocialReins, under Cast, save and share.", "Click Install."] },
  { browser: "edge", name: "Edge", steps: ["Click the App available icon in the address bar. Or open the menu (three dots), then Apps, then Install SocialReins.", "Click Install."] },
  { browser: "android-chrome", name: "Chrome on Android", steps: ["Open the menu (three dots).", "Tap Install app, or Add to Home screen.", "Tap Install."] },
  { browser: "samsung", name: "Samsung Internet", steps: ["Tap the install icon in the address bar, or open the menu (three lines) and tap Add page to, then Home screen.", "Tap Add."] },
  { browser: "firefox", name: "Firefox", steps: ["Firefox cannot install web apps. Open SocialReins in Chrome, Edge or Safari and install it there."] },
];

// The install offer, never shown inside the installed app (lib/install.ts says when it is). The button always opens the
// steps in a dialog; when Chrome or Edge offer their own prompt, the dialog runs it with Install now. `dismissible` is
// the small card above the account in the sidebar, which "Not now" hides for good on this device; the Profile page
// keeps the offer without it.
export function InstallApp({ dismissible = false }: { dismissible?: boolean }) {
  const mode = useSyncExternalStore<InstallMode>(subscribeInstall, installMode, () => "none");
  const dismissed = useStored("install-dismissed") === "1";
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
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
      <button ref={button} type="button" className="btn btn-secondary btn-sm justify-self-start" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        Install app
      </button>
      {open && (
        <InstallSteps
          canPrompt={mode === "prompt"}
          onClose={() => {
            setOpen(false);
            // Safari does not focus a button on click, so the focus goes back by hand.
            button.current?.focus();
          }}
        />
      )}
    </section>
  );
}

// A native modal dialog: it stays until Escape, Close or Done.
function InstallSteps({ canPrompt, onClose }: { canPrompt: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [current] = useState(() => browserOf(navigator.userAgent, navigator.maxTouchPoints));
  useEffect(() => ref.current?.showModal?.(), []);
  const mine = guides.find((g) => g.browser === current);
  const others = guides.filter((g) => g !== mine);
  const close = () => ref.current?.close();
  return (
    <dialog
      ref={ref}
      aria-labelledby="install-title"
      onClose={onClose}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(28rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl bg-paper p-0 text-ink shadow-2xl backdrop:bg-ink/40"
    >
      <div className="grid gap-4 p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <h2 id="install-title" className="font-display text-xl font-extrabold tracking-tight">
            Install SocialReins
          </h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={close}>
            <Icon name="close" />
          </button>
        </div>
        {canPrompt && (
          <button type="button" className="btn btn-primary btn-sm justify-self-start" onClick={() => promptInstall().then(close)}>
            Install now
          </button>
        )}
        {mine && <Guide guide={mine} heading={canPrompt ? `Or by hand in ${mine.name}` : `In ${mine.name}`} />}
        <details className="grid gap-3" open={!mine}>
          <summary className="cursor-pointer text-sm font-bold">Other browsers</summary>
          <div className="mt-3 grid gap-4">
            {others.map((g) => (
              <Guide key={g.browser} guide={g} heading={g.name} />
            ))}
          </div>
        </details>
        <p className="text-sm text-ink-soft">SocialReins then opens in its own window, like any other app.</p>
        <button type="button" className="btn btn-secondary btn-sm justify-self-start" onClick={close}>
          Done
        </button>
      </div>
    </dialog>
  );
}

function Guide({ guide, heading }: { guide: (typeof guides)[number]; heading: string }) {
  return (
    <section aria-label={heading} className="grid gap-1.5">
      <h3 className="text-sm font-bold">{heading}</h3>
      {guide.steps.length === 1 ? (
        <p className="text-sm">{guide.steps[0]}</p>
      ) : (
        <ol className="grid list-decimal gap-1 pl-5 text-sm">
          {guide.steps.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
      )}
    </section>
  );
}
