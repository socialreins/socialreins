import { expect, test } from "@playwright/test";

// Kept apart from pwa.spec.ts, which turns the service worker on: in WebKit it would fetch the API past page.route's mocks.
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
  const install = page.getByRole("main").getByRole("region", { name: "Install app" }).getByRole("button", { name: "Install app" });
  await install.click();
  const dialog = page.getByRole("dialog", { name: "Install SocialReins" });
  await expect(dialog.getByText("Other browsers")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(install).toBeFocused();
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
