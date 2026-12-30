import { expect, test } from "@playwright/test";

// A font that arrives after first paint must not re-wrap the text already on screen.
test.use({ viewport: { width: 412, height: 823 } });

for (const path of ["/app-status", "/guides/self-hosting-a-social-media-scheduler"]) {
  test(`${path} does not shift when the web fonts arrive late`, async ({ page }) => {
    let delayed = 0;
    await page.route("**/*.woff2*", async (route) => {
      delayed += 1;
      await new Promise((resolve) => setTimeout(resolve, 1500));
      await route.continue();
    });
    await page.addInitScript(() => {
      const w = window as unknown as { cls: number };
      w.cls = 0;
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) {
          if (!entry.hadRecentInput) w.cls += entry.value;
        }
      }).observe({ type: "layout-shift", buffered: true });
    });
    await page.goto(path, { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(500);
    expect(delayed).toBeGreaterThan(0);
    expect(await page.evaluate(() => (window as unknown as { cls: number }).cls)).toBeLessThan(0.05);
  });
}
