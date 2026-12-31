import { codes, getTabTeam, type Failure } from "@/lib/auth";
import { apiUrl } from "@/lib/waitlist";

// A file brain stored from the device; `url` goes in a post's media like any link.
export type Upload = { id: string; url: string; content_type: string; size: number };

// brain refused the file because the team's upload storage is full: the bytes it counts now and
// the team's budget, both in bytes (a budget of 0 is unlimited, so no answer carries one).
export type StorageFull = { error: "storage_limit"; used: number; budget: number };

// What brain takes from a device (it checks the bytes, not this): images, LinkedIn's PDF and videos.
export const UPLOAD_ACCEPT = "image/jpeg,image/png,image/webp,image/gif,application/pdf,video/mp4,video/quicktime";

const GB = 1024 ** 3;
const MB = 1024 ** 2;
const KB = 1024;

// Bytes as the console and the composer say them, in the units brain's budgets use (GiB, said
// GB): "1.2 GB", "512 MB", "0 bytes".
export function storageText(bytes: number) {
  if (!Number.isFinite(bytes) || bytes < 0) return "unknown";
  if (bytes >= GB) return `${Number((bytes / GB).toFixed(1))} GB`;
  if (bytes >= MB) return `${Number((bytes / MB).toFixed(1))} MB`;
  if (bytes >= KB) return `${Number((bytes / KB).toFixed(1))} KB`;
  return `${bytes} ${bytes === 1 ? "byte" : "bytes"}`;
}

// The composer's message for a full team, with the numbers brain answered.
export const storageFullText = ({ used, budget }: StorageFull) =>
  `this team's upload storage is full (${storageText(used)} of ${storageText(budget)}). An admin can raise it, or add a link in the Library instead.`;

// Why brain refused a file, in the words the composer and the Library both use; null for a code the
// caller's shared messages cover. A full team is `storageFullText`, which carries the numbers.
export function uploadRefusal(r: Failure): string | null {
  if (r === "media_too_large") return "it is too large: up to 100 MB, or a video up to 1 GB. For a bigger video, add a link to it in the Library instead.";
  if (r === "media_type_not_supported") return "it is not a JPEG, PNG, WebP, GIF, PDF, MP4 or MOV file.";
  if (r === "rate_limited") return "too many uploads in a minute. Wait a minute, then try again.";
  return null;
}

export const isStorageFull = (r: Upload | Failure | StorageFull): r is StorageFull =>
  typeof r === "object" && "error" in r && r.error === "storage_limit";

// brain takes this many uploads of a team at once and refuses the next, so the tab's other files wait here, first come first served.
const AT_ONCE = 3;
let running = 0;
const waiting: (() => void)[] = [];
// A teammate or another tab can still fill brain's places: seconds before each new try, two minutes in all. That also outlasts
// the 30 seconds brain holds the place of an upload whose connection died.
const RETRY_AFTER = [1, 2, 4, 8, 15, 30, 30, 30];

// True once it is this file's turn, false when it was cancelled first.
function turn(signal?: AbortSignal): Promise<boolean> {
  if (running < AT_ONCE) {
    running++;
    return Promise.resolve(true);
  }
  return new Promise((resolve) => {
    const go = () => resolve(true);
    waiting.push(go);
    signal?.addEventListener("abort", () => {
      const at = waiting.indexOf(go);
      if (at < 0) return;
      waiting.splice(at, 1);
      resolve(false);
    });
  });
}

const pause = (seconds: number, signal?: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, seconds * 1000);
    signal?.addEventListener("abort", () => {
      clearTimeout(timer);
      resolve();
    });
  });

// Uploads `file` when its turn comes, reporting the share sent so far (0 to 1; 0 while it waits). `signal` cancels it,
// waiting or running; the caller tells a cancel by the signal, as it answers "error". `canRetry`: the person can send the same
// file again when it fails, so what brain has of it is kept for that; without a Retry it is let go at once.
export async function uploadFile(file: Blob, canRetry: boolean, onProgress?: (sent: number) => void, signal?: AbortSignal): Promise<Upload | Failure | StorageFull> {
  // The team the file was picked in, whatever team the tab is on when its turn comes.
  const team = getTabTeam();
  if (signal?.aborted || !(await turn(signal))) return "error";
  try {
    for (let tries = 0; ; tries++) {
      const r = (file.size > ONE_REQUEST ? await sendParts(file, team, onProgress, signal) : null) ?? (await send(file, team, onProgress, signal));
      const wait = RETRY_AFTER[tries];
      if (r !== "uploads_in_progress" || wait === undefined) return r;
      onProgress?.(0);
      await pause(wait, signal);
    }
  } finally {
    if (!canRetry) drop(file);
    // The place goes straight to the next file.
    const next = waiting.shift();
    if (next) next();
    else running--;
  }
}

