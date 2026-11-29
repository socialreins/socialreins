import { describe, expect, it } from "vitest";
import { checklistDismissKey, checklistDone, checklistSteps, type ChecklistCounts } from "@/lib/checklist";

const counts = (extra: Partial<ChecklistCounts> = {}): ChecklistCounts => ({
  accounts: 0,
  inboxAccounts: 0,
  inboxes: 0,
  posts: 0,
  replies: 0,
  role: "owner",
  ...extra,
});

describe("checklistSteps", () => {
  it("starts a brand new team with one step to do and the rest saying why they wait", () => {
    const steps = checklistSteps(counts());
    expect(steps.map((s) => [s.id, s.done, s.disabled])).toEqual([
      ["account", false, false],
      ["inbox", false, true],
      ["post", false, true],
      ["reply", false, true],
    ]);
    // A step that cannot apply yet stays, with the reason said in words.
    expect(steps[1]!.reason).toBe("Connect an account that has an inbox first.");
    expect(steps[2]!.reason).toBe("Connect an account first.");
    expect(steps[3]!.reason).toContain("comment or message");
  });

  it("opens every step once an account that has an inbox is connected", () => {
    const steps = checklistSteps(counts({ accounts: 1, inboxAccounts: 1 }));
    expect(steps.map((s) => [s.id, s.done, s.disabled, s.href])).toEqual([
      ["account", true, false, "/connections"],
      ["inbox", false, false, "/inbox"],
      ["post", false, false, "/posts/new"],
      ["reply", false, false, "/inbox"],
    ]);
  });

  it("keeps the inbox step shut for an account with no inbox", () => {
    // A LinkedIn account posts but never brings a comment: the inbox and reply steps stay disabled.
    const steps = checklistSteps(counts({ accounts: 1, inboxAccounts: 0 }));
    expect(steps.map((s) => s.disabled)).toEqual([false, true, false, true]);
  });

  it("is done only when every step ticks", () => {
    const done = counts({ accounts: 1, inboxAccounts: 1, inboxes: 1, posts: 1, replies: 1 });
    expect(checklistDone(checklistSteps(done))).toBe(true);
    expect(checklistDone(checklistSteps({ ...done, replies: 0 }))).toBe(false);
  });

  it("shows a member only the steps they can do", () => {
    const steps = checklistSteps(counts({ role: "member" }));
    expect(steps.map((s) => s.id)).toEqual(["post", "reply"]);
    // The reasons still say what a member cannot do themselves.
    expect(steps[0]!.reason).toBe("Connect an account first.");
    expect(steps[1]!.reason).toContain("Connect an account that has an inbox first");
  });

  it("counts a member's card done on their own steps, not the team's account and inbox", () => {
    const steps = checklistSteps(counts({ role: "member", posts: 1, replies: 1 }));
    expect(checklistDone(steps)).toBe(true);
  });
});

describe("checklistDismissKey", () => {
  it("is per team and person, so another member still sees theirs", () => {
    expect(checklistDismissKey("t1", "u1")).toBe("home-checklist-dismissed:t1:u1");
    expect(checklistDismissKey("t1", "u1")).not.toBe(checklistDismissKey("t1", "u2"));
    expect(checklistDismissKey("t1", "u1")).not.toBe(checklistDismissKey("t2", "u1"));
  });
});
