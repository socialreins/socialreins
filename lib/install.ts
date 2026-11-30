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

// The device the install steps are written for: a system and a browser on it.
export type System = "ios" | "android" | "macos" | "windows" | "linux";
export type Browser = "safari" | "chrome" | "edge" | "firefox" | "chromium" | "samsung" | "inapp";
export type Device = { system: System | null; browser: Browser | null };

// The browsers each system has steps for, the usual one first. `chromium` is Brave and every other Chromium browser;
// `inapp` is the browser inside another app (Instagram, Facebook, LinkedIn, TikTok, Threads), which cannot install.
export const browsersFor: Record<System, Browser[]> = {
  ios: ["safari", "chrome", "edge", "firefox", "inapp"],
  android: ["chrome", "samsung", "edge", "firefox", "chromium", "inapp"],
  macos: ["safari", "chrome", "edge", "chromium", "firefox"],
  windows: ["chrome", "edge", "chromium", "firefox"],
  linux: ["chrome", "edge", "chromium", "firefox"],
};

// Which system and browser this is, from more than one signal: iPadOS 13 and later says it is a Mac, so a Mac with a
// touch screen is an iPad; Edge, Samsung Internet, Opera and Vivaldi all carry "Chrome" too, so they are asked first;
// Brave has no token of its own (`navigator.brave` says so). An app's own browser looks like Safari on iOS and like
// Chrome on Android (`; wv)` is Android's WebView), so the apps' tokens are asked before either.
// Null is "do not know": the dialog then marks nothing.
const IN_APP = /FBAN|FBAV|FB_IAB|Instagram|LinkedInApp|musical_ly|BytedanceWebview|Barcelona|Snapchat|Pinterest\/|Twitter|Line\/|MicroMessenger/;
export function detectDevice({ ua, platform = "", touch = 0, brave = false }: { ua: string; platform?: string; touch?: number; brave?: boolean }): Device {
  const mac = /Macintosh|Mac OS X/.test(ua) || /^Mac/.test(platform);
  const system: System | null =
    /iPhone|iPad|iPod/.test(ua) || /^(iPhone|iPad|iPod)/.test(platform) || (mac && touch > 1)
      ? "ios"
      : /Android/.test(ua)
        ? "android"
        : /Windows/.test(ua) || /^Win/.test(platform)
          ? "windows"
          : mac
            ? "macos"
            : /CrOS|Linux|X11/.test(ua) || /^Linux/.test(platform)
              ? "linux"
              : null;
  const named: Browser | null =
    (system === "ios" || system === "android") && (IN_APP.test(ua) || /; wv\)/.test(ua))
      ? "inapp"
      : system === "ios"
      ? // Every iOS browser is WebKit and names itself beside Safari's tokens.
        /CriOS/.test(ua) ? "chrome" : /EdgiOS/.test(ua) ? "edge" : /FxiOS/.test(ua) ? "firefox" : "safari"
      : /SamsungBrowser/.test(ua)
        ? "samsung"
        : /Firefox\//.test(ua)
          ? "firefox"
          : /Edg(A|e)?\//.test(ua)
            ? "edge"
            : brave || /OPR\/|Vivaldi|YaBrowser|DuckDuckGo/.test(ua)
              ? "chromium"
              : /Chrom(e|ium)\//.test(ua)
                ? "chrome"
                : /Version\/\d+.*Safari\//.test(ua)
                  ? "safari"
                  : null;
  // A browser the system has no steps for (Samsung Internet in desktop mode, Safari on Windows) is not named.
  return { system, browser: named && (!system || browsersFor[system].includes(named)) ? named : null };
}

export async function promptInstall() {
  const o = offer;
  // The offer works once.
  offer = null;
  changed();
  // Dismissing the prompt rejects in some browsers.
  await o?.prompt().catch(() => {});
}
