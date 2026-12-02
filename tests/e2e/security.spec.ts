import { expect, test, type Page } from "@playwright/test";
import { openGroup } from "./nav";

const user = { id: "1", email: "someone@example.com", name: "someone", username: null, current_team: { id: "t1", name: "Acme", code: "acme22", role: "owner" } };
const key = { id: "k1", name: "Old phone", created_at: "2026-10-01T10:00:00Z", last_used_at: null };
const signedIn = (page: Page, passkeys: unknown[] = []) =>
  Promise.all([
    page.route("**/auth/me", (route) => route.fulfill({ json: user })),
    page.route("**/auth/passkeys", (route) => route.fulfill({ json: passkeys })),
  ]);

test("app links to the security page", async ({ page }) => {
  await signedIn(page, [key]);
  await page.goto("/home");
  const nav = page.getByRole("navigation", { name: "App" });
  await page.locator("aside button[data-account]:visible").click();
  await page.locator(".account-menu").getByRole("link", { name: "Sign-in and security", exact: true }).click();
  await expect(page).toHaveURL("/security");
  await expect(page.getByRole("heading", { name: "Sign-in and security", level: 1 })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toContainText("Sign-in and security");
  await openGroup(page, "Publish");
  await expect(nav.getByRole("link", { name: "Posts", exact: true })).not.toHaveAttribute("aria-current");
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
});

test("security sends a signed-out visitor to login", async ({ page }) => {
  await page.route("**/auth/me", (route) => route.fulfill({ status: 401, json: { error: "unauthorized" } }));
  await page.goto("/security");
  await expect(page).toHaveURL("/login");
});

test("remove a passkey after confirming", async ({ page }) => {
  await signedIn(page, [key]);
  let deleted = false;
  await page.route("**/auth/passkeys/k1", (route) => {
    deleted = route.request().method() === "DELETE";
    return route.fulfill({ status: 204 });
  });
  await page.goto("/security");
  await expect(page.getByText("Old phone")).toBeVisible();
  await expect(page.getByText(/^Added /)).toBeVisible();
  await page.getByRole("button", { name: "Remove Old phone" }).click();
  await expect(page.getByRole("button", { name: "Yes, remove it" })).toBeFocused();
  await page.getByRole("button", { name: "Keep it" }).click();
  await expect(page.getByRole("button", { name: "Remove Old phone" })).toBeFocused();
  expect(deleted).toBe(false);
  await page.getByRole("button", { name: "Remove Old phone" }).click();
  await page.getByRole("button", { name: "Yes, remove it" }).click();
  await expect(page.getByText(/Passkey "Old phone" removed/)).toBeFocused();
  await expect(page.getByText("You have no passkeys yet.")).toBeVisible();
  expect(deleted).toBe(true);
});

test("add a passkey with a virtual authenticator", async ({ page, context }) => {
  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
    },
  });
  await signedIn(page);
  await page.route("**/auth/passkeys/register/start", (route) =>
    route.fulfill({
      json: {
        challenge_id: "c1",
        options: {
          publicKey: {
            rp: { id: "localhost", name: "SocialReins" },
            user: { id: "AQID", name: user.email, displayName: user.name },
            challenge: "3q2-7w",
            pubKeyCredParams: [{ type: "public-key", alg: -7 }],
            timeout: 60000,
            authenticatorSelection: { residentKey: "required", requireResidentKey: true, userVerification: "required" },
            attestation: "none",
          },
        },
      },
    }),
  );
  let finish: { challenge_id: string; name: string; credential: { rawId: string; response: Record<string, string> } } | undefined;
  await page.route("**/auth/passkeys/register/finish", (route) => {
    finish = route.request().postDataJSON();
    return route.fulfill({ status: 201, json: { ...key, id: "k2", name: "Work laptop" } });
  });
  await page.goto("/security");
  await page.getByLabel(/Name for the new passkey/).fill("Work laptop");
  await page.getByRole("button", { name: "Add a passkey" }).click();
  await expect(page.getByText('Passkey "Work laptop" added.')).toBeFocused();
  expect(finish?.challenge_id).toBe("c1");
  expect(finish?.name).toBe("Work laptop");
  expect(finish?.credential.rawId).toMatch(/^[\w-]+$/);
  const clientData = JSON.parse(Buffer.from(finish!.credential.response.clientDataJSON!, "base64url").toString());
  expect(clientData).toMatchObject({ type: "webauthn.create", challenge: "3q2-7w" });
});

test("adding a passkey without a recent sign-in asks to sign in again, then reloads the list", async ({
  page,
  context,
}) => {
  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true },
  });
  await page.route("**/auth/me", (route) => route.fulfill({ json: { ...user } }));
  // The first load fails; after the add the reload returns both keys.
  let loads = 0;
  await page.route("**/auth/passkeys", (route) =>
    ++loads === 1 ? route.fulfill({ status: 500 }) : route.fulfill({ json: [key, { ...key, id: "k2", name: "Work laptop" }] }),
  );
  const starts: unknown[] = [];
  await page.route("**/auth/passkeys/register/start", (route) => {
    starts.push(route.request().postDataJSON());
    // The first try is too long after sign-in; the second follows a fresh sign-in.
    if (starts.length === 1) return route.fulfill({ status: 403, json: { error: "reauth_required" } });
    return route.fulfill({
      json: {
        challenge_id: "c1",
        options: {
          publicKey: {
            rp: { id: "localhost", name: "SocialReins" },
            user: { id: "AQID", name: user.email, displayName: user.name },
            challenge: "3q2-7w",
            pubKeyCredParams: [{ type: "public-key", alg: -7 }],
            authenticatorSelection: { residentKey: "required", userVerification: "required" },
            attestation: "none",
          },
        },
      },
    });
  });
  await page.route("**/auth/passkeys/register/finish", (route) =>
    route.fulfill({ status: 201, json: { ...key, id: "k2", name: "Work laptop" } }),
  );
  await page.goto("/security");
  await expect(page.getByText("Your passkeys couldn't be loaded.", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Add a passkey" }).click();
  // brain wants a fresh sign-in: the Confirm it's you dialog asks, and the same call goes again by itself once confirmed.
  await page.route("**/auth/link/me", (route) => route.fulfill({ status: 202, json: { status: "sent" } }));
  const confirmYou = page.getByRole("dialog", { name: "Confirm it's you" });
  await confirmYou.getByRole("button", { name: "Email me a link" }).click();
  await expect(confirmYou.getByRole("status")).toContainText("We emailed you a sign-in link.");
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
  await confirmYou.getByRole("button", { name: "I opened the link" }).click();
  await expect(page.getByText('Passkey "Work laptop" added.')).toBeFocused();
  expect(starts).toEqual([{}, {}]);
  await expect(page.getByText("Old phone")).toBeVisible();
  await expect(page.getByText("Work laptop", { exact: true })).toBeVisible();
});
