import { afterEach, describe, expect, it, vi } from "vitest";
import { codes, failure } from "@/lib/auth";
import { readCsv, type BulkRow } from "@/lib/bulk";
import {
  atHandle,
  connectable,
  connectTelegram,
  oauthProviders,
  offered,
  providerState,
  setTelegramInbox,
  telegramChat,
  telegramChatCodes,
  telegramMessages,
  telegramTokenCodes,
} from "@/lib/connections";
import { PUBLIC_PLATFORMS, TELEGRAM_CAPTION_CHARS, charCount, charLimit, limits, overLimit, telegramTextApart, withinLimit } from "@/lib/counts";
import { feedPlatforms } from "@/lib/feeds";
import { altPlatforms, checkComment, checkCover, checkMediaTypes, checkPost, checkThread, isPlatform, mediaTypes, publishing, sizeHint } from "@/lib/posts";
import { limitRows, networkCounters } from "@/lib/tools";
import { platformName, platformOf, platforms, publicPlatforms } from "@/components/platform-icons";
import { apiUrl } from "@/lib/waitlist";

const reply = (status: number, body?: unknown) =>
  vi.fn(async () => (body === undefined ? new Response(null, { status }) : Response.json(body, { status })));
const call = (fetch: ReturnType<typeof vi.fn>) => fetch.mock.calls[0] as unknown as [string, RequestInit];

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// Every code brain's POST /v1/connections/telegram answers with (app/src/controllers/telegram.rs).
const CONNECT_CODES = ["invalid_token", "invalid_chat", "chat_not_found", "chat_not_supported", "bot_cannot_post", "rate_limited", "telegram_unreachable", "telegram_failed", "forbidden"] as const;

describe("connecting Telegram", () => {
  it("posts the bot token and the chat to /v1/connections/telegram, with the long connect timeout", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    const fetch = reply(201, { id: "t1" });
    vi.stubGlobal("fetch", fetch);
    expect(await connectTelegram("123456:ABC-DEF", "@mychannel")).toEqual({ id: "t1" });
    const [url, init] = call(fetch);
    expect(url).toBe(`${apiUrl}/v1/connections/telegram`);
    expect(init).toMatchObject({ method: "POST", credentials: "include" });
    expect(JSON.parse(init.body as string)).toEqual({ bot_token: "123456:ABC-DEF", chat: "@mychannel" });
    expect(timeout).toHaveBeenLastCalledWith(30_000);
  });

  it("reads every refusal as its own code and has a sentence for each", async () => {
    const status: Record<string, number> = { rate_limited: 429, telegram_unreachable: 502, telegram_failed: 502, forbidden: 403 };
    for (const code of CONNECT_CODES) {
      vi.stubGlobal("fetch", reply(status[code] ?? 422, { error: code }));
      expect(await connectTelegram("1:a", "@c"), code).toBe(code);
      const text = telegramMessages[code];
      expect(text, code).toBeTruthy();
      expect(text, code).not.toContain(String.fromCharCode(0x2014));
    }
    expect(telegramMessages.timeout).toContain("may still connect");
    // A plan limit names the limit, as for every other connect.
    expect(await failure(Response.json({ error: "plan_limit", limit: "accounts" }, { status: 402 }))).toBe("plan_limit_accounts");
    for (const code of [...telegramTokenCodes, ...telegramChatCodes]) expect((codes as readonly string[]).includes(code), code).toBe(true);
    // Each field's codes are apart, so only the field at fault is marked.
    expect(telegramTokenCodes.some((c) => telegramChatCodes.includes(c))).toBe(false);
  });

  it("is a form network, offered only when brain names it", () => {
    expect(connectable.has("telegram")).toBe(true);
    expect(oauthProviders.has("telegram")).toBe(false);
    const listed = [{ provider: "telegram", configured: true }];
    expect(offered("telegram", listed)).toBe(true);
    expect(providerState("telegram", listed)).toBe("available");
    // A brain from before Telegram: not in the list, so not in Add account at all.
    expect(offered("telegram", [{ provider: "bluesky", configured: true }])).toBe(false);
    expect(offered("telegram", [])).toBe(false);
    // Every other network stays listed, as "Not set up" when brain has no app for it.
    expect(offered("pinterest", [])).toBe(true);
    expect(offered("bluesky", [])).toBe(true);
  });

  it("writes a handle with one @ and fills the chat of an account to connect again", () => {
    expect(atHandle("@mychannel")).toBe("@mychannel");
    expect(atHandle("alice.bsky.social")).toBe("@alice.bsky.social");
    expect(telegramChat({ handle: "@mychannel", external_id: "-1001234567890" })).toBe("@mychannel");
    expect(telegramChat({ handle: null, external_id: "-1001234567890" })).toBe("-1001234567890");
  });
});

