"use client";

import { usePathname } from "next/navigation";
import { useEffect, useMemo, useRef } from "react";

// A client-side navigation keeps the document, so the browser has no reason to move focus: it stays on the link
// that was followed, and a keyboard or screen reader user is never told the page changed. This moves focus to the
// new page and says its name once. Mounted once, in the root layout, so it covers the app shell and the public pages.

// The modal dialog the last page held open. A dialog can send the page on (deleting an account goes home) and is
// unmounted by the time the new page renders, so its open state is kept as it changes rather than read afterwards.
let modal: Element | null = null;
let watching = false;
function watchModals() {
  if (watching) return;
  watching = true;
  document.addEventListener(
    "toggle",
    (e) => {
      // Only a dialog: `toggle` is also how <details> and popovers say they opened.
      if (e.target instanceof HTMLDialogElement) modal = document.querySelector("dialog:modal");
    },
    true,
  );
}

// Where a page starts. An app page puts its own h1 in the top bar's breadcrumb (PageTitle), so a current-page h1
// comes first; a public page keeps its h1 in main; a page without a heading lands on the main landmark.
// Only what is on screen counts: Next keeps the page being left in the document for a moment after it has gone.
function landing() {
  const shown = [...document.querySelectorAll<HTMLElement>("h1")].filter((h) => h.checkVisibility());
  return (
    shown.find((h) => h.getAttribute("aria-current") === "page") ??
    shown.find((h) => h.closest("main")) ??
    shown[0] ??
    document.querySelector<HTMLElement>("main") ??
    null
  );
}

// What to say: the heading's own words, which is the page's name, else the document's title.
function name(target: HTMLElement) {
  const heading = target.matches("h1") ? target : [...target.querySelectorAll<HTMLElement>("h1")].find((h) => h.checkVisibility());
  return heading?.textContent?.trim() || document.title;
}

export function RouteFocus() {
  const pathname = usePathname();
  // The page on screen as the address changed. React renders the new page before it puts it in the document, so
  // this is the page being left, even when the commit lands before the effect below runs. The path is in the keys
  // so this is read again for each page, and not between them.
  const was = useMemo(() => (typeof document === "undefined" || !pathname ? null : landing()), [pathname]);
  const said = useRef<HTMLDivElement>(null);
  const at = useRef(pathname);
  // Whether the reader has done anything yet. Until they have, the document is still settling from the first load,
  // and an address that changes then (the shell putting the team's own address on /posts) is not a page they went to.
  const touched = useRef(false);

  useEffect(() => {
    watchModals();
    const here = () => {
      touched.current = true;
    };
    document.addEventListener("pointerdown", here, true);
    document.addEventListener("keydown", here, true);
    return () => {
      document.removeEventListener("pointerdown", here, true);
      document.removeEventListener("keydown", here, true);
    };
  }, []);

  useEffect(() => {
    // A hash on the same page is not a new page (this is a path alone, so a hash never reaches here).
    if (at.current === pathname) return;
    at.current = pathname;
    // The first load is the page the reader asked for: the browser has already put them there.
    if (!touched.current) return;
    // A dialog that sent the page on keeps the focus and the words it gave. It is gone by now, so the dialog it
    // was is the one the last page held open.
    const dialog = document.querySelector("dialog:modal") ?? (modal?.isConnected === false ? modal : null);
    modal = null;
    if (dialog) return;

    let frame = 0;
    let tries = 0;

    const land = (target: HTMLElement) => {
      // A reader who followed a link (focus is on that link) or who lost their focus to the page change is moved
      // here. A page that has put the focus somewhere of its own (a saved line, an item opened from the address)
      // keeps it, and says its own words for what it did.
      const focused = document.activeElement;
      const followed = focused instanceof HTMLElement && focused.closest("a") !== null;
      if (focused && focused !== document.body && !followed) return;
      // A heading or a landmark is not a tab stop: this only ever holds the focus put here, so only this one drops its ring.
      if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
      target.style.outline = "none";
      target.focus();
      // Said through the node itself, and cleared first so the same name twice in a row is still said twice.
      const words = name(target);
      said.current!.textContent = "";
      frame = requestAnimationFrame(() => {
        said.current!.textContent = words;
      });
    };

    // Nothing new yet means the new page is still on its way: it is here when a landing target that is not the
    // one being left is on screen. After the wait, the main landmark is where a reader starts anyway.
    const settle = () => {
      const target = landing();
      if (target === was && tries++ < 90) {
        frame = requestAnimationFrame(settle);
        return;
      }
      if (target) land(target === was ? (document.querySelector<HTMLElement>("main") ?? target) : target);
    };

    settle();
    return () => cancelAnimationFrame(frame);
  }, [pathname, was]);

  // aria-live rather than role="status": a polite region says the same thing, and a page keeps the only status role
  // its own answers need.
  return <div ref={said} id="route-announcement" aria-live="polite" aria-atomic="true" className="sr-only" />;
}
