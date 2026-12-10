"use client";

import { useRef, type ReactNode } from "react";
import { useDismiss } from "@/components/menu";
import { Icon } from "@/components/ui";

// An information icon that opens what would otherwise sit under a field as a line of grey help. The text stays in the page, so a
// field can name it with aria-describedby={id}; closed, it is out of sight.
export function Tip({ label, id, children, className = "" }: { label: string; id?: string; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useDismiss(ref);
  return (
    <details ref={ref} className={`relative inline-block align-middle ${className}`}>
      <summary aria-label={`About ${label}`} className="grid size-6 cursor-pointer list-none place-items-center rounded-full text-ink-soft hover:bg-ink/5 hover:text-ink [&::-webkit-details-marker]:hidden">
        <Icon name="info" className="size-4" />
      </summary>
      <div id={id} className="absolute left-0 z-20 mt-1 grid w-72 max-w-[calc(100vw-2rem)] gap-1.5 rounded-xl border-2 border-ink/10 bg-paper p-3 text-sm font-normal text-ink-soft shadow-lg">
        {children}
      </div>
    </details>
  );
}
