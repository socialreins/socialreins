"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { MY_TEAM, teamPath, teamSegment } from "@/lib/team-path";
import { getProviders, type Failure, type Role, type Team, type User } from "@/lib/auth";
import { useSession } from "@/components/app-shell";
import { CommentDigestChoice } from "@/components/comment-digest";
import { useTurnstile } from "@/components/turnstile";
import {
  deleteTeam,
  grantable,
  invite,
  listInvitations,
  listMembers,
  manages,
  mayChange,
  removeMember,
  renameTeam,
  setNewsletter,
  setAutomationsPaused,
  setRequireApproval,
  setLikesAnswer,
  setNavCounts,
  setPublicPages,
  listSubscribers,
  removeSubscriber,
  roleArticle,
  revokeInvitation,
  setRole,
  setSlug,
  type Invitation,
  type Member,
  type Subscribers,
} from "@/lib/teams";
import { reachable, subscribersCsv } from "@/lib/newsletter";
import { setShortLinks, SHORT_LINK_PREFIX } from "@/lib/short-links";
import { setUtm, teamUtm, utmValueOk } from "@/lib/utm";
import { TeamLink as Link, useTeamRouter } from "@/components/team-link";
import { SlugField, slugOk, useSlugCheck } from "@/components/slug-field";
import { isFailure, linkButton, problemText, roleName, Status, useAction } from "@/components/team-ui";
import { cappedLine, Icon, LoadFailed, SkeletonRows } from "@/components/ui";
import { closeDialog, ConfirmDialog, Dialog } from "@/components/dialog";
import { managersOnly, TabIntro } from "@/components/team-tabs";

const date = (iso: string) => new Date(iso).toLocaleDateString(undefined, { dateStyle: "medium" });

const row = "flex flex-wrap items-center gap-x-4 gap-y-2 py-3";

// One card per area: a title, one short line of help, then its controls.
function Card({ id, title, help, danger, children }: { id: string; title: string; help: ReactNode; danger?: boolean; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className={`card grid min-w-0 grid-cols-1 gap-4 p-5 ${danger ? "card-danger" : ""}`}>
      <div className="grid gap-0.5">
        <h2 id={id} className={`text-base font-semibold ${danger ? "text-danger" : ""}`}>
          {title}
        </h2>
        <p className="hint">{help}</p>
      </div>
      {children}
    </section>
  );
}

const Initial = ({ text }: { text: string }) => (
  <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-ink/8 text-sm font-semibold uppercase text-ink-soft">
    {text.trim().charAt(0) || "?"}
  </span>
);

// One export per Team tab (components/team-tabs.tsx): each holds one topic.
export function TeamGeneral() {
  const { user, setTeam } = useSession();
  const team = user.current_team;
  return (
    <>
      <TabIntro>
        You are {roleArticle(team.role)} {roleName[team.role].toLowerCase()} of <strong className="text-ink">{team.name}</strong>.
      </TabIntro>
      <Rename team={team} onRenamed={setTeam} />
      {manages(team.role) && <SidebarCounts team={team} onChanged={setTeam} />}
      {manages(team.role) && (
        <Card id="comment-email-heading" title="Email about waiting comments" help="One email to the team's owners and admins listing the comments and mentions nobody has answered yet.">
          <CommentDigestChoice team={team} onChanged={setTeam} />
        </Card>
      )}
    </>
  );
}

// The number of waiting comments on the sidebar's Comments entry: on for every team, and every member sees what this says.
function SidebarCounts({ team, onChanged }: { team: Team; onChanged: (t: Team) => void }) {
  const { busy, problem, done, run } = useAction();
  const on = team.nav_counts !== false;
  return (
    <Card id="sidebar-counts-heading" title="Sidebar" help="What the sidebar shows for everyone in the team.">
      <label className="flex cursor-pointer items-center gap-2 font-medium">
        <input
          type="checkbox"
          checked={on}
          disabled={busy !== null}
          onChange={() => run("counts", () => setNavCounts(!on), (t) => {
            onChanged(t);
            return t.nav_counts === false ? "The sidebar shows no counts." : "The sidebar shows how many comments are waiting.";
          })}
        />
        Show how many comments are waiting on Comments
      </label>
      <p className="hint pl-6">The number of comments with no answer yet, beside Comments in the sidebar. Nothing shows when none are waiting.</p>
      <Status problem={problem} done={done} />
    </Card>
  );
}

