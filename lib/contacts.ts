import { api } from "@/lib/auth";
import type { Item } from "@/lib/inbox";

// A person who wrote to one of the team's accounts, kept by brain per network.
export type Contact = {
  id: string;
  // The number in its address; the UUID `id` still works in brain's API and in old links.
  number: number;
  platform: string;
  external_id: string;
  handle: string | null;
  display_name: string | null;
  // Kept from a CSV import; no inbox item sets it.
  email: string | null;
  avatar_url: string | null;
  tags: string[];
  notes: string | null;
  // Kept out of every broadcast: set by a "stop" DM or by hand, cleared by "start".
  opted_out?: boolean;
  first_seen_at: string;
  last_seen_at: string;
  items_count: number;
};
export type ContactPage = { items: Contact[]; next_cursor: string | null };
// One contact comes with its latest inbox items, 20 at most.
export type ContactDetail = Contact & { recent: Item[] };
export type TagCount = { tag: string; count: number };

export const MAX_TAGS = 20;
export const MAX_TAG = 30;
export const MAX_NOTES = 2000;

// A typed tag as brain keeps it: lower case, no commas, 1 to 30 characters. Empty when nothing is left.
export const cleanTag = (raw: string) => [...raw.replaceAll(",", " ").trim().replace(/\s+/g, " ").toLowerCase()].slice(0, MAX_TAG).join("").trim();
// `tags` with `raw` added; the same list back when it is empty, already there or the list is full.
export function addTag(tags: string[], raw: string, max = MAX_TAGS) {
  const tag = cleanTag(raw);
  return !tag || tags.includes(tag) || tags.length >= max ? tags : [...tags, tag];
}

const enc = encodeURIComponent;

// `accountIds`: only people who wrote to one of these accounts (the picked set's).
export type ContactQuery = { q?: string; tag?: string; platform?: string; accountIds?: string[] };
// Latest seen first; pass `next_cursor` back as `cursor` for the next page.
export function listContacts({ q, tag, platform, accountIds }: ContactQuery, cursor?: string | null) {
  const p = new URLSearchParams();
  if (q) p.set("q", q);
  if (tag) p.set("tag", tag);
  if (platform) p.set("platform", platform);
  if (accountIds?.length) p.set("account_ids", accountIds.slice(0, 100).join(","));
  if (cursor) p.set("cursor", cursor);
  return api<ContactPage>(`/v1/contacts${p.size ? `?${p}` : ""}`);
}
export const getContact = (id: string) => api<ContactDetail>(`/v1/contacts/${enc(id)}`);
// `tags` replaces the whole set; `notes` null clears them. Any member sets `opted_out`; only owners and admins clear it.
export const updateContact = (id: string, patch: { notes?: string | null; tags?: string[]; opted_out?: boolean }) => api<Contact>(`/v1/contacts/${enc(id)}`, "PATCH", patch);
// Owners and admins only. The contact's name, tags and notes go; its items stay in the inbox.
export const deleteContact = (id: string) => api(`/v1/contacts/${enc(id)}`, "DELETE");
export const listContactTags = () => api<TagCount[]>("/v1/contact-tags");

// One row of the import: a handle, and what to keep beside it. Brain lowercases the tags.
export type ContactImportRow = { handle: string; display_name?: string; email?: string; tags?: string[] };
export type ContactImportResult = {
  created: number;
  updated: number;
  skipped: number;
  // The rows brain left out, numbered from the first row under the header.
  invalid: { row: number; reason: string }[];
};
export const importContacts = (rows: ContactImportRow[]) => api<ContactImportResult>("/v1/contacts/import", "POST", { rows });

export const contactName = (c: Pick<Contact, "display_name" | "handle" | "external_id">) => c.display_name || (c.handle ? `@${c.handle}` : c.external_id);
