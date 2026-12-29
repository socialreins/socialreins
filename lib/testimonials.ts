import { failure, request, type Failure } from "@/lib/auth";
import type { Team } from "@/lib/auth";
import type { Metadata } from "next";
import { csvCell } from "@/lib/csv";
import { extraHandle } from "@/lib/inbox";
import { platformName } from "@/components/platform-icons";
import { teamSegment } from "@/lib/team-path";
import { apiUrl } from "@/lib/waitlist";

// A comment or mention a team keeps to reuse as content. The text and author are brain's own copy,
// taken when it was made, so a purged inbox item never empties it.
export type Permission = "not_asked" | "granted" | "declined";
export type Testimonial = {
  id: string;
  // The comment or mention it came from; null once that item is purged or removed.
  inbox_item_id: string | null;
  contact_id: string | null;
  text: string;
  author_name: string | null;
  author_handle: string | null;
  platform: string | null;
  source_url: string | null;
  permission: Permission;
  // On the team's public wall. Only ever true while the permission is granted.
  published: boolean;
  published_at: string | null;
  note: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};
export type TestimonialPage = { items: Testimonial[]; next_cursor: string | null };

// A refusal with the field brain names (`invalid_testimonial`).
export type Problem = { code: Failure; field?: string };
export const isProblem = (r: unknown): r is Problem => typeof r === "object" && r !== null && "code" in r;

const enc = encodeURIComponent;

async function call<T = "ok">(path: string, method = "GET", body?: unknown): Promise<T | Problem> {
  const res = await request(path, method, body);
  if (typeof res === "string") return { code: res };
  if (res.ok) return (res.status === 204 ? "ok" : await res.json()) as T;
  const code = await failure(res.clone());
  const extra = await res.json().catch(() => null);
  return { code, ...(typeof extra?.field === "string" && { field: extra.field }) };
}

// Newest first; pass `next_cursor` back as `cursor` for the next page.
export function listTestimonials(cursor: string | null = null, limit = 50) {
  const p = new URLSearchParams({ limit: String(limit) });
  if (cursor) p.set("cursor", cursor);
  return call<TestimonialPage>(`/v1/testimonials?${p}`);
}
// `text` left out takes the item's own, trimmed by brain.
export const addTestimonial = (inboxItemId: string, note = "") =>
  call<Testimonial>("/v1/testimonials", "POST", { inbox_item_id: inboxItemId, ...(note.trim() && { note: note.trim() }) });
export const changeTestimonial = (id: string, change: { text?: string; note?: string; permission?: Permission; published?: boolean }) =>
  call<Testimonial>(`/v1/testimonials/${enc(id)}`, "PATCH", change);
export const deleteTestimonial = (id: string) => call(`/v1/testimonials/${enc(id)}`, "DELETE");

export const PERMISSIONS: Permission[] = ["not_asked", "granted", "declined"];
export const permissionName: Record<Permission, string> = { not_asked: "Not asked", granted: "Granted", declined: "Declined" };

// Who said it: their name, their handle, the network, in that order, each when known.
export function attribution(t: Pick<Testimonial, "author_name" | "author_handle" | "platform">): string {
  const name = t.author_name?.trim() || (t.author_handle ? `@${t.author_handle}` : "");
  const handle = extraHandle(t.author_name?.trim(), t.author_handle) ? ` (@${t.author_handle})` : "";
  const network = t.platform ? ` on ${platformName(t.platform)}` : "";
  return `${name}${handle}${network}`.trim();
}

// The quote and who said it, as plain text for a post or a document.
export function quoteText(t: Pick<Testimonial, "text" | "author_name" | "author_handle" | "platform">): string {
  const who = attribution(t);
  const quote = `"${t.text.trim()}"`;
  return who ? `${quote}\n${who}` : quote;
}

// The quote as a Markdown blockquote, with who said it and, when brain has one, a link to the post.
export function markdownQuote(
  t: Pick<Testimonial, "text" | "author_name" | "author_handle" | "platform" | "source_url">,
): string {
  const quote = t.text
    .trim()
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");
  const who = attribution(t);
  const link = t.source_url ? `[the original post](${t.source_url})` : "";
  const line = [who, link].filter(Boolean).join(", ");
  return line ? `${quote}\n\n${line}` : quote;
}

// What the composer starts with on "Post it": the quote and the attribution, nothing else.
export const postText = quoteText;

// A short paragraph for a newsletter: who said it, then the words on one line, ready to paste.
export function newsletterParagraph(t: Pick<Testimonial, "text" | "author_name" | "author_handle" | "platform">): string {
  const words = `"${t.text.trim().split(/\s*\n\s*/).join(" ")}"`;
  const who = attribution(t);
  return who ? `${who} said it: ${words}` : words;
}

