import { expect, test } from "./brain";

// Kept here rather than read from lib/guides: the test should fail when the copy or a slug changes unexpectedly.
const guides = [
  { slug: "which-ai-model-for-social-content", title: "Which AI model for social content?", updated: "2 January 2027" },
  { slug: "schedule-post-to-several-networks", title: "Post to several social networks at once", updated: "4 December 2026" },
  { slug: "social-media-approval-workflow", title: "Self-hosted approvals before team posts go live", updated: "4 December 2026" },
  { slug: "self-hosting-a-social-media-scheduler", title: "Self-hosted social media scheduler setup", updated: "4 December 2026" },
  { slug: "x-inbox-cost", title: "What an X inbox costs to run", updated: "9 December 2026" },
  { slug: "social-media-mcp-server", title: "Run your social media from Claude or Cursor", updated: "9 December 2026" },
  { slug: "answering-social-comments-at-scale", title: "Answer hundreds of comments, lose none", updated: "9 December 2026" },
  { slug: "utm-tags-and-short-links-for-social-posts", title: "UTM tags and short links for social posts", updated: "9 December 2026" },
  { slug: "social-inbox-automations", title: "Social inbox and automations for teams", updated: "2 December 2026" },
  { slug: "open-source-vs-hosted-social-media-tools", title: "Open source or hosted social media tools", updated: "8 December 2026" },
  { slug: "posting-cadence-small-team", title: "A posting cadence for a team of 1 to 5", updated: "2 December 2026" },
  { slug: "slashing-time-per-network", title: "Less time per network on many accounts", updated: "2 December 2026" },
  { slug: "instagram-facebook-posting-limits", title: "Instagram and Facebook posting limits", updated: "2 December 2026" },
  { slug: "bluesky-for-brands", title: "Bluesky for brands: posting and replies", updated: "2 December 2026" },
  { slug: "linkedin-page-posting-what-works", title: "LinkedIn Page posting: what works today", updated: "2 December 2026" },
];

test("the guides index is in the header and the footer, and lists every guide", async ({ page }) => {
  await page.goto("/");
  // Guides sit under Docs now, not in the top navigation.
  const nav = page.getByRole("navigation", { name: "Site" });
  await nav.locator("summary", { hasText: "More" }).click();
  await nav.getByRole("link", { name: /^Docs/ }).click();
  await page.getByRole("link", { name: "Read the guides" }).click();
  await expect(page).toHaveURL(/\/guides$/);
  await expect(page.getByRole("heading", { name: "Guides", level: 1 })).toBeVisible();
  for (const g of guides) {
    await expect(page.getByRole("link", { name: g.title, exact: true })).toHaveAttribute("href", `/guides/${g.slug}`);
  }
  await expect(page.getByRole("link", { name: "RSS feed" })).toHaveAttribute("href", "/guides/rss.xml");
  await page.goto("/");
  await expect(page.getByRole("contentinfo").getByRole("link", { name: "Guides", exact: true })).toHaveAttribute("href", "/guides");
});

test("every guide renders its own page, date, author and FAQ markup", async ({ page }) => {
  for (const g of guides) {
    const url = `https://socialreins.com/guides/${g.slug}`;
    await page.goto(`/guides/${g.slug}`);
    await expect(page.getByRole("heading", { name: g.title, level: 1 })).toBeVisible();
    await expect(page.getByText(`By The SocialReins team. Last updated ${g.updated}.`)).toBeVisible();
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", url);
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute("content", url);
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", `${g.title}: SocialReins`);
    const description = (await page.locator('meta[name="description"]').getAttribute("content")) ?? "";
    expect(description.length, g.slug).toBeGreaterThanOrEqual(110);
    expect(description.length, g.slug).toBeLessThanOrEqual(160);
    const blocks = (await page.locator('script[type="application/ld+json"]').allTextContents()).map((text) => JSON.parse(text) as Record<string, unknown>);
    const ld = blocks.find((block) => block["@type"] === "FAQPage") as { url: string; mainEntity: Record<string, unknown>[] };
    expect(ld, g.slug).toMatchObject({ "@type": "FAQPage", url });
    expect(ld.mainEntity, g.slug).toHaveLength(3);
    expect(ld.mainEntity[0]).toMatchObject({ "@type": "Question" });
    // The visible FAQ and the markup come from the same answers.
    const questions = await page.locator("section[aria-labelledby=questions] dt").allTextContents();
    expect(questions, g.slug).toHaveLength(3);
    expect(await page.locator("body").innerText()).not.toContain("\u2014");
  }
});

test("an article links to product pages and to another guide", async ({ page }) => {
  await page.goto("/guides/schedule-post-to-several-networks");
  const article = page.locator("article");
  await expect(article.getByRole("link", { name: "post types page" })).toHaveAttribute("href", "/post-types");
  await expect(article.getByRole("link", { name: "features page" })).toHaveAttribute("href", "/features");
  await expect(article.getByRole("link", { name: "the approvals guide" })).toHaveAttribute("href", "/guides/social-media-approval-workflow");
  await expect(page.getByRole("navigation", { name: "More guides" }).getByRole("link", { name: "A posting cadence for a team of 1 to 5" })).toHaveAttribute(
    "href",
    "/guides/posting-cadence-small-team",
  );
});

test("the guides feed lists every article as RSS", async ({ request }) => {
  const response = await request.get("/guides/rss.xml");
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("application/rss+xml");
  const body = await response.text();
  expect(body).toContain("<title>SocialReins guides</title>");
  expect([...body.matchAll(/<item>/g)]).toHaveLength(guides.length);
  for (const g of guides) expect(body).toContain(`https://socialreins.com/guides/${g.slug}`);
});

test("the index and an article fit a phone with no sideways scroll", async ({ page }) => {
  for (const path of ["/guides", "/guides/self-hosting-a-social-media-scheduler"]) {
    await page.goto(path);
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${path} at ${width}`).toBe(true);
    }
  }
});

test("a guide sits in the middle of a wide screen, and the model guide compares in a table", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/guides/which-ai-model-for-social-content");
  const box = (await page.getByRole("article").boundingBox())!;
  expect(Math.abs(box.x - (1440 - box.x - box.width))).toBeLessThan(20);
  await expect(page.getByRole("table").getByRole("columnheader")).toHaveText(["You need", "OpenAI", "Google", "xAI", "Anthropic"]);
  // On a phone the table scrolls in its own box; the page does not.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});
