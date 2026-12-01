import { afterEach, describe, expect, it, vi } from "vitest";
import {
  acceptInvitation,
  checkSlug,
  createTeam,
  deleteTeam,
  grantable,
  invite,
  listMembers,
  mayChange,
  previewInvitation,
  removeMember,
  renameTeam,
  roleArticle,
  revokeInvitation,
  setRole,
  setSlug,
  switchTeam,
} from "@/lib/teams";
import { apiUrl } from "@/lib/waitlist";
import { setReauth, setTabTeam } from "@/lib/auth";

const reply = (status: number, body?: unknown) =>
  vi.fn(async () => (body === undefined ? new Response(null, { status }) : Response.json(body, { status })));
const call = (fetch: ReturnType<typeof vi.fn>) => fetch.mock.calls[0] as unknown as [string, RequestInit];

afterEach(() => vi.unstubAllGlobals());

describe("team requests", () => {
  const team = { id: "t1", name: "Acme", role: "owner" };

  it.each([
    ["createTeam", () => createTeam("Acme"), "/v1/teams", "POST", { name: "Acme" }],
    ["createTeam with an address", () => createTeam("Acme", "acme"), "/v1/teams", "POST", { name: "Acme", slug: "acme" }],
    ["setSlug", () => setSlug("acme", "k7q2mf"), "/v1/team/slug", "PATCH", { slug: "acme", team: "k7q2mf" }],
    ["setSlug to the default", () => setSlug(null, "k7q2mf"), "/v1/team/slug", "PATCH", { slug: null, team: "k7q2mf" }],
    ["switchTeam", () => switchTeam("t1"), "/v1/current-team", "PUT", { team_id: "t1" }],
    ["renameTeam", () => renameTeam("Acme"), "/v1/team", "PATCH", { name: "Acme" }],
    ["setRole", () => setRole("u/1", "admin"), "/v1/team/members/u%2F1", "PATCH", { role: "admin" }],
    ["invite", () => invite("a@b.co", "member"), "/v1/team/invitations", "POST", { email: "a@b.co", role: "member" }],
  ] as const)("%s sends JSON with credentials", async (_, run, path, method, body) => {
    const fetch = reply(200, team);
    vi.stubGlobal("fetch", fetch);
    expect(await run()).toEqual(team);
    const [url, init] = call(fetch);
    expect(url).toBe(`${apiUrl}${path}`);
    expect(init).toMatchObject({ method, credentials: "include" });
    expect(JSON.parse(init.body as string)).toEqual(body);
  });

  it("checks an address with the team it is for", async () => {
    const fetch = reply(200, { slug: "acme", available: true, reason: null });
    vi.stubGlobal("fetch", fetch);
    expect(await checkSlug("acme", "k7q2mf")).toEqual({ slug: "acme", available: true, reason: null });
    expect(call(fetch)[0]).toBe(`${apiUrl}/v1/slugs/check?slug=acme&for_team=k7q2mf`);
    await checkSlug("a&b");
    expect((fetch.mock.calls[1] as unknown as [string])[0]).toBe(`${apiUrl}/v1/slugs/check?slug=a%26b`);
  });

  it("deletes the team it names, relying on a recent sign-in", async () => {
    const fetch = reply(204);
    vi.stubGlobal("fetch", fetch);
    expect(await deleteTeam("k7q2mf")).toBe("ok");
    expect(JSON.parse(call(fetch)[1].body as string)).toEqual({ team: "k7q2mf" });
  });

  it("removes, revokes and accepts without a body", async () => {
    for (const [run, path, method] of [
      [() => removeMember("u1"), "/v1/team/members/u1", "DELETE"],
      [() => revokeInvitation("i1"), "/v1/team/invitations/i1", "DELETE"],
      [() => acceptInvitation("tok"), "/v1/invitations/tok", "POST"],
    ] as const) {
      const fetch = reply(204);
      vi.stubGlobal("fetch", fetch);
      expect(await run()).toBe("ok");
      expect(call(fetch)[0]).toBe(`${apiUrl}${path}`);
      expect(call(fetch)[1]).toMatchObject({ method, credentials: "include" });
      expect(call(fetch)[1].body).toBeUndefined();
    }
  });

  it.each([
    [403, "forbidden"],
    [403, "reauth_required"],
    [403, "email_mismatch"],
    [404, "not_found"],
    [409, "last_owner"],
    [409, "last_team"],
    [409, "already_member"],
    [409, "already_invited"],
    [422, "invalid_name"],
    [422, "invalid_role"],
    [422, "invalid_email"],
    [429, "rate_limited"],
    [502, "mail_failed"],
  ])("maps %i %s", async (status, code) => {
    vi.stubGlobal("fetch", reply(status, { error: code }));
    expect(await listMembers()).toBe(code);
  });

  it("maps 401, unknown codes, network failures and timeouts", async () => {
    vi.stubGlobal("fetch", reply(401, { error: "unauthorized" }));
    expect(await previewInvitation("t")).toBe("signed_out");
    vi.stubGlobal("fetch", reply(403, { error: "forbidden_origin" }));
    expect(await previewInvitation("t")).toBe("error");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    expect(await previewInvitation("t")).toBe("error");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new DOMException("slow", "TimeoutError")));
    expect(await previewInvitation("t")).toBe("timeout");
  });
});

