import { api, type Team } from "@/lib/auth";

// UTM tags on a post's links (brain's `utm` of PATCH /v1/team and of a post). Every field is optional: a post's own template
// wins over the team's, `on` is off unless one says on, `source` is the network, `medium` is social and `campaign` is the
// post's list when nothing else names one. brain does the tagging when the post publishes; the composer only previews it.
export type UtmTemplate = { on?: boolean | null; source?: string | null; medium?: string | null; campaign?: string | null };

export const teamUtm = (team: Pick<Team, "utm">): UtmTemplate => team.utm ?? {};

// The team's template; null clears it.
export const setUtm = (utm: UtmTemplate | null) => api<Team>("/v1/team", "PATCH", { utm });

// A tag value as brain keeps it (core::utm::slug): lower case, runs of anything but letters and digits as one dash, at most
// 100 characters. "" when nothing is left, which brain refuses for a value that was typed.
export const utmSlug = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/[^\p{Alphabetic}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 100)
    .replace(/-+$/, "");

// Whether a typed value can be kept: blank (none) or something a tag can carry.
export const utmValueOk = (value: string) => !value.trim() || utmSlug(value) !== "";

export type UtmPreview = { previews: Record<string, string> };
// Each network's text as it will go out, from the team's template and the post's own (`utm`); nothing is saved or sent.
export const previewUtm = (input: { text: string; platforms: string[]; utm?: UtmTemplate; list_id?: string }) =>
  api<UtmPreview>("/v1/team/utm-preview", "POST", input);

// What a composer sends as the post's own template: for a new post, nothing while it matches the team's (brain then
// takes the team's as it is today), else `on` and the campaign typed. A post that already has a template (brain settles
// one when a post is made, so a later change of the team's never reaches it) sends it whole: its source and medium,
// which only the API sets, are kept, and a switch that matches the team's today is still the post's own.
export function utmOut(on: boolean, campaign: string, team: UtmTemplate, kept?: UtmTemplate | null): UtmTemplate | undefined {
  const typed = campaign.trim();
  if (kept) return { on, campaign: typed || undefined, ...(kept.source ? { source: kept.source } : {}), ...(kept.medium ? { medium: kept.medium } : {}) };
  if (on === !!team.on && !typed) return undefined;
  return { on, campaign: typed || undefined };
}

// The http(s) links of a text, as the preview lists them (trailing punctuation left out, as brain does).
export const linksOf = (text: string) => (text.match(/https?:\/\/[^\s]+/g) ?? []).map((l) => l.replace(/[.,;:!?)"']+$/, "")).filter((l) => l.length > "https://".length);
