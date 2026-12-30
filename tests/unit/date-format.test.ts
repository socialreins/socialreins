import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { browserZone, dateFormat, dateText, relativeFormat } from "@/lib/date-format";
import { zoneTag } from "@/lib/queue";

const home = process.env.TZ;
let now = Date.parse("2026-11-01T00:00:00Z");
// The browser's zone moves to `tz`, and the second after which it is read again goes by.
const moveTo = (tz: string | undefined) => {
  if (tz === undefined) delete process.env.TZ;
  else process.env.TZ = tz;
  vi.setSystemTime((now += 2000));
};
beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now }));
afterEach(() => {
  moveTo(home);
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const LOCALES = [undefined, "en-US", "en-GB", "de-DE", "fr-FR", "ar-EG", "bn-BD", "ja-JP", "th-TH", "fa-IR"];
const ZONES = ["UTC", "Europe/Berlin", "America/New_York", "Asia/Dhaka", "Asia/Kathmandu", "Australia/Lord_Howe", "Pacific/Apia"];
const OPTIONS: Intl.DateTimeFormatOptions[] = [
  { dateStyle: "medium", timeStyle: "short" },
  { timeStyle: "short" },
  { weekday: "long", day: "numeric", month: "long" },
];
// Both sides of the changes to and from summer time in Berlin, New York and Lord Howe, and of a new year.
const TIMES = ["2026-03-29T00:59:59Z", "2026-03-29T01:00:00Z", "2026-10-25T00:30:00Z", "2026-10-25T01:30:00Z", "2026-03-08T06:59:00Z", "2026-03-08T07:00:00Z", "2026-11-01T05:30:00Z", "2026-11-01T06:30:00Z", "2026-10-03T15:29:00Z", "2026-10-03T15:30:00Z", "2026-12-31T23:59:59Z"].map((t) => new Date(t));

describe("dateText", () => {
  it("is what toLocaleString gives, in every locale and zone, over the changes to and from summer time", () => {
    for (const locale of LOCALES)
      for (const timeZone of ZONES)
        for (const o of OPTIONS)
          for (const at of TIMES) expect(dateText(at, { ...o, timeZone }, locale)).toBe(at.toLocaleString(locale, { ...o, timeZone }));
  });

  it("is what toLocaleTimeString and toLocaleDateString give for the parts the pages ask for", () => {
    for (const at of TIMES) {
      expect(dateText(at, OPTIONS[1]!)).toBe(at.toLocaleTimeString(undefined, OPTIONS[1]));
      expect(dateText(at, OPTIONS[2]!)).toBe(at.toLocaleDateString(undefined, OPTIONS[2]));
    }
  });

  it("says Invalid Date instead of throwing, as toLocaleString does", () => {
    expect(dateText(new Date("nonsense"), OPTIONS[0]!)).toBe(new Date("nonsense").toLocaleString(undefined, OPTIONS[0]));
  });

  it("follows the browser to another zone while the page is open", () => {
    const at = new Date("2026-03-29T01:30:00Z");
    for (const tz of ["Europe/Berlin", "Asia/Dhaka", "America/New_York"]) {
      moveTo(tz);
      expect(browserZone()).toBe(tz);
      expect(dateText(at, OPTIONS[0]!)).toBe(at.toLocaleString(undefined, OPTIONS[0]));
      expect(zoneTag(tz, at)).toBeNull();
    }
    expect(zoneTag("Europe/Berlin", at)).toBe("GMT+2");
  });
});

describe("the kept formatters", () => {
  it("are built once per locale, zone and options", () => {
    expect(dateFormat({ timeStyle: "short", timeZone: "UTC" })).toBe(dateFormat({ timeStyle: "short", timeZone: "UTC" }));
    expect(relativeFormat()).toBe(relativeFormat());
    const seen = [dateFormat({ timeStyle: "short", timeZone: "UTC" }), dateFormat({ timeStyle: "short", timeZone: "Asia/Dhaka" }), dateFormat({ dateStyle: "short", timeZone: "UTC" }), dateFormat({ timeStyle: "short", timeZone: "UTC" }, "de-DE")];
    expect(new Set(seen).size).toBe(4);
  });

  it("are bounded: the oldest is dropped, and built again when asked for", () => {
    const o = (n: number) => ({ timeStyle: "short" as const, timeZone: Intl.supportedValuesOf("timeZone")[n]! });
    const first = dateFormat(o(0));
    for (let n = 1; n <= 100; n++) dateFormat(o(n));
    const last = dateFormat(o(100));
    expect(dateFormat(o(100))).toBe(last);
    expect(dateFormat(o(0))).not.toBe(first);
  });
});
