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

test("a larger file goes in parts: a dropped part is sent again, and Cancel lets go of it", async ({ page }) => {
  await brain(page);
  const calls: string[] = [];
  const parts = new Map<string, number>();
  let hold = false;
  await page.route("**/v1/uploads/**", (route) => {
    const r = route.request();
    const path = new URL(r.url()).pathname.replace("/v1/uploads/", "");
    calls.push(`${r.method()} ${path}`);
    if (path === "parts") return route.fulfill({ status: 201, json: { id: "u1", part_size: 8 << 20 } });
    if (r.method() === "DELETE") return route.fulfill({ status: 204 });
    if (path === "u1/finish") return route.fulfill({ status: 201, json: { id: "u1", url: "https://brain.example/media/clip.mp4", content_type: "video/mp4", size: 12_000_000 } });
    // Left hanging until the page cancels it.
    if (hold) return;
    if (path === "u1/parts/1" && !calls.slice(0, -1).includes("PUT u1/parts/1")) return route.abort("connectionreset");
    parts.set(path, r.postDataBuffer()?.length ?? 0);
    return route.fulfill({ status: 204 });
  });
  await page.goto("/posts/new");
  const clip = { name: "clip.mp4", mimeType: "video/mp4", buffer: Buffer.alloc(12_000_000) };
  await page.getByLabel("Upload files", { exact: true }).setInputFiles([clip]);
  await expect(page.getByLabel("Video 1 link").or(page.getByLabel("Image 1 link"))).toHaveValue("https://brain.example/media/clip.mp4");
  expect(Object.fromEntries(parts)).toEqual({ "u1/parts/0": 8 << 20, "u1/parts/1": 12_000_000 - (8 << 20) });
  expect(calls.filter((c) => c === "PUT u1/parts/1")).toHaveLength(2);
  expect(calls).not.toContain("DELETE u1");
  hold = true;
  await page.getByLabel("Upload files", { exact: true }).setInputFiles([{ ...clip, name: "second.mp4" }]);
  await expect(page.getByLabel("Uploading second.mp4")).toBeVisible();
  await expect.poll(() => calls.filter((c) => c === "PUT u1/parts/0").length).toBe(2);
  await page.getByRole("button", { name: "Cancel uploading second.mp4" }).click();
  await expect.poll(() => calls.includes("DELETE u1")).toBe(true);
  await expect(page.getByLabel("Uploading second.mp4")).toHaveCount(0);
});

// A brain that takes no part, and the page's clock run past the two minutes in which it tries again.
async function noParts(page: Page) {
  const calls: string[] = [];
  await page.route("**/v1/uploads/**", (route) => {
    const r = route.request();
    calls.push(`${r.method()} ${new URL(r.url()).pathname.replace("/v1/uploads/", "")}`);
    if (r.method() === "POST") return route.fulfill({ status: 201, json: { id: "u1", part_size: 8 << 20 } });
    return route.fulfill({ status: r.method() === "DELETE" ? 204 : 503, json: {} });
  });
  const giveUp = async (failed: () => Promise<boolean>) => {
    await expect
      .poll(
        async () => {
          // fastForward fires what is due once; runFor replays every frame of the 31 s, which a loaded runner cannot do in time.
          await page.clock.fastForward(31_000);
          return failed();
        },
        { intervals: [100], timeout: 20_000 },
      )
      .toBe(true);
  };
  return { calls, giveUp };
}

test("a failed large file is kept for its Retry, and let go when the composer closes", async ({ page }) => {
  await page.clock.install();
  await brain(page);
  const { calls, giveUp } = await noParts(page);
  await page.goto("/posts/new");
  await page.getByLabel("Upload files", { exact: true }).setInputFiles([{ name: "clip.mp4", mimeType: "video/mp4", buffer: Buffer.alloc(12_000_000) }]);
  const retry = page.getByRole("button", { name: /^Retry/ }).first();
  await giveUp(() => retry.isVisible());
  expect(calls).not.toContain("DELETE u1");
  page.on("dialog", (d) => void d.accept());
  await page.getByRole("navigation").getByRole("link", { name: "Library" }).first().click();
  await expect.poll(() => calls).toContain("DELETE u1");
});

