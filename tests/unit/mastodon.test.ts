import { describe, expect, it } from "vitest";
import {
  connectable,
  connectResult,
  connectResultText,
  formProviders,
  mastodonConnectUrl,
  mastodonServer,
  offered,
  providerState,
} from "@/lib/connections";
import { PUBLIC_PLATFORMS, charCount, charLimit, limits, mastodonLength, overLimit } from "@/lib/counts";
import { altPlatforms, checkMediaTypes, checkPost, mediaTypes, sizeHint } from "@/lib/posts";
import { apiUrl } from "@/lib/waitlist";

describe("Mastodon's count, as brain's mastodon_length", () => {
  it("counts each character once, spaces included, and a code point once", () => {
    expect(mastodonLength("")).toBe(0);
    expect(mastodonLength("hello world")).toBe(11);
    expect(mastodonLength("a  b\n c")).toBe(7);
    expect(mastodonLength("\u{1F600}")).toBe(1);
  });
  it("counts every http or https link as 23, with its trailing punctuation outside it", () => {
    expect(mastodonLength("https://example.com/a/very/long/path?with=query&and=more#and-a-fragment")).toBe(23);
    expect(mastodonLength("see http://a.example)")).toBe(4 + 23 + 1);
    expect(mastodonLength("HTTPS://EXAMPLE.COM.")).toBe(23 + 1);
    expect(mastodonLength("x https://a.co/b, y")).toBe(2 + 23 + 1 + 2);
    // Brain's rule: longer than the scheme itself, so a bare "http://" is 7 characters and "https://" is a link.
    expect(mastodonLength("http://")).toBe(7);
    expect(mastodonLength("https://")).toBe(23);
    expect(mastodonLength("ftp://example.com")).toBe("ftp://example.com".length);
  });
  it("counts a mention of someone on another server as the user part only", () => {
    expect(mastodonLength("@ann@mastodon.social")).toBe(4);
    expect(mastodonLength("hi @ann@mastodon.social!")).toBe(3 + 4 + 1);
    // A local mention, or something that is not one, counts whole.
    expect(mastodonLength("@ann")).toBe(4);
    expect(mastodonLength("@ann@localhost")).toBe("@ann@localhost".length);
    expect(mastodonLength("a@b.com")).toBe(7);
  });
  it("limits a status to 500 and 4 media, and charCount and overLimit follow it", () => {
    expect(limits.mastodon).toEqual({ chars: 500, media: 4, thread: false, comment: null, cover: false });
    expect(charLimit("mastodon")).toBe(500);
    const links = Array.from({ length: 20 }, () => "https://example.com/some/long/address/here").join(" ");
    expect(charCount("mastodon", links)).toBe(20 * 23 + 19);
    expect(overLimit("mastodon", "a".repeat(500))).toBe(false);
    expect(overLimit("mastodon", "a".repeat(501))).toBe(true);
    expect(checkPost("a".repeat(501), [], "mastodon")).toBe("too_long");
    expect(checkPost("a".repeat(500), [], "mastodon")).toBeNull();
  });
});

describe("Mastodon's media", () => {
  const png = (n: number) => Array.from({ length: n }, (_, i) => `https://x.example/${i}.png`);
  it("takes JPEG, PNG, WebP and GIF images and MP4 or MOV videos, and says so", () => {
    expect(mediaTypes.mastodon.types).toEqual(["jpeg", "png", "webp", "gif", "mp4", "mov"]);
    expect(checkMediaTypes(["https://x.example/a.pdf"], "mastodon")).toBe("media_type_not_supported");
    expect(checkMediaTypes(png(4), "mastodon")).toBeNull();
  });
  it("sends a video or a GIF alone, as Mastodon does", () => {
    expect(checkMediaTypes(["https://x.example/a.mp4", "https://x.example/b.png"], "mastodon")).toBe("mixed_media");
    expect(checkMediaTypes(["https://x.example/a.gif", "https://x.example/b.png"], "mastodon")).toBe("mixed_media");
    expect(checkMediaTypes(["https://x.example/a.gif"], "mastodon")).toBeNull();
    expect(checkMediaTypes(["https://x.example/a.mov"], "mastodon")).toBeNull();
  });
  it("takes alt text and has its own 99 MB video size", () => {
    expect(altPlatforms).toContain("mastodon");
    expect(sizeHint(["mastodon"])).toContain("99 MB on Mastodon");
  });
});

describe("Mastodon in the app, not on the public pages", () => {
  it("is not in the public list until it has had a live test", () => {
    expect(PUBLIC_PLATFORMS).not.toContain("mastodon");
    expect(PUBLIC_PLATFORMS).toContain("bluesky");
  });
  it("connects through a form, offered only when brain lists it", () => {
    expect(formProviders.has("mastodon")).toBe(true);
    expect(connectable.has("mastodon")).toBe(true);
    expect(offered("mastodon", [{ provider: "bluesky", configured: true }])).toBe(false);
    expect(offered("mastodon", [{ provider: "mastodon", configured: true }])).toBe(true);
    expect(providerState("mastodon", [{ provider: "mastodon", configured: true }])).toBe("available");
  });
  it("starts the sign-in at brain with the server, as typed and encoded, and nothing else of the person", () => {
    const url = new URL(mastodonConnectUrl("  @ann@mastodon.social "));
    expect(`${url.origin}${url.pathname}`).toBe(`${apiUrl}/connections/mastodon/redirect`);
    expect(url.searchParams.get("host")).toBe("@ann@mastodon.social");
    expect([...url.searchParams.keys()]).toEqual(["host"]);
  });
  it("names the account's server for Reconnect", () => {
    expect(mastodonServer({ external_id: "109@mastodon.social", handle: "@ann@mastodon.social" })).toBe("mastodon.social");
    expect(mastodonServer({ external_id: "109", handle: "@ann@fosstodon.org" })).toBe("fosstodon.org");
    expect(mastodonServer({ external_id: "109", handle: null })).toBe("");
  });
  it("reads brain's landing and says what went wrong in words", () => {
    expect(connectResult("?connected=mastodon")).toEqual({ provider: "mastodon", error: null });
    for (const error of ["invalid_host", "not_mastodon", "mastodon_unreachable", "mastodon_failed", "rate_limited"]) {
      const r = connectResult(`?connect_error=${error}&provider=mastodon`);
      expect(r).toEqual({ provider: "mastodon", error });
      expect(connectResultText(r!, "Mastodon")).not.toMatch(/^Something went wrong/);
    }
    expect(connectResultText({ provider: "mastodon", error: "not_mastodon" }, "Mastodon")).toContain("doesn't answer as Mastodon does");
  });
});
