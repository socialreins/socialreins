import { dsnOf } from "@/lib/error-tracking";

// Sends an error from the browser to Sentry when one is switched on (NEXT_PUBLIC_SENTRY_DSN). The SDK is loaded only then,
// so a build without a DSN ships none of it to the browser.
export function reportError(error: unknown) {
  if (!dsnOf(process.env.NEXT_PUBLIC_SENTRY_DSN)) return;
  void import("@sentry/nextjs").then((sentry) => sentry.captureException(error)).catch(() => {});
}
