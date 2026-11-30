import { afterEach, describe, expect, it, vi } from "vitest";
import { browsersFor, detectDevice, installMode, promptInstall, runsInstalled, watchInstall } from "@/lib/install";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const MAC_SAFARI = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15";
const MAC_CHROME = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
const EDGE = MAC_CHROME + " Edg/126.0.0.0";
const FIREFOX = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14.5; rv:127.0) Gecko/20100101 Firefox/127.0";
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36";
const SAMSUNG = "Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36";

// `modes` are the display modes that match; `standalone` is iOS's home screen flag.
const env = (o: { modes?: string[]; standalone?: boolean; stored?: string } = {}) => {
  vi.stubGlobal("navigator", { userAgent: MAC_CHROME, maxTouchPoints: 0, standalone: o.standalone });
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: (o.modes ?? []).some((m) => q.includes(m)) }));
  vi.stubGlobal("localStorage", { getItem: () => o.stored ?? null, setItem: vi.fn() });
};

afterEach(() => vi.unstubAllGlobals());

const WIN_CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
const LINUX_CHROME = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

describe("detectDevice", () => {
  const of = (ua: string, o: { platform?: string; touch?: number; brave?: boolean } = {}) => {
    const d = detectDevice({ ua, ...o });
    return `${d.system} ${d.browser}`;
  };

  it("names the system and the browser", () => {
    expect(of(MAC_SAFARI)).toBe("macos safari");
    expect(of(MAC_CHROME)).toBe("macos chrome");
    expect(of(FIREFOX)).toBe("macos firefox");
    expect(of(WIN_CHROME)).toBe("windows chrome");
    expect(of("Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:143.0) Gecko/20100101 Firefox/143.0")).toBe("windows firefox");
    expect(of(LINUX_CHROME)).toBe("linux chrome");
    expect(of("Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36")).toBe("linux chrome");
    expect(of(ANDROID)).toBe("android chrome");
    expect(of("Mozilla/5.0 (Android 14; Mobile; rv:127.0) Gecko/127.0 Firefox/127.0")).toBe("android firefox");
    expect(of(IPHONE)).toBe("ios safari");
  });

  it("takes a Mac with a touch screen for an iPad, by the user agent or the platform", () => {
    expect(of(MAC_SAFARI, { touch: 5 })).toBe("ios safari");
    expect(of(MAC_SAFARI, { platform: "MacIntel", touch: 5 })).toBe("ios safari");
    expect(of("Mozilla/5.0 AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15", { platform: "MacIntel", touch: 5 })).toBe("ios safari");
    expect(of(MAC_SAFARI, { platform: "MacIntel", touch: 0 })).toBe("macos safari");
  });

  it("tells the browsers that call themselves Chrome apart", () => {
    expect(of(EDGE)).toBe("macos edge");
    expect(of(WIN_CHROME + " Edg/126.0.0.0")).toBe("windows edge");
    expect(of(ANDROID + " EdgA/126.0.0.0")).toBe("android edge");
    expect(of(SAMSUNG)).toBe("android samsung");
    expect(of(WIN_CHROME, { brave: true })).toBe("windows chromium");
    expect(of(ANDROID, { brave: true })).toBe("android chromium");
    expect(of(WIN_CHROME + " OPR/112.0.0.0")).toBe("windows chromium");
    expect(of(LINUX_CHROME + " Vivaldi/6.8")).toBe("linux chromium");
  });

  it("names the iOS browsers, which all carry Safari's tokens", () => {
    expect(of(IPHONE.replace("Version/17.5", "CriOS/126.0.0.0"))).toBe("ios chrome");
    expect(of(IPHONE + " EdgiOS/126.0.0.0")).toBe("ios edge");
    expect(of(IPHONE + " FxiOS/127.0")).toBe("ios firefox");
  });

  it("names the browser inside another app, which looks like Safari on iOS and Chrome on Android", () => {
    const ios = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";
    const android = "Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/UQ1A.240205.004; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0.6478.134 Mobile Safari/537.36";
    for (const app of [
      " Instagram 339.0.3.12.91 (iPhone15,2; iOS 17_5_1; en_US; en; scale=3.00; 1179x2556; 619461904)",
      " [FBAN/FBIOS;FBAV/471.0.0.42.103;FBBV/619461904;FBDV/iPhone15,2;FBMD/iPhone;FBSN/iOS;FBSV/17.5.1;FBSS/3;FBID/phone;FBLC/en_US;FBOP/5;FBRV/621032913]",
      " [LinkedInApp]/9.29.8962",
      " musical_ly_35.1.0 JsSdk/2.0 NetType/WIFI Channel/App Store ByteLocale/en Region/US BytedanceWebview/d8a21c6",
      " Barcelona 339.0.3.12.91 (iPhone15,2; iOS 17_5_1; en_US; en; scale=3.00; 1179x2556; 619461904)",
    ])
      expect(of(ios + app), app).toBe("ios inapp");
    for (const app of [
      " Instagram 339.0.0.30.105 Android (34/14; 420dpi; 1080x2400; Google/google; Pixel 8; shiba; shiba; en_US; 619461904)",
      " [FB_IAB/FB4A;FBAV/471.0.0.42.103;]",
      " [LinkedInApp]/4.1.960",
      " musical_ly_2023501030 JsSdk/1.0 NetType/WIFI Channel/googleplay AppName/musical_ly app_version/35.1.3 ByteLocale/en BytedanceWebview/d8a21c6",
      " Barcelona 339.0.0.30.105 Android (34/14; 420dpi; 1080x2400; Google/google; Pixel 8; shiba; shiba; en_US; 619461904)",
      // Any other app's WebView says only `; wv)`.
      "",
    ])
      expect(of(android + app), app).toBe("android inapp");
    // The real browsers are not taken for one, and a desktop never is.
    expect(of(IPHONE)).toBe("ios safari");
    expect(of(ANDROID)).toBe("android chrome");
    expect(of(SAMSUNG)).toBe("android samsung");
    expect(of(MAC_SAFARI + " Instagram")).toBe("macos safari");
  });

  it("falls back to the platform, and to nothing when it cannot tell", () => {
    expect(of("Mozilla/5.0 Chrome/126.0.0.0", { platform: "Win32" })).toBe("windows chrome");
    expect(of("Mozilla/5.0", { platform: "Linux x86_64" })).toBe("linux null");
    expect(of("curl/8")).toBe("null null");
    // A browser the system has no steps for is not named: Samsung Internet in desktop mode says Linux.
    expect(of(LINUX_CHROME.replace("Chrome/", "SamsungBrowser/25.0 Chrome/"))).toBe("linux null");
  });
});

