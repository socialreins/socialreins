import { api, readOnce } from "@/lib/auth";
import type { SocialSet } from "@/lib/sets";
import { browserZone, dateFormat } from "@/lib/date-format";

// A slot is primary (the post you most want out) or secondary (the extra). brain says primary when a slot has no kind.
export type SlotKind = "primary" | "secondary";
export const SLOT_KINDS: SlotKind[] = ["primary", "secondary"];
export const kindName = (k: SlotKind) => (k === "primary" ? "Primary" : "Secondary");
// The badge colours of `.tone`: primary the orange of a scheduled post, secondary the blue of a queued one.
export const kindTone = (k: SlotKind) => (k === "primary" ? "scheduled" : "queued");
// A weekly posting time: weekday 0 is Sunday, `time` is HH:MM in the queue's time zone.
export type Slot = { weekday: number; time: string; kind?: SlotKind };
// `next`: the next 10 slot times (ISO, UTC) with no scheduled post of the set; `next_primary` and `next_secondary` the same for one kind.
// Absent from an older brain, which has only primary slots.
export type Queue = { time_zone: string; slots: Slot[]; next: string[]; next_primary?: string[]; next_secondary?: string[] };
export const nextOf = (q: Queue, kind: SlotKind) => (kind === "primary" ? (q.next_primary ?? q.next) : (q.next_secondary ?? []));
export const slotKind = (s: Slot): SlotKind => s.kind ?? "primary";
export const hasKind = (q: Queue, kind: SlotKind) => q.slots.some((s) => slotKind(s) === kind);

const enc = encodeURIComponent;

const queuePath = (setId: string) => `/v1/social-sets/${enc(setId)}/queue`;
export const getQueue = (setId: string) => api<Queue>(queuePath(setId));
// Replaces the zone and every slot; brain answers 422 invalid_time_zone, invalid_slot, duplicate_slot or too_many_slots.
// A primary slot goes without its kind, which is what brain takes it as.
export const saveQueue = (setId: string, q: { time_zone: string; slots: Slot[] }) =>
  api<Queue>(`/v1/social-sets/${enc(setId)}/queue`, "PUT", { ...q, slots: q.slots.map((s) => (s.kind === "secondary" ? s : { weekday: s.weekday, time: s.time })) });

// brain's limit on slots per set.
export const MAX_SLOTS = 50;

// The grid's columns, Monday first, with brain's weekday numbers.
export const DAYS = [
  { weekday: 1, short: "Mon", name: "Monday" },
  { weekday: 2, short: "Tue", name: "Tuesday" },
  { weekday: 3, short: "Wed", name: "Wednesday" },
  { weekday: 4, short: "Thu", name: "Thursday" },
  { weekday: 5, short: "Fri", name: "Friday" },
  { weekday: 6, short: "Sat", name: "Saturday" },
  { weekday: 0, short: "Sun", name: "Sunday" },
];
export const WEEKDAYS = [1, 2, 3, 4, 5];
export const EVERY_DAY = DAYS.map((d) => d.weekday);

// Monday 0 to Sunday 6, so Sunday sorts last like the grid.
const column = (weekday: number) => (weekday + 6) % 7;

// By time, then by day from Monday.
export const sortSlots = (slots: Slot[]) =>
  [...slots].sort((a, b) => a.time.localeCompare(b.time) || column(a.weekday) - column(b.weekday));

// The grid's rows: each distinct time once, earliest first.
export const slotTimes = (slots: Slot[]) => [...new Set(slots.map((s) => s.time))].sort();

export const hasSlot = (slots: Slot[], weekday: number, time: string) => slots.some((s) => s.weekday === weekday && s.time === time);

// `time` on each of `days` as a `kind` slot; one already there takes the new kind.
export const addSlots = (slots: Slot[], time: string, days: number[], kind: SlotKind = "primary") =>
  sortSlots([...slots.filter((s) => s.time !== time || !days.includes(s.weekday)), ...days.map((weekday) => ({ weekday, time, kind }))]);

// Two a day, every day: the first primary, the second secondary.
export const twoADay = (): Slot[] => addSlots(addSlots([], "09:00", EVERY_DAY, "primary"), "17:00", EVERY_DAY, "secondary");

export const removeSlot = (slots: Slot[], slot: Slot) => slots.filter((s) => s.weekday !== slot.weekday || s.time !== slot.time);

export const sameSlots = (a: Slot[], b: Slot[]) => a.length === b.length && a.every((s) => b.some((x) => x.weekday === s.weekday && x.time === s.time && slotKind(x) === slotKind(s)));

// A queue brain has never saved is UTC with no slots: start it in the browser's zone instead.
export const startZone = (q: Queue, browser: string) => (q.time_zone === "UTC" && q.slots.length === 0 ? browser : q.time_zone);
// The set's time zone as the composer uses it: the browser's when its queue can't be read.
// `sets`, when the caller has them, name it already; an older brain leaves it out, so the queue is read, once: Posts waits for the zones.
export async function zoneOf(setId: string, sets: SocialSet[] = []) {
  const browser = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const set = sets.find((s) => s.id === setId);
  // Only whether there is a slot matters here, not which.
  const q = set?.time_zone && typeof set.slot_count === "number" ? { time_zone: set.time_zone, slots: Array<Slot>(set.slot_count), next: [] } : await readOnce<Queue>(queuePath(setId));
  const zone = typeof q === "string" ? browser : startZone(q, browser);
  // A zone this browser's ICU doesn't know would throw in every date call: use the browser's.
  try {
    new Intl.DateTimeFormat(undefined, { timeZone: zone });
    return zone;
  } catch {
    return browser;
  }
}

// Each set's zone as pages place its posts on days and times, read again (`loadZones`) each time a page loads.
export const setZones = new Map<string, string>();
export { browserZone };
export const zoneFor = (setId: string) => setZones.get(setId) ?? browserZone();
export const loadZones = (setIds: Iterable<string>, sets?: SocialSet[]) =>
  Promise.all([...new Set(setIds)].map((id) => zoneOf(id, sets).then((z) => void setZones.set(id, z))));
// A post's time is tagged with its zone ("GMT+6", "EST") only when it is not the browser's.
export const zoneTag = (zone: string, at: Date) =>
  zone === browserZone() ? null : (dateFormat({ timeZone: zone, timeZoneName: "short" }).formatToParts(at).find((p) => p.type === "timeZoneName")?.value ?? zone);

// Every IANA zone the browser knows, with UTC and `extra` (the saved one) in case it is missing.
export function timeZones(extra: string) {
  const all = Intl.supportedValuesOf("timeZone");
  return [...new Set([...all, "UTC", extra])].sort();
}

// An ISO time as a day and time in `zone`, e.g. "Thu 19 Nov, 09:00" in en-GB.
export const slotTime = (iso: string, zone: string, locale?: string) =>
  new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: zone }).format(new Date(iso));
