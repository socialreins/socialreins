// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReplyImages, useReplyPictures } from "@/components/reply-images";
import { picturesBlock } from "@/lib/reply-images";

const upload = vi.hoisted(() => vi.fn());
vi.mock("@/lib/uploads", async (original) => ({ ...(await original<typeof import("@/lib/uploads")>()), uploadFile: upload }));

let made = 0;
beforeEach(() => {
  made = 0;
  upload.mockReset();
  upload.mockImplementation(async () => ({ id: "u", url: `https://brain.test/media/${++made}.png`, content_type: "image/png", size: 1 }));
  URL.createObjectURL = vi.fn(() => `blob:${++made}`);
  URL.revokeObjectURL = vi.fn();
});
afterEach(cleanup);

function Harness({ platform = "bluesky", dm = false }: { platform?: string; dm?: boolean }) {
  const pictures = useReplyPictures();
  return (
    <>
      <p id="reply-count">count</p>
      <ReplyImages pictures={pictures} platform={platform} dm={dm} describedBy="reply-count" />
      <output data-testid="block">{picturesBlock(pictures.pictures) ?? "ok"}</output>
      <output data-testid="links">{pictures.pictures.map((p) => `${p.state}:${p.url ?? ""}:${p.alt}`).join("|")}</output>
    </>
  );
}

const png = (name: string) => new File(["x"], name, { type: "image/png" });
const pick = (...files: File[]) => fireEvent.change(document.getElementById("reply-images-input")!, { target: { files } });

describe("ReplyImages", () => {
  it("shows no control on a network that sends a reply as text only, nor on a DM", () => {
    for (const [platform, dm] of [["x", false], ["threads", false], ["facebook", false], ["instagram", false], ["youtube", false], ["linkedin", false], ["bluesky", true]] as const) {
      const { container, unmount } = render(<Harness platform={platform} dm={dm} />);
      expect(screen.queryByRole("button", { name: "Add image" })).toBeNull();
      expect(container.querySelector("input[type=file]")).toBeNull();
      unmount();
    }
  });

  it("states Bluesky's limits next to the button, which a screen reader gets as its description", () => {
    render(<Harness />);
    const add = screen.getByRole("button", { name: "Add image" });
    expect(add.getAttribute("aria-describedby")).toContain("reply-images-hint");
    expect(document.getElementById("reply-images-hint")!.textContent).toMatch(/Up to 4 images.*1 MB.*300 characters/);
  });

  it("uploads each picked image, with a labelled alt text field and a Remove button", async () => {
    render(<Harness />);
    pick(png("cat.png"), png("dog.png"));
    expect(screen.getByTestId("block").textContent).toMatch(/still uploading/);
    await waitFor(() => expect(screen.getByTestId("block").textContent).toBe("ok"));
    const alt = screen.getByLabelText("Alt text for image 1");
    fireEvent.change(alt, { target: { value: "A cat on a sofa" } });
    expect(screen.getByLabelText("Alt text for image 2")).toBeTruthy();
    expect(screen.getByTestId("links").textContent).toContain(":A cat on a sofa");
    expect(screen.getByRole("button", { name: "Remove image 1, cat.png" })).toBeTruthy();
    expect(upload).toHaveBeenCalledTimes(2);
  });

  it("stops at four, says so, and names a file left out", async () => {
    render(<Harness />);
    pick(png("1.png"), png("2.png"), png("3.png"), png("4.png"), png("5.png"));
    await waitFor(() => expect(screen.getByTestId("block").textContent).toBe("ok"));
    expect(screen.getAllByRole("listitem").filter((li) => li.querySelector("img"))).toHaveLength(4);
    expect(screen.getByRole("alert").textContent).toContain("5.png was left out");
    expect((screen.getByRole("button", { name: "Add image" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("4 of 4 images added.")).toBeTruthy();
  });

  it("keeps a picture whose upload failed, says why, holds the reply back and can try again", async () => {
    upload.mockResolvedValueOnce("media_type_not_supported");
    render(<Harness />);
    pick(png("cat.png"));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Not uploaded: it is not a JPEG, PNG, WebP, GIF");
    expect(screen.getByTestId("block").textContent).toMatch(/did not upload/);
    // The thumbnail and its alt field are still there: nothing was dropped.
    expect(screen.getByLabelText("Alt text for image 1")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.getByTestId("block").textContent).toBe("ok"));
    expect(upload).toHaveBeenCalledTimes(2);
  });

  it("removes a picture, tells a screen reader, and returns the focus to Add image", async () => {
    render(<Harness />);
    pick(png("cat.png"));
    await waitFor(() => expect(screen.getByTestId("block").textContent).toBe("ok"));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Remove image 1, cat.png" })));
    expect(screen.queryByLabelText("Alt text for image 1")).toBeNull();
    expect(screen.getByText("Image 1 removed.")).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Add image" }));
    expect(URL.revokeObjectURL).toHaveBeenCalled();
  });

  it("refuses a file that is no image Bluesky takes without uploading it", () => {
    render(<Harness />);
    pick(new File(["x"], "clip.mp4", { type: "video/mp4" }));
    expect(screen.getByRole("alert").textContent).toContain("clip.mp4 was left out");
    expect(upload).not.toHaveBeenCalled();
  });
});
