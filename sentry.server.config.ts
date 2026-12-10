import * as Sentry from "@sentry/nextjs";
import { dsnOf, sentryOptions } from "@/lib/error-tracking";

// Server errors (a Server Component, a route handler, the proxy). Off without SENTRY_DSN.
const dsn = dsnOf(process.env.SENTRY_DSN);
if (dsn) Sentry.init(sentryOptions(dsn, process.env.RAILWAY_GIT_COMMIT_SHA));
