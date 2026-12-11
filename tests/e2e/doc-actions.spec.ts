import { expect, test } from "@playwright/test";

test.use({ permissions: ["clipboard-read", "clipboard-write"] });

test("a docs page has a Copy page menu for people and for AI agents", async ({ page }) => {
  await page.goto("/docs/self-hosted");
  const copy = page.getByRole("button", { name: "Copy page", exact: true });
  await copy.click();
  await expect(page.getByRole("status").filter({ hasText: "Page copied as Markdown." })).toBeVisible();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toContain("# Install");
  expect(text).not.toContain("Copy page");

  await page.getByRole("button", { name: "More ways to share this page" }).click();
  const menu = page.getByRole("menu", { name: "Share this page" });
  await expect(menu.getByText("For people")).toBeVisible();
  await expect(menu.getByText("For AI agents")).toBeVisible();
  await expect(menu.getByText("For everyone")).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: "View as Markdown" })).toHaveAttribute("href", "/docs/self-hosted.md");
  await expect(menu.getByRole("menuitem", { name: "Open in ChatGPT" })).toHaveAttribute("href", /^https:\/\/chatgpt\.com\/\?q=.*docs%2Fself-hosted\.md/);
  await expect(menu.getByRole("menuitem", { name: "Open in Claude" })).toHaveAttribute("href", /^https:\/\/claude\.ai\/new\?q=/);
  await expect(menu.getByRole("menuitem", { name: "All pages for bots (llms.txt)" })).toHaveAttribute("href", "/llms.txt");

  await menu.getByRole("menuitem", { name: "Copy prompt for your agent" }).click();
  await expect(menu).toBeHidden();
  const prompt = await page.evaluate(() => navigator.clipboard.readText());
  expect(prompt).toContain("https://socialreins.com/docs/self-hosted.md");
  expect(prompt).toContain("Install and run SocialReins");

  // Escape closes it and gives the focus back to the button.
  await page.getByRole("button", { name: "More ways to share this page" }).click();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(page.getByRole("button", { name: "More ways to share this page" })).toBeFocused();
});

for (const path of ["/docs", "/docs/cloud/inbox", "/docs/api", "/docs/mcp"]) {
  test(`${path} has the menu and names its Markdown twin in the head`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole("button", { name: "Copy page", exact: true })).toBeVisible();
    const href = path === "/docs" ? "/docs.md" : `${path}.md`;
    await expect(page.locator('link[rel="alternate"][type="text/markdown"]')).toHaveAttribute("href", new RegExp(`^https://socialreins.com${href.replace(".", "\\.")}$`));
  });
}