export function TeamMembers() {
  const { user } = useSession();
  const mine = user.current_team.role;
  // brain drops the invitations a member sent once they are removed or can no longer invite.
  const [version, setVersion] = useState(0);
  // ?add=1 (the search palette's Add member) opens the dialog; closing it takes the mark out of the address.
  const inTeam = useTeamRouter();
  const asked = useSearchParams().get("add") === "1";
  const [opened, setInviting] = useState(false);
  const inviting = opened || asked;
  const close = () => {
    setInviting(false);
    if (asked) inTeam.replace("/team/members");
  };
  return (
    <>
      <TabIntro
        action={
          manages(mine) && (
            <button type="button" className="btn btn-primary" onClick={() => setInviting(true)}>
              <Icon name="plus" className="size-4" />
              Add member
            </button>
          )
        }
      >
        {manages(mine) ? "Everyone in the team. Add someone, change a role or remove someone." : "Everyone in the team."}
      </TabIntro>
      <Members me={user} mine={mine} onChanged={() => setVersion((v) => v + 1)} />
      {manages(mine) && <Invitations version={version} inviting={inviting} onClose={close} />}
    </>
  );
}

// A tab only owners and admins change: its intro and cards, or a line saying who can.
function ManagedTab({ intro, children }: { intro: string; children: (team: Team, onChanged: (t: Team) => void) => ReactNode }) {
  const { user, setTeam } = useSession();
  if (!manages(user.current_team.role)) return managersOnly;
  return (
    <>
      <TabIntro>{intro}</TabIntro>
      {children(user.current_team, setTeam)}
    </>
  );
}

export const TeamApprovals = () => (
  <ManagedTab intro="Have an owner or admin look at members' posts before they are published, and choose what counts as an answer to a comment.">
    {(team, set) => (
      <>
        <Approvals team={team} onChanged={set} />
        <LikesAnswer team={team} onChanged={set} />
      </>
    )}
  </ManagedTab>
);

export const TeamLinkTags = () => (
  <ManagedTab intro="Add UTM tags to the links in your posts, so your analytics can tell which network sent a visit.">
    {(team, set) => (
      <>
        <LinkTags team={team} onChanged={set} />
        <ShortLinks team={team} onChanged={set} />
      </>
    )}
  </ManagedTab>
);

export const TeamPublicPages = () => (
  <ManagedTab intro="Public pages for posts, and a newsletter sign-up on them.">
    {(team, set) => (
      <>
        <PublicPages team={team} onChanged={set} />
        {team.public_pages && <Newsletter team={team} onChanged={set} />}
      </>
    )}
  </ManagedTab>
);

export const TeamPauseAutomations = () => (
  <ManagedTab intro="Stop every automation of this team at once.">{(team, set) => <PauseAutomations team={team} onChanged={set} />}</ManagedTab>
);

export function TeamDanger() {
  const team = useSession().user.current_team;
  return team.role === "owner" ? <DeleteTeam team={team} /> : <p className="text-ink-soft">Only a team owner can delete the team.</p>;
}

function Rename({ team, onRenamed }: { team: Team; onRenamed: (t: Team) => void }) {
  const [name, setName] = useState(team.name);
  const { busy, problem, done, run } = useAction();
  const changed = name.trim() !== team.name;
  const address = `${window.location.host}/t/`;
  // Members read the address; owners and admins change the name; only owners change the address.
  if (!manages(team.role))
    return (
      <Card id="rename-heading" title="Name and address" help="The team's address, the start of every link to it.">
        <p>
          <span className="label">Team address</span> <code>{address + teamSegment(team)}</code>
        </p>
      </Card>
    );
  return (
    <Card id="rename-heading" title="Name and address" help={team.role === "owner" ? "The name everyone in the team sees, and the team's address." : "The name everyone in the team sees. Only an owner changes the address."}>
      <form
        className="grid gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          run("rename", () => renameTeam(name), (t) => {
            onRenamed(t);
            return `The team is now called ${t.name}.`;
          });
        }}
      >
        <label htmlFor="team-name" className="label">
          Name
        </label>
        <div className="flex flex-wrap gap-2">
          <input
            id="team-name"
            className="field min-w-0 flex-[1_1_14rem]"
            required
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-invalid={problem === "invalid_name" || undefined}
          />
          <button type="submit" className={`btn h-9 ${changed ? "btn-primary" : "btn-secondary"}`} disabled={busy !== null}>
            {busy ? "Saving..." : "Save name"}
          </button>
        </div>
      </form>
      <Status problem={problem} done={done} />
      {team.role === "owner" ? (
        <Address team={team} prefix={address} onChanged={onRenamed} />
      ) : (
        <p>
          <span className="label">Team address</span> <code>{address + teamSegment(team)}</code>
        </p>
      )}
    </Card>
  );
}