describe("browsersFor", () => {
  it("offers each system the browsers that run on it, the usual one first", () => {
    expect(browsersFor).toEqual({
      ios: ["safari", "chrome", "edge", "firefox", "inapp"],
      android: ["chrome", "samsung", "edge", "firefox", "chromium", "inapp"],
      macos: ["safari", "chrome", "edge", "chromium", "firefox"],
      windows: ["chrome", "edge", "chromium", "firefox"],
      linux: ["chrome", "edge", "chromium", "firefox"],
    });
    // Safari is on Apple systems only, Samsung Internet on Android only.
    for (const s of ["android", "windows", "linux"] as const) expect(browsersFor[s]).not.toContain("safari");
    for (const s of ["ios", "macos", "windows", "linux"] as const) expect(browsersFor[s]).not.toContain("samsung");
  });
});

describe("installMode", () => {
  it("is never offered inside the installed app, in any display mode or on the iOS home screen", () => {
    for (const m of ["standalone", "window-controls-overlay", "minimal-ui"]) {
      env({ modes: [m] });
      expect(runsInstalled(), m).toBe(true);
      expect(installMode(), m).toBe("none");
    }
    env({ standalone: true });
    expect(installMode()).toBe("none");
    env({ modes: ["browser"] });
    expect(installMode()).toBe("steps");
  });

  it("is not offered in a tab once this device installed it", () => {
    env({ stored: "1" });
    expect(installMode()).toBe("none");
  });

  it("offers the browser's prompt once beforeinstallprompt fired, only once, and stops after appinstalled", async () => {
    const handlers: Record<string, (e: Event) => void> = {};
    vi.stubGlobal("addEventListener", (name: string, f: (e: Event) => void) => (handlers[name] = f));
    env();
    watchInstall();
    const prompt = vi.fn().mockResolvedValue(undefined);
    const preventDefault = vi.fn();
    const removeItem = vi.fn();
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: vi.fn(), removeItem });
    handlers.beforeinstallprompt({ prompt, preventDefault } as unknown as Event);
    expect(preventDefault).toHaveBeenCalled();
    expect(removeItem).toHaveBeenCalledWith("app-installed");
    expect(installMode()).toBe("prompt");
    await promptInstall();
    expect(prompt).toHaveBeenCalledOnce();
    expect(installMode()).toBe("steps");
    await promptInstall();
    expect(prompt).toHaveBeenCalledOnce();
    const setItem = vi.fn();
    vi.stubGlobal("localStorage", { getItem: () => null, setItem });
    handlers.appinstalled(new Event("appinstalled"));
    expect(setItem).toHaveBeenCalledWith("app-installed", "1");
  });
});
