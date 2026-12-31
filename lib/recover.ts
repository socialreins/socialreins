// What a signed-in page does about a read that got no answer: the network cut it off, or it ran out of time. The start of a page has its own
// way (lib/startup.ts). An answer from brain, whatever it says, is final here, and only reads come this way: a write is never sent twice.

// How long after a loss the read is sent again. A cut read gets two more tries; one that ran out of time gets one, since its limit is long already.
const REPEATS = { cut: [1000, 3000], slow: [1000] };
// How long a failed load on screen waits before it presses its own Retry, longer each time. From the second on, a wait outlasts one read.
const WAITS = [5_000, 15_000, 30_000, 60_000, 120_000];
const FORGET_MS = 10 * 60_000;
const JUST_LOST_MS = 3_000;

// A quarter either way, so the tabs that lost brain together do not come back together.
const about = (ms: number, random = Math.random()) => Math.round(ms * (0.75 + random / 2));

// Set once a read was lost for good: until an answer comes, or the connection or the tab comes back, reads are sent once, so a server that is away is not asked three times over.
let away = false;
let lostAt = -Infinity;
const back = () => {
  if (document.visibilityState !== "visible") return;
  away = false;
  window.removeEventListener("online", back);
  document.removeEventListener("visibilitychange", back);
};
const gone = () => {
  away = true;
  window.addEventListener("online", back);
  document.addEventListener("visibilitychange", back);
};
// A read got no answer, or only a gateway's word that brain is not there.
export const noteLost = () => void (lostAt = Date.now());
export const justLost = () => Date.now() - lostAt < JUST_LOST_MS;

export type Lost = keyof typeof REPEATS;
export const lostWhy = (e: unknown): Lost | null => (e instanceof DOMException && e.name === "TimeoutError" ? "slow" : e instanceof TypeError ? "cut" : null);

// Sends `read` until it is answered or its tries are over. When the browser says the connection is back, a read still out is dropped and sent
// again at once: it may sit in the dead connection until its limit. `wanted` is false once the answer is no use to anyone.
export async function patiently<T>(read: (cancel: AbortSignal, lost: (why: Lost) => void) => Promise<T>, wanted: () => boolean): Promise<T> {
  for (let n = 0; ; n++) {
    const stop = new AbortController();
    let wake: (() => void) | undefined;
    let online = false;
    const onOnline = () => {
      online = true;
      stop.abort(new TypeError("The connection came back."));
      wake?.();
    };
    window.addEventListener("online", onOnline);
    try {
      let why = null as Lost | null;
      const r = await read(stop.signal, (w) => (why = w));
      if (why === null) {
        away = false;
        return r;
      }
      noteLost();
      const pause = REPEATS[why][n];
      if (!online && (pause === undefined || away || document.visibilityState !== "visible")) {
        gone();
        return r;
      }
      if (!online)
        await new Promise<void>((done) => {
          wake = done;
          setTimeout(done, about(pause!));
        });
      if (!wanted()) return r;
    } finally {
      window.removeEventListener("online", onOnline);
    }
  }
}

// The failed loads on screen, by name: how often each has pressed its own Retry. Kept here because the message goes away while it loads.
const pressed = new Map<string, { n: number; at: number }>();

// Presses `retry` while the message shows: after growing waits, and at once when the connection or the tab comes back. Never in a hidden tab,
// nor by the clock while `held` (the person is on the button). Returns what stops it.
export function retryByItself(name: string, retry: () => void, held: () => boolean): () => void {
  const before = pressed.get(name);
  let n = before && Date.now() - before.at < FORGET_MS ? before.n : 0;
  let timer: ReturnType<typeof setTimeout>;
  const press = () => {
    pressed.set(name, { n, at: Date.now() });
    wait();
    retry();
  };
  const wait = () => {
    clearTimeout(timer);
    if (document.visibilityState !== "visible") return;
    timer = setTimeout(() => {
      if (held()) return wait();
      n++;
      press();
    }, about(WAITS[Math.min(n, WAITS.length - 1)]!));
  };
  const now = () => {
    clearTimeout(timer);
    if (document.visibilityState !== "visible") return;
    // Awake and online often come together: one press does for both.
    if (Date.now() - (pressed.get(name)?.at ?? -Infinity) < 1000) return wait();
    n = 1;
    press();
  };
  wait();
  window.addEventListener("online", now);
  document.addEventListener("visibilitychange", now);
  return () => {
    clearTimeout(timer);
    window.removeEventListener("online", now);
    document.removeEventListener("visibilitychange", now);
  };
}

// For a page that asks on its own clock: `ask` runs at once when the connection comes back to a tab that shows.
export function whenOnline(ask: () => void): () => void {
  const go = () => {
    if (document.visibilityState === "visible") ask();
  };
  window.addEventListener("online", go);
  return () => window.removeEventListener("online", go);
}