// Owners change the address, in a dialog: every link to the team changes, so it says what happens to the old ones.
// brain asks for a sign-in from the last 10 minutes; the Confirm it's you dialog (components/reauth.tsx) takes this one's
// place and the change carries on by itself.
function Address({ team, prefix, onChanged }: { team: Team; prefix: string; onChanged: (t: Team) => void }) {
  const [changing, setChanging] = useState(false);
  const { busy, problem, done, run } = useAction();
  const save = (to: string | null) =>
    run("slug", () => setSlug(to, team.code), (t) => {
      onChanged(t);
      // The app shell moves the address bar to the new address (setTeam).
      setChanging(false);
      return t.slug
        ? `The team address is now ${prefix}${t.slug}. Links to the old address redirect here for a year.`
        : `The team is back on its default address, ${prefix}${t.code}.`;
    });
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="min-w-0 flex-[1_1_14rem]">
          <span className="label">Team address</span> <code className="break-all">{prefix + teamSegment(team)}</code>
        </p>
        <button type="button" className="btn btn-secondary" onClick={() => setChanging(true)}>
          Change address
        </button>
      </div>
      {changing && <AddressDialog team={team} prefix={prefix} busy={busy !== null} problem={problem} onSave={save} onClose={() => setChanging(false)} />}
      <Status problem={null} done={done} />
    </>
  );
}

function AddressDialog({
  team,
  prefix,
  busy,
  problem,
  onSave,
  onClose,
}: {
  team: Team;
  prefix: string;
  busy: boolean;
  problem: Failure | null;
  onSave: (slug: string | null) => void;
  onClose: () => void;
}) {
  const [slug, setSlugText] = useState(team.slug ?? "");
  const state = useSlugCheck(slug, team.code);
  const changed = slug !== (team.slug ?? "");
  const ready = changed && !!slug && slugOk(state);
  return (
    <Dialog title="Change team address" onClose={onClose}>
      <form
        className="grid grid-cols-1 gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) onSave(slug);
        }}
      >
        <p>
          <span className="label">Current address</span> <code className="break-all">{prefix + teamSegment(team)}</code>
        </p>
        <SlugField
          id="team-slug"
          label="New address"
          value={slug}
          onChange={setSlugText}
          state={state}
          prefix={prefix}
          placeholder={team.code}
          help="3 to 32 lowercase letters, digits or dashes. Short is best: it is in every link."
        />
        <div className="grid gap-1 rounded-md border border-[var(--line)] p-3 text-sm">
          <p className="font-semibold">Every link to the team changes.</p>
          <p>
            The old address stops being the team&apos;s address the moment you change it: every link to it redirects here, for a year, so an outdated
            link still lands on this team. The team&apos;s code (<code>{team.code}</code>) never changes. You can change the address 3 times in 30 days.
          </p>
        </div>
        <Status problem={problem} done={null} />
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !ready}>
            {busy ? "Changing..." : "Change the address"}
          </button>
          {team.slug && (
            <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => onSave(null)}>
              Use the default address
            </button>
          )}
          <button type="button" className="btn btn-quiet btn-sm" disabled={busy} onClick={closeDialog}>
            Cancel
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function PublicPages({ team, onChanged }: { team: Team; onChanged: (t: Team) => void }) {
  const { busy, problem, done, run } = useAction();
  return (
    <Card id="pages-heading" title="Public pages" help="A public page shows a published post with extra details and links to anyone who has its link.">
      <label className="flex cursor-pointer items-center gap-2 font-medium">
        <input
          type="checkbox"
          checked={!!team.public_pages}
          disabled={busy !== null}
          onChange={() =>
            run("pages", () => setPublicPages(!team.public_pages), (t) => {
              onChanged(t);
              return t.public_pages ? "Public pages are on. Switch one on for a post from its page." : "Public pages are off. No post page can be opened now.";
            })
          }
        />
        Posts can have a public page
      </label>
      <p className="hint pl-6">Each post is switched on by itself, from its page.</p>
      <Status problem={problem} done={done} />
    </Card>
  );
}

