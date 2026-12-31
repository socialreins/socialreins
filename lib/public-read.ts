// One read of brain's public answer for everybody who opens the same page. Server only: brain limits its public
// routes per IP and every server read comes from the web server's address, so visitors must share one.
// Not `use cache`: that serves an answer past its time while it asks again, and a page taken back has to go.

// null: there is no such page; "error": brain could not be asked.
type Answer<T> = T | null | "error";

// Counted from the moment brain is asked, so nobody sees a page taken back or edited longer than this.
const FOUND_MS = 30_000;
const NONE_MS = 10_000;
// Down, slow or over its limit: long enough to spare brain, short enough that nobody notices it came back.
const FAIL_MS = 3_000;
const MAX_ENTRIES = 200;

export function sharedRead<T>(read: (key: string) => Promise<Answer<T>>, now: () => number = Date.now) {
  const kept = new Map<string, { answer: Answer<T>; until: number }>();
  const pending = new Map<string, Promise<Answer<T>>>();

  async function ask(key: string): Promise<Answer<T>> {
    const asked = now();
    const answer = await read(key).catch(() => "error" as const);
    kept.delete(key);
    if (kept.size >= MAX_ENTRIES) kept.delete(kept.keys().next().value!);
    kept.set(key, { answer, until: answer === "error" ? now() + FAIL_MS : asked + (answer === null ? NONE_MS : FOUND_MS) });
    return answer;
  }

  // `waitMs`: give up with "error" after this long, while the read goes on for the next visitor.
  return async (key: string, waitMs?: number): Promise<Answer<T>> => {
    const seen = kept.get(key);
    if (seen && seen.until > now()) return seen.answer;
    let asking = pending.get(key);
    if (!asking) {
      asking = ask(key).finally(() => pending.delete(key));
      pending.set(key, asking);
    }
    if (waitMs === undefined) return asking;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<"error">((done) => (timer = setTimeout(done, waitMs, "error")));
    return Promise.race([asking, late]).finally(() => clearTimeout(timer));
  };
}
