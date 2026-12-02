"use client";

import { useState, type ChangeEvent } from "react";
import type { Failure } from "@/lib/auth";
import { Dialog } from "@/components/dialog";
import { importContacts, type ContactImportResult } from "@/lib/contacts";
import { invalidCsv, MAX_CONTACTS, MAX_FILE_BYTES, readContactsCsv, reasonText, type ContactRow } from "@/lib/contact-import";
import { isFailure, problemText } from "@/components/team-ui";
import { Icon } from "@/components/ui";

const th = "border-b border-ink/10 px-3 py-2 text-left font-bold";
const td = "border-t border-ink/10 px-3 py-2 align-top";

function save(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  URL.revokeObjectURL(url);
}

// "Import CSV" on Contacts: a file, a preview of its rows, then the counts and a download of
// the rows brain left out. A handle is all a row needs.
export function ContactImport({ onClose, onImported }: { onClose: () => void; onImported: () => void }) {
  const [fileError, setFileError] = useState<string | null>(null);
  const [rows, setRows] = useState<ContactRow[] | null>(null);
  const [result, setResult] = useState<ContactImportResult | null>(null);
  const [problem, setProblem] = useState<Failure | null>(null);
  const [running, setRunning] = useState(false);

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    setRows(null);
    setResult(null);
    setProblem(null);
    setFileError(null);
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) return setFileError("The file is over 1 MB. Split it into smaller files.");
    const read = readContactsCsv(await file.text());
    if (typeof read === "string") return setFileError(read);
    setRows(read);
  }

  async function run() {
    if (!rows) return;
    setRunning(true);
    setProblem(null);
    const answer = await importContacts(
      rows.map((r) => ({
        handle: r.handle,
        ...(r.display_name ? { display_name: r.display_name } : {}),
        ...(r.email ? { email: r.email } : {}),
        ...(r.tags.length ? { tags: r.tags } : {}),
      })),
    );
    setRunning(false);
    if (isFailure(answer)) return setProblem(answer);
    setResult(answer);
    onImported();
  }

  const preview = rows?.slice(0, 5) ?? [];
  return (
    <Dialog title="Import contacts from a CSV" onClose={onClose} wide>
      {result ? (
        <>
          <p role="status" className="font-bold">
            {result.created} created, {result.updated} updated, {result.skipped} skipped, {result.invalid.length} with a problem.
          </p>
          {result.invalid.length > 0 && (
            <div className="grid gap-2">
              <p className="text-ink-soft">These rows were not imported:</p>
              <ul aria-label="Rows not imported" className="grid list-disc gap-1 pl-5 text-sm">
                {result.invalid.slice(0, 5).map((i) => (
                  <li key={i.row}>
                    Row {i.row}: {reasonText(i.reason)}
                  </li>
                ))}
              </ul>
              {result.invalid.length > 5 && <p className="hint">And {result.invalid.length - 5} more, in the file.</p>}
              <button
                type="button"
                className="btn btn-secondary btn-sm justify-self-start"
                onClick={() => save("socialreins-contacts-with-problems.csv", invalidCsv(rows ?? [], result.invalid))}
              >
                <Icon name="download" className="size-4" />
                Download the rows with problems
              </button>
            </div>
          )}
          <button type="button" className="btn btn-primary justify-self-start" onClick={onClose}>
            Done
          </button>
        </>
      ) : (
        <>
          <p className="text-ink-soft">
            A CSV of up to {MAX_CONTACTS} contacts and 1 MB. The first line names the columns, in any order: handle (required), display_name, email and tags. A contact whose handle is
            already there is updated, not made twice.
          </p>
          <label className="grid gap-1 font-bold">
            CSV file
            <input type="file" accept=".csv,text/csv" onChange={onFile} disabled={running} className="field font-normal" />
          </label>
          {fileError && (
            <p role="alert" className="waitlist-error">
              {fileError}
            </p>
          )}
          {rows && (
            <div className="grid min-w-0 gap-3">
              <p role="status" className="text-sm font-bold">
                {rows.length} {rows.length === 1 ? "contact" : "contacts"} ready to import.
              </p>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[36rem] border-collapse text-sm">
                  <caption className="sr-only">The first rows of the file, in order</caption>
                  <thead>
                    <tr className="text-xs text-ink-soft">
                      {["Row", "Handle", "Display name", "Email", "Tags"].map((h) => (
                        <th key={h} scope="col" className={th}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {preview.map((r) => (
                      <tr key={r.n}>
                        <th scope="row" className={`${td} text-left font-bold tabular-nums`}>
                          {r.n}
                        </th>
                        <td className={td}>{r.handle || <span className="text-ink-soft">(missing)</span>}</td>
                        <td className={td}>{r.display_name || <span className="text-ink-soft">(none)</span>}</td>
                        <td className={td}>{r.email || <span className="text-ink-soft">(none)</span>}</td>
                        <td className={td}>{r.tags.length ? r.tags.join(", ") : <span className="text-ink-soft">(none)</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {rows.length > preview.length && <p className="hint">Showing the first {preview.length} of {rows.length} rows.</p>}
            </div>
          )}
          {problem && (
            <p role="alert" className="waitlist-error">
              {problemText(problem)}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary" disabled={running || !rows} onClick={run}>
              <Icon name="upload" className="size-4" />
              {running ? "Importing..." : rows ? `Import ${rows.length} ${rows.length === 1 ? "contact" : "contacts"}` : "Import"}
            </button>
            <button type="button" className="btn btn-quiet" disabled={running} onClick={onClose}>
              Cancel
            </button>
          </div>
        </>
      )}
    </Dialog>
  );
}