// The team's UTM template: off by default, then each network's links get utm_source (the network), utm_medium and a campaign.
function LinkTags({ team, onChanged }: { team: Team; onChanged: (t: Team) => void }) {
  const { busy, problem, done, run } = useAction();
  const now = teamUtm(team);
  const [on, setOn] = useState(!!now.on);
  const [source, setSource] = useState(now.source ?? "");
  const [medium, setMedium] = useState(now.medium ?? "");
  const [campaign, setCampaign] = useState(now.campaign ?? "");
  const valid = [source, medium, campaign].every(utmValueOk);
  const changed = on !== !!now.on || source.trim() !== (now.source ?? "") || medium.trim() !== (now.medium ?? "") || campaign.trim() !== (now.campaign ?? "");
  const field = (id: string, label: string, value: string, set: (v: string) => void, placeholder: string, help: string) => (
    <div className="grid gap-1">
      <label htmlFor={id} className="label">
        {label}
      </label>
      <input id={id} className="field" value={value} placeholder={placeholder} maxLength={100} disabled={busy !== null} aria-invalid={!utmValueOk(value) || undefined} aria-describedby={`${id}-help`} onChange={(e) => set(e.target.value)} />
      <p id={`${id}-help`} className="hint">
        {utmValueOk(value) ? help : "Use letters or digits."}
      </p>
    </div>
  );
  return (
    <Card id="link-tags-heading" title="Link tags" help="Off by default. Each post can turn them on or off, or use its own campaign, in the composer.">
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!valid || !changed) return;
          const out = { on, source: source.trim() || null, medium: medium.trim() || null, campaign: campaign.trim() || null };
          void run("tags", () => setUtm(out), (t) => {
            onChanged(t);
            const u = teamUtm(t);
            setSource(u.source ?? "");
            setMedium(u.medium ?? "");
            setCampaign(u.campaign ?? "");
            return t.utm?.on ? "Links in posts you make from now on will be tagged when they publish. Posts already made or scheduled keep what they had." : "Links go out as written.";
          });
        }}
      >
        <label className="flex cursor-pointer items-center gap-2 font-medium">
          <input type="checkbox" checked={on} disabled={busy !== null} onChange={(e) => setOn(e.target.checked)} />
          Tag the links in posts with UTM parameters
        </label>
        <p className="hint pl-6">
          Added when a post publishes, to each web link in its text, thread and first comment. A link that already has a utm_ parameter, a shortened link
          (bit.ly, t.co) and your text are left as they are.
        </p>
        {field("utm-source", "Source", source, setSource, "The network, such as x or linkedin", "Leave it empty to use the network's name, so each network is tagged on its own.")}
        {field("utm-medium", "Medium", medium, setMedium, "social", "Leave it empty for social.")}
        {field("utm-campaign", "Campaign", campaign, setCampaign, "The name of the post's list, if it has one", "Leave it empty to use the name of the post's list. A post can set its own.")}
        <p className="hint">Saved in lower case with dashes, as analytics tools expect.</p>
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy !== null || !valid || !changed}>
            {busy ? "Saving..." : "Save link tags"}
          </button>
        </div>
        <Status problem={problem} done={done} />
      </form>
    </Card>
  );
}

// The team's short links: off by default, then each web link of a new post goes out as <site>/l/<code> and brain counts its clicks.
function ShortLinks({ team, onChanged }: { team: Team; onChanged: (t: Team) => void }) {
  const { busy, problem, done, run } = useAction();
  return (
    <Card id="short-links-heading" title="Short links" help="Off by default. Each post can turn them on or off in the composer.">
      <label className="flex cursor-pointer items-center gap-2 font-medium">
        <input
          type="checkbox"
          checked={!!team.short_links}
          disabled={busy !== null}
          onChange={() =>
            run("short", () => setShortLinks(!team.short_links), (t) => {
              onChanged(t);
              return t.short_links ? "Links in posts you make from now on go out as short links when they publish. Posts already made or scheduled keep what they had." : "Short links are off for new posts. Posts already made or scheduled keep what they had.";
            })
          }
        />
        Shorten the links in posts and count clicks
      </label>
      <p className="hint pl-6">
        When a post publishes, each web link in it goes out as a {SHORT_LINK_PREFIX} link that leads to the same place. Clicks are counted per link and
        shown on the post&apos;s page and in Analytics, without identifying anyone.
      </p>
      <Status problem={problem} done={done} />
    </Card>
  );
}

function Approvals({ team, onChanged }: { team: Team; onChanged: (t: Team) => void }) {
  const { busy, problem, done, run } = useAction();
  return (
    <Card id="approvals-heading" title="Approvals" help="Posts by owners and admins go out as before.">
      <label className="flex cursor-pointer items-center gap-2 font-medium">
        <input
          type="checkbox"
          checked={!!team.require_approval}
          disabled={busy !== null}
          onChange={() =>
            run("approval", () => setRequireApproval(!team.require_approval), (t) => {
              onChanged(t);
              return t.require_approval ? "Members' posts now wait for an owner or admin to approve them." : "Members' posts go out without approval again.";
            })
          }
        />
        Members&apos; posts need an owner or admin to approve them before they go out
      </label>
      <p className="hint pl-6">A member&apos;s scheduled post shows as Needs approval on the Posts page. Approve it or ask for changes there or on the post.</p>
      <Status problem={problem} done={done} />
    </Card>
  );
}

