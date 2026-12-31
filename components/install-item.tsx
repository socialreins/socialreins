"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { InstallSteps as Steps } from "@/components/install-steps";
import { installMode, subscribeInstall, type InstallMode } from "@/lib/install";
import { Icon } from "@/components/ui";

// The steps for every system and browser load when somebody asks for them: the button is on every page, and few press it.
const InstallSteps = dynamic(() => import("@/components/install-steps").then((m) => m.InstallSteps, () => StepsLost), {
  ssr: false,
  loading: () => <span role="status" className="sr-only">Loading the steps...</span>,
});

const StepsLost: typeof Steps = ({ onClose }) => {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal?.(), []);
  return (
    <dialog ref={ref} aria-label="Install SocialReins" onClose={onClose} className="m-auto w-[min(24rem,calc(100vw-2rem))] rounded-2xl bg-paper p-5 text-sm text-ink shadow-2xl backdrop:bg-ink/40">
      <p role="alert">The steps could not be loaded. Reload the page to try again.</p>
      <button type="button" className="btn btn-secondary btn-sm mt-4" onClick={() => ref.current?.close()}>
        Close
      </button>
    </dialog>
  );
};

// The install offer, never shown inside the installed app or once it is installed (lib/install.ts says when). It always
// opens the steps in a dialog; when Chrome or Edge offer their own prompt, the dialog runs it with Install now. With
// `collapsed` given it is the sidebar's entry, one accent button and nothing else (the icon alone on the collapsed rail,
// named by its tip); without it, the card on the Profile page.
export function InstallApp({ collapsed }: { collapsed?: boolean }) {
  const mode = useSyncExternalStore<InstallMode>(subscribeInstall, installMode, () => "none");
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  if (mode === "none") return null;
  const sidebar = collapsed !== undefined;
  const steps = open && (
    <InstallSteps
      canPrompt={mode === "prompt"}
      onClose={() => {
        setOpen(false);
        // Safari does not focus a button on click, so the focus goes back by hand.
        button.current?.focus();
      }}
    />
  );
  if (sidebar)
    return (
      <>
        <button
          ref={button}
          type="button"
          aria-haspopup="dialog"
          data-tip={collapsed ? "Install app" : undefined}
          className={`flex h-8 w-full items-center gap-2.5 rounded-md bg-[color-mix(in_srgb,var(--color-signal)_13%,transparent)] px-2.5 font-semibold text-signal-deep hover:bg-[color-mix(in_srgb,var(--color-signal)_22%,transparent)] ${collapsed ? "md:justify-center" : ""}`}
          onClick={() => setOpen(true)}
        >
          <Icon name="download" className="size-4" />
          <span className={collapsed ? "md:sr-only" : ""}>Install app</span>
        </button>
        {steps}
      </>
    );
  return (
    <section aria-label="Install app" className="card grid gap-2 p-4">
      <p className="flex items-start gap-2">
        <Icon name="download" className="mt-0.5 size-4 shrink-0 text-signal-deep" />
        <span className="min-w-0 flex-1">Install SocialReins as an app, with its own window and icon.</span>
      </p>
      <button ref={button} type="button" className="btn btn-secondary btn-sm justify-self-start" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        Install app
      </button>
      {steps}
    </section>
  );
}
