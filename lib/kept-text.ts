// Text a person typed and has not saved, kept in this tab's sessionStorage, so a page the browser threw away or that Next let go
// gets it back. A key names the person, the team and the place it was typed in. It is private: never log it or put it in an address.
const PREFIX = "kept:";
// Raise this when a kept field changes its type, its meaning or what is inside it: what an older version left is then ignored.
// A field that is only added or removed needs none (`useKeptForm`).
const SHAPE = 1;
// When someone last signed out in this browser, shared by its tabs: what any of them kept before that is gone.
const SIGNED_OUT = "signed-out-at";
let signedOut = 0;

export type Kept<T> = { value: T; saving: boolean };

export const keptKey = (user: string, team: string, place: string) => `${PREFIX}${user}:${team}:${place}`;

function lastSignOut(): number {
  try {
    return Math.max(signedOut, Number(localStorage.getItem(SIGNED_OUT)) || 0);
  } catch {
    return signedOut;
  }
}

function forget(which: (key: string) => boolean) {
  for (const key of Object.keys(sessionStorage)) if (key.startsWith(PREFIX) && which(key)) sessionStorage.removeItem(key);
}

export function readKept<T extends object>(key: string): Kept<T> | null {
  try {
    // Whoever used this tab before leaves nothing behind.
    const mine = key.split(":", 2).join(":") + ":";
    forget((k) => !k.startsWith(mine));
    const kept = JSON.parse(sessionStorage.getItem(key) ?? "null");
    if (!kept) return null;
    if (kept.shape === SHAPE && kept.at > lastSignOut() && typeof kept.value === "object" && kept.value) return { value: kept.value, saving: kept.saving === true };
    sessionStorage.removeItem(key);
  } catch {
    // Blocked storage, or something that is not ours: the page opens empty, as it would without this.
  }
  return null;
}

// `since` is when the form opened: one opened before a sign-out keeps nothing any more, not even as it closes.
// `saving`: a save is on its way, and the text may be saved by the time it is read again.
export function writeKept(key: string, value: object, saving: boolean, since: number) {
  if (since <= lastSignOut()) return;
  try {
    sessionStorage.setItem(key, JSON.stringify({ shape: SHAPE, at: Date.now(), saving, value }));
  } catch {
    // Full or blocked: the form works on, only without a copy.
  }
}

export function dropKept(key: string) {
  try {
    sessionStorage.removeItem(key);
  } catch {}
}

// At sign-out, whoever signs in next.
export function dropAllKept() {
  signedOut = Date.now();
  try {
    forget(() => true);
    localStorage.setItem(SIGNED_OUT, String(signedOut));
  } catch {}
}
