import { defineConfig, devices } from "@playwright/test";

// The perf run is its own config, so `npm run test:e2e` and CI never time it: it measures the pages
// against a mock brain holding heavy data (tests/perf/mocks.ts), not against assertions.
export default defineConfig({
  testDir: ".",
  retries: 0,
  workers: 1,
  timeout: 180_000,
  reporter: [["list"]],
  use: {
    ...devices["Desktop Chrome"],
    baseURL: "http://localhost:3000",
    trace: "off",
    serviceWorkers: "block",
    storageState: { cookies: [{ name: "sr_consent", value: "rejected", domain: "localhost", path: "/", expires: 4102444800, httpOnly: false, secure: false, sameSite: "Lax" }], origins: [] },
  },
  webServer: {
    command: "npm run start",
    url: "http://localhost:3000",
    reuseExistingServer: true,
    timeout: 120_000,
    env: { BRAIN_URL: "http://localhost:8080", GA_MEASUREMENT_ID: "G-E2ETEST01" },
  },
  projects: [{ name: "chromium" }],
});
