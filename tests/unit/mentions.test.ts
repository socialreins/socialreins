import { describe, expect, it } from "vitest";
import { charCount, limits, mentions, telegramTextApart, withinLimit, withoutMentions, youtubeText } from "@/lib/counts";
import { mentionLine, mentionOutcome, mentionThere, mentionWarning, namedMentions, withMention } from "@/lib/mentions";
import { checkPost, type Post } from "@/lib/posts";

const at = Date.parse("2026-11-10T12:00:00Z");
const post = (p: Partial<Post>) => ({ social_set_id: "d", platform: "bluesky", status: "published", scheduled_at: null, targets: [], ...p }) as Post;
const target = (social_account_id: string, status: "published" | "failed" = "published") => ({ social_account_id, status }) as Post["targets"][number];

describe("the token", () => {
  // The same cases as brain's crates/core/src/post.rs.
  it.each([
    ["see {{post:1}} now", "see now"],
    ["see {{post:1}}", "see"],
    ["{{post:1}} see", "see"],
    ["see {{post:1}}.", "see."],
    ["one\n{{post:1}}\ntwo", "one\ntwo"],
    ["one\n\n{{post:1}}\n\ntwo", "one\n\ntwo"],
    ["one\n\n{{post:1}}", "one"],
    ["{{post:1}}\n\ntwo", "two"],
    ["one {{post:1}}\ntwo", "one\ntwo"],
    ["{{post:1}}", ""],
    ["  keep  my  spaces  ", "  keep  my  spaces  "],
  ])("removes it from %j", (from, to) => expect(withoutMentions(from)).toBe(to));

  // The web server does this for a public page's title. A pattern that tried from every space took seconds.
  it("removes it at once from a text with a very long run of spaces", () => {
    const gap = " ".repeat(200_000);
    const start = performance.now();
    expect(withoutMentions(`a${gap}b \t{{post:1}} c`)).toBe(`a${gap}b c`);
    expect(performance.now() - start).toBeLessThan(2_000);
  }, 60_000);

  it("is read only in its exact shape", () => {
    expect(mentions("see {{post:12}} and {{post:3}}")).toEqual([12, 3]);
    for (const not of ["{{post:}}", "{{post:a}}", "{{post: 1}}", "{post:1}", "{{title}}"]) expect(mentions(not)).toEqual([]);
  });

  it("takes no room in any count", () => {
    const body = `${"a".repeat(300)} {{post:1}}`;
    expect(charCount("bluesky", body)).toBe(300);
    expect(withinLimit("bluesky", body)).toBe(true);
    expect(charCount("x", "hi {{post:1}}")).toBe(2);
    expect(youtubeText("{{post:1}}\nTitle").title).toBe("Title");
    // Telegram is the exception: room for the link (below).
    expect(charCount("threads", "hi {{post:1}}")).toBe(2);
  });

  it("keeps room for the link Facebook and Telegram add", () => {
    for (const p of ["facebook", "telegram"] as const) {
      expect(charCount(p, "hi {{post:1}}")).toBe(72);
      expect(charCount(p, "{{post:1}}")).toBe(0);
      expect(charCount(p, "hi")).toBe(2);
      expect(withinLimit(p, `${"a".repeat(limits[p].chars - 70)} {{post:1}}`)).toBe(true);
      expect(withinLimit(p, `${"a".repeat(limits[p].chars - 69)} {{post:1}}`)).toBe(false);
    }
    expect(charCount("linkedin", "hi {{post:1}}")).toBe(2);
    expect(telegramTextApart(`${"a".repeat(1000)} {{post:1}}`, 1)).toBe(true);
  });

  it("stands for a text, but not for a YouTube title", () => {
    expect(checkPost("{{post:1}}", [], "bluesky")).toBeNull();
    expect(checkPost("{{post:1}}", ["https://a.test/v.mp4"], "youtube")).toBe("empty_post");
  });

  it("goes in once, at the cursor or in the place of the one there", () => {
    expect(withMention("look", 7, 4, 4).text).toBe("look {{post:7}}");
    expect(withMention("a {{post:1}} b", 7, 0, 0).text).toBe("a {{post:7}} b");
    expect(namedMentions("see {{post:7}}")).toBe("see [post #7]");
  });
});

