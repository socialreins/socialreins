import { expect, test } from "@playwright/test";

// The free tools: they run in the browser, so these tests need no brain and no mock. The character counter and the
// thread splitter count with lib/counts.ts, the same rules as the composer (pinned by tests/unit/tools.test.ts).

test("the tools hub lists both tools and says what they do", async ({ page }) => {
  await page.goto("/tools");
  await expect(page.getByRole("heading", { name: "Free social media tools", level: 1 })).toBeVisible();
  // The first paragraph is the definition the page is quotable for: what the tools do, then how.
  const lead = page.locator("main p").first();
  await expect(lead).toContainText("Free tools and reference pages for how long a post can be on each social network");
  for (const [name, path] of [["Character counter", "/tools/character-counter"], ["Thread splitter", "/tools/thread-splitter"], ["Character limits", "/tools/character-limits"]]) {
    await expect(page.getByRole("link", { name, exact: true })).toHaveAttribute("href", path);
  }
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
  // The parts only: the footer is a list too.
  const parts = page.getByRole("region", { name: /^\d+ parts$/ }).getByRole("listitem");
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

test("a network's own counter puts that network first and says its rule", async ({ page }) => {
  await page.goto("/tools/x-character-counter");
  await expect(page.getByRole("heading", { name: "X character counter", level: 1 })).toBeVisible();
  const text = page.getByLabel("Your text");
  await expect(async () => {
    await text.fill("Read this https://socialreins.com");
    await expect(page.getByRole("status")).toContainText("Your text uses 33 of 280 on X", { timeout: 1000 });
  }).toPass();
  await expect(page.getByRole("status")).toContainText("and fits.");
  // X is the first row, and the other eight are still there.
  const table = page.getByRole("table");
  await expect(table.getByRole("row").nth(1)).toContainText("X");
  await expect(table.getByRole("row")).toHaveCount(10);
  await expect(page.getByRole("link", { name: "Bluesky character counter" })).toHaveAttribute("href", "/tools/bluesky-character-counter");
  // An address that is not one of the nine shows the not-found page, not an empty counter (a streamed page under
  // Cache Components cannot set a 404 status, and the page is noindex).
  await page.goto("/tools/nothings-character-counter");
  await expect(page.getByRole("heading", { name: "This page could not be found" })).toBeVisible();
});

test("the character limits page lists every network once with its own limit, and answers its questions", async ({ page }) => {
  await page.goto("/tools/character-limits");
  await expect(page.getByRole("heading", { name: "Social media character limits", level: 1 })).toBeVisible();
  const table = page.getByRole("table");
  for (const [network, limit] of [
    ["X", "280"],
    ["Bluesky", "300"],
    ["Instagram", "2,200"],
    ["YouTube", "100 for the title"],
  ] as const) {
    const row = table.getByRole("row", { name: new RegExp(`^${network}`) });
    await expect(row).toHaveCount(1);
    await expect(row.getByRole("cell").first()).toHaveText(limit);
  }
  // Nine networks, and the first comment limit where the network takes one.
  await expect(table.getByRole("row")).toHaveCount(10);
  await expect(table.getByRole("row", { name: /^Instagram/ }).getByRole("cell").nth(2)).toHaveText("2,200 characters");
  await expect(table.getByRole("row", { name: /^X/ }).getByRole("cell").nth(2)).toHaveText("None");
  // The FAQ is on the page, not only in the structured data, and it says what the table cannot.
  await expect(page.getByRole("term").filter({ hasText: "Do links count as one character?" })).toBeVisible();
  await expect(page.getByRole("link", { name: "character counter" })).toHaveAttribute("href", "/tools/character-counter");
});

test("each network page links its own counter, and the counter links back", async ({ page }) => {
  for (const [slug, name] of [["x", "X"], ["bluesky", "Bluesky"], ["pinterest", "Pinterest"]] as const) {
    await page.goto(`/${slug}`);
    await expect(page.getByRole("link", { name: `${name} character counter` })).toHaveAttribute("href", `/tools/${slug}-character-counter`);
    await page.goto(`/tools/${slug}-character-counter`);
    await expect(page.getByRole("link", { name: `What you can post to ${name}` })).toHaveAttribute("href", `/${slug}`);
  }
});

test("the tools pages fit a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of ["/tools", "/tools/character-counter", "/tools/thread-splitter", "/tools/character-limits"]) {
    await page.goto(path);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), path).toBe(true);
  }
});
