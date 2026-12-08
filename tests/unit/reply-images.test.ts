import { afterEach, describe, expect, it, vi } from "vitest";
import { replyToItem } from "@/lib/inbox";
import { picturesBlock, replyImages, replyImageSupport, takePictures, uploadProblem, type Picture } from "@/lib/reply-images";
import { apiUrl } from "@/lib/waitlist";

afterEach(() => vi.unstubAllGlobals());

const picture = (over: Partial<Picture> = {}): Picture => ({ key: 1, name: "cat.png", preview: "blob:1", state: "ready", url: "https://brain.test/media/a.png", alt: "", ...over });

describe("replyImageSupport", () => {
  it("offers pictures on a public Bluesky reply, with Bluesky's limits said", () => {
    const s = replyImageSupport("bluesky", false);
    expect(s.supported).toBe(true);
    expect(s.hint).toMatch(/up to 4 images/i);
    expect(s.hint).toMatch(/1 MB/);
    expect(s.hint).toMatch(/GIF/);
    expect(s.hint).toMatch(/300 characters/);
  });

  it("hides the control for a Bluesky DM and for every network whose reply sends text only", () => {
    expect(replyImageSupport("bluesky", true)).toEqual({ supported: false, hint: null });
    for (const network of ["x", "threads", "facebook", "instagram", "youtube", "linkedin", undefined]) {
      expect(replyImageSupport(network, false)).toEqual({ supported: false, hint: null });
    }
  });
});

describe("takePictures", () => {
  const file = (name: string, type = "image/png") => ({ name, type });

  it("takes at most four in all, naming each one left out", () => {
    const five = ["1", "2", "3", "4", "5"].map((n) => file(`${n}.png`));
    const { accepted, problems } = takePictures(five, 0);
    expect(accepted.map((f) => f.name)).toEqual(["1.png", "2.png", "3.png", "4.png"]);
    expect(problems).toEqual(["5.png was left out: a reply takes up to 4 images."]);
    expect(takePictures([file("a.png"), file("b.png")], 3).accepted).toHaveLength(1);
    expect(takePictures([file("a.png")], 4).accepted).toHaveLength(0);
  });

  it("leaves out what Bluesky does not take: PDFs, videos, anything that is no image", () => {
    const { accepted, problems } = takePictures([file("a.pdf", "application/pdf"), file("b.mp4", "video/mp4"), file("c.webp", "image/webp"), file("d.gif", "image/gif"), file("e", "")], 0);
    expect(accepted.map((f) => f.name)).toEqual(["c.webp", "d.gif"]);
    expect(problems).toHaveLength(3);
    expect(problems[0]).toMatch(/a\.pdf was left out: Bluesky takes JPEG, PNG, WebP or GIF/);
  });
});

describe("picturesBlock and replyImages", () => {
  it("holds the reply back while a picture uploads or after one failed, so it never goes out as text alone", () => {
    expect(picturesBlock([])).toBeNull();
    expect(picturesBlock([picture()])).toBeNull();
    expect(picturesBlock([picture(), picture({ key: 2, state: "uploading", url: undefined })])).toMatch(/still uploading/);
    expect(picturesBlock([picture({ state: "failed", url: undefined, error: "x" })])).toMatch(/did not upload/);
    expect(picturesBlock([picture({ alt: "a".repeat(1001) })])).toMatch(/over 1000/);
  });

  it("sends the links of the uploaded ones in order, with trimmed alt text", () => {
    const list = [picture({ alt: "  A cat  " }), picture({ key: 2, url: "https://brain.test/media/b.png" })];
    expect(replyImages(list)).toEqual([
      { url: "https://brain.test/media/a.png", alt: "A cat" },
      { url: "https://brain.test/media/b.png", alt: "" },
    ]);
    // A picture without a link is never sent as one.
    expect(replyImages([picture({ state: "failed", url: undefined })])).toEqual([]);
  });
});

describe("uploadProblem", () => {
  it("says why a picture did not upload, and that the reply is kept", () => {
    expect(uploadProblem("media_type_not_supported")).toMatch(/not a JPEG, PNG, WebP, GIF/);
    expect(uploadProblem("media_too_large")).toMatch(/too large/);
    expect(uploadProblem("rate_limited")).toMatch(/too many uploads/);
    expect(uploadProblem("signed_out")).toMatch(/your reply is kept/);
    expect(uploadProblem("error")).toMatch(/Try again/);
    expect(uploadProblem({ error: "storage_limit", used: 2 * 1024 ** 3, budget: 1024 ** 3 })).toMatch(/storage is full/);
  });
});

describe("replyToItem with images", () => {
  const sentBody = (fetch: ReturnType<typeof vi.fn>) => JSON.parse(((fetch.mock.calls[0] as unknown as [string, RequestInit])[1].body as string) ?? "{}");
  // Queueing ends at once when brain refuses it, which is all these tests need of the wait.
  const refused = () => vi.fn(async () => Response.json({ error: "reply_in_progress" }, { status: 409 }));

  it("names the uploads in the body, and leaves `images` out when there are none", async () => {
    const fetch = refused();
    vi.stubGlobal("fetch", fetch);
    await replyToItem("p1", "hi", false, [{ url: "https://brain.test/media/a.png", alt: "A cat" }]);
    expect((fetch.mock.calls[0] as unknown as [string, RequestInit])[0]).toBe(`${apiUrl}/v1/inbox-items/p1/reply-jobs`);
    expect(sentBody(fetch)).toEqual({ text: "hi", images: [{ url: "https://brain.test/media/a.png", alt: "A cat" }] });
    const plain = refused();
    vi.stubGlobal("fetch", plain);
    await replyToItem("p1", "hi");
    expect(sentBody(plain)).toEqual({ text: "hi" });
  });

  it("returns brain's code and message when a picture was not taken: a refusal, never a sent reply", async () => {
    const message = "Bluesky did not take an image, so the reply was not sent. Try again.";
    vi.useFakeTimers();
    try {
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string) =>
          url.endsWith("/reply-jobs")
            ? Response.json({ id: "j1", inbox_item_id: "p1", state: "queued" }, { status: 202 })
            : Response.json({ id: "j1", state: "failed", status: 422, error: "image_upload_failed", message }),
        ),
      );
      const done = replyToItem("p1", "hi", false, [{ url: "u", alt: "" }]);
      await vi.advanceTimersByTimeAsync(5000);
      expect(await done).toEqual({ code: "image_upload_failed", message });
    } finally {
      vi.useRealTimers();
    }
  });
});
