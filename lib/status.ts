declare global {
  interface Window {
    __STATUS_URL?: string | null;
  }
}

// Server only (the browser reads it with useStatusUrl in components/command-palette.tsx): the public status page from STATUS_URL, or null when unset or not an https address.
// Nothing links to a status page until this is set.
export function statusUrl(raw = process.env.STATUS_URL): string | null {
  try {
    const u = new URL((raw ?? "").trim());
    return u.protocol === "https:" ? u.href : null;
  } catch {
    return null;
  }
}
