"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import type { Failure } from "@/lib/auth";
import { Status } from "@/components/team-ui";

// A modal with a title, for a short form or a question. The browser keeps the focus inside it; Escape, a click outside it
// and `closeDialog` close it, and the focus goes back to the button that opened it.
// `sticky`: a click outside does not close it, for what must not be lost by a slip (a secret shown once).
// `wide`: room for a table, such as the contacts import's preview.
export function Dialog({ title, onClose, sticky, wide, children }: { title: string; onClose: () => void; sticky?: boolean; wide?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => ref.current?.showModal(), []);
  // Taken away while open (the action it held worked): closed first, so the browser gives the focus back to the opener
  // instead of dropping it on the page. A success message that takes the focus does so after this.
  useLayoutEffect(() => {
    const dialog = ref.current;
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onClose={onClose}
      // The padding is inside, so a click that lands on the dialog itself is on its backdrop.
      onClick={(e) => !sticky && e.target === e.currentTarget && e.currentTarget.close()}
      className={`m-auto ${wide ? "w-[min(46rem,calc(100vw-1rem))]" : "w-[min(28rem,calc(100vw-1rem))]"} rounded-2xl bg-paper p-0 text-ink shadow-2xl backdrop:bg-ink/40`}
    >
      <div className="grid max-h-[calc(100dvh-2rem)] grid-cols-1 gap-4 overflow-y-auto p-5">
        <h2 id={id} className="font-display text-lg font-extrabold tracking-tight">
          {title}
        </h2>
        {children}
      </div>
    </dialog>
  );
}

// For a Cancel or Done button inside a Dialog.
export const closeDialog = (e: MouseEvent<HTMLElement>) => e.currentTarget.closest("dialog")?.close();

// "Remove Max from the team?" before something that cannot be taken back: the question, a red button that does it, and Cancel.
// A refusal shows here, with the dialog still open.
export function ConfirmDialog({
  title,
  children,
  action,
  busy,
  problem,
  overrides,
  onConfirm,
  onClose,
}: {
  title: string;
  children: ReactNode;
  // The button's words, and what it says while it works: ["Yes, remove", "Removing..."].
  action: [string, string];
  busy: boolean;
  problem: Failure | null;
  overrides?: Partial<Record<Failure, ReactNode>>;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const id = useId();
  return (
    <Dialog title={title} onClose={onClose}>
      <p id={id}>{children}</p>
      <Status problem={problem} done={null} overrides={overrides} />
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-danger-solid btn-sm" aria-describedby={id} disabled={busy} onClick={onConfirm}>
          {action[busy ? 1 : 0]}
        </button>
        <button type="button" className="btn btn-quiet btn-sm" disabled={busy} onClick={closeDialog}>
          Cancel
        </button>
      </div>
    </Dialog>
  );
}

// A secret shown once (a new token, a webhook's signing secret), with Copy. It lives only in the caller's state:
// never in the URL or storage, and gone on reload.
export function SecretOnce({ label, secret, children }: { label: string; secret: string; children?: ReactNode }) {
  const ref = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);
  // Focus selects it too (onFocus), and a screen reader reads the one-time secret.
  useEffect(() => ref.current?.focus(), []);
  async function copy() {
    try {
      await navigator.clipboard.writeText(secret);
      setCopied(true);
    } catch {
      // Clipboard refused (no permission or insecure context): leave it selected to copy by hand.
      ref.current?.select();
    }
  }
  return (
    <>
      <div className="grid gap-1.5">
        <label htmlFor="secret-once" className="label">
          {label}
        </label>
        <div className="flex gap-2">
          <input ref={ref} id="secret-once" readOnly value={secret} className="field min-w-0 font-mono text-sm" onFocus={(e) => e.target.select()} />
          <button type="button" className="btn btn-secondary" onClick={copy}>
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
        <p className="font-bold">Copy it now. It won&apos;t be shown again.</p>
      </div>
      {children}
      <button type="button" className="btn btn-primary btn-sm justify-self-start" onClick={closeDialog}>
        Done
      </button>
    </>
  );
}
