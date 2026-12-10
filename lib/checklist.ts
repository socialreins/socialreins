import type { Role } from "@/lib/auth";
import { manages } from "@/lib/teams";

// A new team's first steps, ticked by what Home already counts. There is no step for an inbox:
// "All inboxes" comes with the team, and nobody has to create one.
export type ChecklistCounts = {
  accounts: number; // connected accounts, every set
  inboxAccounts: number; // accounts whose network has an inbox
  posts: number; // posts scheduled, queued or published
  replies: number; // inbox items replied to from here
  role: Role;
  // Left out (the step is not shown) while unknown, so a failed read never invents a step.
  teammates?: number; // members besides you, and open invitations
  aiSetup?: boolean; // the team saved its AI reply setup
};

export type ChecklistStep = {
  id: "account" | "post" | "reply" | "invite" | "ai";
  label: string;
  href: string;
  done: boolean;
  // A step that cannot apply yet stays visible, with the reason it cannot.
  disabled: boolean;
  reason?: string;
  // Offered, not needed: it neither counts toward "x of y done" nor keeps the card open. Not every
  // team has teammates.
  optional?: boolean;
};

const CONNECT = "Connect an account first.";

export function checklistSteps(c: ChecklistCounts): ChecklistStep[] {
  const steps: ChecklistStep[] = [
    { id: "account", label: "Connect your first account", href: "/connections", done: c.accounts > 0, disabled: false },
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
  // Owners and admins connect accounts, invite people and set up AI replies; a member sees the steps they can do.
  if (!manages(c.role)) return steps.filter((s) => s.id === "post" || s.id === "reply");
  if (c.teammates !== undefined) steps.push({ id: "invite", label: "Invite a teammate", href: "/team/members", done: c.teammates > 0, disabled: false, optional: true });
  if (c.aiSetup !== undefined) steps.push({ id: "ai", label: "Set up AI replies", href: "/ai", done: c.aiSetup, disabled: false });
  return steps;
}

// The steps that are needed; an optional one is left out of the count and of "done".
export const requiredSteps = (steps: ChecklistStep[]) => steps.filter((s) => !s.optional);
export const checklistDone = (steps: ChecklistStep[]) => {
  const needed = requiredSteps(steps);
  return needed.length > 0 && needed.every((s) => s.done);
};

// Dismissed for this person in this team, so another member still sees their own.
export const checklistDismissKey = (teamId: string, userId: string) => `home-checklist-dismissed:${teamId}:${userId}`;
