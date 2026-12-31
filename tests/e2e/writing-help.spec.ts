import { expect, test, type Page } from "./brain";

// AI writing help in the composer: it only suggests, and a pick goes into a box to edit.
const me = { id: "u-me", email: "me@example.com", name: "Me", username: null, current_team: { id: "t1", name: "Acme", code: "acme22", role: "member" } };
const sets = [{ id: "d", name: "All sets", is_default: true, account_ids: ["c1", "c2"], account_count: 2, created_at: "2026-10-01T10:00:00Z", deleted_at: null }];
const account = (id: string, provider: string, handle: string) => ({ id, provider, external_id: `x-${id}`, handle, display_name: null, avatar_url: null, token_expires_at: null, set_ids: ["d"], created_at: "2026-10-20T10:00:00Z" });

async function brain(page: Page, answer: (task: string) => { status?: number; json: unknown }) {
  const asked: { task: string; text: string; platforms: { platform: string; limit: number }[] }[] = [];
  await page.route("**/auth/me", (route) => route.fulfill({ json: me }));
  await page.route(/\/v1\/social-sets$/, (route) => route.fulfill({ json: sets }));
  await page.route("**/v1/connections", (route) => route.fulfill({ json: [account("c1", "bluesky", "alice.test"), account("c2", "linkedin", "alice-li")] }));
  await page.route("**/v1/ai/compose", (route) => {
    const body = route.request().postDataJSON();
    asked.push(body);
    const r = answer(body.task);
    return route.fulfill({ status: r.status ?? 200, json: r.json });
  });
  return asked;
}

const reply = (suggestions: { platform: string | null; text: string }[], dropped: string[] = []) => ({ json: { suggestions, dropped, provider: "anthropic", model: "m" } });

test("writing help suggests ideas, a rewrite per network and hashtags, and puts in only what is picked", async ({ page }) => {
  const asked = await brain(page, (task) =>
    task === "ideas"
      ? reply([{ platform: null, text: "Spring is here: 20% off today" }, { platform: null, text: "Our spring sale starts now" }])
      : task === "rewrite"
        ? reply([{ platform: "linkedin", text: "We are opening our spring sale today." }], ["bluesky"])
        : reply([{ platform: null, text: "#spring #sale" }]),
  );
  await page.goto("/posts/new");
  const post = page.getByLabel("Post", { exact: true });
  await page.getByRole("button", { name: "Writing help" }).click();
  const help = page.getByRole("region", { name: "Writing help" });
  // Nothing to work from yet.
  await expect(help.getByRole("button", { name: "Caption ideas" })).toBeDisabled();
  await post.fill("spring sale 20% off");

  await help.getByRole("button", { name: "Caption ideas" }).click();
  await expect(help.getByText("Our spring sale starts now")).toBeVisible();
  expect(asked[0]).toEqual({ task: "ideas", text: "spring sale 20% off", platforms: [{ platform: "bluesky", limit: 300 }, { platform: "linkedin", limit: 3000 }] });
  // Suggestions never go in on their own.
  await expect(post).toHaveValue("spring sale 20% off");
  await help.getByRole("button", { name: "Use in the post (idea 2)" }).click();
  await expect(post).toHaveValue("Our spring sale starts now");

  await help.getByRole("button", { name: "Rewrite for each network" }).click();
  await expect(help.getByText("No rewrite came back that fits Bluesky.")).toBeVisible();
  await help.getByRole("button", { name: "Use for LinkedIn" }).click();
  // LinkedIn gets its own box with the rewrite, on its tab, to edit there; the main post stays.
  await expect(help.getByText("Put in LinkedIn's own text, on its tab.")).toBeVisible();
  await expect(post).toHaveValue("Our spring sale starts now");
  await page.getByRole("tablist", { name: "Post versions" }).getByRole("tab", { name: /LinkedIn/ }).click();
  await expect(page.locator("#post-body-linkedin")).toHaveValue("We are opening our spring sale today.");
  await page.getByRole("tablist", { name: "Post versions" }).getByRole("tab", { name: "All networks" }).click();
  await page.getByRole("button", { name: "Writing help" }).click();

  await help.getByRole("button", { name: "Hashtags" }).click();
  await help.getByRole("button", { name: "Add to the post" }).click();
  await expect(post).toHaveValue("Our spring sale starts now\n\n#spring #sale");
});

