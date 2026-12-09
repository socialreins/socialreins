// Which link brought a visitor, so the waitlist can say where a signup came from. A link we post ends in
// ?utm_source=<channel> (for example bluesky or hn). The first one seen in a visit is kept in sessionStorage, which
// the browser drops when the tab closes, and it is read only when the visitor joins the waitlist: nothing is sent
// before that, no cookie is set and no id is made. Anything that is not a short plain label is ignored.

const KEY = "sr_utm_source";
const LABEL = /^[a-z0-9][a-z0-9_-]{0,29}$/;

export function cleanSource(raw: string | null | undefined): string | null {
  const label = raw?.trim().toLowerCase() ?? "";
  return LABEL.test(label) ? label : null;
}

// Keeps the first valid utm_source of a visit; a later link on the same visit does not replace it.
export function rememberSource(search: string): void {
  try {
    if (sessionStorage.getItem(KEY)) return;
    const label = cleanSource(new URLSearchParams(search).get("utm_source"));
    if (label) sessionStorage.setItem(KEY, label);
  } catch {
    // Storage can be blocked or full; the signup then carries the plain source.
  }
}

// What the waitlist form sends: "landing", or "landing:<label>" when a tagged link brought the visitor here.
export function signupSource(base = "landing"): string {
  try {
    const label = cleanSource(sessionStorage.getItem(KEY));
    return label ? `${base}:${label}` : base;
  } catch {
    return base;
  }
}
