// Date formatters, kept: building one costs 10 to 30 times using it, and lists and conversations format a time per row on every
// render. For text drawn many times over; a single date on a page is fine with toLocaleString.

const KEEP = 100;
const kept = new Map<string, Intl.DateTimeFormat | Intl.RelativeTimeFormat>();

// The browser's language and zone, read again at most once a second. A laptop can change zone with the tab open, and a formatter
// made without a zone stays in the old one, so a change drops them all.
let here = { locale: "", timeZone: "" };
let readAt = -Infinity;
function browser() {
  const now = Date.now();
  if (Math.abs(now - readAt) >= 1000) {
    readAt = now;
    const { locale, timeZone } = Intl.DateTimeFormat().resolvedOptions();
    if (locale !== here.locale || timeZone !== here.timeZone) {
      here = { locale, timeZone };
      kept.clear();
    }
  }
  return here;
}
export const browserZone = () => browser().timeZone;

function keep<T extends Intl.DateTimeFormat | Intl.RelativeTimeFormat>(key: string, make: () => T): T {
  browser();
  const known = kept.get(key);
  if (known) return known as T;
  const made = make();
  // Bounded: the oldest makes room.
  if (kept.size >= KEEP) kept.delete(kept.keys().next().value!);
  kept.set(key, made);
  return made;
}

export const dateFormat = (options: Intl.DateTimeFormatOptions, locale?: string) =>
  keep(`${locale ?? ""} ${JSON.stringify(options)}`, () => new Intl.DateTimeFormat(locale, options));

// What `at.toLocaleString(locale, options)` gives, "Invalid Date" included. Name at least one date or time part in `options`: with
// none, toLocaleString adds its own.
export const dateText = (at: Date, options: Intl.DateTimeFormatOptions, locale?: string) =>
  Number.isNaN(at.getTime()) ? "Invalid Date" : dateFormat(options, locale).format(at);

export const relativeFormat = () => keep("relative", () => new Intl.RelativeTimeFormat(undefined, { numeric: "auto" }));
