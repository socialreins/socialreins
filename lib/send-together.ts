import type { Failure } from "@/lib/auth";

// As many as a browser opens to one HTTP/1.1 server; more would only wait in line and hold up the page's other calls.
export const AT_ONCE = 6;
// The trouble is the connection, the session or the pace, not this one item: the rest would fail the same way.
const STOPS: ReadonlySet<string> = new Set<Failure>(["timeout", "error", "signed_out", "rate_limited"]);

// No clear answer came: brain may have done it all the same, so what is on the screen has to be read again.
export const unsure = (r: unknown) => r === "timeout" || r === "error";

// Sends one call per item, `atOnce` at a time and started in order. The answers come back in the order of the items: a
// refusal of one item leaves the others going, a failure of the connection starts no more, and null is an item never sent.
// `send` answers a Failure and does not throw, as every call of lib/auth.ts does.
export async function sendTogether<T, R>(items: readonly T[], send: (item: T) => Promise<R> | R, atOnce = AT_ONCE): Promise<(R | null)[]> {
  const answers: (R | null)[] = items.map(() => null);
  let next = 0;
  let stopped = false;
  const lane = async () => {
    while (!stopped && next < items.length) {
      const i = next++;
      const r = await send(items[i]!);
      answers[i] = r;
      if (typeof r === "string" && STOPS.has(r)) stopped = true;
    }
  };
  await Promise.all(Array.from({ length: Math.min(atOnce, items.length) }, lane));
  return answers;
}
