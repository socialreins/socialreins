import { expect, test, type Page } from "./brain";

// Picking accounts per post and uploading media from the device.
const me = {
  id: "u-me",
  email: "me@example.com",
  name: "Me",
  username: null,
  current_team: { id: "t1", name: "Acme", code: "acme22", role: "owner" },
};
const sets = [{ id: "d", name: "All sets", is_default: true, account_ids: ["c1", "c2", "c3"], account_count: 3, created_at: "2026-10-01T10:00:00Z", deleted_at: null }];
const account = (id: string, provider: string, handle: string) => ({
  id,
  provider,
  external_id: `x-${id}`,
  handle,
  display_name: null,
  avatar_url: null,
  token_expires_at: null,
  set_ids: ["d"],
  created_at: "2026-10-20T10:00:00Z",
});
const accounts = [account("c1", "bluesky", "alice.test"), account("c2", "bluesky", "bob.test"), account("c3", "threads", "carol")];
const post = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  social_set_id: "d",
  platform: "bluesky",
  body: "Hi",
  media: [] as string[],
  thread: [],
  status: "draft",
  scheduled_at: null,
  published_at: null,
  error: null,
  created_by: "u-me",
  created_at: "2026-11-01T10:00:00Z",
  updated_at: "2026-11-01T10:00:00Z",
  targets: [],
  accounts: [],
  lists: [],
  group_id: null,
  ...extra,
});

async function brain(page: Page) {
  await page.route("**/auth/me", (route) => route.fulfill({ json: me }));
  await page.route(/\/v1\/social-sets$/, (route) => route.fulfill({ json: sets }));
  await page.route("**/v1/connections", (route) => route.fulfill({ json: accounts }));
}

test("every account is ticked; an unticked one is left out of the post and a draft keeps the choice", async ({ page }) => {
  await brain(page);
  const sent: Record<string, unknown>[] = [];
  await page.route("**/v1/post-groups", (route) => {
    sent.push(route.request().postDataJSON());
    return route.fulfill({ status: 201, json: { group_id: "g1", posts: [post("p1", { group_id: "g1", account_ids: ["c2"] }), post("p2", { platform: "threads", group_id: "g1" })], skipped: [], expected_targets: 2 } });
  });
  await page.goto("/posts/new");
  await page.getByLabel("Post", { exact: true }).fill("Hi");
  // A network with several accounts opens its list; one with a single account is a plain tick.
  await page.locator("summary", { hasText: "Bluesky" }).click();
  const alice = page.getByRole("checkbox", { name: "@alice.test" });
  await expect(alice).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "@bob.test" })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "Threads" })).toBeChecked();
  await alice.click();
  await expect(page.locator("summary", { hasText: "Bluesky" })).toHaveAttribute("aria-label", "Bluesky, 1 of 2 accounts ticked");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Saved 2 drafts, one per platform.")).toBeVisible();
  // Threads, all ticked, sends no pick: brain gives it every account, one added later too.
  expect(sent[0]!.account_ids).toEqual(["c2"]);
  expect(sent[0]!.platforms).toEqual(["bluesky", "threads"]);
});

test("Unselect all leaves a network out, Select all brings every account back, and the preview names a ticked account", async ({ page }) => {
  await brain(page);
  await page.goto("/posts/new");
  await page.getByLabel("Post", { exact: true }).fill("Hi");
  await page.locator("summary", { hasText: "Bluesky" }).click();
  await page.getByRole("button", { name: "Unselect all" }).first().click();
  await expect(page.locator("summary", { hasText: "Bluesky" })).toHaveAttribute("aria-label", "Bluesky, 0 of 2 accounts ticked");
  // Only Threads is left, so the preview is its account's.
  await expect(page.getByText("@carol", { exact: false }).first()).toBeVisible();
  await page.getByRole("button", { name: "Select all" }).first().click();
  await expect(page.locator("summary", { hasText: "Bluesky" })).toHaveAttribute("aria-label", "Bluesky, 2 of 2 accounts ticked");
});

