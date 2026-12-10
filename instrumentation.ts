import * as Sentry from "@sentry/nextjs";

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") await import("./sentry.server.config");
}

// Errors from Server Components, route handlers and the proxy; a no-op while Sentry is not started.
export const onRequestError = Sentry.captureRequestError;
