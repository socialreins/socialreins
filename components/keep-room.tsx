"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { read, store, useSession, useStored } from "@/components/app-shell";

// The height a part had at the last visit (this device, this team), for the time its data is out: with that room kept, what is below it does
// not jump away from the person reading or typing there. 0 once the data is in, and at a first visit. `ref` goes on the part itself.
export function useRoom<T extends HTMLElement = HTMLDivElement>(name: string, ready: boolean) {
  const ref = useRef<T>(null);
  const team = useSession().user.current_team.id;
  // A phone, a tablet and a wide window of the same device wrap differently.
  const width = typeof window === "undefined" ? 0 : window.innerWidth;
  const key = `room:${name}:${team}:${width < 640 ? "s" : width < 1280 ? "m" : "l"}`;
  const last = Number(useStored(key)) || 0;
  useEffect(() => {
    if (!ready) return;
    // After the late small parts, and before most people have changed anything in it.
    const timer = setTimeout(() => {
      const height = String(ref.current?.offsetHeight ?? 0);
      if (height !== (read(key) ?? "0")) store(key, height);
    }, 1000);
    return () => clearTimeout(timer);
  }, [ready, key]);
  return { ref, room: ready ? 0 : last };
}

export function KeepRoom({ name, ready, className, children }: { name: string; ready: boolean; className?: string; children: ReactNode }) {
  const { ref, room } = useRoom(name, ready);
  return (
    <div ref={ref} className={className} style={room ? { minHeight: room } : undefined}>
      {children}
    </div>
  );
}
