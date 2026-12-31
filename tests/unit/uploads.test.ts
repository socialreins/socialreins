import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setTabTeam } from "@/lib/auth";
import { isStorageFull, storageFullText, storageText, uploadFile, type StorageFull } from "@/lib/uploads";

afterEach(() => vi.unstubAllGlobals());

describe("upload storage in words", () => {
  it("says bytes in the units brain's budgets use", () => {
    expect(storageText(0)).toBe("0 bytes");
    expect(storageText(1)).toBe("1 byte");
    expect(storageText(64)).toBe("64 bytes");
    expect(storageText(1024)).toBe("1 KB");
    expect(storageText(1024 ** 2)).toBe("1 MB");
    expect(storageText(100_000_000)).toBe("95.4 MB");
    expect(storageText(1024 ** 3)).toBe("1 GB");
    // The default budget, and a team a bit past it.
    expect(storageText(5 * 1024 ** 3)).toBe("5 GB");
    expect(storageText(1288490189)).toBe("1.2 GB");
    expect(storageText(1_099_511_627_776)).toBe("1024 GB");
  });

  it("says what a full team means, with both numbers", () => {
    expect(storageFullText({ error: "storage_limit", used: 1288490189, budget: 5 * 1024 ** 3 })).toBe(
      "this team's upload storage is full (1.2 GB of 5 GB). An admin can raise it, or add a link in the Library instead.",
    );
  });

  it("tells a full answer from a code", () => {
    const full: StorageFull = { error: "storage_limit", used: 1, budget: 2 };
    expect(isStorageFull(full)).toBe(true);
    expect(isStorageFull("storage_limit")).toBe(false);
    expect(isStorageFull("media_too_large")).toBe(false);
    expect(isStorageFull("error")).toBe(false);
  });

  it("keeps brain's numbers on a 413, and its code otherwise", async () => {
    const answer = (status: number, body: unknown) => {
      class Fake {
        upload = { onprogress: null as null | (() => void) };
        status = 0;
        responseText = "";
        withCredentials = false;
        onload: null | (() => void) = null;
        onerror: null | (() => void) = null;
        onabort: null | (() => void) = null;
        open() {}
        setRequestHeader() {}
        abort() {}
        send() {
          this.status = status;
          this.responseText = JSON.stringify(body);
          this.onload?.();
        }
      }
      vi.stubGlobal("XMLHttpRequest", Fake);
    };
    answer(413, { error: "storage_limit", used: 1288490189, budget: 5 * 1024 ** 3 });
    expect(await uploadFile(new Blob(["x"]))).toEqual({
      error: "storage_limit",
      used: 1288490189,
      budget: 5 * 1024 ** 3,
    });
    answer(413, { error: "media_too_large" });
    expect(await uploadFile(new Blob(["x"]))).toBe("media_too_large");
    // A 413 with no usable numbers is still the code, never a half answer.
    answer(413, { error: "storage_limit" });
    expect(await uploadFile(new Blob(["x"]))).toBe("storage_limit");
  });
});

