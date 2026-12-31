// @vitest-environment jsdom
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AuthorAvatar } from "@/components/author";

afterEach(cleanup);

describe("AuthorAvatar", () => {
  it("shows the initial when the picture fails to load, as an expired Meta CDN link does", () => {
    const author = { id: "1", handle: "@ann", name: "Ann", avatar_url: "https://scontent.xx.fbcdn.net/p.jpg" };
    const { container } = render(<AuthorAvatar author={author} />);
    const img = container.querySelector("img");
    expect(img).toBeTruthy();
    fireEvent.error(img!);
    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toBe("A");
  });
});
