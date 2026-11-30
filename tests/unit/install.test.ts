import { afterEach, describe, expect, it, vi } from "vitest";
import { browserOf, installMode, promptInstall, runsInstalled, watchInstall } from "@/lib/install";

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

describe("browserOf", () => {
  it("names the browser the steps are written for", () => {
    expect(browserOf(MAC_SAFARI)).toBe("safari");
    expect(browserOf(MAC_SAFARI, 5)).toBe("ios");
    expect(browserOf(IPHONE)).toBe("ios");
    expect(browserOf(IPHONE + " FxiOS/127.0")).toBe("ios");
    expect(browserOf(MAC_CHROME)).toBe("chrome");
    expect(browserOf(EDGE)).toBe("edge");
    expect(browserOf(FIREFOX)).toBe("firefox");
    expect(browserOf(ANDROID)).toBe("android-chrome");
    expect(browserOf(SAMSUNG)).toBe("samsung");
    expect(browserOf("Mozilla/5.0 (Android 14; Mobile; rv:127.0) Gecko/127.0 Firefox/127.0")).toBe("android-chrome");
    expect(browserOf("curl/8")).toBeNull();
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
