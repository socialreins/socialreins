import { afterEach, describe, expect, it, vi } from "vitest";
import { askHelp, helpProblem } from "@/lib/writing-help";

afterEach(() => vi.unstubAllGlobals());

describe("writing help", () => {
  it("holds a long network limit to 5000, so Facebook and X long posts are asked for", async () => {
    const fetch = vi.fn(async () => Response.json({ suggestions: [], dropped: [], provider: "anthropic", model: "m" }));
    vi.stubGlobal("fetch", fetch);
    await askHelp("rewrite", "Spring sale", { facebook: 63206, x: 25000, bluesky: 300 });
    const body = JSON.parse((fetch.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body.platforms).toEqual([
      { platform: "facebook", limit: 5000 },
      { platform: "x", limit: 5000 },
      { platform: "bluesky", limit: 300 },
    ]);
  });

  it("says what each refusal means instead of a network error", () => {
    expect(helpProblem("invalid_text")).toContain("1 to 5,000 characters");
    expect(helpProblem("ai_off")).toBe("AI is off for this team. An owner or admin can turn it on in AI settings.");
    expect(helpProblem("invalid_platforms")).toContain("couldn't use these networks");
    expect(helpProblem("signed_out")).toContain("signed out");
    expect(helpProblem("error")).toContain("couldn't be reached");
  });
});
