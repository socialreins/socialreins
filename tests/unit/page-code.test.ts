import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// What a page loads before it can show anything: every file its own imports reach. A small helper taken from a big page's file brings that
// whole page along, and nothing in the page's looks gives it away.
const FROM = /^(?:import|export)\s+(?!type\b)([^;]*?)\s*from\s+"@\/([^"]+)"/gm;
const onlyTypes = (names: string) => /^\{[^}]*\}$/.test(names) && names.slice(1, -1).split(",").every((n) => !n.trim() || n.trim().startsWith("type "));

function reach(file: string, seen = new Set<string>()): Set<string> {
  if (seen.has(file)) return seen;
  seen.add(file);
  for (const [, names, path] of readFileSync(file, "utf8").matchAll(FROM)) {
    const next = [`${path}.tsx`, `${path}.ts`].find((f) => existsSync(f));
    if (next && !onlyTypes(names)) reach(next, seen);
  }
  return seen;
}

describe("the code a page loads up front", () => {
  it("is not the Accounts, Automations or Posts page for the Inbox", () => {
    const files = reach("components/inbox.tsx");
    expect(files).toContain("components/post-card.tsx");
    for (const file of ["components/connections.tsx", "components/automations.tsx", "components/automation-form.tsx", "components/posts.tsx"]) expect([...files]).not.toContain(file);
  });

  it("is not another page's, nor what few people open, for the frame around every page", () => {
    const files = reach("components/app-shell.tsx");
    // The search box stays in it: it opens at once, also with no connection.
    expect(files).toContain("components/command-palette.tsx");
    for (const file of ["lib/automations.ts", "lib/inbox.ts", "lib/comments.ts", "lib/posts.ts", "components/admin-setup.tsx", "components/install-steps.tsx"]) expect([...files]).not.toContain(file);
  });

  it("is not the Inbox, the Posts page or the automations for the other pages", () => {
    for (const page of ["contacts", "tasks", "lists", "post-analytics", "dashboard", "post-editor"]) {
      const files = reach(`components/${page}.tsx`);
      for (const file of ["components/inbox.tsx", "components/posts.tsx", "lib/automations.ts"]) expect([page, file, files.has(file)]).toEqual([page, file, false]);
    }
  });

  it("is not the public pages' texts for anything in the app", () => {
    for (const page of ["post-editor", "bio-editor", "inbox", "posts", "dashboard", "connections"]) {
      const files = reach(`components/${page}.tsx`);
      for (const file of ["lib/seo.ts", "lib/compare.ts", "lib/guides.ts"]) expect([page, files.has(file)]).toEqual([page, false]);
    }
  });
});
