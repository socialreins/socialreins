// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { act } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PublicPostView } from "@/components/public-post";

const post = {
  team: "Acme",
  body: "Hello from the page",
  media: [],
  thread: [],
  details: "",
  newsletter: false,
  published_at: "2026-11-20T09:00:00Z",
  links: [],
};

// brain's answers: the page itself, and the providers the sign-up forms ask for.
const mock = (page: () => Response) =>
  vi.fn((url: string) => Promise.resolve(String(url).endsWith("/auth/providers") ? Response.json({ google: false, turnstileSiteKey: null }) : page()));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("PublicPostView", () => {
  it("offers Retry when the post could not be read, and shows it once the retry works", async () => {
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      mock(() => (++calls === 1 ? new Response(null, { status: 503 }) : Response.json(post))),
    );
    render(<PublicPostView code="abcd234567" />);
    expect(await screen.findByText(/couldn't be loaded/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Hello from the page")).toBeTruthy();
    expect(calls).toBe(2);
  });

  it("gives a picture its author's alt text and caps the report's email box", async () => {
    vi.stubGlobal("fetch", mock(() => Response.json({ ...post, media: ["https://example.com/cat.png"], media_alt: ["A cat on a wall"] })));
    render(<PublicPostView code="abcd234567" />);
    expect(await screen.findByAltText("A cat on a wall")).toBeTruthy();
    expect(screen.getByLabelText("Email for an answer (optional)").getAttribute("maxlength")).toBe("254");
  });

  it("shows the post the server read without asking again, and keeps what was typed before the script ran", async () => {
    const fetched = mock(() => new Response(null, { status: 500 }));
    vi.stubGlobal("fetch", fetched);
    const view = <PublicPostView code="abcd234567" first={{ ...post, newsletter: true }} api="https://brain.test" />;
    const box = document.createElement("div");
    document.body.append(box);
    box.innerHTML = renderToString(view);
    expect(box.textContent).toContain("Hello from the page");
    expect(box.textContent).toContain("November 20, 2026");
    const set = (label: string, value: string) => ((screen.getByLabelText(label) as HTMLInputElement).value = value);
    set("Your email, to get the newsletter of Acme", "a@example.com");
    set("What is wrong with it?", "spam");
    set("More detail (optional)", "It is spam");
    set("Email for an answer (optional)", "b@example.com");
    const root = await act(async () => hydrateRoot(box, view));
    await vi.waitFor(() => expect(screen.getByRole("button", { name: "Subscribe" }).hasAttribute("disabled")).toBe(false));
    const value = (label: string) => (screen.getByLabelText(label) as HTMLInputElement).value;
    expect(value("Your email, to get the newsletter of Acme")).toBe("a@example.com");
    expect(value("What is wrong with it?")).toBe("spam");
    expect(value("More detail (optional)")).toBe("It is spam");
    expect(value("Email for an answer (optional)")).toBe("b@example.com");
    expect(fetched.mock.calls.filter(([url]) => String(url).includes("/v1/public/pages/"))).toEqual([]);
    await act(async () => root.unmount());
    box.remove();
  });

  it("shows an uploaded picture as a small copy that opens in full, and leaves another host's picture unlinked", () => {
    vi.stubGlobal("fetch", mock(() => Response.json(post)));
    const upload = "https://brain.test/media/cat.jpg";
    render(<PublicPostView code="abcd234567" first={{ ...post, media: [upload, "https://example.com/dog.png"], media_alt: ["A cat", "A dog"] }} api="https://brain.test" />);
    const via = (url: string) => `https://brain.test/v1/public/image?url=${encodeURIComponent(url)}&w=1200`;
    expect(screen.getByAltText("A cat").getAttribute("src")).toBe(via(upload));
    expect(screen.getByRole("link", { name: "Open the full picture: A cat" }).getAttribute("href")).toBe(upload);
    expect(screen.getByAltText("A dog").getAttribute("src")).toBe(via("https://example.com/dog.png"));
    expect(screen.getByAltText("A dog").closest("a")).toBeNull();
  });
});
