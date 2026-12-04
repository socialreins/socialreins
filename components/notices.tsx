"use client";

import { createPortal } from "react-dom";
import { useSyncExternalStore, type ReactNode } from "react";

// The one place that decides where a notice goes: the top right, under the header (3.75rem on desktop; on a phone the
// nav and the top bar stack above, 7.25rem), 16px from the edge, stacking downward, plus the safe-area inset. The host
// ignores clicks, so the gap never blocks the header; each notice takes its own.
export function NoticeHost() {
  return (
    <div id="notices" className="pointer-events-none fixed inset-x-4 top-[calc(env(safe-area-inset-top)+7.25rem)] z-40 grid justify-items-end gap-2 sm:left-auto sm:max-w-sm md:top-[calc(env(safe-area-inset-top)+3.75rem)]" />
  );
}

const noop = () => () => {};
// Draws its children in the host. Give a notice its own role (status or alert) so a screen reader still announces it.
export function Notice({ children }: { children: ReactNode }) {
  const host = useSyncExternalStore(noop, () => document.getElementById("notices"), () => null);
  return host ? createPortal(children, host) : null;
}

// The look every notice shares.
export const noticeClass = "pointer-events-auto flex items-center gap-3 rounded-xl bg-ink py-1.5 pr-1.5 pl-4 text-sm font-bold text-paper shadow-lg";
export const noticeButton = "shrink-0 rounded-full bg-paper/15 px-3 py-1 hover:bg-paper/25";