function LikesAnswer({ team, onChanged }: { team: Team; onChanged: (t: Team) => void }) {
  const { busy, problem, done, run } = useAction();
  return (
    <Card id="likes-answer-heading" title="Likes answer comments" help="Off by default. A like is not a reply: it is never kept in the thread and nothing is sent.">
      <label className="flex cursor-pointer items-center gap-2 font-medium">
        <input
          type="checkbox"
          checked={!!team.likes_answer}
          disabled={busy !== null}
          onChange={() =>
            run("likes", () => setLikesAnswer(!team.likes_answer), (t) => {
              onChanged(t);
              return t.likes_answer
                ? "A like on a reply we sent now answers the comment it answers."
                : "Only a reply answers a comment again.";
            })
          }
        />
        A like or reaction on our reply answers the comment it answers
      </label>
      <p className="hint pl-6">
        While this is on, when someone likes a reply we sent, that comment leaves Unanswered on the Comments page, as if they had replied. A like on our
        post, and a like by us, answers nothing.
      </p>
      <Status problem={problem} done={done} />
    </Card>
  );
}

function PauseAutomations({ team, onChanged }: { team: Team; onChanged: (t: Team) => void }) {
  const { busy, problem, done, run } = useAction();
  return (
    <Card id="pause-heading" title="Pause automations" help="Nothing is sent while this is on, and nothing is answered later.">
      <label className="flex cursor-pointer items-center gap-2 font-medium">
        <input
          type="checkbox"
          checked={!!team.automations_paused}
          disabled={busy !== null}
          onChange={() =>
            run("pause", () => setAutomationsPaused(!team.automations_paused), (t) => {
              onChanged(t);
              return t.automations_paused ? "All automations are paused. Nothing is sent until you switch this off." : "Automations run again, on messages that come from now on.";
            })
          }
        />
        Pause all automations
      </label>
      <p className="hint pl-6">While this is on, no automation sends a reply or a DM, and flows waiting at a wait end. Every run it holds back is kept in the run history as paused. Items that arrive while paused are not answered later.</p>
      <Status problem={problem} done={done} />
    </Card>
  );
}

