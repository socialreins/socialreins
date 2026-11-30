import { expect, test } from "@playwright/test";

// The service worker is blocked in the other specs (playwright.config.ts); these turn it on.
test.use({ serviceWorkers: "allow" });

test("the manifest and its icons are served and make the app installable", async ({ page, request }) => {
  const res = await request.get("/manifest.webmanifest");
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("application/manifest+json");
  const m = await res.json();
  expect(m).toMatchObject({ id: "/", name: "SocialReins", short_name: "SocialReins", start_url: "/home", scope: "/", display: "standalone" });
  expect(m.icons.map((i: { sizes: string; purpose: string }) => `${i.sizes} ${i.purpose}`)).toEqual(["192x192 any", "512x512 any", "512x512 maskable"]);
  expect(m.shortcuts.map((s: { name: string }) => s.name)).toEqual(["Compose", "Calendar", "Inbox", "Comments"]);
  for (const src of [...m.icons, ...m.shortcuts.flatMap((s: { icons: unknown[] }) => s.icons)].map((i: { src: string }) => i.src)) {
    const icon = await request.get(src);
    expect(icon.status(), src).toBe(200);
    expect(icon.headers()["content-type"]).toBe("image/png");
  }
  expect((await request.get("/apple-icon.png")).status()).toBe(200);

  await page.goto("/");
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "/manifest.webmanifest");
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveCount(1);
  await expect(page.locator('meta[name="theme-color"]')).toHaveCount(2);
  await expect(page.locator('meta[name="mobile-web-app-capable"]')).toHaveAttribute("content", "yes");
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute("content", /viewport-fit=cover/);

  // Chrome's own installability check (the same one that decides whether the install button shows).
  const cdp = await page.context().newCDPSession(page);
  const { installabilityErrors } = await cdp.send("Page.getInstallabilityErrors");
  expect(installabilityErrors).toEqual([]);
});

test("the service worker controls the page and answers an offline page load with the offline page", async ({ page, context }) => {
  await page.goto("/pricing");
  await page.evaluate(() => navigator.serviceWorker.ready);
  // clients.claim() in the worker's activate step takes control without a reload.
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  // Playwright's offline switch does not reach a worker's own requests, so make the worker's fetch fail the way a lost connection does.
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
  await worker.evaluate(() => {
    self.fetch = () => Promise.reject(new TypeError("Failed to fetch"));
  });
  for (const path of ["/pricing", "/home", "/t/abc123/posts"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "You are offline" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Try again" })).toBeVisible();
  }
});

test("the service worker caches only the offline page and the icons, never a page, the app or an API answer", async ({ page }) => {
  await page.route("http://localhost:8080/**", (route) => route.fulfill({ json: { user: null }, status: 401 }));
  for (const path of ["/", "/pricing", "/login", "/t/abc123/posts"]) await page.goto(path);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  const cached = await page.evaluate(async () => {
    const out: Record<string, string[]> = {};
    for (const name of await caches.keys()) out[name] = (await (await caches.open(name)).keys()).map((r) => new URL(r.url).pathname);
    return out;
  });
  expect(cached).toEqual({ "sr-shell-v1": ["/offline.html", "/icon-192.png", "/icon-512.png"] });
});

test("the worker and the offline page keep the site's security headers", async ({ request }) => {
  for (const path of ["/sw.js", "/offline.html"]) {
    const res = await request.get(path);
    expect(res.status(), path).toBe(200);
    expect(res.headers()["content-security-policy"], path).toContain("default-src 'self'");
    expect(res.headers()["x-content-type-options"], path).toBe("nosniff");
  }
  expect((await request.get("/sw.js")).headers()["content-type"]).toMatch(/javascript/);
});

const signedIn = async (page: import("@playwright/test").Page) => {
  const team = { id: "t1", name: "Acme", code: "acme22", role: "owner" };
  await page.route("**/auth/me", (route) => route.fulfill({ json: { id: "u1", email: "me@example.com", name: "Mira", username: null, current_team: team } }));
  await page.route("**/auth/passkeys", (route) => route.fulfill({ json: [{ id: "k1", name: "Phone", created_at: "2026-10-01T10:00:00Z", last_used_at: null }] }));
  await page.route("**/v1/teams", (route) => route.fulfill({ json: [team] }));
  await page.route(/\/v1\/(posts|social-sets|lists|connections)(\?.*)?$/, (route) => route.fulfill({ json: [] }));
};
const offer = (page: import("@playwright/test").Page) => page.locator("aside").getByRole("region", { name: "Install app" });

test("Install app always opens the steps for this browser first, with the others below, and stays open until closed", { tag: "@cross-browser" }, async ({ page, browserName }) => {
  await signedIn(page);
  await page.goto("/posts");
  // Not in the account menu.
  await page.locator("aside button[data-account]:visible").click();
  await expect(page.locator(".account-menu").getByRole("button", { name: "Install app" })).toHaveCount(0);
  await page.keyboard.press("Escape");

  await offer(page).getByRole("button", { name: "Install app" }).click();
  const dialog = page.getByRole("dialog", { name: "Install SocialReins" });
  await expect(dialog).toBeVisible();
  const first = dialog.getByRole("region").first();
  if (browserName === "webkit") {
    // Playwright's WebKit says it is Safari on a Mac.
    await expect(first).toHaveAccessibleName("In Safari on a Mac");
    await expect(first).toContainText("File, then Add to Dock");
  } else if (browserName === "firefox") {
    await expect(first).toContainText("Firefox cannot install web apps");
  } else {
    await expect(first).toHaveAccessibleName("In Chrome");
    await expect(first).toContainText("install icon at the right end of the address bar");
  }
  await expect(dialog.getByRole("button", { name: "Install now" })).toHaveCount(0);
  await expect(dialog).toContainText("opens in its own window");
  // Every other browser is there too, under Other browsers.
  await dialog.getByText("Other browsers").click();
  for (const name of ["iPhone and iPad", "Edge", "Chrome on Android", "Samsung Internet", "Firefox"]) {
    if (!(browserName === "firefox" && name === "Firefox")) await expect(dialog.getByRole("region", { name })).toBeVisible();
  }
  // A click on the page behind does not close it; Done does, and the focus goes back.
  await page.mouse.click(5, 5);
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(dialog).toBeHidden();
  await expect(offer(page).getByRole("button", { name: "Install app" })).toBeFocused();
});

test("when Chrome offers its prompt, the dialog runs it with Install now", async ({ page }) => {
  await signedIn(page);
  await page.goto("/posts");
  await page.evaluate(() => {
    const e = new Event("beforeinstallprompt", { cancelable: true });
    Object.assign(e, { prompt: async () => ((window as unknown as { prompted: boolean }).prompted = true) });
    dispatchEvent(e);
  });
  await offer(page).getByRole("button", { name: "Install app" }).click();
  const dialog = page.getByRole("dialog", { name: "Install SocialReins" });
  await expect(dialog.getByRole("region").first()).toHaveAccessibleName("Or by hand in Chrome");
  await dialog.getByRole("button", { name: "Install now" }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { prompted?: boolean }).prompted)).toBe(true);
  await expect(dialog).toBeHidden();
});

