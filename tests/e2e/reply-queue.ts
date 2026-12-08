import type { Page, Route } from "@playwright/test";

type Fulfilled = { status?: number; json?: unknown; body?: string };

// brain queues a reply and answers it at once: 202 with a job, and the job says how the send went. The mocks of these
// tests still say how a reply ends the way the reply route did (a 201 with the item, a refusal, no answer), so this puts a
// job in front of them: `handler` is given the route, and whatever it fulfils with is the job's end. A 409, a 5xx and an
// abort are what the queue itself would answer, so they pass straight through.
const jobs = new WeakMap<Page, Map<string, unknown>>();

export async function queueReplies(page: Page, match: string | RegExp, handler: (route: Route) => unknown) {
  if (!jobs.has(page)) {
    const kept = new Map<string, unknown>();
    jobs.set(page, kept);
    await page.route(/\/v1\/reply-jobs\/[^/]+$/, (route) => {
      const id = route.request().url().split("/").at(-1)!;
      return kept.has(id) ? route.fulfill({ json: kept.get(id) }) : route.fulfill({ status: 404, json: { error: "not_found" } });
    });
  }
  const kept = jobs.get(page)!;
  await page.route(match, async (route) => {
    let seen: Fulfilled | undefined;
    let ended: "abort" | "continue" | "fallback" | undefined;
    const proxy = new Proxy(route, {
      get(target, key) {
        if (key === "fulfill") return async (o: Fulfilled) => void (seen = o);
        if (key === "abort") return async () => void (ended = "abort");
        if (key === "continue") return async () => void (ended = "continue");
        // To the handler registered before this one, which is another queue in front of the test's own mock.
        if (key === "fallback")
          return async (...args: Parameters<Route["fallback"]>) => {
            ended = "fallback";
            await target.fallback(...args);
          };
        const v = Reflect.get(target, key);
        return typeof v === "function" ? v.bind(target) : v;
      },
    });
    await handler(proxy);
    if (ended === "fallback") return;
    if (ended === "abort") return route.abort();
    if (ended === "continue" || !seen) return route.continue();
    const status = seen.status ?? 200;
    if (status === 409 || status >= 500) return route.fulfill(seen);
    const id = `job-${kept.size + 1}`;
    const item = route.request().url().split("/").at(-2)!;
    if (status < 300) kept.set(id, { id, inbox_item_id: item, state: "sent", item: seen.json });
    else {
      const body = (seen.json ?? {}) as { error?: string; message?: string };
      kept.set(id, { id, inbox_item_id: item, state: "failed", status, error: body.error, message: body.message });
    }
    return route.fulfill({ status: 202, json: { id, inbox_item_id: item, state: "queued" } });
  });
}
