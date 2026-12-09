import type { Role } from "@/lib/auth";
import { networks } from "@/lib/networks";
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
  // Left out (the step is not shown) while unknown, so a failed read never invents a step.
  teammates?: number; // members besides you, and open invitations
  aiSetup?: boolean; // the team saved its AI reply setup
  providers?: string[]; // the networks of the connected accounts
};

export type ChecklistStep = {
  id: "account" | "inbox" | "post" | "reply" | "invite" | "ai";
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
  // Owners and admins connect accounts, create inboxes, invite people and set up AI replies; a member sees the steps they can do.
  if (!manages(c.role)) return steps.filter((s) => s.id === "post" || s.id === "reply");
  if (c.teammates !== undefined) steps.push({ id: "invite", label: "Invite a teammate", href: "/team/members", done: c.teammates > 0, disabled: false });
  if (c.aiSetup !== undefined) steps.push({ id: "ai", label: "Set up AI replies", href: "/ai", done: c.aiSetup, disabled: false });
  return steps;
}

export const checklistDone = (steps: ChecklistStep[]) => steps.length > 0 && steps.every((s) => s.done);

// Dismissed for this person in this team, so another member still sees their own.
export const checklistDismissKey = (teamId: string, userId: string) => `home-checklist-dismissed:${teamId}:${userId}`;

// The public page of each connected network (what it takes, with the limits), once, in the order they were connected.
export function networkPages(providers: string[] | undefined): { slug: string; name: string }[] {
  const seen = new Set<string>();
  return (providers ?? []).flatMap((p) => {
    const n = networks.find((x) => x.slug === p);
    if (!n || seen.has(p)) return [];
    seen.add(p);
    return [{ slug: n.slug, name: n.name }];
  });
}
