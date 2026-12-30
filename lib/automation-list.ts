import { api } from "@/lib/auth";
import type { Automation } from "@/lib/automations";

// On its own so the search box (on every page) does not bring the whole of lib/automations.ts with it.
export const listAutomations = () => api<Automation[]>("/v1/automations");
