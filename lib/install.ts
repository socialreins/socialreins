// Installing the app. Chrome and Edge offer an install prompt (`beforeinstallprompt`); every browser also gets written
// steps, since the prompt is not always offered and Safari has none.
type Offer = Event & { prompt(): Promise<void> };

let offer: Offer | null = null;
// Seen installed from a normal tab: `getInstalledRelatedApps` said so, or `appinstalled` fired on this device (kept).
let related = false;
const INSTALLED_KEY = "app-installed";
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((f) => f());

function remembered() {
  try {
    return localStorage.getItem(INSTALLED_KEY) === "1";
  } catch {
    return false;
  }
}

// Called once from components/pwa.tsx. The browser fires `beforeinstallprompt` at most once per page load, so it is kept here
// until the user picks "Install now" in the install dialog.
let watching = false;
export function watchInstall() {
  if (watching) return;
  watching = true;
  addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    offer = e as Offer;
    // Only offered while the app is not installed, so an earlier install was removed.
    try {
      localStorage.removeItem(INSTALLED_KEY);
    } catch {}
    changed();
  });
  addEventListener("appinstalled", () => {
    offer = null;
    try {
      localStorage.setItem(INSTALLED_KEY, "1");
    } catch {}
    changed();
  });
  // Chrome and Edge on Android and desktop say whether this site's app is installed (the manifest's related_applications).
  const nav = navigator as Navigator & { getInstalledRelatedApps?: () => Promise<unknown[]> };
  nav.getInstalledRelatedApps?.()
    .then((apps) => {
      if (apps.length) {
        related = true;
        changed();
      }
    })
    .catch(() => {});
}

export const subscribeInstall = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};

// Running as the installed app: a standalone, window-controls-overlay or minimal-ui window, or iOS's home screen app.
export function runsInstalled() {
  const modes = ["standalone", "window-controls-overlay", "minimal-ui"];
  return modes.some((m) => matchMedia(`(display-mode: ${m})`).matches) || Boolean((navigator as { standalone?: boolean }).standalone);
}

// What the Install button does: nothing to show (the app is installed), the browser's prompt is ready, or steps only.
export type InstallMode = "none" | "prompt" | "steps";

export function installMode(): InstallMode {
  if (runsInstalled() || related || remembered()) return "none";
  return offer ? "prompt" : "steps";
}

// The browser the steps are written for. iPadOS 13 and later reports itself as a Mac, with a touch screen; Chrome, Edge,
// Firefox and Samsung Internet on iOS all add to the home screen through Safari's Share sheet.
export type Browser = "safari" | "ios" | "chrome" | "edge" | "firefox" | "android-chrome" | "samsung";
export function browserOf(ua: string, touch = 0): Browser | null {
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touch > 1)) return "ios";
  if (/SamsungBrowser/.test(ua)) return "samsung";
  // Every Android browser that installs does it from its menu, like Chrome.
  if (/Android/.test(ua)) return "android-chrome";
  if (/Firefox/.test(ua)) return "firefox";
  if (/Edg\//.test(ua)) return "edge";
  if (/Chrome\//.test(ua)) return "chrome";
  if (/Macintosh/.test(ua) && /Version\/\d+.*Safari\//.test(ua)) return "safari";
  return null;
}

export async function promptInstall() {
  const o = offer;
  // The offer works once.
  offer = null;
  changed();
  // Dismissing the prompt rejects in some browsers.
  await o?.prompt().catch(() => {});
}
