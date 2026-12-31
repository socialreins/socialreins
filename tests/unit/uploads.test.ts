import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setTabTeam } from "@/lib/auth";
import { isStorageFull, storageFullText, storageText, uploadFile as upload, type StorageFull } from "@/lib/uploads";

// As the composer sends a file: with a Retry.
const uploadFile = (file: Blob, onProgress?: (sent: number) => void, signal?: AbortSignal) => upload(file, true, onProgress, signal);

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

  it("waits for the next brain when this one is about to stop", async () => {
    const first = uploadFile(files[0]!);
    await settle();
    sent[0]!.answer(503, { error: "restarting" });
    await vi.advanceTimersByTimeAsync(1000);
    expect(sent).toHaveLength(2);
    sent[1]!.answer(201, up(1));
    expect(await first).toEqual(up(1));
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

describe("a larger file, in parts", () => {
  // A small brain: takes the parts, puts them together, and does what a test tells it to first.
  type Req = { method: string; path: string; team?: string };
  let log: Req[] = [];
  let open: Map<string, { size: number; parts: Map<number, Blob> }>;
  let act: (r: Req) => number | "hang" | undefined;
  // Why brain takes no whole file now, if it does not.
  let refuse: () => { error: string } | undefined;
  let made: Blob | undefined;
  let dropped: string[] = [];
  const part = 5_000_001;
  // Every four bytes tell their place, so a part in the wrong place shows.
  const bytes = new Uint8Array(Uint32Array.from({ length: part }, (_, i) => i).buffer);
  const video = (size: number) => new Blob([bytes.subarray(0, size)]);
  const same = async (a: Blob, b: Blob) => Buffer.from(await a.arrayBuffer()).equals(Buffer.from(await b.arrayBuffer()));
  const up = { id: "done", url: "https://brain.test/media/1.mp4", content_type: "video/mp4", size: 1 };

  function brain({ method, path }: Req, body: Blob | string | null): [number, unknown] {
    if (path === "") return refuse() ? [refuse()!.error === "storage_limit" || refuse()!.error === "media_too_large" ? 413 : 429, refuse()] : [201, up];
    if (path === "/parts") {
      const id = `u${log.length}`;
      open.set(id, { size: JSON.parse(body as string).size, parts: new Map() });
      return [201, { id, part_size: part }];
    }
    const [, id, , n] = path.split("/");
    const u = open.get(id!);
    if (!u) return [404, { error: "not_found" }];
    if (method === "PUT") {
      u.parts.set(Number(n), body as Blob);
      return [204, null];
    }
    made = new Blob([...u.parts].sort(([a], [b]) => a - b).map(([, b]) => b));
    return [201, up];
  }

  beforeEach(() => {
    vi.useFakeTimers();
    log = [];
    dropped = [];
    open = new Map();
    made = undefined;
    act = () => undefined;
    refuse = () => undefined;
    class Fake {
      upload: { onprogress?: (e: unknown) => void } = {};
      status = 0;
      responseText = "";
      req: Req = { method: "", path: "" };
      onload = () => {};
      onabort = () => {};
      onerror = () => {};
      open(method: string, url: string) {
        this.req = { method, path: url.split("/v1/uploads")[1]! };
      }
      setRequestHeader(name: string, value: string) {
        if (name === "X-Team") this.req.team = value;
      }
      abort() {
        this.onabort();
      }
      send(body: Blob | string | null) {
        log.push(this.req);
        const does = act(this.req);
        if (does === "hang") return;
        setTimeout(() => {
          if (does === 0) return this.onerror();
          const [status, json] = does ? [does, { error: does === 429 ? "uploads_in_progress" : "x" }] : brain(this.req, body);
          if (body instanceof Blob) this.upload.onprogress?.({ lengthComputable: true, loaded: body.size, total: body.size });
          this.status = status;
          this.responseText = JSON.stringify(json);
          this.onload();
        }, 10);
      }
    }
    vi.stubGlobal("XMLHttpRequest", Fake);
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      expect(init).toMatchObject({ method: "DELETE", keepalive: true });
      dropped.push(url.split("/").at(-1)!);
      open.delete(dropped.at(-1)!);
    });
  });
  afterEach(() => {
    setTabTeam(null);
    vi.useRealTimers();
  });
  const said = () => log.map((r) => `${r.method} ${r.path.replace(/u\d+/, "id")}`);
  const after = async <T,>(p: Promise<T>) => {
    await vi.runAllTimersAsync();
    return p;
  };

  it("sends a small file in one request, as ever", async () => {
    expect(await after(uploadFile(video(10_000_000)))).toEqual(up);
    expect(said()).toEqual(["POST "]);
  });

  it("puts a larger one together byte for byte, for the team it was picked in", async () => {
    setTabTeam("one");
    const file = video(part * 2 + 5);
    const shares: number[] = [];
    const sending = uploadFile(file, (n) => shares.push(n));
    setTabTeam("two");
    expect(await after(sending)).toEqual(up);
    expect(said()).toEqual(["POST /parts", "PUT /id/parts/0", "PUT /id/parts/1", "PUT /id/parts/2", "POST /id/finish"]);
    expect(new Set(log.map((r) => r.team))).toEqual(new Set(["one"]));
    expect(await same(made!, file)).toBe(true);
    expect(shares.at(-1)).toBe(1);
    expect(shares).toEqual([...shares].sort((a, b) => a - b));
    expect(dropped).toEqual([]);
  });

  it("goes back to one request with a brain that has no parts", async () => {
    for (const status of [404, 405]) {
      log = [];
      act = (r) => (r.path === "/parts" ? status : undefined);
      expect(await after(uploadFile(video(part * 2)))).toEqual(up);
      expect(said()).toEqual(["POST /parts", "POST "]);
    }
  });

  it("sends only the part again whose line dropped, or that brain could not take", async () => {
    for (const status of [0, 400, 429, 502]) {
      log = [];
      let fail = true;
      act = (r) => (r.path.endsWith("/parts/1") && fail ? ((fail = false), status) : undefined);
      const file = video(part * 3);
      expect(await after(uploadFile(file))).toEqual(up);
      expect(said().filter((r) => r.startsWith("PUT")).sort()).toEqual(["PUT /id/parts/0", "PUT /id/parts/1", "PUT /id/parts/1", "PUT /id/parts/2"]);
      expect(await same(made!, file)).toBe(true);
    }
  });

  it("gives up after two minutes offline, and Retry goes on where it was", async () => {
    const file = video(part * 3);
    act = (r) => (r.path.endsWith("/parts/2") ? 0 : undefined);
    expect(await after(uploadFile(file))).toBe("error");
    expect(dropped).toEqual([]);
    log = [];
    act = () => undefined;
    expect(await after(uploadFile(file))).toEqual(up);
    expect(said()).toEqual(["PUT /id/parts/2", "POST /id/finish"]);
    expect(await same(made!, file)).toBe(true);
  });

  it("starts once more when brain let go of it", async () => {
    const file = video(part * 2);
    act = (r) => (r.path.endsWith("/finish") ? 0 : undefined);
    expect(await after(uploadFile(file))).toBe("error");
    open.clear();
    act = () => undefined;
    expect(await after(uploadFile(file))).toEqual(up);
    expect(await same(made!, file)).toBe(true);
  });

  it("gives the room of a file that waits for Retry to the next one", async () => {
    act = (r) => (r.path.endsWith("/parts/0") ? 0 : undefined);
    expect(await after(uploadFile(video(part * 2)))).toBe("error");
    const [held] = [...open.keys()];
    act = (r) => (r.path === "/parts" && open.has(held!) ? 429 : undefined);
    expect(await after(uploadFile(video(part * 2)))).toEqual(up);
    expect(dropped).toEqual([held]);
  });

  it("gives it to small files too, several at once, and leaves one that still runs", async () => {
    for (const error of ["uploads_in_progress", "storage_limit"]) {
      log = [];
      dropped = [];
      open.clear();
      act = (r) => (r.path.endsWith("/parts/0") ? 0 : undefined);
      expect(await after(uploadFile(video(part * 2)))).toBe("error");
      const [held] = [...open.keys()];
      // One more large file on its way, and a full brain until the failed one is gone.
      const stop = new AbortController();
      act = (r) => (r.method === "PUT" ? "hang" : undefined);
      const running = uploadFile(video(part * 2), undefined, stop.signal);
      await vi.advanceTimersByTimeAsync(20);
      refuse = () => (open.has(held!) ? { error, used: 1, budget: 2 } : undefined);
      const got: unknown[] = [];
      const small = [1, 2].map((n) => uploadFile(video(n)).then((r) => got.push(r)));
      await vi.advanceTimersByTimeAsync(5000);
      const gone = [...dropped];
      stop.abort();
      refuse = () => undefined;
      await after(Promise.all([running, ...small]));
      expect(gone).toEqual([held]);
      expect(got).toEqual([up, up]);
    }
  });

  it("keeps it for its Retry when a small file is refused for something else", async () => {
    const file = video(part * 2);
    act = (r) => (r.path.endsWith("/parts/1") ? 0 : undefined);
    expect(await after(uploadFile(file))).toBe("error");
    act = () => undefined;
    for (const error of ["media_too_large", "rate_limited"]) {
      refuse = () => ({ error });
      expect(await after(uploadFile(video(1)))).toBe(error);
    }
    refuse = () => undefined;
    // Another team's is not this team's room.
    setTabTeam("two");
    refuse = () => ({ error: "storage_limit", used: 1, budget: 2 });
    expect(await after(uploadFile(video(1)))).toMatchObject({ error: "storage_limit" });
    refuse = () => undefined;
    expect(dropped).toEqual([]);
    log = [];
    expect(await after(uploadFile(file))).toEqual(up);
    expect(said()).toEqual(["PUT /id/parts/1", "POST /id/finish"]);
  });

  it("lets go at once where there is no Retry", async () => {
    act = (r) => (r.path.endsWith("/parts/1") ? 0 : undefined);
    expect(await after(upload(video(part * 2), false))).toBe("error");
    expect(dropped).toHaveLength(1);
    act = () => undefined;
    expect(await after(upload(video(part * 2), false))).toEqual(up);
    expect(dropped).toHaveLength(1);
  });

  it("stops at a refusal, and lets go", async () => {
    act = (r) => (r.path.endsWith("/parts/0") ? 422 : undefined);
    expect(await after(uploadFile(video(part * 4)))).toBe("error");
    expect(said().some((r) => r.endsWith("/finish") || r.endsWith("/parts/3"))).toBe(false);
    expect(dropped).toHaveLength(1);
  });

  it("lets go when cancelled, while it runs or after it failed", async () => {
    const stop = new AbortController();
    act = (r) => (r.method === "PUT" ? "hang" : undefined);
    const running = uploadFile(video(part * 2), undefined, stop.signal);
    await vi.advanceTimersByTimeAsync(20);
    stop.abort();
    expect(await after(running)).toBe("error");
    expect(dropped).toHaveLength(1);
    const later = new AbortController();
    act = (r) => (r.method === "PUT" ? 0 : undefined);
    expect(await after(uploadFile(video(part * 2), undefined, later.signal))).toBe("error");
    expect(dropped).toHaveLength(1);
    later.abort();
    expect(dropped).toHaveLength(2);
    // Cancelled before brain answered the start: it still lets go of it.
    const early = new AbortController();
    act = () => undefined;
    const starting = uploadFile(video(part * 2), undefined, early.signal);
    early.abort();
    await after(starting);
    expect(dropped).toHaveLength(3);
    expect(open.size).toBe(0);
  });

  it("sends one part at a time for each of several files, two for one alone", async () => {
    let now = 0;
    let most = 0;
    act = (r) => {
      if (r.method === "PUT") most = Math.max(most, ++now);
      setTimeout(() => r.method === "PUT" && now--, 9);
      return undefined;
    };
    await after(uploadFile(video(part * 4)));
    expect(most).toBe(2);
    most = 0;
    await after(Promise.all([1, 2, 3, 4].map(() => uploadFile(video(part * 3)))));
    expect(most).toBe(3);
  });
});
