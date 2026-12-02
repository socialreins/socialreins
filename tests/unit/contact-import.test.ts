import { describe, expect, it } from "vitest";
import { cleanHandle, invalidCsv, MAX_CONTACTS, readContactsCsv, reasonText, splitTags } from "@/lib/contact-import";

const read = (csv: string) => {
  const r = readContactsCsv(csv);
  if (typeof r === "string") throw new Error(r);
  return r;
};

describe("readContactsCsv", () => {
  it("maps the columns by name in any order and case, and ignores the others", () => {
    const [row, ...rest] = read("EMAIL,extra,Handle,Display name,tags\r\nada@example.com,zzz,@Ada,Ada Lovelace,\r\n");
    expect(rest).toHaveLength(0);
    expect(row!.n).toBe(1);
    expect(row!.handle).toBe("Ada");
    expect(row!.display_name).toBe("Ada Lovelace");
    expect(row!.email).toBe("ada@example.com");
    expect(row!.tags).toEqual([]);
    expect(row!.cells).toEqual({ handle: "@Ada", display_name: "Ada Lovelace", email: "ada@example.com", tags: "" });
  });

  it("reads a BOM, quotes, CRLF, line breaks and tags split by comma or semicolon", () => {
    const [row] = read('\ufeffhandle,tags,display_name\n"ada","a-b,Lead","""big"" spender"\n');
    expect(row!.handle).toBe("ada");
    expect(row!.tags).toEqual(["a-b", "Lead"]);
    expect(row!.display_name).toBe('"big" spender');
  });

  it("leaves out blank lines and numbers the rows that remain", () => {
    const rows = read("handle\nada\n\n,\ngrace\n");
    expect(rows.map((r) => [r.n, r.handle])).toEqual([
      [1, "ada"],
      [2, "grace"],
    ]);
  });

  it("refuses a file with no handle column, no rows, or over 2000 contacts", () => {
    expect(readContactsCsv("name\nAda")).toMatch(/at least handle/);
    expect(readContactsCsv("handle\n\n")).toMatch(/no contacts/);
    expect(readContactsCsv(`handle\n${"a\n".repeat(MAX_CONTACTS + 1)}`)).toMatch(new RegExp(`${MAX_CONTACTS + 1} contacts`));
    expect(read(`handle\n${"a\n".repeat(MAX_CONTACTS)}`)).toHaveLength(MAX_CONTACTS);
  });

  it("drops the quote a failures download adds before a formula", () => {
    const [row] = read("handle,display_name\nada,'=HYPERLINK(\"x\")\n");
    expect(row!.display_name).toBe('=HYPERLINK("x")');
  });
});

describe("handles and tags", () => {
  it("trims a handle and its @, and splits tags once each in any case", () => {
    expect(cleanHandle("  @@Ada.Bsky.Social ")).toBe("Ada.Bsky.Social");
    expect(splitTags("VIP, vip; lead,,")).toEqual(["VIP", "lead"]);
  });

  it("words brain's reasons for the dialog and the download", () => {
    expect(reasonText("handle_required")).toBe("The handle is missing.");
    expect(reasonText("invalid_tag")).toMatch(/1 to 30 characters/);
    expect(reasonText("something_new")).toBe("This row couldn't be imported.");
  });
});

describe("invalidCsv", () => {
  it("gives the rows brain left out, as the file had them, with the reason", () => {
    const rows = read('handle,display_name,tags\nada,Ada,"vip, lead"\n,No name,\n');
    const csv = invalidCsv(rows, [
      { row: 2, reason: "handle_required" },
      { row: 9, reason: "invalid_tag" },
    ]);
    const lines = csv.trimEnd().split("\r\n");
    expect(lines[0]).toBe("handle,display_name,email,tags,error");
    expect(lines[1]).toBe(',No name,,,The handle is missing.');
    expect(lines).toHaveLength(2);
  });
});
