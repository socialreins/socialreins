"use client";

import { useEffect } from "react";
import { rememberSource } from "@/lib/signup-source";

// Mounted once in the root layout: remembers the utm_source of the link that opened the site (lib/signup-source.ts).
export function SourceCapture() {
  useEffect(() => rememberSource(location.search), []);
  return null;
}
