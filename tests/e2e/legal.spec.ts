import { expect, test } from "@playwright/test";

test("privacy policy covers Google user data and is dated", async ({ page }) => {
  await page.goto("/privacy");
  await expect(page.getByRole("heading", { name: "Privacy Policy", level: 1 })).toBeVisible();
  await expect(page.getByText("Last updated 9 December 2026")).toBeVisible();
  await expect(page.getByText(/Where you came from: if you followed a link we posted/)).toBeVisible();
  // AI: off until a team turns it on, and what suggestions send.
  await expect(page.getByText(/AI is off for a team until an owner or admin turns it on/)).toBeVisible();
  await expect(page.getByText(/Reply suggestions, when a member asks for them/)).toBeVisible();
  // Learning: per team only, never to train a model, gone with the comment.
  await expect(page.getByText(/used only for that team.s suggestions, never for another team and\s+never to train any model/)).toBeVisible();
  await expect(page.getByText(/whether it was typed by hand, an AI suggestion sent as it was/)).toBeVisible();
  await expect(page.getByText(/With learning off, none of this is kept/)).toBeVisible();
  await expect(page.getByText(/openid, email and profile/)).toBeVisible();
  await expect(page.getByText(/including the Limited Use requirements/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Google API Services User Data Policy" })).toHaveAttribute(
    "href",
    "https://developers.google.com/terms/api-services-user-data-policy",
  );
  await expect(page.getByRole("link", { name: "contact us" }).first()).toHaveAttribute("href", "/contact");
  await expect(page.getByRole("link", { name: "Data Deletion" })).toHaveAttribute("href", "/data-deletion");
});

test("terms are dated and link the privacy policy", async ({ page }) => {
  await page.goto("/terms");
  await expect(page.getByRole("heading", { name: "Terms of Service", level: 1 })).toBeVisible();
  await expect(page.getByText("Last updated 26 November 2026")).toBeVisible();
  // The hosted service is paid and invitation-only; the terms name Stripe and the refund rule.
  await expect(page.getByRole("main")).toContainText("open by invitation for now");
  await expect(page.getByRole("main")).toContainText("Payments are handled by Stripe");
  await expect(page.getByRole("main")).toContainText("We do not refund payments for a period already started");
  await expect(page.getByRole("main")).toContainText("Stripe tries the card again for up to 7 days");
  await expect(page.getByRole("main")).not.toContainText("free for now");
  await expect(page.getByRole("link", { name: "Privacy Policy" })).toHaveAttribute("href", "/privacy");
});

test("landing footer links both pages", async ({ page }) => {
  await page.goto("/");
  const footer = page.getByRole("contentinfo");
  await expect(footer.getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "/privacy");
  await expect(footer.getByRole("link", { name: "Terms" })).toHaveAttribute("href", "/terms");
  const sponsor = footer.getByRole("link", { name: "Sponsor" });
  await expect(sponsor).toHaveAttribute("href", "https://github.com/sponsors/HarunRRayhan");
  await expect(sponsor).toHaveAttribute("rel", "noopener noreferrer");
});

test("data deletion page explains how to delete data", async ({ page }) => {
  await page.goto("/data-deletion");
  await expect(page.getByRole("heading", { name: "Data Deletion", level: 1 })).toBeVisible();
  await expect(page.getByText(/token or app password is deleted at once/)).toBeVisible();
  await expect(page.getByRole("link", { name: "contact us" }).first()).toHaveAttribute("href", "/contact");
  await expect(page.getByRole("link", { name: "Privacy Policy" })).toHaveAttribute("href", "/privacy");
});
