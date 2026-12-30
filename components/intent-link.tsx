"use client";

import Link from "next/link";
import { useState, type ComponentProps } from "react";

// A Link that loads its page ahead only when somebody goes for it (the pointer on it, a finger down, the keyboard's focus), not when it is merely on
// screen. For the docs: their menus put a dozen long pages on screen at once, and loading them all ahead cost a phone more than the page being read.
export function IntentLink(props: Omit<ComponentProps<typeof Link>, "prefetch" | "onMouseEnter" | "onTouchStart" | "onFocus">) {
  const [wanted, setWanted] = useState(false);
  const want = () => setWanted(true);
  return <Link {...props} prefetch={wanted ? null : false} onMouseEnter={want} onTouchStart={want} onFocus={want} />;
}
