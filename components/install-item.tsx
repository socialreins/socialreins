"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { browsersFor, detectDevice, installMode, promptInstall, subscribeInstall, type Browser, type InstallMode, type System } from "@/lib/install";
import { Icon, type IconName } from "@/components/ui";

const systems: { id: System; name: string; on: string; icon: IconName }[] = [
  { id: "ios", name: "iPhone or iPad", on: "on an iPhone or iPad", icon: "phone" },
  { id: "android", name: "Android", on: "on Android", icon: "android" },
  { id: "macos", name: "Mac", on: "on a Mac", icon: "laptop" },
  { id: "windows", name: "Windows", on: "on Windows", icon: "panes" },
  { id: "linux", name: "Linux or ChromeOS", on: "on Linux or ChromeOS", icon: "terminal" },
];
const browserNames: Record<Browser, string> = { safari: "Safari", chrome: "Chrome", edge: "Edge", firefox: "Firefox", chromium: "Brave or other", samsung: "Samsung Internet", inapp: "In-app browser" };

// A menu item or button, written the way the browser writes it.
const M = ({ children }: { children: ReactNode }) => (
  <span className="rounded-[5px] bg-ink/[0.07] box-decoration-clone px-1.5 py-px font-semibold sm:whitespace-nowrap text-ink shadow-[inset_0_-1px_0_var(--edge)]">{children}</span>
);

type Step = { icon: IconName; text: ReactNode };
type Guide = { steps: Step[]; note?: string; cannot?: string; copy?: boolean };

// How each system and browser installs the app, in the browser's own words (Apple, Google and Microsoft's help pages).
// Where a vendor documents no wording (Brave, Firefox and Edge on Android), the steps say what to look for instead.
function guideFor(system: System, browser: Browser): Guide {
  if (browser === "inapp") {
    const real = system === "ios" ? "Safari" : "Chrome";
    return {
      cannot: `The browser inside another app, such as Instagram, Facebook, LinkedIn or TikTok, cannot install apps. Open SocialReins in ${real} first.`,
      copy: true,
      steps: [
        { icon: "copy", text: <>Tap <M>Copy link</M> above.</> },
        { icon: "external", text: <>Open {real} and paste the link in the address bar.</> },
        { icon: "download", text: <>Sign in, choose <M>Install app</M> again and follow the {real} steps.</> },
      ],
    };
  }
  if (system === "ios") {
    if (browser === "safari")
      return {
        steps: [
          { icon: "share", text: <>Tap <M>Share</M>. If you do not see it, tap the Page Menu button first, then <M>Share</M>.</> },
          { icon: "plusSquare", text: <>Scroll down and tap <M>Add to Home Screen</M>. On an iPad it can be under <M>View More</M>.</> },
          { icon: "check", text: <>Leave <M>Open as Web App</M> on if you see it, then tap <M>Add</M>.</> },
        ],
      };
    return {
      steps: [
        { icon: "share", text: browser === "chrome" ? <>Tap <M>Share</M>, on the right of the address bar.</> : <>Open the <M>Share</M> menu, at the top or bottom of the screen.</> },
        { icon: "plusSquare", text: <>Find and tap <M>Add to Home Screen</M>.</> },
        { icon: "check", text: <>Check the name, then tap <M>Add</M>.</> },
      ],
      note: "Needs iOS or iPadOS 16.4 or later. If Add to Home Screen is missing, use Safari.",
    };
  }
  if (system === "android") {
    if (browser === "chrome")
      return {
        steps: [
          { icon: "dots", text: <>Tap <M>More</M> (three dots), on the right of the address bar.</> },
          { icon: "download", text: <>Tap <M>Install and create shortcut</M>. Older versions name it <M>Install app</M> or <M>Add to Home screen</M>.</> },
          { icon: "check", text: <>Tap <M>Install</M>.</> },
        ],
      };
    if (browser === "samsung")
      return {
        steps: [
          { icon: "download", text: <>Tap the install icon in the address bar. Or open the menu (three lines), tap <M>Add page to</M>, then <M>Home screen</M>.</> },
          { icon: "check", text: <>Tap <M>Install</M> or <M>Add</M>.</> },
        ],
      };
    return {
      steps: [
        { icon: "dots", text: <>Open the browser&apos;s menu.</> },
        { icon: "download", text: <>Tap the install item. Depending on the browser it is named <M>Install</M>, <M>Install app</M> or <M>Add to Home screen</M>.</> },
        { icon: "check", text: <>Confirm with <M>Install</M> or <M>Add</M>.</> },
      ],
    };
  }
  if (browser === "safari")
    return {
      steps: [
        { icon: "share", text: <>In the menu bar, choose <M>File</M>, then <M>Add to Dock</M>. Or click <M>Share</M> in the toolbar, then <M>Add to Dock</M>.</> },
        { icon: "check", text: <>Change the name if you like, then click <M>Add</M>.</> },
      ],
      note: "Needs macOS Sonoma 14 or later.",
    };
  if (browser === "chrome")
    return {
      steps: [
        { icon: "download", text: <>Click <M>Install</M> at the right end of the address bar. If it is not there, open <M>More</M> (three dots), then <M>Cast, save, and share</M>, then <M>Install page as app</M>.</> },
        { icon: "check", text: <>Click <M>Install</M>.</> },
      ],
    };
  if (browser === "edge")
    return {
      steps: [
        { icon: "download", text: <>Click the <M>App available</M> icon in the address bar. Or open <M>Settings and more</M> (three dots), then <M>More tools</M>, <M>Apps</M> and <M>Install this site as an app</M>.</> },
        { icon: "check", text: <>Click <M>Install</M>.</> },
      ],
    };
  if (browser === "firefox")
    return {
      steps: [],
      cannot:
        system === "windows"
          ? "Firefox does not install SocialReins the way Chrome and Edge do. Version 143 and later on Windows can pin a site to the taskbar as a web app (not the Microsoft Store version of Firefox). Otherwise open SocialReins in Chrome or Edge and install it there."
          : `Firefox cannot install web apps ${system === "macos" ? "on a Mac" : "here"}. Open SocialReins in ${system === "macos" ? "Safari, Chrome or Edge" : "Chrome or Edge"} and install it there.`,
    };
  return {
    steps: [
      { icon: "dots", text: <>Look for an install icon in the address bar, or open the browser&apos;s menu.</> },
      { icon: "download", text: <>Choose the install item. Chromium browsers name it <M>Install page as app</M> or <M>Install SocialReins</M>, sometimes inside a group such as <M>Cast, save, and share</M>.</> },
      { icon: "check", text: <>Click <M>Install</M>.</> },
    ],
  };
}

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

