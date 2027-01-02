import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forgetModules } from "@/modules/docs/gate";
import { proxy } from "@/proxy";

// brain's GET /v1/modules.
const brain = (answer: () => Response) => vi.fn<typeof fetch>(async () => answer());
const off = () => brain(() => Response.json({ billing: false, docs: false }));
const on = () => brain(() => Response.json({ billing: false, docs: true }));
const get = (url: string) => proxy(new NextRequest(url));
const OWN = "http://social.example.com";

beforeEach(() => {
  forgetModules();
  vi.stubEnv("BRAIN_URL", "https://api.example.com");
  vi.stubEnv("SENTRY_DSN", "");
  vi.stubEnv("SOCIALREINS_EDITION", "self-hosted");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("the docs module", () => {
  it("off: every docs address goes to the same page on socialreins.com", async () => {
    vi.stubGlobal("fetch", off());
    for (const path of ["/docs", "/docs.md", "/docs/self-hosted/apps", "/docs/cloud/inbox.md", "/llms-full.txt"]) {
      const res = await get(`${OWN}${path}`);
      expect(res.status, path).toBe(307);
      expect(res.headers.get("location"), path).toBe(`https://socialreins.com${path}`);
    }
  });

  it("off: the sitemap and llms.txt name no docs page", async () => {
    vi.stubGlobal("fetch", off());
    for (const path of ["/sitemap.xml", "/llms.txt"]) expect(await (await get(`${OWN}${path}`)).text(), path).not.toContain(`${OWN}/docs`);
  });

  it("on: the install serves its own", async () => {
    vi.stubGlobal("fetch", on());
    expect((await get(`${OWN}/docs/self-hosted`)).status).toBe(200);
    expect(await (await get(`${OWN}/sitemap.xml`)).text()).toContain(`${OWN}/docs`);
  });

  it("serves them when the API server cannot say: down, or older than modules", async () => {
    for (const answer of [() => new Response("no", { status: 404 }), () => { throw new Error("down"); }]) {
      forgetModules();
      vi.stubGlobal("fetch", brain(answer));
      expect((await get(`${OWN}/docs`)).status).toBe(200);
    }
  });

  it("Cloud always serves its docs and never asks", async () => {
    vi.stubEnv("SOCIALREINS_EDITION", "cloud");
    const asked = off();
    vi.stubGlobal("fetch", asked);
    expect((await get("https://socialreins.com/docs")).status).toBe(200);
    expect(asked.mock.calls.filter(([u]) => String(u).endsWith("/v1/modules"))).toEqual([]);
  });
});
