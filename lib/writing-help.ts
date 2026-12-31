import { AI_WAIT_MS } from "@/lib/ai-wait";
import { api, type Failure } from "@/lib/auth";
import type { Platform } from "@/lib/posts";

// brain's POST /v1/ai/compose: suggestions only, nothing is saved or posted.
export type HelpTask = "ideas" | "rewrite" | "hashtags";
export type Suggestion = { platform: Platform | null; text: string };
export type Composed = { suggestions: Suggestion[]; dropped: Platform[]; provider: string; model: string };

// The longest draft brain takes, and the longest text it writes for a network (a longer limit counts as this).
export const HELP_MAX_CHARS = 5000;

// `limits` is the most characters each network takes; brain keeps a rewrite (and ideas, to the smallest) within it.
export const askHelp = (task: HelpTask, text: string, limits: Partial<Record<Platform, number>>, cancel?: AbortSignal) =>
  api<Composed>("/v1/ai/compose", "POST", {
    task,
    text,
    platforms: Object.entries(limits).map(([platform, limit]) => ({ platform, limit: Math.min(limit, HELP_MAX_CHARS) })),
  }, AI_WAIT_MS, cancel);

// The refusals that AI settings can fix: the composer links there.
export const fixedInAiSettings = (f: Failure) => f === "ai_off" || f === "no_ai_key" || f === "no_ai_credits" || f === "ai_daily_cap";

// What a refusal means for the person, in one sentence with what to do.
export function helpProblem(f: Failure): string {
  switch (f) {
    case "ai_off":
      return "AI is off for this team. An owner or admin can turn it on in AI settings.";
    case "no_ai_key":
      return "Writing help needs an AI key. An owner or admin can save the team's own in AI settings.";
    case "no_ai_credits":
      return "This month's AI replies and your AI credits are used up. Save your own AI key in AI settings, or buy credits.";
    case "ai_daily_cap":
      return "The team's AI allowance for the last 24 hours is used up. Save your own AI key in AI settings, or try again later.";
    case "rate_limited":
      return "That is 10 asks in 10 minutes. Wait a few minutes, then ask again.";
    case "ai_failed":
      return "The AI gave nothing usable this time. Try again, or change the draft a little.";
    case "timeout":
      return "The AI took too long to answer. Try again in a moment.";
    case "invalid_text":
      return `Writing help works from a draft of 1 to ${HELP_MAX_CHARS.toLocaleString("en")} characters. Shorten it, then ask again.`;
    case "invalid_platforms":
    case "invalid_task":
      return "Writing help couldn't use these networks. Reload the page, then ask again.";
    case "signed_out":
      return "You were signed out. Sign in again, then ask again.";
    default:
      return "Writing help couldn't be reached. Try again in a moment.";
  }
}
