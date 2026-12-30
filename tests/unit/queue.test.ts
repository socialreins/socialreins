import { afterEach, describe, expect, it, vi } from "vitest";
import { apiUrl } from "@/lib/waitlist";
import { addSlots, browserZone, getQueue, saveQueue, DAYS, EVERY_DAY, removeSlot, sameSlots, slotTime, slotTimes, sortSlots, startZone, timeZones, twoADay, WEEKDAYS, zoneOf, zoneTag } from "@/lib/queue";

describe("queue slots", () => {
  it("sorts by time, then Monday first with Sunday last", () => {
    const slots = [
      { weekday: 0, time: "09:00" },
      { weekday: 3, time: "08:30" },
      { weekday: 1, time: "09:00" },
      { weekday: 6, time: "09:00" },
    ];
    expect(sortSlots(slots)).toEqual([
      { weekday: 3, time: "08:30" },
      { weekday: 1, time: "09:00" },
      { weekday: 6, time: "09:00" },
      { weekday: 0, time: "09:00" },
    ]);
    expect(slotTimes(slots)).toEqual(["08:30", "09:00"]);
  });

  it("maps the Mon..Sun columns to brain's weekdays, 0 being Sunday", () => {
    expect(DAYS.map((d) => d.weekday)).toEqual([1, 2, 3, 4, 5, 6, 0]);
    expect(DAYS[6]).toMatchObject({ weekday: 0, name: "Sunday" });
    expect(WEEKDAYS).toEqual([1, 2, 3, 4, 5]);
    expect(EVERY_DAY).toHaveLength(7);
  });

  it("adds a time on chosen days without duplicates, and removes one", () => {
    const one = [{ weekday: 1, time: "09:00" }];
    const added = addSlots(one, "09:00", [0, 1, 2]);
    expect(added).toEqual([
      { weekday: 1, time: "09:00", kind: "primary" },
      { weekday: 2, time: "09:00", kind: "primary" },
      { weekday: 0, time: "09:00", kind: "primary" },
    ]);
    expect(removeSlot(added, { weekday: 2, time: "09:00" })).toEqual([
      { weekday: 1, time: "09:00", kind: "primary" },
      { weekday: 0, time: "09:00", kind: "primary" },
    ]);
    expect(sameSlots(added, [...added].reverse())).toBe(true);
    expect(sameSlots(added, one)).toBe(false);
  });

  it("gives a slot a kind, lets a time change its kind, and starts two a day", () => {
    const later = addSlots(addSlots([], "09:00", [1, 2]), "09:00", [2], "secondary");
    expect(later).toEqual([
      { weekday: 1, time: "09:00", kind: "primary" },
      { weekday: 2, time: "09:00", kind: "secondary" },
    ]);
    // A slot with no kind is primary, so a queue saved before kinds equals the same one with them.
    expect(sameSlots([{ weekday: 1, time: "09:00" }], [{ weekday: 1, time: "09:00", kind: "primary" }])).toBe(true);
    expect(sameSlots([{ weekday: 1, time: "09:00" }], [{ weekday: 1, time: "09:00", kind: "secondary" }])).toBe(false);
    const two = twoADay();
    expect(two).toHaveLength(14);
    expect(two.filter((x) => x.kind === "secondary").every((x) => x.time === "17:00")).toBe(true);
  });
});

describe("queue zones", () => {
  it("starts an unsaved UTC queue in the browser's zone and keeps a saved one", () => {
    expect(startZone({ time_zone: "UTC", slots: [], next: [] }, "Asia/Dhaka")).toBe("Asia/Dhaka");
    expect(startZone({ time_zone: "UTC", slots: [{ weekday: 1, time: "09:00" }], next: [] }, "Asia/Dhaka")).toBe("UTC");
    expect(startZone({ time_zone: "Europe/Berlin", slots: [], next: [] }, "Asia/Dhaka")).toBe("Europe/Berlin");
  });

  it("lists IANA zones with UTC and the saved one", () => {
    const zones = timeZones("Etc/GMT+5");
    expect(zones).toContain("UTC");
    expect(zones).toContain("Europe/Berlin");
    expect(zones).toContain("Etc/GMT+5");
    expect(new Set(zones).size).toBe(zones.length);
  });

  it("formats a slot in the queue's zone", () => {
    expect(slotTime("2026-11-19T03:00:00Z", "Asia/Dhaka", "en-GB")).toBe("Thu 19 Nov, 09:00");
    expect(slotTime("2026-11-19T03:00:00Z", "UTC", "en-GB")).toBe("Thu 19 Nov, 03:00");
  });
});