test("the Library, which has no Retry, lets go of a failed large file at once", async ({ page }) => {
  await page.clock.install();
  await brain(page);
  const { calls, giveUp } = await noParts(page);
  await page.goto("/library");
  await page.getByLabel("Upload files to the library").setInputFiles([{ name: "clip.mp4", mimeType: "video/mp4", buffer: Buffer.alloc(12_000_000) }]);
  const said = page.getByRole("alert").filter({ hasText: "clip.mp4 was not uploaded" });
  await giveUp(() => said.isVisible());
  await expect.poll(() => calls).toContain("DELETE u1");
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

const lost = (page: Page, name: string) => page.getByRole("alert").filter({ hasText: `${name} was not uploaded` });
// Two platforms that each have their own media.
async function openOwnMedia(page: Page) {
  await brain(page);
  await page.route("**/v1/connections", (route) => route.fulfill({ json: [account("c1", "linkedin", "alice"), account("c2", "threads", "carol")] }));
  await page.goto("/posts/new");
  await page.getByLabel("Post", { exact: true }).fill("Photos");
  for (const name of ["LinkedIn", "Threads"]) {
    await page.getByRole("tab", { name }).click();
    await page.getByRole("button", { name: `Different media for ${name}` }).click();
  }
}

test("a photo stays with the platform it was dropped on, whatever tab is open", async ({ page }) => {
  await openOwnMedia(page);
  const state = await threeAtOnce(page);
  let sent: { overrides?: Record<string, { media?: string[] }> } | undefined;
  await page.route("**/v1/post-groups", (route) => {
    sent = route.request().postDataJSON();
    return route.fulfill({ status: 201, json: { group_id: "g1", posts: [post("p1", { group_id: "g1", platform: "linkedin" })], skipped: [], expected_targets: 2 } });
  });
  state.cut = new Set(["p1"]);
  await page.getByRole("tab", { name: "LinkedIn" }).click();
  await page.getByLabel("Upload files for LinkedIn").setInputFiles(photos(1, 1));
  await expect(lost(page, "p1.png")).toBeVisible();
  // One that failed is not on another platform, nor lost with the tab, and its own tab is marked.
  await page.getByRole("tab", { name: "Threads" }).click();
  await expect(page.getByLabel("Upload files for Threads")).toBeAttached();
  await expect(lost(page, "p1.png")).toHaveCount(0);
  await page.getByRole("tab", { name: "All networks" }).click();
  await expect(page.getByRole("tab", { name: "LinkedIn (1 issue)" })).toBeVisible();
  await page.getByRole("tab", { name: "LinkedIn" }).click();
  await expect(lost(page, "p1.png")).toBeVisible();
  state.cut.clear();
  // One on its way goes on while the shared form shows, and saving waits for it.
  const held = (state.held = new Map<string, () => void>());
  await page.getByRole("button", { name: "Retry uploading p1.png" }).click();
  await page.getByRole("tab", { name: "Threads" }).click();
  await page.getByLabel("Upload files for Threads").setInputFiles(photos(2, 2));
  await expect.poll(() => held.size).toBe(2);
  await page.getByRole("tab", { name: "All networks" }).click();
  await expect(page.getByText("Saving waits for 2 uploads to finish.")).toBeVisible();
  held.forEach((go) => go());
  await expect(page.getByRole("button", { name: "Save draft" })).toBeEnabled();
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect.poll(() => sent?.overrides?.linkedin?.media).toEqual(links(1));
  expect(sent!.overrides!.threads!.media).toEqual(links(2));
});

test("closing a platform's own media stops its uploads", async ({ page }) => {
  await openOwnMedia(page);
  const state = await threeAtOnce(page);
  const held = (state.held = new Map<string, () => void>());
  await page.getByLabel("Upload files for Threads").setInputFiles(photos(1, 1));
  await expect.poll(() => held.size).toBe(1);
  await expect(page.getByRole("button", { name: "Save draft" })).toBeDisabled();
  await page.getByRole("button", { name: "Use the main images on Threads" }).click();
  await expect(page.getByRole("button", { name: "Save draft" })).toBeEnabled();
  held.forEach((go) => go());
  await page.getByRole("button", { name: "Different media for Threads" }).click();
  await expect(page.getByLabel("Upload files for Threads")).toBeAttached();
  expect(await attached(page)).toEqual([]);
});

test("removing a thread post takes its photos with it, and the next post keeps its own", async ({ page }) => {
  await brain(page);
  await page.route("**/v1/connections", (route) => route.fulfill({ json: [account("c2", "threads", "carol")] }));
  const state = await threeAtOnce(page);
  let sent: Record<string, unknown> | undefined;
  await page.route(/\/v1\/(posts|post-groups)$/, (route) => {
    if (route.request().method() !== "POST") return route.fulfill({ json: [] });
    sent = route.request().postDataJSON();
    return route.fulfill({ status: 201, json: { group_id: "g1", posts: [post("p1", { platform: "threads" })], skipped: [], expected_targets: 1 } });
  });
  await page.goto("/posts/new");
  await page.getByLabel("Post", { exact: true }).fill("First");
  for (const n of [2, 3, 4]) {
    await page.getByRole("button", { name: "Add to thread" }).click();
    await page.getByRole("textbox", { name: `Post ${n}`, exact: true }).fill(`Part ${n}`);
  }
  state.cut = new Set(["p1"]);
  await page.getByLabel("Upload files of post 2").setInputFiles(photos(1, 1));
  await expect(lost(page, "p1.png")).toBeVisible();
  const held = (state.held = new Map<string, () => void>());
  await page.getByLabel("Upload files of post 2").setInputFiles(photos(2, 2));
  await page.getByLabel("Upload files of post 3").setInputFiles(photos(3, 3));
  await expect.poll(() => held.size).toBe(2);
  await page.getByRole("button", { name: "Remove post 2", exact: true }).click();
  await expect(lost(page, "p1.png")).toHaveCount(0);
  await expect(page.getByLabel("Uploading p2.png")).toHaveCount(0);
  await expect(page.getByLabel("Uploading p3.png")).toBeVisible();
  held.forEach((go) => go());
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect.poll(() => sent).toBeDefined();
  // Only what brain takes: no key of the form's own.
  const thread = sent!.thread as Record<string, unknown>[];
  expect(thread.map((p) => [p.body, p.media])).toEqual([["Part 3", links(3)], ["Part 4", []]]);
  for (const p of thread) expect(Object.keys(p).filter((k) => !["body", "media", "media_alt"].includes(k))).toEqual([]);
});

test("a saved thread opens unchanged, and a photo that failed in it can be sent again after a save", async ({ page }) => {
  await brain(page);
  await page.route("**/v1/connections", (route) => route.fulfill({ json: [account("c2", "threads", "carol")] }));
  const state = await threeAtOnce(page);
  let saved = post("p1", { platform: "threads", thread: [{ body: "Two", media: [] }, { body: "Three", media: links(9) }] });
  const puts: Record<string, unknown>[] = [];
  await page.route("**/v1/posts/p1", (route) => {
    if (route.request().method() === "PUT") {
      puts.push(route.request().postDataJSON());
      saved = { ...saved, ...(route.request().postDataJSON() as object) } as typeof saved;
    }
    return route.fulfill({ json: saved });
  });
  await page.goto("/posts/p1");
  await expect(page.getByRole("textbox", { name: "Post 3", exact: true })).toHaveValue("Three");
  // Nothing is unsaved, so the browser may leave.
  expect(await page.evaluate(() => window.dispatchEvent(new Event("beforeunload", { cancelable: true })))).toBe(true);
  state.cut = new Set(["p1"]);
  await page.getByLabel("Upload files of post 3").setInputFiles(photos(1, 1));
  await expect(lost(page, "p1.png")).toBeVisible();
  await page.getByRole("textbox", { name: "Post 2", exact: true }).fill("Two again");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Draft saved.")).toBeVisible();
  state.cut.clear();
  await page.getByRole("button", { name: "Retry uploading p1.png" }).click();
  await expect(page.getByLabel("Image 2 link of post 3")).toHaveValue(links(1)[0]!);
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect.poll(() => puts.length).toBe(2);
  expect((puts[1]!.thread as { media: string[] }[]).map((p) => p.media)).toEqual([[], links(9, 1)]);
  expect(JSON.stringify(puts)).not.toContain('"key"');
});

test("a photo that ends after the post filled up is kept, and the post says it has too many", async ({ page }) => {
  await brain(page);
  await page.route("**/v1/connections", (route) => route.fulfill({ json: [accounts[0]] }));
  const state = await threeAtOnce(page);
  const held = (state.held = new Map<string, () => void>());
  await page.goto("/posts/new");
  await page.getByLabel("Post", { exact: true }).fill("Photos");
  await page.getByLabel("Upload files", { exact: true }).setInputFiles(photos(1, 1));
  await expect.poll(() => held.size).toBe(1);
  for (let n = 1; n <= 4; n++) {
    await page.getByRole("button", { name: "Add image" }).click();
    await page.getByLabel(`Image ${n} link`).fill(`https://example.com/${n}.png`);
  }
  held.get("p1")!();
  await expect(page.getByLabel("Image 5 link")).toHaveValue(links(1)[0]!);
  await expect(page.getByText(/at most 4|up to 4 images|4 images/).last()).toBeVisible();
});