test("writing help says plainly why it can't help", async ({ page }) => {
  let code = "no_ai_key";
  await brain(page, () => ({ status: code === "rate_limited" ? 429 : 422, json: { error: code } }));
  await page.goto("/posts/new");
  await page.getByLabel("Post", { exact: true }).fill("Launch day");
  await page.getByRole("button", { name: "Writing help" }).click();
  const ideas = page.getByRole("button", { name: "Caption ideas" });
  for (const [c, text] of [
    ["no_ai_key", "Writing help needs an AI key."],
    ["ai_off", "AI is off for this team."],
    ["ai_daily_cap", "The team's AI allowance for the last 24 hours is used up."],
    ["no_ai_credits", "AI credits are used up."],
    ["rate_limited", "That is 10 asks in 10 minutes."],
  ]) {
    code = c;
    await ideas.click();
    const alert = page.getByRole("alert").filter({ hasText: text });
    await expect(alert).toBeVisible();
    // What AI settings can fix links there.
    if (c !== "rate_limited") await expect(alert.getByRole("link", { name: "AI settings" })).toHaveAttribute("href", "/t/acme22/ai");
  }
});

test("an answer that takes 30 seconds arrives, and the page says it is still working", async ({ page }) => {
  await page.clock.install();
  await brain(page, () => reply([]));
  let answer: () => void = () => {};
  const held = new Promise<void>((done) => (answer = done));
  await page.route("**/v1/ai/compose", async (route) => {
    await held;
    return route.fulfill(reply([{ platform: null, text: "Worth the wait" }]));
  });
  await page.goto("/posts/new");
  await page.getByLabel("Post", { exact: true }).fill("Launch day");
  await page.getByRole("button", { name: "Writing help" }).click();
  const help = page.getByRole("region", { name: "Writing help" });
  await help.getByRole("button", { name: "Caption ideas" }).click();
  await expect(help.getByRole("status")).toHaveText("Writing...");
  await page.clock.runFor(30_000);
  await expect(help.getByRole("status")).toHaveText("Still working. This can take up to 45 seconds.");
  answer();
  await expect(help.getByText("Worth the wait")).toBeVisible();
  await expect(help.getByRole("button", { name: "Stop writing" })).toHaveCount(0);
});

test("an answer that never comes ends at 45 seconds and says so", async ({ page }) => {
  await page.clock.install();
  await brain(page, () => reply([]));
  await page.route("**/v1/ai/compose", () => {});
  await page.goto("/posts/new");
  await page.getByLabel("Post", { exact: true }).fill("Launch day");
  await page.getByRole("button", { name: "Writing help" }).click();
  const help = page.getByRole("region", { name: "Writing help" });
  await help.getByRole("button", { name: "Caption ideas" }).click();
  await expect(help.getByRole("status")).toHaveText("Writing...");
  await page.clock.runFor(44_000);
  await expect(help.getByRole("alert")).toHaveCount(0);
  await page.clock.runFor(2_000);
  await expect(help.getByRole("alert")).toHaveText("The AI took too long to answer. Try again in a moment.");
  await expect(help.getByRole("button", { name: "Caption ideas" })).toBeEnabled();
});

