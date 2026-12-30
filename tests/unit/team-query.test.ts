import { afterEach, describe, expect, it, vi } from "vitest";

// How a call names its team. X-Team on a call to another origin costs a CORS preflight, a round trip before the call itself, so a read
// there says it in the query; brain takes the query only from the web app's own origins (an Origin header), which a call
// to the page's own address does not carry, so there every call keeps the header.
async function on(page: string, brain: string) {
  vi.resetModules();
  vi.stubGlobal("window", { __BRAIN_URL: brain, dispatchEvent: () => true });
  vi.stubGlobal("location", new URL(page));
  const fetch = vi.fn(async () => Response.json({}));
  vi.stubGlobal("fetch", fetch);
  const auth = await import("@/lib/auth");
  const sent = (n = 0) => {
    const [url, init] = fetch.mock.calls[n] as unknown as [string, RequestInit];
    const headers = new Headers(init.headers);
    return { url, method: init.method ?? "GET", team: headers.get("X-Team"), headers: [...headers.keys()], credentials: init.credentials };
  };
  return { auth, sent, fetch };
}
const APP = "https://app.example.com/t/acme22/home";
const BRAIN = "https://brain.example.com";

afterEach(() => vi.unstubAllGlobals());

describe("a read on another origin", () => {
  it("names the team in the query and sends no header that needs a preflight", async () => {
    const { auth, sent } = await on(APP, BRAIN);
    auth.setTabTeam("acme22");
    await auth.api("/v1/connections");
    await auth.request("/v1/posts?status=draft");
    await auth.apiDetail("/v1/team/ai");
    await auth.listPasskeys();
    expect([0, 1, 2, 3].map((n) => sent(n).url)).toEqual([
      `${BRAIN}/v1/connections?team=acme22`,
      `${BRAIN}/v1/posts?status=draft&team=acme22`,
      `${BRAIN}/v1/team/ai?team=acme22`,
      `${BRAIN}/auth/passkeys?team=acme22`,
    ]);
    for (const n of [0, 1, 2, 3]) expect(sent(n)).toMatchObject({ method: "GET", headers: [], credentials: "include" });
  });

  it("reads the tab's team as it is sent, and names none while the tab has none", async () => {
    const { auth, sent } = await on(APP, BRAIN);
    await auth.api("/v1/teams");
    auth.setTabTeam("acme22");
    await auth.api("/v1/labels");
    auth.setTabTeam("beta33");
    await auth.api("/v1/labels");
    expect([0, 1, 2].map((n) => sent(n).url)).toEqual([`${BRAIN}/v1/teams`, `${BRAIN}/v1/labels?team=acme22`, `${BRAIN}/v1/labels?team=beta33`]);
  });
});

describe("the X-Team header stays", () => {
  it("on every write, with or without a body", async () => {
    const { auth, sent } = await on(APP, BRAIN);
    auth.setTabTeam("acme22");
    await auth.api("/v1/labels", "POST", { name: "Spring" });
    await auth.api("/v1/labels/l1", "DELETE");
    await auth.request("/v1/posts/p1/approve", "POST");
    expect([0, 1, 2].map((n) => [sent(n).method, sent(n).url, sent(n).team])).toEqual([
      ["POST", `${BRAIN}/v1/labels`, "acme22"],
      ["DELETE", `${BRAIN}/v1/labels/l1`, "acme22"],
      ["POST", `${BRAIN}/v1/posts/p1/approve`, "acme22"],
    ]);
  });

  it("on /auth/me, where it also makes the team the current one", async () => {
    const { auth, sent } = await on(APP, BRAIN);
    auth.setTabTeam("acme22");
    await auth.getMe();
    expect(sent()).toMatchObject({ url: `${BRAIN}/auth/me`, team: "acme22" });
  });

  it("on reads too when web and brain share one address", async () => {
    const { auth, sent } = await on(APP, "https://app.example.com");
    auth.setTabTeam("acme22");
    await auth.api("/v1/connections");
    expect(sent()).toMatchObject({ url: "https://app.example.com/v1/connections", team: "acme22" });
  });
});