describe("what a network does with it", () => {
  it("quotes beside words, reposts alone, else leaves it out", () => {
    expect(mentionOutcome("bluesky", false, true)).toBe("quote");
    expect(mentionOutcome("x", false, true)).toBe("removed");
    expect(mentionOutcome("x", true, true)).toBe("repost");
    expect(mentionOutcome("instagram", false, true)).toBe("removed");
    expect(mentionOutcome("instagram", true, true)).toBe("nothing");
    expect(mentionOutcome("bluesky", false, false)).toBe("removed");
    expect(mentionOutcome("bluesky", true, false)).toBe("nothing");
  });

  it("reshares on LinkedIn unless there is media, and links on Facebook and Telegram", () => {
    expect(mentionOutcome("linkedin", false, true)).toBe("reshare");
    expect(mentionOutcome("linkedin", true, true)).toBe("reshare");
    expect(mentionOutcome("linkedin", false, true, true)).toBe("removed");
    for (const p of ["facebook", "telegram"] as const) {
      expect(mentionOutcome(p, false, true, true)).toBe("link");
      expect(mentionOutcome(p, true, true)).toBe("link");
      expect(mentionOutcome(p, false, false)).toBe("removed");
      expect(mentionOutcome(p, true, false)).toBe("nothing");
    }
  });

  it("finds no link on a private Telegram channel", () => {
    const there = [post({ targets: [target("a")] })];
    expect(mentionThere(there, { id: "a", set_ids: ["d"], handle: null }, "telegram", at)).toBe(false);
    expect(mentionThere(there, { id: "a", set_ids: ["d"], handle: "@acme_news" }, "telegram", at)).toBe(true);
  });

  it("says reshared and linked, and what the link costs", () => {
    expect(
      mentionLine(7, [
        { name: "LinkedIn", platform: "linkedin", outcome: "reshare" },
        { name: "Facebook", platform: "facebook", outcome: "link" },
        { name: "Telegram", platform: "telegram", outcome: "link" },
      ]),
    ).toBe("Post #7: reshared on LinkedIn, linked on Facebook and Telegram. The link keeps 70 characters of the limit.");
    expect(mentionLine(7, [{ name: "LinkedIn", platform: "linkedin", outcome: "removed", media: true }])).toBe(
      "Post #7: removed on LinkedIn. LinkedIn can't reshare beside media.",
    );
  });

  it("counts an account the post is on, or will be on before this one", () => {
    const account = { id: "a", set_ids: ["d"] };
    expect(mentionThere([post({ targets: [target("a")] })], account, "bluesky", at)).toBe(true);
    expect(mentionThere([post({ targets: [target("b"), target("a", "failed")] })], account, "bluesky", at)).toBe(false);
    const soon = post({ status: "scheduled", scheduled_at: "2026-11-10T11:00:00Z" });
    expect(mentionThere([soon], account, "bluesky", at)).toBe(true);
    expect(mentionThere([soon], account, "x", at)).toBe(false);
    expect(mentionThere([{ ...soon, account_ids: ["b"] }], account, "bluesky", at)).toBe(false);
  });

  it("warns when the picked post goes out later or not at all", () => {
    const later = post({ status: "scheduled", scheduled_at: "2026-11-11T11:00:00Z" });
    expect(mentionWarning(7, [later], at)).toBe("Post #7 goes out after this one, so it won't be shared.");
    expect(mentionWarning(7, [post({ status: "draft" })], at)).toBe("Post #7 isn't published, so it won't be shared.");
    expect(mentionWarning(7, [post({ targets: [target("a")] })], at)).toBeNull();
  });

  it("says it in one line", () => {
    expect(
      mentionLine(7, [
        { name: "Bluesky", platform: "bluesky", outcome: "quote" },
        { name: "Mastodon", platform: "mastodon", outcome: "quote" },
        { name: "LinkedIn", platform: "linkedin", outcome: "removed" },
      ]),
    ).toBe("Post #7: quoted on Bluesky and Mastodon, removed on LinkedIn. Mastodon quotes need server 4.5 or later.");
  });
});
