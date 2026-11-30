"use client";

import { useEffect } from "react";
import { read, store, useStored } from "@/components/app-shell";
import { Icon, type IconName } from "@/components/ui";

type Theme = "light" | "dark" | "system";
const themes: { id: Theme; label: string; icon: IconName }[] = [
  { id: "light", label: "Light", icon: "sun" },
  { id: "dark", label: "Dark", icon: "moon" },
  { id: "system", label: "System", icon: "monitor" },
];
const valid = (v: string | null): Theme => (v === "light" || v === "dark" ? v : "system");

// Light, Dark or System (the default) in localStorage `theme`, set as data-theme on <html>.
// The inline script in app/layout.tsx sets it before paint; this keeps it in step with the choice and, on System, the OS.
// It sits in the account menu, which stays in the page while closed, so the OS is followed with the menu shut too.
export function ThemeSwitch() {
  const theme = valid(useStored("theme"));

  useEffect(() => {
    const mq = matchMedia("(prefers-color-scheme: dark)");
    // Read again here: on the first render after hydration the hook still gives the server's null.
    const apply = () => {
      const t = valid(read("theme"));
      document.documentElement.dataset.theme = t === "system" ? (mq.matches ? "dark" : "light") : t;
    };
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [theme]);

  return (
    <div role="group" aria-label="Theme" className="flex gap-0.5 rounded-md bg-ink/[0.05] p-0.5">
        {themes.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-label={t.label}
            aria-pressed={t.id === theme}
            title={t.label}
            onClick={() => store("theme", t.id)}
            className={`grid h-6 w-7 place-items-center rounded ${
              t.id === theme ? "bg-paper text-ink shadow-[0_0_0_1px_var(--line),0_1px_1px_rgb(0_0_0/0.06)]" : "text-[var(--faint)] hover:text-ink"
            }`}
          >
            <Icon name={t.icon} className="size-3.5" />
          </button>
        ))}
    </div>
  );
}