describe("the upload queue", () => {
  // Every request made, in order; a test answers each by hand.
  type Sent = { file: Blob; team?: string; answer: (status: number, body: unknown) => void; aborted: boolean };
  let sent: Sent[] = [];
  beforeEach(() => {
    sent = [];
    vi.useFakeTimers();
    class Fake {
      upload = {};
      status = 0;
      responseText = "";
      headers: Record<string, string> = {};
      onload = () => {};
      onabort = () => {};
      mine?: Sent;
      open() {}
      setRequestHeader(name: string, value: string) {
        this.headers[name] = value;
      }
      abort() {
        this.mine!.aborted = true;
        this.onabort();
      }
      send(file: Blob) {
        const answer = (status: number, body: unknown) => {
          this.status = status;
          this.responseText = JSON.stringify(body);
          this.onload();
        };
        this.mine = { file, team: this.headers["X-Team"], answer, aborted: false };
        sent.push(this.mine);
      }
    }
    vi.stubGlobal("XMLHttpRequest", Fake);
  });
  afterEach(() => {
    setTabTeam(null);
    vi.useRealTimers();
  });
  const settle = () => vi.advanceTimersByTimeAsync(0);
  const files = Array.from({ length: 5 }, (_, i) => new Blob([`${i}`]));
  const up = (n: number) => ({ id: `u${n}`, url: `https://brain.test/media/${n}.png`, content_type: "image/png", size: 1 });
  const busy = { error: "uploads_in_progress" };

  it("sends three at a time, the rest in turn, each to the team it was picked in", async () => {
    setTabTeam("one");
    const all = files.map((f) => uploadFile(f));
    await settle();
    expect(sent.map((s) => s.file)).toEqual(files.slice(0, 3));
    setTabTeam("two");
    sent[1]!.answer(201, up(1));
    await settle();
    expect(sent.map((s) => s.file)).toEqual(files.slice(0, 4));
    // One that failed gives its place on as well.
    sent[0]!.answer(500, { error: "internal" });
    await settle();
    expect(sent).toHaveLength(5);
    [2, 3, 4].forEach((n) => sent[n]!.answer(201, up(n)));
    expect(await Promise.all(all)).toEqual(["error", up(1), up(2), up(3), up(4)]);
    expect(sent.map((s) => s.team)).toEqual(Array(5).fill("one"));
  });

  it("lets go of a cancelled file, waiting or running", async () => {
    const stops = files.map(() => new AbortController());
    const all = files.map((f, i) => uploadFile(f, undefined, stops[i]!.signal));
    await settle();
    stops[3]!.abort();
    expect(await all[3]).toBe("error");
    expect(sent).toHaveLength(3);
    stops[0]!.abort();
    await settle();
    expect(sent[0]!.aborted).toBe(true);
    // The cancelled fourth file is skipped.
    expect(sent.map((s) => s.file)).toEqual([files[0], files[1], files[2], files[4]]);
    // Leaving the page cancels them all at once: nothing else starts, and the places are free again.
    const later = [new AbortController(), new AbortController()];
    const rest = later.map((c) => uploadFile(files[0]!, undefined, c.signal));
    [...stops, ...later].forEach((c) => c.abort());
    await Promise.all([...all, ...rest]);
    expect(sent).toHaveLength(4);
    const next = files.slice(0, 3).map((f) => uploadFile(f));
    await settle();
    expect(sent).toHaveLength(7);
    sent.slice(4).forEach((s, n) => s.answer(201, up(n)));
    await Promise.all(next);
  });

  it("waits and tries again while others are uploading, and gives up after two minutes", async () => {
    const shares: number[] = [];
    const first = uploadFile(files[0]!, (n) => shares.push(n));
    await settle();
    sent[0]!.answer(429, busy);
    await settle();
    expect(sent).toHaveLength(1);
    expect(shares).toEqual([0]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(sent.map((s) => s.file)).toEqual([files[0], files[0]]);
    sent[1]!.answer(201, up(1));
    expect(await first).toEqual(up(1));

    sent = [];
    let end: unknown;
    void uploadFile(files[1]!).then((r) => (end = r));
    await settle();
    for (let n = 0; end === undefined && n < 50; n++) {
      sent.at(-1)!.answer(429, busy);
      await vi.advanceTimersByTimeAsync(30_000);
    }
    expect(end).toBe("uploads_in_progress");
    expect(sent).toHaveLength(9);
  });

  it("does not wait by itself on any other refusal, and stops waiting when cancelled", async () => {
    const limited = uploadFile(files[0]!);
    await settle();
    sent[0]!.answer(429, { error: "rate_limited" });
    expect(await limited).toBe("rate_limited");
    const stop = new AbortController();
    const waiting = uploadFile(files[1]!, undefined, stop.signal);
    await settle();
    sent[1]!.answer(429, busy);
    await settle();
    stop.abort();
    expect(await waiting).toBe("error");
    await vi.advanceTimersByTimeAsync(300_000);
    expect(sent).toHaveLength(2);
  });
});