describe("a Telegram post", () => {
  it("takes 4096 UTF-16 code units, an emoji counting 2", () => {
    expect(limits.telegram).toEqual({ chars: 4096, media: 10, thread: false, comment: null, cover: false });
    expect(charLimit("telegram")).toBe(4096);
    expect(charCount("telegram", "héllo")).toBe(5);
    expect(charCount("telegram", "a\u{1F600}")).toBe(3);
    expect(overLimit("telegram", "a".repeat(4096))).toBe(false);
    expect(overLimit("telegram", "a".repeat(4097))).toBe(true);
    expect(withinLimit("telegram", "\u{1F600}".repeat(2048))).toBe(true);
    expect(withinLimit("telegram", "\u{1F600}".repeat(2049))).toBe(false);
  });

  it("is checked as brain checks it: text or media, 10 files, no thread, first comment or cover", () => {
    const media = (n: number) => Array.from({ length: n }, (_, i) => `https://a.example/${i}.jpg`);
    expect(checkPost("hi", [], "telegram")).toBeNull();
    expect(checkPost("", media(1), "telegram")).toBeNull();
    expect(checkPost(" ", [], "telegram")).toBe("empty_post");
    expect(checkPost("a".repeat(4097), [], "telegram")).toBe("too_long");
    // With media the limit is the same: a long caption follows as its own message.
    expect(checkPost("a".repeat(4096), media(3), "telegram")).toBeNull();
    expect(checkPost("hi", media(10), "telegram")).toBeNull();
    expect(checkPost("hi", media(11), "telegram")).toBe("too_many_images");
    expect(checkThread("hi", [], [{ body: "two", media: [] }], "telegram")).toEqual({ failure: "thread_not_supported" });
    expect(checkComment("first", "telegram")).toBe("first_comment_not_supported");
    expect(checkCover("https://a.example/c.jpg", "telegram", 1)).toBe("cover_not_supported");
    expect(altPlatforms).not.toContain("telegram");
  });

  it("takes JPEG, PNG, WebP and MP4, mixed, and refuses a GIF or a MOV", () => {
    expect(mediaTypes.telegram.types).toEqual(["jpeg", "png", "webp", "mp4"]);
    expect(checkMediaTypes(["https://a.example/1.jpg", "https://a.example/2.png", "https://a.example/3.webp", "https://a.example/4.mp4"], "telegram")).toBeNull();
    expect(checkMediaTypes(["https://a.example/1.mp4", "https://a.example/2.mp4"], "telegram")).toBeNull();
    expect(checkMediaTypes(["https://a.example/1.gif"], "telegram")).toBe("media_type_not_supported");
    expect(checkMediaTypes(["https://a.example/1.mov"], "telegram")).toBe("media_type_not_supported");
    expect(checkMediaTypes(["https://a.example/1.pdf"], "telegram")).toBe("media_type_not_supported");
  });

  it("says its 50 MB video limit, and no GIF limit since it takes none", () => {
    expect(sizeHint(["telegram"])).toBe(
      "Size limits: a video up to 50 MB on Telegram; an image or PDF up to 100 MB (a photo too large for a network is made smaller for you). Sizes are checked when you save.",
    );
    expect(sizeHint(["bluesky", "telegram"])).toBe(
      "Size limits: a video up to 100 MB on Bluesky, 50 MB on Telegram; an image or PDF up to 100 MB (a photo too large for a network is made smaller for you); a GIF up to 1 MB on Bluesky. Sizes are checked when you save.",
    );
    expect(sizeHint(["threads", "telegram"])).toContain("a video up to 1 GB (50 MB on Telegram)");
  });

  it("goes out as a reply under the media when the text is over a caption's 1024", () => {
    expect(TELEGRAM_CAPTION_CHARS).toBe(1024);
    expect(telegramTextApart("a".repeat(1024), 1)).toBe(false);
    expect(telegramTextApart("a".repeat(1025), 1)).toBe(true);
    expect(telegramTextApart("\u{1F600}".repeat(513), 2)).toBe(true);
    // Without media the text is the message itself.
    expect(telegramTextApart("a".repeat(4000), 0)).toBe(false);
  });
});