// A native modal dialog: it stays until Escape, Close or Done. It opens on this device's system and browser, marked with
// a dot and "Your device"; the two pickers show the steps for any other.
function InstallSteps({ canPrompt, onClose }: { canPrompt: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [mine] = useState(() => detectDevice({ ua: navigator.userAgent, platform: navigator.platform, touch: navigator.maxTouchPoints, brave: "brave" in navigator }));
  // An unknown system opens on Windows, an unknown browser on the system's usual one.
  const [system, setSystem] = useState<System>(mine.system ?? "windows");
  const offered = browsersFor[system];
  const [picked, setPicked] = useState<Browser | null>(mine.browser);
  const browser = picked && offered.includes(picked) ? picked : offered[0];
  useEffect(() => ref.current?.showModal?.(), []);
  const close = () => ref.current?.close();
  const here = system === mine.system && browser === mine.browser;
  const away = Boolean(mine.system) && (system !== mine.system || (mine.browser !== null && browser !== mine.browser));
  const guide = guideFor(system, browser);
  const s = systems.find((x) => x.id === system)!;
  const title = `${browser === "chromium" ? "Brave and other Chromium browsers" : browser === "inapp" ? "A browser inside another app" : browserNames[browser]} ${s.on}`;
  const [copied, setCopied] = useState(false);
  // The browser's own prompt belongs to this browser, so it shows on its steps (or on any, when the device is unknown).
  const prompt = canPrompt && (here || !mine.system || !mine.browser);
  // The radio itself covers its label, unseen, so a tap, a screen reader and the keyboard all reach the real control.
  const pick = "relative has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-signal-deep";
  const dot = <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-signal" />;
  return (
    <dialog
      ref={ref}
      aria-labelledby="install-title"
      onClose={onClose}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(34rem,calc(100vw-2rem))] overflow-x-hidden overflow-y-auto rounded-2xl bg-paper p-0 text-sm text-ink shadow-2xl backdrop:bg-ink/40"
    >
      <div className="grid gap-4 p-4 sm:gap-5 sm:p-6">
        <div className="flex items-start gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- a 44px copy of the app icon; next/image adds nothing here */}
          <img src="/icon-192.png" alt="" width={44} height={44} className="size-11 shrink-0 rounded-xl shadow-[0_0_0_1px_var(--line),0_2px_6px_rgb(0_0_0/0.12)]" />
          <div className="min-w-0 flex-1">
            <h2 id="install-title" className="font-display text-xl font-extrabold tracking-tight">
              Install SocialReins
            </h2>
            <p className="text-ink-soft">It opens in its own window, with its own icon, like any other app.</p>
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={close}>
            <Icon name="close" />
          </button>
        </div>

        <div className="grid gap-2.5">
          <fieldset className="grid grid-cols-5 gap-1 rounded-xl bg-ink/[0.05] p-1">
            <legend className="sr-only">System</legend>
            {systems.map((x) => (
              <label
                key={x.id}
                className={`${pick} grid content-start justify-items-center gap-1 rounded-lg px-0.5 py-2 text-center text-[10px] leading-tight font-semibold tracking-tight sm:tracking-normal text-ink-soft hover:text-ink has-checked:bg-paper has-checked:text-ink has-checked:shadow-[0_0_0_1px_var(--line),0_1px_2px_rgb(0_0_0/0.08)] sm:text-xs`}
              >
                <input type="radio" name="install-system" className="absolute inset-0 size-full cursor-pointer opacity-0" checked={system === x.id} onChange={() => setSystem(x.id)} />
                <Icon name={x.icon} className={`size-5 ${system === x.id ? "text-signal-deep" : ""}`} />
                <span>
                  {x.name}
                  {mine.system === x.id && <span className="sr-only">, your device</span>}
                </span>
                {mine.system === x.id && <span aria-hidden="true" className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-signal" />}
              </label>
            ))}
          </fieldset>
          <fieldset className="flex flex-wrap gap-1.5">
            <legend className="sr-only">Browser</legend>
            {offered.map((b) => (
              <label
                key={b}
                className={`${pick} inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 font-semibold text-ink-soft shadow-[0_0_0_1px_var(--line)] hover:text-ink hover:shadow-[0_0_0_1px_var(--edge)] has-checked:bg-ink has-checked:text-paper has-checked:shadow-none`}
              >
                <input type="radio" name="install-browser" className="absolute inset-0 size-full cursor-pointer opacity-0" checked={browser === b} onChange={() => setPicked(b)} />
                {system === mine.system && mine.browser === b && dot}
                {browserNames[b]}
                {system === mine.system && mine.browser === b && <span className="sr-only">, your browser</span>}
              </label>
            ))}
          </fieldset>
        </div>

        <section aria-labelledby="install-guide" aria-live="polite" className="grid content-start gap-3 sm:min-h-48">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <h3 id="install-guide" className="text-base font-bold">
              {title}
            </h3>
            {here && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[color-mix(in_srgb,var(--color-signal)_14%,transparent)] px-2 py-0.5 text-xs font-semibold text-signal-deep">
                {dot}
                Your device
              </span>
            )}
          </div>
          {prompt && (
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl bg-[color-mix(in_srgb,var(--color-signal)_10%,transparent)] p-3">
              <p className="font-semibold">This browser can install it for you.</p>
              <button type="button" className="btn btn-primary" onClick={() => promptInstall().then(close)}>
                <Icon name="download" />
                Install now
              </button>
            </div>
          )}
          {guide.cannot && (
            <p className="flex gap-3 rounded-xl bg-ink/[0.05] p-3.5">
              <Icon name="warning" className="mt-0.5 size-5 text-signal-deep" />
              <span>{guide.cannot}</span>
            </p>
          )}
          {guide.copy && (
            <button
              type="button"
              className="btn btn-primary justify-self-start"
              onClick={() =>
                navigator.clipboard
                  .writeText(location.origin)
                  .then(() => setCopied(true))
                  // Some in-app browsers refuse the clipboard: the address is on the page to copy by hand.
                  .catch(() => {})
              }
            >
              <Icon name="copy" />
              <span aria-live="polite">{copied ? "Copied" : "Copy link"}</span>
            </button>
          )}
          {guide.copy && <p className="text-xs break-all text-[var(--faint)] select-all">{location.origin}</p>}
          {prompt && guide.steps.length > 0 && <p className="text-xs font-semibold text-[var(--faint)]">Or by hand</p>}
          {guide.steps.length > 0 && (
            <ol className="grid">
              {guide.steps.map((step, i) => (
                <li key={i} className="grid grid-cols-[1.25rem_minmax(0,1fr)_auto] items-start gap-3 border-t border-[var(--line)] py-3 first:border-t-0 first:pt-0">
                  <span aria-hidden="true" className="text-xl leading-7 font-bold text-signal-deep tabular-nums">
                    {i + 1}
                  </span>
                  <span className="leading-7">{step.text}</span>
                  <span aria-hidden="true" className="grid size-9 place-items-center rounded-lg bg-ink/[0.05] text-ink-soft">
                    <Icon name={step.icon} className="size-[1.125rem]" />
                  </span>
                </li>
              ))}
            </ol>
          )}
          {guide.note && <p className="text-xs text-[var(--faint)]">{guide.note}</p>}
        </section>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] pt-4">
          {away ? (
            <button
              type="button"
              className="btn btn-quiet btn-sm"
              onClick={() => {
                setSystem(mine.system!);
                setPicked(mine.browser);
              }}
            >
              Back to your device
            </button>
          ) : (
            <span />
          )}
          <button type="button" className="btn btn-secondary btn-sm" onClick={close}>
            Done
          </button>
        </div>
      </div>
    </dialog>
  );
}
