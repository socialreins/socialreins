"use client";

import { useSyncExternalStore } from "react";

const never = () => () => {};

// A date in the visitor's own language and time zone. The server knows neither, so its HTML says it in English and UTC until the page runs.
export function LocalDate({ at }: { at: string }) {
  return useSyncExternalStore(
    never,
    () => new Date(at).toLocaleDateString(undefined, { dateStyle: "long" }),
    () => new Date(at).toLocaleDateString("en", { dateStyle: "long", timeZone: "UTC" }),
  );
}
