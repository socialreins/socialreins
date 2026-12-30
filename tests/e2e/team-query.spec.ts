import { createServer, type Server } from "node:http";
import { expect, test } from "./brain";

// What the browser really sends brain, without page.route, which answers preflights by itself: a read asks nothing first and
// names the tab's team in the query (lib/auth.ts).
// The stand-in server holds port 8080: keep this file's tests in one worker, in order.
test.describe.configure({ mode: "default" });

const teams = [
  { id: "t1", name: "Acme", code: "acme22", role: "owner" },
  { id: "t2", name: "Beta", code: "beta33", role: "member" },
];
let server: Server;
let calls: { method: string; path: string; header?: string; query: string | null }[] = [];

test.beforeAll(async () => {
  server = createServer((req, res) => {
    const url = new URL(req.url!, "http://localhost:8080");
    const header = req.headers["x-team"] as string | undefined;
    calls.push({ method: req.method!, path: url.pathname, header, query: url.searchParams.get("team") });
    res.setHeader("Access-Control-Allow-Origin", req.headers.origin ?? "*");
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Access-Control-Allow-Headers", "content-type,x-team");
    res.setHeader("Content-Type", "application/json");
    // Like brain: the header first, else the query, which counts only with an Origin.
    const named = header ?? (req.headers.origin ? url.searchParams.get("team") : null);
    const team = teams.find((t) => t.code === named) ?? teams[0];
    const body =
      url.pathname === "/auth/me"
        ? { id: "u-me", email: "me@example.com", name: "Me", username: null, current_team: team }
        : url.pathname === "/v1/labels"
          ? [{ id: `l-${team!.code}`, name: `Label of ${team!.name}`, color: "blue" }]
          : url.pathname === "/v1/teams"
            ? teams
            : [];
    res.end(JSON.stringify(body));
  });
  // Another spec's stand-in may still hold the port.
  for (let tries = 0; ; tries++) {
    const taken = await new Promise<Error | null>((done) => {
      server.once("error", done);
      server.listen(8080, () => (server.off("error", done), done(null)));
    });
    if (!taken) break;
    if (tries > 120) throw new Error(`no stand-in for brain on 8080: ${taken.message}`);
    await new Promise((r) => setTimeout(r, 500));
  }
});
test.afterAll(() => new Promise<void>((done) => (server.closeAllConnections(), server.close(() => done()))));
test.beforeEach(() => void (calls = []));

test("reads need no preflight, and two tabs on two teams each see their own", async ({ context }) => {
  await context.addInitScript(() => localStorage.setItem("passkey-prompt-snoozed-at", String(Date.now())));
  const one = await context.newPage();
  const two = await context.newPage();
  await Promise.all([one.goto("/t/acme22/posts"), two.goto("/t/beta33/posts")]);
  await expect(one.getByRole("list", { name: "Label" })).toContainText("Label of Acme");
  await expect(two.getByRole("list", { name: "Label" })).toContainText("Label of Beta");
  // The first tab again, now that the second one's team is the account's current one.
  await one.locator("aside").getByRole("link", { name: "Calendar" }).click();
  await expect(one).toHaveURL("/t/acme22/calendar");
  await expect(one.getByRole("list", { name: "Label" })).toContainText("Label of Acme");
  await expect(two.getByRole("list", { name: "Label" })).toContainText("Label of Beta");

  // The web server's own look at a team's address (/v1/public/) names no team.
  const reads = calls.filter((c) => c.method === "GET" && c.path.startsWith("/v1/") && !c.path.startsWith("/v1/public/"));
  expect(reads.length).toBeGreaterThan(5);
  expect(reads.filter((c) => c.header !== undefined || !["acme22", "beta33"].includes(c.query ?? ""))).toEqual([]);
  // Only /auth/me, which keeps the header, is asked about first.
  expect([...new Set(calls.filter((c) => c.method === "OPTIONS").map((c) => c.path))]).toEqual(["/auth/me"]);
});
