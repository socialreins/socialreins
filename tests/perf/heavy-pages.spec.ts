import { test, type Page } from "@playwright/test";
import { writeFileSync, mkdirSync } from "node:fs";
import { mockBrain } from "./mocks";

// Measures the heaviest signed-in pages at the sizes the task names, against a mock brain holding that data.
//
// For each page it records: navigation to first contentful paint, navigation to the list being there and
// the main thread free, then a CPU profile of typing in the page's search box and of opening an item.
// A profile reports the wall time of the interaction, the time the main thread was busy in it, and the
// functions that took the most self time.
//
// Run it with `npm run test:perf`; `PERF_LABEL=after` names the results file, `PERF_RUNS` sets the
// repetitions (3 by default, the median is reported).

test.use({ timezoneId: "Europe/Berlin", viewport: { width: 1280, height: 800 } });

const RUNS = Number(process.env.PERF_RUNS ?? 3);
const LABEL = process.env.PERF_LABEL ?? "run";

type Frame = { functionName: string; url: string; line: number };
type Profile = { nodes: { id: number; callFrame: { functionName: string; url: string; lineNumber: number } }[]; samples: number[]; timeDeltas: number[] };

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;
const round = (n: number) => Math.round(n * 10) / 10;

// Self time per function: the deltas of the samples that landed in it.
function summarize(profile: Profile) {
  const at = new Map(profile.nodes.map((n) => [n.id, n]));
  const self = new Map<string, { ms: number; frame: Frame }>();
  let busy = 0;
  let total = 0;
  for (let i = 0; i < profile.samples.length; i++) {
    const us = profile.timeDeltas[i] ?? 0;
    total += us;
    const node = at.get(profile.samples[i]!);
    const f = node?.callFrame;
    if (!f || f.functionName === "(idle)") continue;
    busy += us;
    const url = f.url.replace(/^https?:\/\/[^/]+/, "").split("?")[0] ?? "";
    const key = `${f.functionName || "(anonymous)"} ${url}:${f.lineNumber + 1}`;
    const seen = self.get(key) ?? { ms: 0, frame: { functionName: f.functionName || "(anonymous)", url, line: f.lineNumber + 1 } };
    seen.ms += us;
    self.set(key, seen);
  }
  const top = [...self.values()]
    .sort((a, b) => b.ms - a.ms)
    .slice(0, 5)
    .map((x) => ({ where: `${x.frame.functionName} ${x.frame.url}:${x.frame.line}`, ms: round(x.ms / 1000) }));
  return { windowMs: round(total / 1000), busyMs: round(busy / 1000), top };
}

// Long tasks that ran during the interaction, and how long they blocked for.
const longTaskProbe = () => {
  const w = window as unknown as { __longtasks: number[] };
  w.__longtasks = [];
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) w.__longtasks.push(e.duration);
  }).observe({ type: "longtask", buffered: true });
};

async function profile(page: Page, run: () => Promise<unknown>) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Profiler.enable");
  await cdp.send("Profiler.setSamplingInterval", { interval: 200 });
  await page.evaluate(() => {
    (window as unknown as { __longtasks: number[] }).__longtasks = [];
  });
  const started = Date.now();
  await cdp.send("Profiler.start");
  await run();
  const { profile: p } = (await cdp.send("Profiler.stop")) as { profile: Profile };
  const wallMs = Date.now() - started;
  const longTasks = await page.evaluate(() => (window as unknown as { __longtasks: number[] }).__longtasks ?? []);
  await cdp.detach();
  return {
    wallMs,
    ...summarize(p),
    longTasks: longTasks.length,
    blockingMs: round(longTasks.reduce((a, b) => a + b, 0)),
  };
}

// The list is there and the main thread free: two frames after the last expected row is drawn.
async function mainThreadFree(page: Page) {
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  return page.evaluate(() => performance.now());
}

async function navTiming(page: Page) {
  return page.evaluate(() => {
    const fcp = performance.getEntriesByName("first-contentful-paint")[0];
    return {
      fcp: Math.round(fcp?.startTime ?? 0),
      nodes: document.getElementsByTagName("*").length,
    };
  });
}

type PageSpec = {
  name: string;
  path: string;
  // The list's rows, and how many the run expects: the moment the list is complete.
  rows: string;
  count: number;
  // The search box, if the page has one.
  search?: string;
  // What is typed there: a word the page's data holds, so the list still has rows to open afterwards.
  typed?: string;
  // Opening an item: what to click, and what says it opened.
  open: string;
  opened: string;
  // A fold to open before the item is clicked, when the rows it holds start folded away.
  unfold?: string;
  args?: Parameters<typeof mockBrain>[1];
};