test("an account switched off by default starts unticked", async ({ page }) => {
  await page.route("**/auth/me", (route) => route.fulfill({ json: me }));
  await page.route(/\/v1\/social-sets$/, (route) => route.fulfill({ json: sets }));
  await page.route("**/v1/connections", (route) => route.fulfill({ json: accounts.map((a) => (a.id === "c2" ? { ...a, post_by_default: false } : a)) }));
  let sent: Record<string, unknown> | undefined;
  await page.route("**/v1/post-groups", (route) => {
    sent = route.request().postDataJSON();
    return route.fulfill({ status: 201, json: { group_id: "g1", posts: [post("p1", { group_id: "g1" })], skipped: [], expected_targets: 2 } });
  });
  await page.goto("/posts/new");
  await page.getByLabel("Post", { exact: true }).fill("Hi");
  await page.locator("summary", { hasText: "Bluesky" }).click();
  await expect(page.getByRole("checkbox", { name: "@alice.test" })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "@bob.test" })).not.toBeChecked();
  await expect(page.getByText("Off by default", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect.poll(() => sent).toBeDefined();
  expect(sent!.account_ids).toEqual(["c1"]);
});

test("a saved post's choice loads, and ticking every account sends null, clearing it", async ({ page }) => {
  await brain(page);
  let put: Record<string, unknown> | undefined;
  await page.route("**/v1/posts/p1", (route) => {
    if (route.request().method() === "PUT") {
      put = route.request().postDataJSON();
      return route.fulfill({ json: post("p1") });
    }
    return route.fulfill({ json: post("p1", { account_ids: ["c1"] }) });
  });
  await page.goto("/posts/p1");
  await expect(page.getByRole("checkbox", { name: "@alice.test on Bluesky" })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "@bob.test on Bluesky" })).not.toBeChecked();
  await page.getByRole("checkbox", { name: "@bob.test on Bluesky" }).check();
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Draft saved.")).toBeVisible();
  expect(put!.account_ids).toBeNull();
});

test("a file is uploaded from the device with progress, and a refused one says why", async ({ page }) => {
  await brain(page);
  const bodies: number[] = [];
  await page.route("**/v1/uploads", async (route) => {
    const size = route.request().postDataBuffer()?.length ?? 0;
    bodies.push(size);
    if (size > 100) return route.fulfill({ status: 413, json: { error: "media_too_large" } });
    return route.fulfill({ status: 201, json: { id: "u1", url: "https://brain.example/media/sealed.png", content_type: "image/png", size } });
  });
  let sent: Record<string, unknown> | undefined;
  await page.route("**/v1/post-groups", (route) => {
    sent = route.request().postDataJSON();
    return route.fulfill({ status: 201, json: { group_id: "g1", posts: [post("p1", { group_id: "g1" })], skipped: [], expected_targets: 3 } });
  });
  await page.goto("/posts/new");
  await page.getByLabel("Post", { exact: true }).fill("With a photo");
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(56)]);
  await page.getByLabel("Upload files", { exact: true }).setInputFiles([{ name: "photo.png", mimeType: "image/png", buffer: png }]);
  await expect(page.getByLabel("Image 1 link")).toHaveValue("https://brain.example/media/sealed.png");
  await page.getByLabel("Upload files", { exact: true }).setInputFiles([{ name: "big.mp4", mimeType: "video/mp4", buffer: Buffer.alloc(500) }]);
  await expect(page.getByRole("alert").filter({ hasText: "big.mp4 was not uploaded: it is too large" })).toBeVisible();
  expect(bodies).toEqual([64, 500]);
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Draft saved.")).toBeVisible();
  expect(sent!.media).toEqual(["https://brain.example/media/sealed.png"]);
});

test("a full team's upload storage is named with both numbers, and points at the Library", async ({ page }) => {
  await brain(page);
  await page.route("**/v1/uploads", (route) =>
    route.fulfill({ status: 413, json: { error: "storage_limit", used: 1288490189, budget: 5 * 1024 ** 3 } }),
  );
  await page.goto("/posts/new");
  await page.getByLabel("Post", { exact: true }).fill("With a big video");
  await page
    .getByLabel("Upload files", { exact: true })
    .setInputFiles([{ name: "clip.mp4", mimeType: "video/mp4", buffer: Buffer.alloc(500) }]);
  const alert = page.getByRole("alert").filter({ hasText: "clip.mp4 was not uploaded" });
  await expect(alert).toContainText(
    "this team's upload storage is full (1.2 GB of 5 GB). An admin can raise it, or add a link in the Library instead.",
  );
});