test("Not now hides the sidebar offer on this device; Profile keeps it", { tag: "@cross-browser" }, async ({ page }) => {
  await signedIn(page);
  await page.goto("/posts");
  await offer(page).getByRole("button", { name: "Not now" }).click();
  await expect(offer(page)).toHaveCount(0);
  await page.reload();
  await expect(page.locator("aside button[data-account]:visible")).toBeVisible();
  await expect(offer(page)).toHaveCount(0);
  await page.goto("/profile");
  await expect(page.getByRole("main").getByRole("region", { name: "Install app" }).getByRole("button", { name: "Install app" })).toBeVisible();
});

for (const mode of ["standalone", "window-controls-overlay", "minimal-ui"]) {
  test(`never offers Install inside the installed app (${mode})`, { tag: "@cross-browser" }, async ({ page }) => {
    await page.addInitScript((m) => {
      const real = window.matchMedia.bind(window);
      window.matchMedia = (q: string) => (q.includes(`display-mode: ${m}`) ? ({ ...real(q), matches: true, media: q } as MediaQueryList) : real(q));
    }, mode);
    await signedIn(page);
    await page.goto("/posts");
    await expect(page.locator("aside button[data-account]:visible")).toBeVisible();
    await expect(page.getByRole("button", { name: "Install app" })).toHaveCount(0);
    await page.goto("/profile");
    await expect(page.getByRole("main").getByText("me@example.com")).toBeVisible();
    await expect(page.getByRole("button", { name: "Install app" })).toHaveCount(0);
  });
}

test("a tab stops offering Install once the app is installed: iOS home screen, getInstalledRelatedApps, or appinstalled on this device", { tag: "@cross-browser" }, async ({ page, context }) => {
  await signedIn(page);
  await page.goto("/posts");
  await expect(offer(page)).toBeVisible();
  // appinstalled fired here: gone, and still gone after a reload.
  await page.evaluate(() => dispatchEvent(new Event("appinstalled")));
  await expect(offer(page)).toHaveCount(0);
  await page.reload();
  await expect(page.locator("aside button[data-account]:visible")).toBeVisible();
  await expect(offer(page)).toHaveCount(0);

  // The browser says the app is installed.
  const other = await context.newPage();
  await other.addInitScript(() => {
    localStorage.removeItem("app-installed");
    Object.defineProperty(navigator, "getInstalledRelatedApps", { value: async () => [{ platform: "webapp" }] });
  });
  await signedIn(other);
  await other.goto("/posts");
  await expect(other.locator("aside button[data-account]:visible")).toBeVisible();
  await expect(offer(other)).toHaveCount(0);

  // The iOS home screen app.
  const ios = await context.newPage();
  await ios.addInitScript(() => {
    localStorage.removeItem("app-installed");
    Object.defineProperty(navigator, "standalone", { value: true });
  });
  await signedIn(ios);
  await ios.goto("/posts");
  await expect(ios.locator("aside button[data-account]:visible")).toBeVisible();
  await expect(offer(ios)).toHaveCount(0);
});
