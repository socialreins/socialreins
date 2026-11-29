import { defineConfig, devices } from "@playwright/test";

// Serves the production build; run `npm run build` first.
export default defineConfig({
  testDir: "tests/e2e",
  retries: 0,
  // The service worker is off unless a test turns it on (tests/e2e/pwa.spec.ts): it would route page loads past page.route mocks.
  // Every test starts with the cookie banner already answered (Reject), so it never covers the page; tests/e2e/consent.spec.ts starts clean.
  use: {
    baseURL: "http://localhost:3000",
    trace: "retain-on-failure",
    serviceWorkers: "block",
    storageState: { cookies: [{ name: "sr_consent", value: "rejected", domain: "localhost", path: "/", expires: 4102444800, httpOnly: false, secure: false, sameSite: "Lax" }], origins: [] },
  },
  webServer: {
    command: "npm run start",
    url: "http://localhost:3000",
    reuseExistingServer: !process.env.CI,
    env: { BRAIN_URL: "http://localhost:8080", INDEXNOW_KEY: "e2e-indexnow-key", GA_MEASUREMENT_ID: "G-E2ETEST01" },
  },
  // Chromium runs everything. WebKit and Firefox run only the tests tagged `@cross-browser`: the paths where an engine
  // difference (focus rings, date inputs, `dialog`, clipboard permissions, downloads, scrolling a row into view) would
  // otherwise ship unnoticed. Safari is the engine with no Chromium fallback, so it needs the most care.
  //
  // Chromium-only, and the reason a test may not carry the tag:
  // - login.spec.ts "passkey sign-in with a virtual authenticator": Playwright's virtual authenticator is a Chrome
  //   DevTools Protocol feature, and WebKit and Firefox have no equivalent. The passkey round trip stays Chromium's;
  //   every other login test runs on all three.
  // Untagged CDP specs (pwa.spec.ts, security.spec.ts's CSP tests, welcome.spec.ts's passkey ones) stay Chromium for
  // the same reason. Reading the clipboard back is also Chromium's, so api-tokens.spec.ts asserts the button's Copied
  // state everywhere and the pasted text only on Chromium.
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] }, grep: /@cross-browser/ },
    { name: "firefox", use: { ...devices["Desktop Firefox"] }, grep: /@cross-browser/ },
  ],
});
