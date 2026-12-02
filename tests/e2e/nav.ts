import { expect, type Page } from "@playwright/test";

// The sidebar folds its labelled groups by default, so a link inside one opens its group first.
export const nav = (page: Page) => page.getByRole("navigation", { name: "App" });

export const navGroup = (page: Page, name: string) => nav(page).getByRole("button", { name, exact: true });

export async function openGroup(page: Page, name: string) {
  const button = navGroup(page, name);
  if ((await button.getAttribute("aria-expanded")) === "false") {
    await button.click();
    await expect(button).toHaveAttribute("aria-expanded", "true");
  }
  return button;
}

// A sidebar link, opening its group when one is named.
export async function sidebarLink(page: Page, name: string, group?: string) {
  if (group) await openGroup(page, group);
  return nav(page).getByRole("link", { name, exact: true });
}