test("an upload holds saving until it is in or cancelled, and each refused file says why", async ({ page }) => {
  await brain(page);
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  const bodies: number[] = [];
  await page.route("**/v1/uploads", async (route) => {
    const size = route.request().postDataBuffer()?.length ?? 0;
    bodies.push(size);
    if (size === 64) {
      await held;
      // Cancelled by then: the browser dropped the request.
      return route.fulfill({ status: 201, json: { id: "u1", url: "https://brain.example/media/late.png", content_type: "image/png", size } }).catch(() => {});
    }
    return route.fulfill({ status: size > 100 ? 413 : 422, json: { error: size > 100 ? "media_too_large" : "media_type_not_supported" } });
  });
  await page.goto("/posts/new");
  await page.getByLabel("Post", { exact: true }).fill("Wait for it");
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(56)]);
  await page.getByLabel("Upload files", { exact: true }).setInputFiles([{ name: "slow.png", mimeType: "image/png", buffer: png }]);
  await expect(page.getByLabel("Uploading slow.png")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save draft" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Publish now" })).toBeDisabled();
  await expect(page.getByText("Saving waits for the upload to finish. Cancel it to save without.")).toBeVisible();
  await page.getByRole("button", { name: "Cancel uploading slow.png" }).click();
  await expect(page.getByLabel("Uploading slow.png")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Save draft" })).toBeEnabled();
  release();
  await expect(page.getByLabel("Image 1 link")).toHaveCount(0);
  // Two refused at once: both say why.
  await page.getByLabel("Upload files", { exact: true }).setInputFiles([
    { name: "big.mp4", mimeType: "video/mp4", buffer: Buffer.alloc(500) },
    { name: "notes.txt", mimeType: "image/png", buffer: Buffer.alloc(10) },
  ]);
  await expect(page.getByText("big.mp4 was not uploaded: it is too large")).toBeVisible();
  await expect(page.getByText("notes.txt was not uploaded: it is not a JPEG")).toBeVisible();
  expect(bodies.sort((a, b) => a - b)).toEqual([10, 64, 500]);
});

// A brain that takes three uploads at once and refuses the next, as the real one does. Each photo's first bytes name it;
// `answer` holds a photo until it is let go, by name.
async function threeAtOnce(page: Page) {
  const state = { most: 0, now: 0, tries: [] as string[], refused: 0, cut: new Set<string>(), others: 0, held: null as null | Map<string, () => void> };
  await page.route("**/v1/uploads", async (route) => {
    const name = route.request().postDataBuffer()!.toString("latin1").trim();
    state.tries.push(name);
    if (state.now + state.others >= 3) {
      state.refused++;
      return route.fulfill({ status: 429, json: { error: "uploads_in_progress" } });
    }
    state.now++;
    state.most = Math.max(state.most, state.now);
    // The later of three is the first to finish.
    if (state.held) await new Promise<void>((go) => state.held!.set(name, go));
    else await new Promise((go) => setTimeout(go, 120 - (Number(name.replace(/\D/g, "")) % 3) * 50));
    state.now--;
    // The page may have cancelled it by now.
    if (state.cut.has(name)) return route.abort("connectionreset").catch(() => {});
    return route.fulfill({ status: 201, json: { id: name, url: `https://brain.example/media/${name}.png`, content_type: "image/png", size: 9 } }).catch(() => {});
  });
  return state;
}
const photos = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => ({ name: `p${from + i}.png`, mimeType: "image/png", buffer: Buffer.from(`p${from + i}`) }));
const links = (...numbers: number[]) => numbers.map((n) => `https://brain.example/media/p${n}.png`);
const attached = (page: Page) => page.getByLabel(/^Image \d+ link$/).evaluateAll((all) => all.map((i) => (i as HTMLInputElement).value));
async function openComposer(page: Page) {
  await brain(page);
  // LinkedIn takes 20 files.
  await page.route("**/v1/connections", (route) => route.fulfill({ json: [account("c1", "linkedin", "alice")] }));
  await page.goto("/posts/new");
  await page.getByLabel("Post", { exact: true }).fill("Photos");
  return page.getByLabel("Upload files", { exact: true });
}

test("ten photos at once all go up, three at a time, and stay in the order they were picked", async ({ page }) => {
  const input = await openComposer(page);
  const state = await threeAtOnce(page);
  await input.setInputFiles(photos(1, 10));
  await expect(page.getByRole("button", { name: "Save draft" })).toBeDisabled();
  await expect(page.locator("progress")).toHaveCount(0);
  expect(await attached(page)).toEqual(links(1, 2, 3, 4, 5, 6, 7, 8, 9, 10));
  expect(state.refused).toBe(0);
  expect(state.most).toBe(3);
  await expect(page.getByRole("button", { name: "Save draft" })).toBeEnabled();
});

test("twenty photos answered at once lose none", async ({ page }) => {
  const input = await openComposer(page);
  await page.route("**/v1/uploads", (route) => {
    const name = route.request().postDataBuffer()!.toString("latin1");
    return route.fulfill({ status: 201, json: { id: name, url: `https://brain.example/media/${name}.png`, content_type: "image/png", size: 9 } });
  });
  await input.setInputFiles(photos(1, 20));
  await expect.poll(() => attached(page)).toEqual(links(...Array.from({ length: 20 }, (_, i) => i + 1)));
});

