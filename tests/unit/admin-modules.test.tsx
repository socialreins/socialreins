// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ServerSetting } from "@/lib/admin";

vi.mock("@/components/admin-setup", () => ({ setupChanged: vi.fn() }));
vi.mock("@/components/dialog", () => ({ ConfirmDialog: () => null }));

const api = vi.hoisted(() => ({ getServerSettings: vi.fn(), saveServerSettings: vi.fn() }));
vi.mock("@/lib/admin", async (orig) => ({ ...(await orig<typeof import("@/lib/admin")>()), ...api }));

import { AdminModules } from "@/components/admin-modules";

const docs: ServerSetting = { key: "module.docs", label: "Documentation", help: "Serve the documentation.", secret: false, env: "MODULES", restart: false, source: "none", has_value: false, value: null, default: "false", fallback: "false" };
const settings = { groups: [{ group: "modules", label: "Modules", help: "Optional.", configured: false, settings: [docs] }] };

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const open = async () => {
  api.getServerSettings.mockResolvedValue(settings);
  render(<AdminModules />);
  return screen.findByRole("checkbox", { name: "Documentation" });
};
const save = () => fireEvent.click(screen.getByRole("button", { name: "Save" }));

describe("the modules page", () => {
  it("turns the docs module on", async () => {
    api.saveServerSettings.mockResolvedValue(settings);
    fireEvent.click(await open());
    save();
    await waitFor(() => expect(api.saveServerSettings).toHaveBeenCalledWith({ "module.docs": "true" }));
  });

  it("sends no switch that was not moved", async () => {
    api.saveServerSettings.mockResolvedValue(settings);
    await open();
    save();
    await waitFor(() => expect(api.saveServerSettings).toHaveBeenCalledWith({}));
  });

  it("says why when MODULES decides", async () => {
    api.saveServerSettings.mockResolvedValue("set_by_environment");
    fireEvent.click(await open());
    save();
    expect(await screen.findByText(/The server sets MODULES/)).toBeTruthy();
  });

  it("shows a switch MODULES decides as read only and does not send it", async () => {
    api.getServerSettings.mockResolvedValue({ groups: [{ ...settings.groups[0], settings: [{ ...docs, locked: true }] }] });
    api.saveServerSettings.mockResolvedValue(settings);
    render(<AdminModules />);
    const box = await screen.findByRole("checkbox", { name: "Documentation" });
    expect((box as HTMLInputElement).disabled).toBe(true);
    save();
    await waitFor(() => expect(api.saveServerSettings).toHaveBeenCalledWith({}));
  });
});
