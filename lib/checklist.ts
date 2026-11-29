import type { Role } from "@/lib/auth";
import { manages } from "@/lib/teams";

// A new team's first steps, ticked by what Home already counts. `inboxes` leaves out the
// "All inboxes" brain makes by itself, which nobody created.
export type ChecklistCounts = {
  accounts: number; // connected accounts, every set
  inboxAccounts: number; // accounts whose network has an inbox
  inboxes: number; // custom inboxes
  posts: number; // posts scheduled, queued or published
  replies: number; // inbox items replied to from here
  role: Role;
};

export type ChecklistStep = {
  id: "account" | "inbox" | "post" | "reply";
  label: string;
  href: string;
  done: boolean;
  // A step that cannot apply yet stays visible, with the reason it cannot.
  disabled: boolean;
  reason?: string;
};

const CONNECT = "Connect an account first.";
const INBOX_ACCOUNT = "Connect an account that has an inbox first.";

export function checklistSteps(c: ChecklistCounts): ChecklistStep[] {
  const steps: ChecklistStep[] = [
    { id: "account", label: "Connect your first account", href: "/connections", done: c.accounts > 0, disabled: false },
    { id: "inbox", label: "Create an inbox", href: "/inbox", done: c.inboxes > 0, disabled: c.inboxAccounts === 0, reason: INBOX_ACCOUNT },
    { id: "post", label: "Schedule your first post", href: "/posts/new", done: c.posts > 0, disabled: c.accounts === 0, reason: CONNECT },
    {
      id: "reply",
      label: "Reply to your first comment or message",
      href: "/inbox",
      done: c.replies > 0,
      disabled: c.inboxAccounts === 0,
      reason: "Connect an account that has an inbox first, so a comment or message can arrive.",
    },
  ];
  // Owners and admins connect accounts and create inboxes; a member sees the steps they can do.
  return manages(c.role) ? steps : steps.filter((s) => s.id === "post" || s.id === "reply");
}

export const checklistDone = (steps: ChecklistStep[]) => steps.length > 0 && steps.every((s) => s.done);

// Dismissed for this person in this team, so another member still sees their own.
export const checklistDismissKey = (teamId: string, userId: string) => `home-checklist-dismissed:${teamId}:${userId}`;
