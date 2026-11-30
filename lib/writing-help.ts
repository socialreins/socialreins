import { api, type Failure } from "@/lib/auth";
import type { Platform } from "@/lib/posts";

// brain's POST /v1/ai/compose: suggestions only, nothing is saved or posted.
export type HelpTask = "ideas" | "rewrite" | "hashtags";
export type Suggestion = { platform: Platform | null; text: string };
export type Composed = { suggestions: Suggestion[]; dropped: Platform[]; provider: string; model: string };

// `limits` is the most characters each network takes; brain keeps a rewrite (and ideas, to the smallest) within it.
export const askHelp = (task: HelpTask, text: string, limits: Partial<Record<Platform, number>>) =>
  api<Composed>("/v1/ai/compose", "POST", { task, text, platforms: Object.entries(limits).map(([platform, limit]) => ({ platform, limit })) });

// What a refusal means for the person, in one sentence with what to do.
export function helpProblem(f: Failure): string {
  switch (f) {
    case "no_ai_key":
      return "Writing help needs an AI key. An owner or admin can add the team's own on the Billing page.";
    case "no_ai_credits":
      return "This month's AI replies and your AI credits are used up. Add your own AI key on the Billing page, or buy credits.";
    case "ai_daily_cap":
      return "Our AI key has reached this team's limit for today. Add your own AI key on the Billing page, or try again tomorrow.";
    case "rate_limited":
      return "That is 10 asks in 10 minutes. Wait a few minutes, then ask again.";
    case "ai_failed":
      return "The AI gave nothing usable this time. Try again, or change the draft a little.";
    default:
      return "Writing help couldn't be reached. Try again in a moment.";
  }
}
