import { describe, expect, it } from "vitest";
import { htmlToMarkdown, markdownPath, pageOfSegments } from "@/modules/docs/markdown";
import { agentPrompt } from "@/lib/doc-prompts";

const page = `<html><body><header><a href="/">Home</a> menu</header><main>
<aside><a href="/docs/cloud">Cloud</a></aside>
<article><h1>Inbox</h1><p>Read the <a href="/docs/cloud/comments">Comments guide</a> or <a href="https://example.com/x">outside</a> and <a href="/pricing">pricing</a>.</p>
<div data-no-md><button>Copy page</button></div>
<h2>Steps</h2><ol><li>One</li><li>Two <code>x --y</code></li></ol>
<pre><code>docker compose up -d
</code></pre>
<table><tr><th>Network</th><th>Reply</th></tr><tr><td>Bluesky</td><td>yes | no</td></tr></table>
</article></main><footer>(c) 2026</footer></body></html>`;

describe("docs as Markdown", () => {
  it("turns a page into Markdown without the header, sidebar, footer and menu", () => {
    const md = htmlToMarkdown(page, "/docs/cloud/inbox")!;
    expect(md).toContain("# Inbox");
    expect(md).toContain("## Steps");
    expect(md).toMatch(/1\.\s+One/);
    expect(md).toContain("`x --y`");
    expect(md).toContain("```\ndocker compose up -d\n```");
    expect(md).toContain("| Network | Reply |\n| --- | --- |\n| Bluesky | yes \\| no |");
    for (const gone of ["menu", "(c) 2026", "Copy page", "Cloud]("]) expect(md).not.toContain(gone);
  });

  it("points a docs link at its Markdown twin and leaves other links as they are", () => {
    const md = htmlToMarkdown(page, "/docs/cloud/inbox")!;
    expect(md).toContain("[Comments guide](https://socialreins.com/docs/cloud/comments.md)");
    expect(md).toContain("[outside](https://example.com/x)");
    expect(md).toContain("[pricing](https://socialreins.com/pricing)");
    expect(md.startsWith("> Markdown version of https://socialreins.com/docs/cloud/inbox")).toBe(true);
  });

  it("has no Markdown for a page with no main", () => {
    expect(htmlToMarkdown("<p>nothing</p>", "/docs")).toBeNull();
  });

  it("knows which addresses are docs pages", () => {
    expect(pageOfSegments(["index"])).toBe("/docs");
    expect(pageOfSegments(["cloud", "inbox"])).toBe("/docs/cloud/inbox");
    expect(pageOfSegments(["self-hosted"])).toBe("/docs/self-hosted");
    expect(pageOfSegments(["mcp"])).toBe("/docs/mcp");
    expect(pageOfSegments(["cloud", "nope"])).toBeNull();
    expect(pageOfSegments(["..", "admin"])).toBeNull();
    expect(markdownPath("/docs")).toBe("/docs.md");
    expect(markdownPath("/docs/api")).toBe("/docs/api.md");
  });

  it("gives the install page an install prompt and every page its own Markdown address", () => {
    expect(agentPrompt("/docs/self-hosted")).toContain("https://socialreins.com/docs/self-hosted.md");
    expect(agentPrompt("/docs/self-hosted")).toContain("Install and run SocialReins");
    expect(agentPrompt("/docs")).toContain("https://socialreins.com/docs.md");
    expect(agentPrompt("/docs/cloud/inbox")).toContain("answer my questions");
  });
});
