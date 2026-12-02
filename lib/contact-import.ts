// Contacts import: a CSV of people from a spreadsheet, mapped to the four columns brain takes.
import { csvCell, parseCsv } from "@/lib/csv";

export const MAX_CONTACTS = 2000;
export const MAX_FILE_BYTES = 1_000_000;
export const COLUMNS = ["handle", "display_name", "email", "tags"] as const;
export type Column = (typeof COLUMNS)[number];

export type ContactRow = {
  // 1-based, counting the rows under the header that are not blank.
  n: number;
  // The row's cells as the file has them, for the download of rows with problems.
  cells: Record<Column, string>;
  handle: string;
  display_name: string;
  email: string;
  tags: string[];
};

// A handle as brain keeps it: trimmed, without the @ people type.
export const cleanHandle = (raw: string) => raw.trim().replace(/^@+/, "").trim();

// A tags cell: names separated by commas or semicolons, each once. A tag may have a space in it.
export function splitTags(raw: string): string[] {
  const tags: string[] = [];
  for (const part of raw.split(/[,;]/)) {
    const tag = part.trim();
    if (tag && !tags.some((t) => t.toLowerCase() === tag.toLowerCase())) tags.push(tag);
  }
  return tags;
}

// brain's reason for an invalid row, in the words the dialog and the download use.
const reasons: Record<string, string> = {
  handle_required: "The handle is missing.",
  invalid_handle: "The handle can't be one: use 1 to 100 characters, no spaces, without the @.",
  invalid_tag: "A tag can't be one: tags are 1 to 30 characters, with no commas.",
  too_many_tags: "A contact takes 20 tags at most.",
};
export const reasonText = (code: string) => reasons[code] ?? "This row couldn't be imported.";

// The file's rows, or why it can't be read. The header names the columns in any order and
// case; only handle is required, and other columns are ignored. Blank lines are left out.
export function readContactsCsv(csv: string): ContactRow[] | string {
  const [head, ...body] = parseCsv(csv);
  const columns = (head ?? []).map((h) => h.trim().toLowerCase().replace(/[\s-]+/g, "_"));
  if (!columns.includes("handle"))
    return "The first line must name the columns, with at least handle. Start it with handle,display_name,email,tags.";
  const lines = body.filter((cells) => cells.some((c) => c.trim()));
  if (lines.length === 0) return "The file has no contacts under its header.";
  if (lines.length > MAX_CONTACTS) return `The file has ${lines.length} contacts. Import at most ${MAX_CONTACTS} at a time.`;
  return lines.map((cells, i) => {
    // A download of rows with problems starts a cell that looks like a formula with a quote
    // (csvCell); one quote there is dropped.
    const get = (c: Column) => (columns.includes(c) ? (cells[columns.indexOf(c)] ?? "") : "").replace(/^'(?=[=@+\-\t\r])/, "");
    const row = Object.fromEntries(COLUMNS.map((c) => [c, get(c)])) as Record<Column, string>;
    return {
      n: i + 1,
      cells: row,
      handle: cleanHandle(row.handle),
      display_name: row.display_name.trim(),
      email: row.email.trim(),
      tags: splitTags(row.tags),
    };
  });
}

// The rows brain left out, as the file had them, with an `error` column in plain words.
export function invalidCsv(rows: ContactRow[], invalid: { row: number; reason: string }[]): string {
  const why = new Map(invalid.map((i) => [i.row, reasonText(i.reason)]));
  const lines = rows.filter((r) => why.has(r.n)).map((r) => [...COLUMNS.map((c) => r.cells[c]), why.get(r.n)!].map((v) => csvCell(v)).join(","));
  return [[...COLUMNS, "error"].join(","), ...lines].join("\r\n") + "\r\n";
}
