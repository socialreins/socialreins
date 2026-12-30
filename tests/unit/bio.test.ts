import { describe, expect, it, vi } from "vitest";
import { bioAddress, bioImage, getPublicBio, goUrl, hostOf, moveLink } from "@/lib/bio";

describe("link in bio helpers", () => {
  it("moves a button one place and stays put at the ends", () => {
    expect(moveLink(["a", "b", "c"], 0, 1)).toEqual(["b", "a", "c"]);
    expect(moveLink(["a", "b", "c"], 2, 1)).toEqual(["a", "c", "b"]);
    const list = ["a", "b"];
    expect(moveLink(list, 0, -1)).toBe(list);
    expect(moveLink(list, 1, 2)).toBe(list);
  });

  it("shows a destination's host without www, and nothing for a bad link", () => {
    expect(hostOf("https://www.example.com/a?b=1")).toBe("example.com");
    expect(hostOf("https://shop.example.co.uk")).toBe("shop.example.co.uk");
    expect(hostOf("nope")).toBe("");
  });

  it("builds the redirect and the picture address from brain's, never the destination's", () => {
    expect(goUrl("https://api.test", "acme", "id 1")).toBe("https://api.test/v1/public/bio/acme/go/id%201");
    expect(bioImage("https://api.test", "https://img.example.com/a.png?x=1&y=2")).toBe("https://api.test/v1/public/image?url=https%3A%2F%2Fimg.example.com%2Fa.png%3Fx%3D1%26y%3D2&w=160");
    expect(bioImage("https://api.test", "https://img.example.com/a.png", 480)).toMatch(/a\.png&w=480$/);
    expect(bioAddress("acme")).toBe("https://socialreins.com/l/acme");
  });

  it("sends the web server's key, and asks brain nothing for a handle that cannot exist", async () => {
    vi.stubEnv("WEB_SERVER_KEY", "secret-key-of-the-web-server-00000");
    const f = vi.fn(async () => new Response(null, { status: 404 }));
    vi.stubGlobal("fetch", f);
    expect(await getPublicBio("ACME", "http://b")).toBeNull();
    expect((f.mock.calls[0] as unknown as [string, RequestInit])[1].headers).toEqual({ "x-web-key": "secret-key-of-the-web-server-00000" });
    expect(await getPublicBio("../etc", "http://b")).toBeNull();
    expect(await getPublicBio("ab", "http://b")).toBeNull();
    expect(f).toHaveBeenCalledTimes(1);
    vi.unstubAllEnvs();
  });

  it("reads the public page: 404 is none, an outage is an error", async () => {
    const page = { handle: "acme", title: "Acme", bio: "", avatar_url: null, links: [] };
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(page)));
    expect(await getPublicBio(" ACME ", "http://b")).toEqual(page);
    expect((vi.mocked(fetch).mock.calls[0] as unknown as [string])[0]).toBe("http://b/v1/public/bio/acme");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 404 })));
    expect(await getPublicBio("acme", "http://b")).toBeNull();
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 429 })));
    expect(await getPublicBio("acme", "http://b")).toBe("error");
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("down"))));
    expect(await getPublicBio("acme", "http://b")).toBe("error");
  });
});