type Answer = { status: number; body: { [key: string]: unknown } | null };
type Call = { type?: string; onProgress?: (bytes: number, of: number) => void; signal?: AbortSignal; timeout?: number };

// One request to brain's uploads; status 0 when it got no answer. XMLHttpRequest, since fetch reports no upload progress.
function call(method: string, path: string, data: Blob | string | null, team: string | null, { type, onProgress, signal, timeout }: Call = {}): Promise<Answer> {
  return new Promise((resolve) => {
    const none = () => resolve({ status: 0, body: null });
    const xhr = new XMLHttpRequest();
    if (signal?.aborted) return none();
    signal?.addEventListener("abort", () => xhr.abort());
    xhr.onabort = xhr.onerror = xhr.ontimeout = none;
    xhr.open(method, `${apiUrl}/v1/uploads${path}`);
    xhr.withCredentials = true;
    if (timeout) xhr.timeout = timeout;
    if (team) xhr.setRequestHeader("X-Team", team);
    xhr.setRequestHeader("Content-Type", type ?? "application/octet-stream");
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded, e.total);
    xhr.onload = () => {
      let body: Answer["body"] = null;
      try {
        body = JSON.parse(xhr.responseText);
      } catch {}
      resolve({ status: xhr.status, body });
    };
    xhr.send(data);
  });
}

// brain's answer to a whole file: the upload, or why not.
function outcome({ status, body }: Answer): Upload | Failure | StorageFull {
  if (status === 201 && typeof body?.url === "string") return body as Upload;
  // A full team carries the numbers, which a bare code cannot.
  if (status === 413 && body?.error === "storage_limit" && typeof body.used === "number" && typeof body.budget === "number") {
    return { error: "storage_limit", used: body.used, budget: body.budget };
  }
  // A brain about to stop takes no new file; the next one is up soon, so it waits like a busy one.
  if (status === 503 && body?.error === "restarting") return "uploads_in_progress";
  const known = codes.find((c) => c === body?.error);
  return known ?? (status === 401 ? "signed_out" : status === 429 ? "rate_limited" : "error");
}

// Sends `file` raw to POST /v1/uploads. No timeout: it takes as long as it takes.
async function send(file: Blob, team: string | null, onProgress?: (sent: number) => void, signal?: AbortSignal) {
  const r = await call("POST", "", file, team, { signal, onProgress: (sent, of) => onProgress?.(sent / of) });
  return (await freedRoom(r, team)) ? "uploads_in_progress" : outcome(r);
}

// A larger file goes in parts: hosting platforms cut a request after some minutes (often 5), which a large file on a slow line
// passes. Three files of this size at once still take 4 minutes at 1 Mbit/s.
const ONE_REQUEST = 10_000_000;
// Just under those 5 minutes: a part that takes longer is sent again.
const PART_TIMEOUT = 290_000;

// The uploads in parts that are not finished, by their file, so a Retry goes on where the last try ended.
type Parts = { id: string; size: number; team: string | null; done: Set<number>; idle?: boolean };
const unfinished = new Map<Blob, Parts>();
// The ones brain is being told to let go of.
const leaving = new Set<Promise<unknown>>();

