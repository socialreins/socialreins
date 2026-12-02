import { expect, test } from "@playwright/test";

// The free tools: they run in the browser, so these tests need no brain and no mock. The character counter and the
// thread splitter count with lib/counts.ts, the same rules as the composer (pinned by tests/unit/tools.test.ts).

test("the tools hub lists both tools and says what they do", async ({ page }) => {
  await page.goto("/tools");
  await expect(page.getByRole("heading", { name: "Free social media tools", level: 1 })).toBeVisible();
  // The first paragraph is the definition the page is quotable for: what the tools do, then how.
  const lead = page.locator("main p").first();
  await expect(lead).toContainText("Free tools that count and split your text the way each social network counts it");
  await expect(page.getByRole("link", { name: "Character counter", exact: true })).toHaveAttribute("href", "/tools/character-counter");
  await expect(page.getByRole("link", { name: "Thread splitter", exact: true })).toHaveAttribute("href", "/tools/thread-splitter");
});

test("the character counter counts one text against every network and flags the ones it is over", async ({ page }) => {
  await page.goto("/tools/character-counter");
  await expect(page.getByRole("heading", { name: "Character counter for every network", level: 1 })).toBeVisible();
  const text = page.getByLabel("Your text");
  const table = page.getByRole("table");
  // Typing again until the status line answers proves the page is hydrated: a fill before that leaves the counts at
  // zero, and every assertion after it would wait for a change that never comes.
  const type = async (value: string) => {
    await expect(async () => {
      await text.fill(value);
      await expect(page.getByRole("status")).not.toHaveText("Type something to see each network's count.", { timeout: 1000 });
    }).toPass();
  };

  // A link is 23 weighted characters on X, so "Read this https://socialreins.com" is 33 there and 38 code points.
  await type("Read this https://socialreins.com");
  await expect(table.getByRole("row", { name: /^X/ }).getByRole("cell").nth(0)).toHaveText("33");
  await expect(page.getByRole("status")).toHaveText("9 of 9 networks fit this text.");

  // 300 characters fit Bluesky exactly and are over X's 280 and YouTube's 100.
  await type("a".repeat(300));
  await expect(table.getByRole("row", { name: /^X/ }).getByRole("cell").nth(2)).toHaveText("20 over");
  await expect(table.getByRole("row", { name: /^Bluesky/ }).getByRole("cell").nth(2)).toHaveText("Fits");
  await expect(table.getByRole("row", { name: /^YouTube/ }).getByRole("cell").nth(2)).toHaveText("200 over");
  await expect(page.getByRole("status")).toHaveText("7 of 9 networks fit this text.");

  // 200 family emoji are 200 graphemes, inside Bluesky's 300, and about 5,000 bytes, over its other cap.
  await type("👨‍👩‍👧‍👦".repeat(200));
  await expect(table.getByRole("row", { name: /^Bluesky/ }).getByRole("cell").nth(2)).toHaveText("over 3,000 bytes");

  // Nothing typed says so, instead of nine zeroes pretending to be a count.
  await text.fill("");
  await expect(page.getByRole("status")).toHaveText("Type something to see each network's count.");
});

test("the thread splitter cuts a long text into parts that each fit, and a short one stays whole", async ({ page }) => {
  await page.goto("/tools/thread-splitter");
  await expect(page.getByRole("heading", { name: "Thread splitter for X, Bluesky and Threads", level: 1 })).toBeVisible();
  const text = page.getByLabel("Your text");
  const split = page.getByRole("button", { name: "Split into parts" });

  // The count under the box only appears once the component has taken the typed text, so typing again until it does
  // proves the page is hydrated. A fill before hydration leaves the button disabled and the click waiting.
  const type = async (value: string) => {
    await expect(async () => {
      await text.fill(value);
      await expect(page.getByText(/characters on X, and the limit is 280/)).toBeVisible({ timeout: 1000 });
    }).toPass();
  };

  await type("Short enough for one post.");
  await split.click();
  await expect(page.getByRole("heading", { name: "This fits in one post" })).toBeVisible();

  const sentence = "This sentence is here to make the text longer than a single post allows. ";
  await type(sentence.repeat(12).trim());
  await split.click();
  const parts = page.getByRole("listitem");
  await expect(parts.first()).toBeVisible();
  const count = await parts.count();
  expect(count).toBeGreaterThan(1);
  await expect(page.getByRole("heading", { name: `${count} parts` })).toBeVisible();
  // Every part carries its own count, and none of them is over X's 280.
  for (let i = 0; i < count; i++) {
    const heading = parts.nth(i).getByRole("heading", { name: `Part ${i + 1} of ${count}` });
    await expect(heading).toBeVisible();
    const used = await parts.nth(i).locator("span.tabular-nums").innerText();
    expect(Number(used.split(" ")[0].replace(",", ""))).toBeLessThanOrEqual(280);
  }

  // The network picker changes the limit the parts are cut against.
  await page.getByLabel("Network").selectOption("bluesky");
  await expect(page.getByRole("heading", { name: "This fits in one post" })).toHaveCount(0);
  await page.getByRole("button", { name: "Split into parts" }).click();
  await expect(parts.nth(0).locator("span.tabular-nums")).toContainText("of 300");

  // Copying is the point of the tool. Chromium grants the clipboard here; other engines may not, so only this part
  // is Chromium's, as in tests/e2e/api-tokens.spec.ts.
  test.skip(test.info().project.name !== "chromium", "clipboard permissions are Chromium's");
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await parts.nth(0).getByRole("button", { name: "Copy this part" }).click();
  await expect(parts.nth(0).getByRole("button", { name: "Copied" })).toBeVisible();
});

test("the tools pages fit a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of ["/tools", "/tools/character-counter", "/tools/thread-splitter"]) {
    await page.goto(path);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), path).toBe(true);
  }
});