function Newsletter({ team, onChanged }: { team: Team; onChanged: (t: Team) => void }) {
  const [list, setList] = useState<Subscribers | Failure | null>(null);
  const [confirming, setConfirming] = useState<{ id: string; email: string } | null>(null);
  const { busy, problem, failedKey, done, run } = useAction();
  const removeFailed = failedKey === "remove";

  useEffect(() => {
    listSubscribers().then(setList);
  }, []);

  const rows = list !== null && !isFailure(list) ? list.subscribers : null;
  const confirmed = rows ? rows.filter(reachable).length : 0;
  const unsubscribed = rows ? rows.filter((s) => s.unsubscribed_at).length : 0;

  function download() {
    if (!rows) return;
    const url = URL.createObjectURL(new Blob([subscribersCsv(rows)], { type: "text/csv" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: "subscribers.csv" });
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    // Only while public pages are on: the sign-up shows on them.
    <Card id="newsletter-heading" title="Newsletter" help="A sign-up on the team's public pages, and the people who signed up.">
      <label className="flex cursor-pointer items-center gap-2 font-medium">
        <input
          type="checkbox"
          checked={!!team.newsletter}
          disabled={busy !== null}
          onChange={() =>
            run("newsletter", () => setNewsletter(!team.newsletter), (t) => {
              onChanged(t);
              return t.newsletter ? "Public pages now offer a newsletter sign-up." : "Public pages no longer offer a newsletter sign-up.";
            })
          }
        />
        Public pages offer a newsletter sign-up
      </label>
      <p className="hint pl-6">Visitors give their email and confirm it with a link we send. Write to the confirmed ones from{" "}
        <Link href="/newsletters" className={linkButton}>
          Newsletters
        </Link>
        , or download the list for your own mailing tool.
      </p>
      <Status problem={removeFailed ? null : problem} done={done} />
      {confirming && (
        <ConfirmDialog
          title="Remove subscriber"
          action={["Yes, remove", "Removing..."]}
          busy={busy !== null}
          problem={removeFailed ? problem : null}
          onClose={() => setConfirming(null)}
          onConfirm={() =>
            run("remove", () => removeSubscriber(confirming.id), () => {
              setConfirming(null);
              setList((l) =>
                l && !isFailure(l)
                  ? { ...l, subscribers: l.subscribers.filter((x) => x.id !== confirming.id), total: l.total === undefined ? undefined : l.total - 1 }
                  : l,
              );
              return `${confirming.email} was removed.`;
            })
          }
        >
          Remove {confirming.email}? They can sign up again.
        </ConfirmDialog>
      )}
      {list === null ? (
        <SkeletonRows label="Loading subscribers..." rows={2} className="" />
      ) : isFailure(list) ? (
        <LoadFailed
          className=""
          what="subscribers"
          retry={() => {
            setList(null);
            listSubscribers().then(setList);
          }}
        >
          Subscribers couldn&apos;t be loaded. {problemText(list)}
        </LoadFailed>
      ) : list.subscribers.length === 0 ? (
        <p className="hint">No subscribers yet.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p>
              {confirmed} confirmed, {list.subscribers.filter((s) => !s.confirmed && !s.unsubscribed_at).length} waiting for the email link{unsubscribed > 0 && `, ${unsubscribed} unsubscribed`}.
            </p>
            <button type="button" className="btn btn-secondary btn-sm" disabled={confirmed === 0} onClick={download}>
              Download the confirmed ones (CSV)
            </button>
          </div>
          {cappedLine(list.subscribers.length, list.total ?? list.subscribers.length, "subscribers") && (
            <p className="text-sm text-ink-soft">{cappedLine(list.subscribers.length, list.total ?? list.subscribers.length, "subscribers")}</p>
          )}
          <ul className="divide-y divide-[var(--line)]">
            {list.subscribers.map((s) => (
              <li key={s.id} className={row}>
                <div className="min-w-0 flex-[1_1_12rem]">
                  <p className="truncate font-medium">{s.email}</p>
                  <p className="hint">Signed up {date(s.subscribed_at)}</p>
                </div>
                <div className="ml-auto flex items-center gap-2">
                  <span className="badge tone" data-status={reachable(s) ? "verified" : undefined}>
                    {s.unsubscribed_at ? "Unsubscribed" : s.confirmed ? "Confirmed" : "Not confirmed yet"}
                  </span>
                  <button type="button" className="btn btn-quiet btn-danger btn-sm" disabled={busy !== null} aria-label={`Remove ${s.email}`} onClick={() => setConfirming(s)}>
                    Remove
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

function Members({ me, mine, onChanged }: { me: User; mine: Role; onChanged: () => void }) {
  const router = useRouter();

  const [members, setMembers] = useState<Member[] | Failure | null>(null);
  const [roles, setRoles] = useState<Record<string, Role>>({});
  const [confirming, setConfirming] = useState<Member | null>(null);
  const { busy, problem, failedKey, done, run } = useAction();
  const removeFailed = failedKey === "remove";
  const leaving = confirming?.id === me.id;

  useEffect(() => {
    listMembers().then(setMembers);
  }, []);

  async function remove(m: Member) {
    const ok = await run("remove", () => removeMember(m.id), () => {
      setConfirming(null);
      if (m.id === me.id) return;
      setMembers((list) => (Array.isArray(list) ? list.filter((x) => x.id !== m.id) : list));
      onChanged();
      return `${m.name} was removed from the team.`;
    });
    // Leaving changes the current team; the address of "my team" makes the shell load the new one.
    if (ok && m.id === me.id) router.push(teamPath(MY_TEAM, "/home"));
  }

  function changeRole(e: FormEvent<HTMLFormElement>, m: Member) {
    e.preventDefault();
    const role = roles[m.id] ?? m.role;
    run(`role:${m.id}`, () => setRole(m.id, role), (updated) => {
      setMembers((list) => (Array.isArray(list) ? list.map((x) => (x.id === m.id ? updated : x)) : list));
      onChanged();
      return `${m.name} is now ${roleName[updated.role].toLowerCase()}.`;
    });
  }

  return (
    <Card id="members-heading" title="Members" help="Joined people and their roles.">
      <Status problem={removeFailed ? null : problem} done={done} />
      {confirming && (
        <ConfirmDialog
          title={leaving ? "Leave team" : "Remove member"}
          action={leaving ? ["Yes, leave", "Leaving..."] : ["Yes, remove", "Removing..."]}
          busy={busy !== null}
          problem={removeFailed ? problem : null}
          onConfirm={() => remove(confirming)}
          onClose={() => setConfirming(null)}
        >
          {leaving ? "Leave this team? You will lose access to it." : `Remove ${confirming.name} from the team?`}
        </ConfirmDialog>
      )}
      {members === null ? (
        <SkeletonRows label="Loading members..." rows={3} tall className="" />
      ) : isFailure(members) ? (
        <LoadFailed
          className=""
          what="members"
          retry={() => {
            setMembers(null);
            listMembers().then(setMembers);
          }}
        >
          Members couldn&apos;t be loaded. {problemText(members)}
        </LoadFailed>
      ) : (
        <ul className="-my-3 divide-y divide-[var(--line)]">
          {members.map((m) => {
            const self = m.id === me.id;
            const editable = !self && manages(mine) && mayChange(mine, m.role);
            return (
              <li key={m.id} className={row}>
                <div className="flex min-w-0 flex-[1_1_14rem] items-center gap-3">
                  <Initial text={m.name || m.email} />
                  <div className="min-w-0">
                    <p className="truncate font-medium">
                      {m.name}
                      {self && <span className="font-normal text-ink-soft"> (you)</span>}
                    </p>
                    <p className="hint truncate">
                      {m.email} · Joined {date(m.joined_at)}
                    </p>
                  </div>
                </div>
                <div className="ml-auto flex items-center gap-2">
                  {editable ? (
                    <form className="flex items-center gap-2" onSubmit={(e) => changeRole(e, m)}>
                      <label htmlFor={`role-${m.id}`} className="sr-only">
                        Role for {m.name}
                      </label>
                      <select
                        id={`role-${m.id}`}
                        className="field w-auto"
                        value={roles[m.id] ?? m.role}
                        onChange={(e) => setRoles((r) => ({ ...r, [m.id]: e.target.value as Role }))}
                      >
                        {grantable(mine).map((r) => (
                          <option key={r} value={r}>
                            {roleName[r]}
                          </option>
                        ))}
                      </select>
                      <button
                        type="submit"
                        className="btn btn-secondary btn-sm"
                        aria-label={`Change role for ${m.name}`}
                        disabled={busy !== null || (roles[m.id] ?? m.role) === m.role}
                      >
                        {busy === `role:${m.id}` ? "Saving..." : "Change role"}
                      </button>
                    </form>
                  ) : (
                    <span className="badge tone">{roleName[m.role]}</span>
                  )}
                  {(editable || self) && (
                    <button
                      type="button"
                      className="btn btn-quiet btn-danger btn-sm"
                      disabled={busy !== null}
                      aria-label={self ? undefined : `Remove ${m.name}`}
                      onClick={() => setConfirming(m)}
                    >
                      {self ? "Leave team" : "Remove"}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function Invitations({ version, inviting, onClose }: { version: number; inviting: boolean; onClose: () => void }) {
  const [list, setList] = useState<Invitation[] | Failure | null>(null);
  const [revoking, setRevoking] = useState<Invitation | null>(null);
  const { busy, problem, failedKey, done, run } = useAction();
  // What failed inside a dialog is said there, not on the page under it.
  const inDialog = failedKey === "invite" || failedKey === "revoke";

  useEffect(() => {
    listInvitations().then(setList);
  }, [version]);

  return (
    <Card id="invitations-heading" title="Pending invitations" help="The link works for 7 days and only for that email.">
      {inviting && (
        <InviteDialog
          busy={busy === "invite"}
          problem={failedKey === "invite" ? problem : null}
          onClose={onClose}
          onInvite={(send) =>
            run("invite", send, (inv) => {
              // A new invitation for a pending email replaces the old one.
              setList((l) => [...(Array.isArray(l) ? l.filter((x) => x.email !== inv.email) : []), inv]);
              onClose();
              return `Invitation sent to ${inv.email}.`;
            })
          }
        />
      )}
      {revoking && (
        <ConfirmDialog
          title="Revoke invitation"
          action={["Yes, revoke", "Revoking..."]}
          busy={busy !== null}
          problem={failedKey === "revoke" ? problem : null}
          onClose={() => setRevoking(null)}
          onConfirm={() =>
            run("revoke", () => revokeInvitation(revoking.id), () => {
              setRevoking(null);
              setList((l) => (Array.isArray(l) ? l.filter((x) => x.id !== revoking.id) : l));
              return `The invitation for ${revoking.email} was revoked.`;
            })
          }
        >
          Revoke the invitation for {revoking.email}? The link in their email stops working.
        </ConfirmDialog>
      )}
      <Status problem={inDialog ? null : problem} done={done} />
      {list === null ? (
        <SkeletonRows label="Loading invitations..." rows={1} className="" />
      ) : isFailure(list) ? (
        <LoadFailed
          className=""
          what="invitations"
          retry={() => {
            setList(null);
            listInvitations().then(setList);
          }}
        >
          Invitations couldn&apos;t be loaded. {problemText(list)}
        </LoadFailed>
      ) : list.length === 0 ? (
        <p className="hint">No pending invitations.</p>
      ) : (
        <ul className="-my-3 divide-y divide-[var(--line)]">
          {list.map((inv) => (
              <li key={inv.id} className={row}>
                <div className="flex min-w-0 flex-[1_1_14rem] items-center gap-3">
                  <Initial text={inv.email} />
                  <div className="min-w-0">
                    <p className="truncate font-medium">{inv.email}</p>
                    <p className="hint">Expires {date(inv.expires_at)}</p>
                  </div>
                </div>
                <div className="ml-auto flex items-center gap-2">
                  <span className="badge tone">{roleName[inv.role]}</span>
                  <button
                    type="button"
                    className="btn btn-quiet btn-danger btn-sm"
                    disabled={busy !== null}
                    aria-label={`Revoke the invitation for ${inv.email}`}
                    onClick={() => setRevoking(inv)}
                  >
                    Revoke
                  </button>
                </div>
              </li>
            ))}
          </ul>
      )}
    </Card>
  );
}

// Add member: an email and a role. The form lives only while the dialog is open.
function InviteDialog({
  busy,
  problem,
  onClose,
  onInvite,
}: {
  busy: boolean;
  problem: Failure | null;
  onClose: () => void;
  onInvite: (send: () => Promise<Invitation | Failure>) => void;
}) {
  const [email, setEmail] = useState("");
  const [role, setInviteRole] = useState<Invitation["role"]>("member");
  const [siteKey, setSiteKey] = useState<string | null>();
  const turnstile = useTurnstile(siteKey, "invite");
  useEffect(() => {
    getProviders().then((p) => setSiteKey(p.turnstileSiteKey));
  }, []);

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    onInvite(async () => {
      const sent = await invite(email.trim(), role, turnstile.token);
      turnstile.reset();
      return sent;
    });
  }

  return (
    <Dialog title="Add member" onClose={onClose}>
      <form onSubmit={onSubmit} className="grid grid-cols-1 gap-4">
        <p className="hint">We email them a link to join. It works for 7 days and only for that email.</p>
        <div className="grid gap-1.5">
          <label htmlFor="invite-email" className="label">
            Email
          </label>
          <input
            id="invite-email"
            className="field"
            type="email"
            required
            autoFocus
            autoComplete="off"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={problem === "invalid_email" || problem === "already_member" || undefined}
          />
        </div>
        <div className="grid gap-1.5">
          <label htmlFor="invite-role" className="label">
            Role
          </label>
          <select id="invite-role" className="field" value={role} onChange={(e) => setInviteRole(e.target.value as Invitation["role"])}>
            <option value="member">Member</option>
            <option value="admin">Admin</option>
          </select>
        </div>
        {turnstile.widget}
        <Status problem={problem} done={null} />
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy || siteKey === undefined || turnstile.missing}>
            {busy ? "Sending..." : "Send invitation"}
          </button>
          <button type="button" className="btn btn-quiet btn-sm" onClick={closeDialog}>
            Cancel
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function DeleteTeam({ team }: { team: Team }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [typed, setTyped] = useState("");
  const { busy, problem, run } = useAction();

  async function onDelete(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!(await run("delete", () => deleteTeam(team.code), () => undefined))) return;
    router.push(teamPath(MY_TEAM, "/home"));
  }

  return (
    <Card id="danger-heading" title="Delete team" help="This removes the team, its members and its invitations. It can't be undone." danger>
      <button
        type="button"
        className="btn btn-danger-outline justify-self-start"
        onClick={() => {
          setTyped("");
          setAsking(true);
        }}
      >
        Delete team
      </button>
      {asking && (
        <Dialog title={`Delete ${team.name}`} onClose={() => setAsking(false)}>
          <form onSubmit={onDelete} className="grid grid-cols-1 gap-4">
            <p>This removes the team, its members and its invitations, for good. Its paid plan, if it has one, is cancelled at once, with no refund for the rest of the period. It needs a sign-in from the last 10 minutes.</p>
            <div className="grid gap-1.5">
              <label htmlFor="delete-confirm" className="label">
                Type {team.name} to confirm
              </label>
              <input id="delete-confirm" className="field" autoFocus autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} />
            </div>
            <Status problem={problem} done={null} />
            <div className="flex flex-wrap gap-2">
              {/* Solid only once the name is typed: that is the final confirm. */}
              <button type="submit" className={`btn btn-sm ${typed.trim() === team.name ? "btn-danger-solid" : "btn-danger-outline"}`} disabled={busy !== null || typed.trim() !== team.name}>
                {busy ? "Deleting..." : "Delete team"}
              </button>
              <button type="button" className="btn btn-quiet btn-sm" disabled={busy !== null} onClick={closeDialog}>
                Cancel
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </Card>
  );
}
