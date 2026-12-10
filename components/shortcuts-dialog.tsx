"use client";

import { useEffect, useRef } from "react";
import { Icon } from "@/components/ui";
import type { ShortcutGroup } from "@/lib/shortcuts";

// The keys of the page and of the whole app, in a native modal dialog: ? or the Keyboard button in the top bar opens it,
// Escape closes it, and closing puts the focus back where it was. A shortcut never runs while typing, so
// nothing here listens for keys of its own.
export function ShortcutsDialog({ groups, onClose }: { groups: ShortcutGroup[]; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    // Where the focus was when the help was asked for: taken before showModal moves it into the dialog,
    // and given back on close, whether Escape, the Close button or a click closed it.
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog?.showModal?.();
    return () => {
      if (opener?.isConnected) opener.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="shortcuts-title"
      onClose={onClose}
      className="app-root m-auto max-h-[calc(100dvh-2rem)] w-[min(46rem,calc(100vw-2rem))] overscroll-contain overflow-y-auto rounded-2xl bg-paper p-0 text-ink shadow-2xl backdrop:bg-ink/40"
    >
      <div className="grid gap-5 p-5 sm:p-8">
        <div className="flex items-center justify-between gap-3">
          <h2 id="shortcuts-title" className="font-display text-2xl font-extrabold tracking-tight">
            Keyboard shortcuts
          </h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={() => ref.current?.close()}>
            <Icon name="close" />
          </button>
        </div>
        {/* Two columns from sm up, so a long list reads at a glance instead of scrolling in a narrow box. */}
        <div className="grid gap-x-10 gap-y-6 sm:grid-cols-2">
        {groups.map((group) => (
          <section key={group.title} aria-labelledby={`shortcuts-${group.title.toLowerCase().replace(/\W+/g, "-")}`} className="grid content-start gap-2.5">
            <h3 id={`shortcuts-${group.title.toLowerCase().replace(/\W+/g, "-")}`} className="text-sm font-bold tracking-wide text-ink-soft uppercase">
              {group.title}
            </h3>
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-4 gap-y-2.5 text-base">
              {group.rows.map((row) => (
                <div key={row.keys} className="contents">
                  <dt>
                    <kbd className="inline-block rounded-md border border-ink/20 bg-canvas px-2 py-1 font-mono text-sm font-bold whitespace-nowrap">{row.keys}</kbd>
                  </dt>
                  <dd className="text-ink-soft">{row.what}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
        </div>
        <p className="hint">Shortcuts wait while you type in a box.</p>
      </div>
    </dialog>
  );
}
