import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isTeamSegment, legacyRedirect, MOVED, MY_TEAM, splitTeamPath, TEAM_PAGES, teamPath, teamSegment } from "@/lib/team-path";
import { slugProblem } from "@/lib/teams";

describe("team addresses", () => {
  it("puts team pages under /t/<code> and leaves the rest alone", () => {
    expect(teamPath("k7q2mf", "/posts")).toBe("/t/k7q2mf/posts");
    expect(teamPath("k7q2mf", "/posts/12?x=1#top")).toBe("/t/k7q2mf/posts/12?x=1#top");
    expect(teamPath("k7q2mf", "/inbox?item=9")).toBe("/t/k7q2mf/inbox?item=9");
    for (const outside of ["/", "/profile", "/security#passkeys", "/admin/users", "/login?next=/home", "/t/abc234/home", "/postscript"])
      expect(teamPath("k7q2mf", outside)).toBe(outside);
  });

  it("reads the code and the page back, in lowercase", () => {
    expect(splitTeamPath("/t/k7q2mf/posts/12")).toEqual(["k7q2mf", "/posts/12"]);
    expect(splitTeamPath("/t/K7Q2MF/home")).toEqual(["k7q2mf", "/home"]);
    expect(splitTeamPath("/t/k7q2mf")).toEqual(["k7q2mf", "/home"]);
    expect(splitTeamPath("/t/_/connections")).toEqual([MY_TEAM, "/connections"]);
    expect(splitTeamPath("/profile")).toEqual([null, "/profile"]);
    expect(splitTeamPath("/team")).toEqual([null, "/team"]);
  });

  it("builds addresses with the slug when the team has one, else the code, and reads both", () => {
    const plain = { code: "k7q2mf", slug: null };
    const named = { code: "k7q2mf", slug: "acme" };
    expect(teamSegment(plain)).toBe("k7q2mf");
    expect(teamSegment({ code: "k7q2mf" })).toBe("k7q2mf");
    expect(teamSegment(named)).toBe("acme");
    expect(teamPath(teamSegment(named), "/posts/12?x=1")).toBe("/t/acme/posts/12?x=1");
    expect(splitTeamPath("/t/acme/posts/12")).toEqual(["acme", "/posts/12"]);
    expect(isTeamSegment(named, "acme")).toBe(true);
    expect(isTeamSegment(named, "k7q2mf")).toBe(true);
    expect(isTeamSegment(named, "other")).toBe(false);
    expect(isTeamSegment(plain, "k7q2mf")).toBe(true);
    expect(isTeamSegment(plain, "acme")).toBe(false);
    expect(isTeamSegment(plain, MY_TEAM)).toBe(false);
  });

  it("checks a typed slug like brain does", () => {
    for (const ok of ["abc", "acme", "acme-co", "a1-b2-c3", "123", "a".repeat(32)]) expect(slugProblem(ok), ok).toBeNull();
    expect(slugProblem("ab")).toMatch(/3 to 32/);
    expect(slugProblem("a".repeat(33))).toMatch(/3 to 32/);
    for (const bad of ["Acme", "ac me", "ac_me", "acmé", "a.b.c"]) expect(slugProblem(bad), bad).toMatch(/lowercase letters, digits and dashes/);
    expect(slugProblem("-acme")).toMatch(/Start and end/);
    expect(slugProblem("acme-")).toMatch(/Start and end/);
    expect(slugProblem("ac--me")).toMatch(/one dash/);
  });

  it("sends every old address to the current team's", () => {
    expect(legacyRedirect("/posts")).toEqual({ to: "/t/_/posts", permanent: false });
    expect(legacyRedirect("/posts/12")).toEqual({ to: "/t/_/posts/12", permanent: false });
    expect(legacyRedirect("/home")).toEqual({ to: "/t/_/home", permanent: false });
    expect(legacyRedirect("/t/k7q2mf")).toEqual({ to: "/t/k7q2mf/home", permanent: false });
    expect(legacyRedirect("/app")).toEqual({ to: "/home", permanent: true });
    expect(legacyRedirect("/app/posts/12")).toEqual({ to: "/posts/12", permanent: true });
    for (const tail of ["%2F%2Fevil.example", "%5C%5Cevil.example", "%2Fevil.example"]) {
      expect(legacyRedirect(`/app/${tail}`)).toBeNull();
    }
    expect(legacyRedirect("/pricing")).toBeNull();
  });

  it("has a page folder for every team page, and no other", () => {
    expect(readdirSync("app/(app)/t/[team]").sort()).toEqual(TEAM_PAGES.filter((p) => !(p in MOVED)).sort());
  });

  it("sends a page that folded into another to its new place, keeping the rest", () => {
    for (const [from, to] of [
      ["/queue", "/t/_/calendar/slots"],
      ["/feeds", "/t/_/library/feeds"],
      ["/api-tokens", "/t/_/team/tokens"],
      ["/settings", "/t/_/team/tokens"],
      ["/feeds/3", "/t/_/library/feeds/3"],
      ["/t/k7q2mf/queue", "/t/k7q2mf/calendar/slots"],
      ["/t/acme/api-tokens", "/t/acme/team/tokens"],
      ["/t/acme/settings", "/t/acme/team/tokens"],
    ])
      expect(legacyRedirect(from), from).toEqual({ to, permanent: false });
    // A page that stayed, and one whose name only starts like a moved one, are left alone.
    expect(legacyRedirect("/t/k7q2mf/calendar")).toBeNull();
    expect(legacyRedirect("/t/k7q2mf/queues")).toBeNull();
    expect(legacyRedirect("/t/k7q2mf/constructor")).toBeNull();
    // The pages behind More kept their addresses.
    for (const kept of ["/t/k7q2mf/tasks", "/t/k7q2mf/testimonials", "/t/k7q2mf/contacts", "/t/k7q2mf/broadcasts/5", "/t/k7q2mf/newsletters"]) expect(legacyRedirect(kept), kept).toBeNull();
  });

  // A bare <Link href="/posts"> or router.push("/posts") still works through the redirect, but lands on the
  // account's current team, which is the wrong team in a second tab. Team links go through components/team-link.tsx.
  it("no component links to a team page around the helper", () => {
    const page = `["\`]/(${TEAM_PAGES.join("|")})\\b`;
    const files = (readdirSync(".", { recursive: true }) as string[]).filter((f) => /^(components|app)\/.*\.tsx$/.test(f) && f !== "components/team-link.tsx");
    for (const f of files) {
      const src = readFileSync(f, "utf8");
      if (/from "next\/link"/.test(src)) expect(src, f).not.toMatch(new RegExp(`href[=:]\\s*\\{?${page}`));
      if (/useRouter \} from "next\/navigation"|useRouter, /.test(src)) expect(src, f).not.toMatch(new RegExp(`router\\.(push|replace)\\(${page}`));
    }
  });
});
