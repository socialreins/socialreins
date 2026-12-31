import { api, failure, request, type Failure } from "@/lib/auth";
import { AI_WAIT_MS } from "@/lib/ai-wait";
import type { LearningSummary } from "@/lib/reply-learning";

// Where a team's AI calls go: "off" until the team turns it on, "ours" (SocialReins AI, our key, a daily allowance) or "own" (the team's key).
export type Source = "off" | "ours" | "own";
// Comment replies: suggestions in Comments only, or suggestions plus replies sent by themselves.
export type ReplyMode = "off" | "suggest" | "auto";
// The API a key's endpoint speaks.
export type Provider = "anthropic" | "openai";
// The key is never sent back, only its last 4 characters. base_url and model are null for the provider's own endpoint and our model.
export type AiKey = { provider: Provider; base_url: string | null; model: string | null; last4: string; updated_at: string };
export type AiSettings = {
  source: Source;
  tone: string | null;
  features: { comment_replies: { mode: ReplyMode; skip_handled: boolean; emojis?: boolean } };
  // Our key is set on this server, so SocialReins AI can be picked.
  ours_available: boolean;
  // Billing is on: our key is paid from the plan's allowance, then credits.
  metered: boolean;
  // Calls on our key in the last 24 hours against the daily allowance (cap 0 is none); null unless the source is ours with billing off.
  usage: { used: number; cap: number } | null;
  // Owners and admins only.
  key: AiKey | null;
  // The number of the automation automatic replies run as, while they are on.
  auto_automation: number | null;
  // Suggestions learn from the replies this team sent after asking for them, never another team's.
  learn: boolean;
  // How the team's replies sound, in its words; null for none.
  voice: string | null;
  // Replies kept to learn from.
  examples: number;
  // The team saved its instructions and rules for AI replies (lib/reply-setup.ts). Absent from a brain that has none.
  reply_setup?: boolean;
  // The learning run (lib/reply-learning.ts). Absent from a brain that has none.
  learning?: LearningSummary;
};
// learn and voice are always sent: brain reads a missing learn as on and a missing voice as none.
export type SettingsInput = { source: Source; tone: string; features: AiSettings["features"]; learn: boolean; voice: string };
export const MAX_FEEDBACK = 300;
export const MAX_VOICE = 1000;
export type KeyInput = { provider: Provider; key: string; base_url?: string; model?: string };
export type KeyTest = { ok: boolean; status: number | null; model: string | null };

export const getAi = () => api<AiSettings>("/v1/team/ai");
export const saveAi = (s: SettingsInput) => api<AiSettings>("/v1/team/ai", "PUT", s);
// Saving a key makes it the team's source. Needs a sign-in from the last 10 minutes (reauth_required).
export const setAiKey = (k: KeyInput) => api<AiKey>("/v1/team/ai-key", "PUT", k);
export const removeAiKey = () => api("/v1/team/ai-key", "DELETE");
export const testAiKey = () => api<KeyTest>("/v1/team/ai-key/test", "POST", {}, AI_WAIT_MS);
// 1 to 5 reply suggestions for a comment, a mention or a DM; `previous` asks for different ones (Regenerate), and
// `feedback` is what a member wants changed this time (sent only when given). Nothing is sent to the network.
// `set_id` names the set brain kept (null while the team's learning is off): a reply that uses one sends it back.
export type Suggestions = { suggestions: string[]; model: string | null; set_id?: string | null };
// brain's 409 setup_needed: the level in effect (the team, or a set that switched replies on for itself) has not
// saved its instructions and rules yet, so nothing was written.
export type SetupNeeded = { setup_needed: { level: "team" | "set"; set_id: string | null } };
export async function suggestReplies(item: string, previous: string[] = [], feedback = "", cancel?: AbortSignal): Promise<Suggestions | SetupNeeded | Failure> {
  const res = await request(`/v1/inbox-items/${encodeURIComponent(item)}/suggestions`, "POST", feedback.trim() ? { previous, feedback: feedback.trim() } : { previous }, AI_WAIT_MS, cancel);
  if (typeof res === "string") return res;
  try {
    if (res.ok) return (await res.json()) as Suggestions;
    if (res.status === 409) {
      const body = await res.clone().json().catch(() => null);
      if (body?.error === "setup_needed") return { setup_needed: { level: body.level === "set" ? "set" : "team", set_id: typeof body.set_id === "string" ? body.set_id : null } };
    }
    return await failure(res);
  } catch {
    return "error";
  }
}
// A draft of the team's voice written from its kept replies (owners and admins); saved only by saveAi.
export const writeVoice = () => api<{ voice: string }>("/v1/team/ai/voice", "POST", {}, AI_WAIT_MS);

// The key fields a form sends: a compatible endpoint names its base URL and model, the provider's own sends neither.
export function keyInput(provider: Provider, key: string, baseUrl: string, model: string): KeyInput {
  const base = baseUrl.trim();
  return base ? { provider, key: key.trim(), base_url: base, model: model.trim() } : { provider, key: key.trim() };
}

// What a test answer means, in a sentence.
export function testText(t: KeyTest): string {
  if (t.ok) return `It works${t.model ? `: ${t.model} answered` : ""}.`;
  if (t.status === 401 || t.status === 403) return "The endpoint refused the key. Check it and save it again.";
  if (t.status === 404) return "The endpoint answered 404. Check the base URL and the model name.";
  if (t.status === 429) return "The endpoint is rate limiting this key. Try again in a minute.";
  if (t.status) return `The endpoint answered with an error (${t.status}).`;
  return "The endpoint did not answer. Check the base URL.";
}

// "12 used, 188 left in the last 24 hours", or no cap.
export function usageText(u: { used: number; cap: number }): string {
  if (u.cap <= 0) return `${u.used} used in the last 24 hours. No daily limit on this server.`;
  return `${u.used} of ${u.cap} used, ${Math.max(0, u.cap - u.used)} left in the last 24 hours.`;
}