describe("role rules", () => {
  it("lets only an owner touch the owner role", () => {
    expect(mayChange("owner", "owner")).toBe(true);
    expect(mayChange("admin", "owner")).toBe(false);
    expect(mayChange("admin", "member")).toBe(true);
    expect(mayChange("member", "member")).toBe(false);
    expect(grantable("owner")).toEqual(["owner", "admin", "member"]);
    expect(grantable("admin")).toEqual(["admin", "member"]);
    expect(grantable("member")).toEqual([]);
  });

  it("picks the article from the role", () => {
    expect(["owner", "admin", "member"].map((r) => `${roleArticle(r as "owner")} ${r}`)).toEqual(["an owner", "an admin", "a member"]);
  });
});

describe("teamRole", () => {
  it("prefixes every role with Team, and reads an unknown value as a member", async () => {
    const { teamRole } = await import("@/lib/teams");
    expect(["owner", "admin", "member"].map(teamRole)).toEqual(["Team owner", "Team admin", "Team member"]);
    expect(["viewer", "", "toString"].map(teamRole)).toEqual(["Team member", "Team member", "Team member"]);
  });
});

// The bug this guards: every call reads the tab's team as it is sent, so a delete refused on team A until the sign-in
// was fresh went out for team B when the tab had moved there before the person confirmed.
describe("a call sent again after a fresh sign-in", () => {
  afterEach(() => {
    setReauth();
    setTabTeam(null);
  });
  const refused = () => vi.fn(async () => Response.json({ error: "reauth_required" }, { status: 403 }));
  const teamOf = (fetch: ReturnType<typeof vi.fn>, n: number) => ((fetch.mock.calls[n] as unknown as [string, RequestInit])[1].headers as Record<string, string>)["X-Team"];

  it.each([
    ["deleteTeam", () => deleteTeam("teama1")],
    ["setSlug", () => setSlug("acme", "teama1")],
  ])("%s is dropped, never sent for the team the tab moved to", async (_name, act) => {
    const fetch = refused();
    vi.stubGlobal("fetch", fetch);
    setTabTeam("teama1");
    // The person confirms after Back took the tab to team B.
    setReauth((_call, retry) => {
      setTabTeam("teamb2");
      return retry();
    });
    expect(await act()).toBe("reauth_required");
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(teamOf(fetch, 0)).toBe("teama1");
  });

  it("goes again for the same team while the tab stays on it", async () => {
    const fetch = refused();
    vi.stubGlobal("fetch", fetch);
    setTabTeam("teama1");
    setReauth((_call, retry) => retry());
    await deleteTeam("teama1");
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(teamOf(fetch, 1)).toBe("teama1");
  });
});