test("a photo refused because others are uploading waits and goes up by itself", async ({ page }) => {
  const input = await openComposer(page);
  const state = await threeAtOnce(page);
  state.others = 3;
  await input.setInputFiles(photos(1, 2));
  await expect.poll(() => state.refused).toBeGreaterThanOrEqual(2);
  await expect(page.getByText("Waiting")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Save draft" })).toBeDisabled();
  state.others = 0;
  await expect.poll(() => attached(page), { timeout: 15_000 }).toEqual(links(1, 2));
});

test("a photo whose connection dropped keeps its place, and Retry sends the same file", async ({ page }) => {
  const input = await openComposer(page);
  const state = await threeAtOnce(page);
  state.cut = new Set(["p2", "p4"]);
  await input.setInputFiles(photos(1, 5));
  await expect(page.getByRole("alert").filter({ hasText: "p2.png was not uploaded" })).toBeVisible();
  await expect(page.getByRole("alert").filter({ hasText: "p4.png was not uploaded" })).toBeVisible();
  await expect(page.locator("progress")).toHaveCount(0);
  expect(await attached(page)).toEqual(links(1, 3, 5));
  // The rest can be saved without them.
  await expect(page.getByRole("button", { name: "Save draft" })).toBeEnabled();
  // Held, so it is still on its way when the focus is checked.
  const held = (state.held = new Map<string, () => void>());
  await page.getByRole("button", { name: "Retry uploading p2.png" }).click();
  await expect(page.getByRole("button", { name: "Cancel uploading p2.png" })).toBeFocused();
  await expect.poll(() => held.has("p2")).toBe(true);
  state.held = null;
  held.get("p2")!();
  // Still cut off: it is offered again.
  await expect(page.getByRole("button", { name: "Retry uploading p2.png" })).toBeVisible();
  state.cut.clear();
  await page.getByRole("button", { name: "Retry all 2 failed uploads" }).click();
  await expect.poll(() => attached(page)).toEqual(links(1, 2, 3, 4, 5));
  expect(state.tries.filter((n) => n === "p2")).toHaveLength(3);
  await expect(page.getByRole("button", { name: /^Retry/ })).toHaveCount(0);
});

test("waiting, running and failed photos can be removed, and a second drop goes in after the first", async ({ page }) => {
  const input = await openComposer(page);
  const state = await threeAtOnce(page);
  state.held = new Map();
  state.cut = new Set(["p3"]);
  await input.setInputFiles(photos(1, 5));
  await expect.poll(() => [...state.held!.keys()].sort()).toEqual(["p1", "p2", "p3"]);
  await input.setInputFiles(photos(6, 7));
  await expect(page.getByText("Saving waits for 7 uploads to finish.")).toBeVisible();
  // Waiting, then running: the next in line takes the free place.
  await page.getByRole("button", { name: "Cancel uploading p4.png" }).click();
  await page.getByRole("button", { name: "Cancel uploading p1.png" }).click();
  state.held.get("p1")!();
  await expect.poll(() => [...state.held!.keys()].sort()).toContain("p5");
  for (const n of [5, 3]) state.held.get(`p${n}`)!();
  await page.getByRole("button", { name: "Remove p3.png" }).click();
  await expect(page.getByText("p3.png")).toHaveCount(0);
  await expect.poll(() => [...state.held!.keys()]).toEqual(expect.arrayContaining(["p6", "p7"]));
  for (const n of [7, 2, 6]) state.held.get(`p${n}`)!();
  await expect.poll(() => attached(page)).toEqual(links(2, 5, 6, 7));
  await expect(page.getByRole("button", { name: "Save draft" })).toBeEnabled();
  expect(state.tries).not.toContain("p4");
});

test("leaving the composer stops the uploads, waiting ones too", async ({ page }) => {
  const input = await openComposer(page);
  const state = await threeAtOnce(page);
  state.held = new Map();
  await input.setInputFiles(photos(1, 8));
  await expect.poll(() => state.held!.size).toBe(3);
  page.on("dialog", (d) => void d.accept());
  await page.getByRole("navigation").getByRole("link", { name: "Library" }).first().click();
  await expect(page.getByRole("heading", { name: "Library", exact: true })).toBeVisible();
  state.held.forEach((go) => go());
  await page.waitForTimeout(500);
  expect(state.tries).toHaveLength(3);
});