const PAGES: PageSpec[] = [
  {
    name: "Comments, 200 items",
    path: "/t/acme22/comments",
    rows: 'ul[aria-label="Items"] > li',
    count: 200,
    search: "#inbox-search",
    typed: "price",
    open: 'ul[aria-label="Items"] > li a',
    opened: 'ol[aria-label="Thread"] > li[data-row]',
  },
  {
    name: "Inbox list, 200 conversations",
    path: "/t/acme22/inbox",
    rows: 'ul[aria-label="Items"] > li',
    count: 200,
    search: "#inbox-search",
    typed: "price",
    open: 'ul[aria-label="Items"] > li a',
    opened: 'ol[aria-label="Conversation"] > li[data-row]',
  },
  {
    name: "Inbox conversation, 100 messages",
    path: "/t/acme22/inbox?item=d1",
    rows: 'ol[aria-label="Conversation"] > li[data-row]',
    count: 100,
    open: 'ul[aria-label="Items"] > li:nth-child(4) a',
    opened: 'ol[aria-label="Conversation"] > li[data-row]',
  },
  {
    name: "Posts list, 300 posts",
    path: "/t/acme22/posts",
    // The month's list, or its "Earlier this month" fold: both name their days.
    rows: ':is(ol[aria-label*="Posts in"], ol[aria-label*="posts in"]) > li ul > li',
    count: 300,
    search: 'input[aria-label="Search posts"]',
    typed: "launch",
    unfold: 'summary:has-text("Earlier this month")',
    open: ':is(ol[aria-label*="Posts in"], ol[aria-label*="posts in"]) > li ul > li a',
    // A scheduled post opens in the editor, a published one as its own page; both carry one of these.
    opened: '#post-panel, aside[aria-label="History and sharing"]',
  },
  {
    name: "Calendar, 300 posts",
    path: "/t/acme22/calendar",
    // The grid draws at most three chips a day plus a "+N more"; 300 posts over 28 days always fills it.
    rows: 'table tbody a[href*="/posts/"]',
    count: 60,
    open: 'table tbody a[href*="/posts/"]',
    opened: '#post-panel, aside[aria-label="History and sharing"]',
  },
];

const results: Record<string, unknown>[] = [];

for (const spec of PAGES) {
  test(spec.name, async ({ page }) => {
    const nav: Awaited<ReturnType<typeof navTiming>>[] = [];
    const freed: number[] = [];
    const typing: Awaited<ReturnType<typeof profile>>[] = [];
    const opening: Awaited<ReturnType<typeof profile>>[] = [];
    const images: number[] = [];
    const brain = await mockBrain(page, spec.args);
    await page.addInitScript(longTaskProbe);

    for (let run = 0; run < RUNS; run++) {
      // Each run loads a fresh document; the paint, the list and the interactions are all inside it.
      await page.goto(spec.path, { waitUntil: "commit" });
      await page.waitForSelector(spec.rows, { state: "attached" });
      await page.waitForFunction(([sel, n]) => document.querySelectorAll(sel).length >= n, [spec.rows, spec.count] as const, { timeout: 20_000 });
      nav.push(await navTiming(page));
      freed.push(await mainThreadFree(page));
      images.push(brain.images);
      brain.images = 0;
      if (spec.unfold) {
        const fold = page.locator(spec.unfold);
        if (await fold.count()) await fold.first().click();
      }

      if (spec.search) {
        typing.push(
          await profile(page, async () => {
            await page.locator(spec.search!).pressSequentially(spec.typed ?? "launch", { delay: 60 });
            // The search is written to the address after 300 ms and the list reads again: wait for it to settle.
            await page.waitForTimeout(700);
          }),
        );
      }

      opening.push(
        await profile(page, async () => {
          await page.locator(spec.open).first().click();
          await page.waitForSelector(spec.opened);
          await page.waitForLoadState("networkidle");
        }),
      );
      // A fresh document for the next run.
      await page.goto("about:blank");
    }
    const row = {
      page: spec.name,
      fcpMs: median(nav.map((n) => n.fcp)),
      listMs: round(median(freed)),
      nodes: median(nav.map((n) => n.nodes)),
      avatarRequests: median(images),
      typeBusyMs: typing.length ? round(median(typing.map((t) => t.busyMs))) : null,
      typeLongTasks: typing.length ? median(typing.map((t) => t.longTasks)) : null,
      openBusyMs: round(median(opening.map((o) => o.busyMs))),
      openWallMs: round(median(opening.map((o) => o.wallMs))),
      openLongTasks: median(opening.map((o) => o.longTasks)),
      topTyping: typing[0]?.top ?? [],
      topOpening: opening[0]?.top ?? [],
    };
    results.push(row);
    console.log(JSON.stringify(row));
  });
}

test.afterAll(() => {
  mkdirSync("tests/perf/results", { recursive: true });
  writeFileSync(`tests/perf/results/${LABEL}.json`, JSON.stringify(results, null, 2));
});
