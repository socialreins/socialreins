import { dsnOf, sentryOptions } from "@/lib/error-tracking";

// Browser errors that are thrown outside React, or reach an error page (lib/report-error.ts). Off without
// NEXT_PUBLIC_SENTRY_DSN, which is read when the app is built (Railway passes the service variable on as a build
// argument). The SDK loads after the page is up, and only with a DSN.
const dsn = dsnOf(process.env.NEXT_PUBLIC_SENTRY_DSN);
if (dsn) void import("@sentry/nextjs").then((sentry) => sentry.init(sentryOptions(dsn, process.env.NEXT_PUBLIC_COMMIT)));