describe("queue calls", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("reads and replaces a set's queue", async () => {
    const q = { time_zone: "UTC", slots: [], next: [] };
    const fetch = vi.fn(async () => Response.json(q));
    vi.stubGlobal("fetch", fetch);
    expect(await getQueue("s 1")).toEqual(q);
    await saveQueue("s1", { time_zone: "Asia/Dhaka", slots: [{ weekday: 1, time: "09:00" }] });
    const [url, init] = fetch.mock.calls[1] as unknown as [string, RequestInit];
    expect((fetch.mock.calls[0] as unknown as [string])[0]).toBe(`${apiUrl}/v1/social-sets/s%201/queue`);
    expect(url).toBe(`${apiUrl}/v1/social-sets/s1/queue`);
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body as string)).toEqual({ time_zone: "Asia/Dhaka", slots: [{ weekday: 1, time: "09:00" }] });
  });

  it("passes brain's validation codes through", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: "too_many_slots" }, { status: 422 })));
    expect(await saveQueue("s1", { time_zone: "UTC", slots: [] })).toBe("too_many_slots");
  });
});

describe("zoneOf", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("is the set's zone, and the browser's for a zone it does not know", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ time_zone: "Asia/Dhaka", slots: [{ weekday: 1, time: "09:00" }], next: [] })));
    expect(await zoneOf("s1")).toBe("Asia/Dhaka");
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ time_zone: "Not/AZone", slots: [{ weekday: 1, time: "09:00" }], next: [] })));
    expect(await zoneOf("s1")).toBe(browserZone());
  });

  it("comes from the set list without reading the queue, by the same rules", async () => {
    const fetch = vi.fn(async () => Response.json({ time_zone: "Asia/Tokyo", slots: [{ weekday: 1, time: "09:00" }], next: [] }));
    vi.stubGlobal("fetch", fetch);
    const set = (id: string, time_zone?: string | null, slot_count?: number | null) =>
      ({ id, name: id, is_default: false, account_ids: [], account_count: 0, created_at: "2026-11-01T10:00:00Z", deleted_at: null, time_zone, slot_count });
    const sets = [set("dhaka", "Asia/Dhaka", 0), set("never", "UTC", 0), set("utc", "UTC", 7), set("odd", "Not/AZone", 7), set("old"), set("gone", null, null)];
    expect(await zoneOf("dhaka", sets)).toBe("Asia/Dhaka");
    expect(await zoneOf("never", sets)).toBe(browserZone());
    expect(await zoneOf("utc", sets)).toBe("UTC");
    expect(await zoneOf("odd", sets)).toBe(browserZone());
    expect(fetch).not.toHaveBeenCalled();
    // An older brain, a deleted set and a set not in the list: the queue says it.
    for (const id of ["old", "gone", "elsewhere"]) expect(await zoneOf(id, sets)).toBe("Asia/Tokyo");
    expect(fetch).toHaveBeenCalledTimes(3);
  });
});

describe("zoneTag", () => {
  const d = new Date("2026-11-12T10:00:00Z");
  it("is null in the browser's zone and a short name elsewhere", () => {
    expect(zoneTag(browserZone(), d)).toBeNull();
    expect(zoneTag(browserZone() === "Asia/Dhaka" ? "UTC" : "Asia/Dhaka", d)).toMatch(/^(UTC|GMT\+6)$/);
  });
});
