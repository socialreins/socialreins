import { brainUrl } from "@/lib/brain-url";

// Server only. Whether a self-hosted install has the docs module off (`docs` in brain's GET /v1/modules). Off only when brain says so: a brain
// that is down or older than modules leaves the docs served here, which is when an operator needs them. Kept for FRESH_MS.
const FRESH_MS = 30_000;
const WAIT_MS = 2_000;

let known: { at: number; off: boolean } | null = null;

export async function docsModuleOff(): Promise<boolean> {
  if (process.env.NEXT_PHASE === "phase-production-build") return false;
  if (known && Date.now() - known.at < FRESH_MS) return known.off;
  try {
    const res = await fetch(`${brainUrl()}/v1/modules`, { cache: "no-store", signal: AbortSignal.timeout(WAIT_MS) });
    const body: unknown = res.ok ? await res.json() : null;
    known = { at: Date.now(), off: typeof body === "object" && body !== null && (body as { docs?: unknown }).docs === false };
  } catch {
    known = { at: Date.now(), off: known?.off ?? false };
  }
  return known.off;
}

/** The addresses the docs module serves: every docs page, its Markdown twin, and the one file of them all. */
export const isDocsPath = (path: string) => path === "/docs" || path === "/docs.md" || path === "/llms-full.txt" || path.startsWith("/docs/");

/** For tests: forget what brain said. */
export function forgetModules() {
  known = null;
}