// Lets go of an unfinished upload, so its room is free at once; brain does it by itself after 15 minutes. `keepalive` outlives the page.
function drop(file: Blob) {
  const up = unfinished.get(file);
  if (!up) return;
  unfinished.delete(file);
  const gone = fetch(`${apiUrl}/v1/uploads/${up.id}`, { method: "DELETE", credentials: "include", keepalive: true, headers: up.team ? { "X-Team": up.team } : {} })
    .catch(() => {})
    .finally(() => leaving.delete(gone));
  leaving.add(gone);
}
// When brain has no room or place for a file, the team's files that wait for a Retry give up theirs; they start again then.
// True when some was given up, by this file or another one: worth another try.
async function freedRoom({ body }: Answer, team: string | null) {
  if (body?.error !== "storage_limit" && body?.error !== "uploads_in_progress") return false;
  unfinished.forEach((up, file) => up.idle && up.team === team && drop(file));
  const any = leaving.size > 0;
  await Promise.all(leaving);
  return any;
}
if (typeof window !== "undefined") window.addEventListener("pagehide", (e) => !e.persisted && [...unfinished.keys()].forEach(drop));

// Tries again while there is no answer, brain is busy or restarting; two minutes in all, as for a whole file.
async function steady(go: () => Promise<Answer>, again: (status: number) => boolean, signal: AbortSignal): Promise<Answer> {
  for (let tries = 0; ; tries++) {
    const r = await go();
    const wait = RETRY_AFTER[tries];
    if (signal.aborted || wait === undefined || !again(r.status)) return r;
    await pause(wait, signal);
  }
}
const passing = (status: number) => status === 0 || status === 429 || status >= 500;

// Sends `file` in parts and has brain put them together. Null when this brain is older and takes whole files only.
async function sendParts(file: Blob, team: string | null, onProgress?: (sent: number) => void, signal?: AbortSignal, fresh = false): Promise<Upload | Failure | StorageFull | null> {
  let up = unfinished.get(file);
  if (!up) {
    // Not cancelled on the way: the answer names what to let go of.
    const r = await call("POST", "/parts", JSON.stringify({ size: file.size }), team, { type: "application/json" });
    if (r.status === 404 || r.status === 405) return null;
    if (await freedRoom(r, team)) return "uploads_in_progress";
    if (r.status !== 201 || typeof r.body?.id !== "string" || typeof r.body.part_size !== "number") return outcome(r);
    up = { id: r.body.id, size: r.body.part_size, team, done: new Set() };
    unfinished.set(file, up);
  }
  const { id, size, done } = up;
  up.idle = false;
  if (signal?.aborted) {
    drop(file);
    return "error";
  }
  // Ends the other part on its way when one is refused.
  const stop = new AbortController();
  signal?.addEventListener("abort", () => {
    stop.abort();
    drop(file);
  });
  const part = (n: number) => file.slice(n * size, (n + 1) * size);
  const left = Array.from({ length: Math.ceil(file.size / size) }, (_, n) => n).filter((n) => !done.has(n));
  const sent = new Map([...done].map((n) => [n, part(n).size]));
  const share = (n: number, bytes: number) => {
    sent.set(n, bytes);
    onProgress?.([...sent.values()].reduce((a, b) => a + b, 0) / file.size);
  };
  let failed: Answer | undefined;
  // The second part at once only while no other file uploads: they would share the line and each take longer.
  const lane = async (second: boolean) => {
    while (left.length && !failed && (!second || running === 1)) {
      const n = left.shift()!;
      const put = () => call("PUT", `/${id}/parts/${n}`, part(n), up.team, { signal: stop.signal, timeout: PART_TIMEOUT, onProgress: (bytes) => share(n, Math.min(bytes, part(n).size)) });
      // 400: the part broke off on its way.
      const r = await steady(put, (status) => passing(status) || status === 400, stop.signal);
      if (r.status === 204) {
        done.add(n);
        share(n, part(n).size);
      } else {
        failed ??= r;
        stop.abort();
      }
    }
  };
  await Promise.all([lane(false), lane(true)]);
  const end = failed ?? (await steady(() => call("POST", `/${id}/finish`, null, up.team, { signal: stop.signal }), passing, stop.signal));
  if (end.status === 201) unfinished.delete(file);
  // Still no answer, or still busy, after two minutes: a Retry goes on from here.
  else if (passing(end.status)) {
    up.idle = true;
    return "error";
  }
  // An answer that will not change: nothing to go on with.
  else drop(file);
  // brain let go of it (the computer slept, say): once more from the start.
  if (end.status === 404 && !fresh && !signal?.aborted) return sendParts(file, team, onProgress, signal, true);
  return outcome(end);
}