test("Stop ends the wait at once, says the ask may count, and a late answer changes nothing", async ({ page }) => {
  await brain(page, () => reply([]));
  let answer: () => void = () => {};
  const held = new Promise<void>((done) => (answer = done));
  let asked = 0;
  await page.route("**/v1/ai/compose", async (route) => {
    if (++asked === 1) await held;
    return route.fulfill(reply([{ platform: null, text: `Answer ${asked}` }])).catch(() => {});
  });
  await page.goto("/posts/new");
  const post = page.getByLabel("Post", { exact: true });
  await post.fill("Launch day");
  await page.getByRole("button", { name: "Writing help" }).click();
  const help = page.getByRole("region", { name: "Writing help" });
  await help.getByRole("button", { name: "Caption ideas" }).click();
  const gone = page.waitForEvent("requestfailed", (r) => r.url().includes("/v1/ai/compose"));
  await help.getByRole("button", { name: "Stop writing" }).click();
  await gone;
  await expect(help.getByRole("status")).toHaveText("Stopped. This ask may still count toward the team's AI use.");
  await expect(help.getByRole("status")).toBeFocused();
  answer();
  await help.getByRole("button", { name: "Hashtags" }).click();
  await expect(help.getByText("Answer 2")).toBeVisible();
  await expect(help.getByText("Answer 1")).toHaveCount(0);
  await expect(help.getByText("Stopped.")).toHaveCount(0);
  await expect(post).toHaveValue("Launch day");
});

// Next keeps a page a person leaves and shows it again on the way back, so the ask that leaving ended must not still look busy.
test("leaving the page while the AI writes ends the ask, and on coming back the buttons work", async ({ page }) => {
  await brain(page, () => reply([]));
  let asked = 0;
  await page.route("**/v1/ai/compose", (route) => (++asked === 1 ? undefined : route.fulfill(reply([{ platform: null, text: "Second try" }]))));
  await page.goto("/posts/new");
  const post = page.getByLabel("Post", { exact: true });
  await post.fill("Launch day");
  await page.getByRole("button", { name: "Writing help" }).click();
  const help = page.getByRole("region", { name: "Writing help" });
  await help.getByRole("button", { name: "Caption ideas" }).click();
  await expect(help.getByRole("status")).toHaveText("Writing...");
  const gone = page.waitForEvent("requestfailed", (r) => r.url().includes("/v1/ai/compose"));
  await page.locator("aside").getByRole("link", { name: "Calendar" }).click();
  await expect(page).toHaveURL(/\/calendar/);
  await gone;
  await page.goBack();
  await expect(post).toHaveValue("Launch day");
  await expect(help).toBeVisible();
  await expect(help.getByRole("status")).toHaveCount(0);
  await expect(help.getByRole("alert")).toHaveCount(0);
  await help.getByRole("button", { name: "Caption ideas" }).click();
  await expect(help.getByText("Second try")).toBeVisible();
});

test("asking again right after Stop: the stopped ask ends later and leaves the new one busy", async ({ page }) => {
  // The stopped request fails only when the test says so, after the new ask has started.
  await page.addInitScript(() => {
    const real = window.fetch;
    let first = true;
    window.fetch = (input, init) => {
      if (!first || !String(input instanceof Request ? input.url : input).includes("/v1/ai/compose")) return real(input, init);
      first = false;
      return new Promise((_, no) => window.addEventListener("end-first-ask", () => no(new DOMException("stopped", "AbortError"))));
    };
  });
  await brain(page, () => reply([]));
  let answer: () => void = () => {};
  const held = new Promise<void>((done) => (answer = done));
  await page.route("**/v1/ai/compose", async (route) => {
    await held;
    return route.fulfill(reply([{ platform: null, text: "The new answer" }]));
  });
  await page.goto("/posts/new");
  await page.getByLabel("Post", { exact: true }).fill("Launch day");
  await page.getByRole("button", { name: "Writing help" }).click();
  const help = page.getByRole("region", { name: "Writing help" });
  await help.getByRole("button", { name: "Caption ideas" }).click();
  await help.getByRole("button", { name: "Stop writing" }).click();
  await help.getByRole("button", { name: "Hashtags" }).click();
  await expect(help.getByRole("status")).toHaveText("Writing...");
  await page.evaluate(async () => {
    window.dispatchEvent(new Event("end-first-ask"));
    await new Promise((done) => setTimeout(done, 200));
  });
  await expect(help.getByRole("status")).toHaveText("Writing...");
  await expect(help.getByRole("button", { name: "Caption ideas" })).toBeDisabled();
  answer();
  await expect(help.getByText("The new answer")).toBeVisible();
  await expect(help.getByRole("button", { name: "Stop writing" })).toHaveCount(0);
});