// The columns of the CSV export, in the order the file shows them.
export const CSV_COLUMNS = [
  "quote",
  "author_name",
  "author_handle",
  "platform",
  "source_url",
  "permission",
  "note",
  "created_at",
] as const;

// The rows as a CSV for a spreadsheet. Granted only by default, since a quote that was not asked
// about or was declined must never be published; `includeAll` writes the set as it is.
export function testimonialsCsv(list: Testimonial[], includeAll = false): string {
  const rows = (includeAll ? list : list.filter((t) => t.permission === "granted")).map((t) =>
    [
      t.text,
      t.author_name ?? "",
      t.author_handle ?? "",
      t.platform ?? "",
      t.source_url ?? "",
      t.permission,
      t.note ?? "",
      t.created_at,
    ]
      .map((v) => csvCell(v))
      .join(","),
  );
  return [CSV_COLUMNS.join(","), ...rows].join("\r\n") + "\r\n";
}

// The name of the file, so it says what it holds before anyone opens it.
export const testimonialsCsvName = (includeAll: boolean) =>
  includeAll ? "testimonials-including-not-asked-and-declined.csv" : "testimonials-granted.csv";

// "Post it" hands the text to the composer through sessionStorage, so a long quote never has to
// fit in an address, and a shared link never carries someone's words in it.
const DRAFT = "testimonial-draft";

// What the last "Post it" handed over, kept in memory too so a rendered twice composer reads it once.
let handed: string | null = null;

// The address of a new post that starts from `t`; `takePostText` gives the composer its text.
export function startPost(t: Pick<Testimonial, "id" | "text" | "author_name" | "author_handle" | "platform">): string {
  handed = null;
  try {
    sessionStorage.setItem(DRAFT, postText(t));
  } catch {
    // A browser that refuses storage still opens the composer, just empty.
  }
  return `/posts/new?testimonial=${t.id}`;
}

// The text `startPost` left, once.
export function takePostText(): string | null {
  if (handed !== null) return handed;
  try {
    const text = sessionStorage.getItem(DRAFT);
    if (text === null) return null;
    sessionStorage.removeItem(DRAFT);
    handed = text;
    return text;
  } catch {
    return null;
  }
}

// What the page says about a permission, in one honest line.
export const permissionNote =
  "Only use a testimonial in your own posts once its person has said yes. The note is for you, and publishing their words stays your call.";

// The public wall: brain's answer for a team, a quote at a time. It carries no source link, no
// note and no ids, so nothing on the wall can lead back to an inbox item or to any of our ids.
export type WallQuote = {
  text: string;
  author_name: string | null;
  author_handle: string | null;
  platform: string | null;
  published_at: string;
};
export type Wall = { team: string; items: WallQuote[] };

// The wall's address: the team's own address (slug, else code), the same one its pages use, so a
// team that changes its slug keeps one wall. `wall` is a reserved team address in brain, so this
// can never be mistaken for a team's own page.
export const wallHref = (team: Pick<Team, "code" | "slug">) => `/wall/${teamSegment(team)}`;

// Brain's public answer for the wall of `team` (slug or code): null when there is no such team
// ("error" when brain could not be asked). `base` is brain's URL: the browser's apiUrl, or
// brainUrl() on the server, where the page builds its metadata too.
export async function getWall(team: string, base = apiUrl, timeoutMs = 10_000): Promise<Wall | null | "error"> {
  try {
    const res = await fetch(`${base}/v1/public/testimonials/${enc(team.trim().toLowerCase())}`, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (res.status === 404) return null;
    return res.ok ? ((await res.json()) as Wall) : "error";
  } catch {
    return "error";
  }
}

// A wall quote's author, the same words the Testimonials page uses.
export const wallAttribution = (q: Pick<WallQuote, "author_name" | "author_handle" | "platform">) => attribution(q);

// The wall's own link preview. Unlike a post's page (/p) a wall is meant to be found: it says the
// team's name and what people said, and nothing that only the team should see.
const cut = (text: string, max: number) => {
  const chars = [...text.replace(/\s+/g, " ").trim()];
  return chars.length > max ? `${chars.slice(0, max - 1).join("").trimEnd()}\u2026` : chars.join("");
};
export function wallMeta(wall: Wall): Metadata {
  const title = `What people say about ${wall.team}`;
  const first = wall.items[0]?.text ?? "";
  const description = cut(first, 160) || `Kind words ${wall.team} kept, with their authors' names.`;
  return {
    title,
    description,
    robots: { index: true, follow: true },
    openGraph: { title, description, type: "website" },
    twitter: { card: "summary", title, description },
  };
}