describe("where Telegram is listed", () => {
  it("is a network of the app, with its name and mark", () => {
    expect(isPlatform("telegram")).toBe(true);
    expect(publishing).toContain("telegram");
    expect(platformName("telegram")).toBe("Telegram");
    expect(platformOf("telegram")?.path).toBeTruthy();
    expect(platforms.map((p) => p.id)).toContain("telegram");
    // Every network that publishes has a mark, and the reverse.
    expect(platforms.map((p) => p.id).sort()).toEqual([...publishing].sort());
  });

  it("is left out of the public pages and tools until it has had a live test", () => {
    expect(PUBLIC_PLATFORMS).not.toContain("telegram");
    // Mastodon waits for its own live test too.
    expect(PUBLIC_PLATFORMS).toHaveLength(publishing.length - 2);
    expect(publicPlatforms.map((p) => p.id)).not.toContain("telegram");
    expect(publicPlatforms).toHaveLength(platforms.length - 2);
    expect(limitRows.map((r) => r.platform)).not.toContain("telegram");
    expect(networkCounters.map((n) => n.platform)).not.toContain("telegram");
  });

  it("can be posted to from a CSV row and from a feed", () => {
    const [named] = readCsv("text,networks\nHello,telegram\n", ["bluesky", "telegram"]) as BulkRow[];
    expect(named?.errors).toEqual([]);
    expect(named?.networks).toEqual(["telegram"]);
    // A row that names no network goes to every one the set has, Telegram too: it needs no media and no settings.
    const [every] = readCsv("text\nHello\n", ["bluesky", "telegram"]) as BulkRow[];
    expect(every?.networks).toEqual(["bluesky", "telegram"]);
    const accounts = [
      { provider: "telegram", set_ids: ["d"] },
      { provider: "youtube", set_ids: ["d"] },
    ];
    expect(feedPlatforms("d", accounts, ["youtube", "telegram"])).toEqual(["telegram"]);
  });
});

describe("the Telegram inbox switch", () => {
  it("puts enabled to /v1/connections/{id}/telegram-inbox, with the long timeout", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    const fetch = reply(200, { enabled: true });
    vi.stubGlobal("fetch", fetch);
    expect(await setTelegramInbox("tg 1", true)).toEqual({ enabled: true });
    const [url, init] = call(fetch);
    expect(url).toBe(`${apiUrl}/v1/connections/tg%201/telegram-inbox`);
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body as string)).toEqual({ enabled: true });
    expect(timeout).toHaveBeenCalledWith(30_000);
  });

  it("knows the public address refusal and says it in words", async () => {
    expect(codes).toContain("inbox_needs_public_address");
    expect(await failure(Response.json({ error: "inbox_needs_public_address" }, { status: 422 }))).toBe("inbox_needs_public_address");
    expect(telegramMessages.inbox_needs_public_address).toContain("Needs a public address");
    expect(telegramMessages.inbox_needs_public_address).toContain("Publishing still works.");
  });
});
