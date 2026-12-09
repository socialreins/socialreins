"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { TeamLink as Link } from "@/components/team-link";
import type { Failure } from "@/lib/auth";
import { compact, engagement, getAnalytics } from "@/lib/analytics";
import { setAccountIds } from "@/lib/comments";
import { listConnections, needingReconnect } from "@/lib/connections";
import { listInvitations, listMembers, manages } from "@/lib/teams";
import { getReplySetup } from "@/lib/reply-setup";
import { isLive, loadBilling } from "@/lib/billing";
import { countItems, inboxCapable, listInboxes } from "@/lib/inbox";
import { approvalState, listPosts, postRef, rows, toZoneInput, type Post } from "@/lib/posts";
import { loadZones, zoneFor, zoneTag } from "@/lib/queue";
import type { ChecklistCounts } from "@/lib/checklist";
import { useCurrentSet, useSession } from "@/components/app-shell";
import { ReconnectNotice } from "@/components/connections";
import { HomeChecklist } from "@/components/home-checklist";
import { platformName } from "@/components/platform-icons";
import { AccountNote, ApprovalBadge, PlatformMark, snippet, StatusBadge } from "@/components/posts";
import { isFailure, problemText } from "@/components/team-ui";
import { Icon, Skeleton } from "@/components/ui";

const DAY = 86_400_000;
// null while loading.
type Load<T> = T | Failure | null;
// The open DMs and the open comments and mentions of "All inboxes", as brain counts them (null from a brain that sends no count).
// `inboxes` counts the custom ones ("All" is brain's); `replies` counts the items answered from here,
// open or done, which the first-run checklist ticks on.
// `allId` is that inbox, for the counts of one set.
type InboxSummary = { allId: string | null; dms: number | null; comments: number | null; inboxes: number; replies: number };

// Times and days of a post are those of its set's time zone, tagged with the zone ("GMT+6") when it is not the browser's.
const clock = (iso: string, zone: string) => {
  const text = new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", timeZone: zone });
  const tag = zoneTag(zone, new Date(iso));
  return tag ? `${text} ${tag}` : text;
};
const dayName = (t: number | string, zone: string) => new Date(t).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", timeZone: zone });
const postTime = (p: Post) => p.published_at ?? p.scheduled_at ?? p.created_at;
// The calendar day of an instant in `zone`, as a number of days (the same count for the same date anywhere).
const dayNumber = (t: number | string, zone: string) => Date.parse(`${toZoneInput(new Date(t).toISOString(), zone).slice(0, 10)}T00:00:00Z`) / DAY;
const plural = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`);
// Map.groupBy, which Safari has only since 17.4.
function groupBy<T>(items: T[], key: (item: T) => string) {
  const out = new Map<string, T[]>();
  for (const i of items) out.set(key(i), [...(out.get(key(i)) ?? []), i]);
  return out;
}
// How many posts "Going out next" lists; the calendar has the rest.
const NEXT = 5;
const STATS_NOTE = "Stats cover Bluesky, Facebook, Instagram and YouTube";

// One call to brain per section, so a slow or failed one never holds the others back. A new `key` or a retry loads again.
function useLoad<T>(fn: () => Promise<T | Failure>, key: string): [Load<T>, () => void] {
  const [got, setGot] = useState<{ key: string; value: T | Failure } | null>(null);
  const [tries, setTries] = useState(0);
  const run = useEffectEvent(fn);
  const k = `${key} ${tries}`;
  useEffect(() => {
    let live = true;
    run().then((value) => live && setGot({ key: k, value }));
    return () => {
      live = false;
    };
  }, [k]);
  return [got?.key === k ? got.value : null, () => setTries((t) => t + 1)];
}

// A team with no live plan, where a plan can be bought: posts wait, so Home says what to do before anything else.
// The owner starts the trial (or buys a plan); a member is told who can.
function PlanNote() {
  const { user } = useSession();
  const [billing] = useLoad(() => loadBilling(), `plan-note ${user.current_team.id}`);
  if (!billing || isFailure(billing) || billing.enabled !== true || isLive(billing.plan)) return null;
  const owner = user.current_team.role === "owner";
  return (
    <section aria-labelledby="plan-note-heading" className="card enter grid gap-1.5 px-4 py-3">
      <h2 id="plan-note-heading" className="font-semibold">
        {billing.trial_available ? "Start your 7-day free trial" : "This team has no plan"}
      </h2>
      <p className="text-ink-soft">
        {owner
          ? billing.trial_available
            ? "Choose a plan to connect accounts and publish. Your first plan starts with a 7-day free trial."
            : "Posts wait until there is a plan. Choose one to publish again."
          : "Posts wait until there is a plan. Ask the team owner to choose one."}
      </p>
      {owner && (
        <Link href="/billing" className="btn btn-primary justify-self-start">
          Choose a plan
        </Link>
      )}
    </section>
  );
}

async function loadInbox(): Promise<InboxSummary | Failure> {
  const r = await listInboxes();
  if (isFailure(r)) return r;
  const all = r.find((i) => i.is_all) ?? r[0];
  const inboxes = r.filter((i) => !i.is_all).length;
  if (!all) return { allId: null, dms: 0, comments: 0, inboxes, replies: 0 };
  // One count for the checklist's last step, over open and done items alike.
  const replied = await countItems(all.id, "all", null, undefined, { unanswered: false });
  return {
    allId: all.id,
    // Never `open_count`: it holds the comments too, which have their own row.
    dms: all.open_dm_count ?? null,
    comments: all.open_comment_count ?? null,
    inboxes,
    // A brain that cannot answer leaves the step unticked rather than half the card missing.
    replies: isFailure(replied) || typeof replied.count !== "number" ? 0 : replied.count,
  };
}

// The app's home, one column: a greeting with New post, what needs a person now (or one calm line),
// the next few posts going out, then three numbers of the week. Everything else lives on its own page.
export function Dashboard() {
  const [setId] = useCurrentSet();
  const { user } = useSession();
  // Fixed per visit, so the windows below don't shift while the page is open.
  const [now] = useState(() => Date.now());
  const canManage = manages(user.current_team.role);

  // Each post's set zone is read with the posts, so no time or day shifts once they show.
  const [posts, retryPosts] = useLoad(async () => {
    // A week back is all the numbers and failures need.
    const r = await listPosts({ social_set_id: setId, from: new Date(now - 7 * DAY).toISOString(), to: new Date(now + 30 * DAY).toISOString() });
    if (Array.isArray(r)) await loadZones(r.map((p) => p.social_set_id));
    return r;
  }, `posts ${setId}`);
  // Only the checklist reads this: whether the team ever published, however long ago.
  const [recent] = useLoad(() => listPosts({ social_set_id: setId, status: "published", order: "desc", limit: 1 }), `recent ${setId}`);
  const [stats] = useLoad(() => getAnalytics(setId, 7, now), `stats ${setId}`);
  const [inbox, retryInbox] = useLoad(loadInbox, "inbox");
  const [accounts, retryAccounts] = useLoad(listConnections, "accounts");

  const list = Array.isArray(posts) ? posts : [];
  const newest = (a: Post, b: Post) => Date.parse(postTime(b)) - Date.parse(postTime(a));
  // One row per post: the versions of a group that go out together count once.
  const upcoming = rows(
    list.filter((p) => (p.status === "scheduled" || p.status === "queued") && p.scheduled_at).sort((a, b) => Date.parse(a.scheduled_at!) - Date.parse(b.scheduled_at!)),
    (p) => p.scheduled_at!,
  );
  const published = rows(list.filter((p) => p.status === "published").sort(newest), () => "");
  // Only this week's failures: the window above reaches back a week, and older ones can be deleted from the Posts page.
  // The same reason on the same network is one row, however many posts it stopped.
  const failures = [
    ...groupBy(list.filter((p) => p.status === "failed" && Date.parse(postTime(p)) > now - 7 * DAY).sort(newest), (p) => `${p.platform}\n${p.error ?? ""}`).values(),
  ];
  const waiting = canManage ? upcoming.filter((r) => approvalState(r[0]!) === "pending").length : 0;
  // Like the posts: only the picked set's accounts. The default set holds them all.
  const reconnect = Array.isArray(accounts) ? needingReconnect(setId ? accounts.filter((c) => c.set_ids.includes(setId)) : accounts) : [];

  // The next few posts (anything overdue first), under the day each falls on by the calendar of its own set zone.
  const zoneOf = (p: Post) => zoneFor(p.social_set_id);
  const daysAhead = (r: Post[]) => dayNumber(r[0]!.scheduled_at!, zoneOf(r[0]!)) - dayNumber(now, zoneOf(r[0]!));
  // Days of different zones can fall in either order of time, so the day groups are put in day order (a stable sort).
  const days = groupBy([...upcoming.slice(0, NEXT)].sort((x, y) => daysAhead(x) - daysAhead(y)), (r) => {
    const d = daysAhead(r);
    return d <= 0 ? "Today" : d === 1 ? "Tomorrow" : dayName(r[0]!.scheduled_at!, zoneOf(r[0]!));
  });

  const number = (n: number) => (posts === null ? null : isFailure(posts) ? "-" : n.toLocaleString());
  const hour = new Date(now).getHours();
  const firstName = user.name.trim().split(/\s+/)[0];
  const open = inbox !== null && !isFailure(inbox) ? inbox : null;
  // Like the failures and the accounts, the open DMs and comments are those of the picked set: the totals that came with
  // the inboxes when the set holds every account, else two counts narrowed to the set's accounts, as the Inbox page asks.
  const setIds = Array.isArray(accounts) ? setAccountIds(accounts, setId) : undefined;
  const allId = open?.allId ?? null;
  const [scoped, retryScoped] = useLoad(async () => {
    if (!setIds || !allId) return false as const;
    const [dms, comments] = await Promise.all([
      countItems(allId, "open", "dm", undefined, { accountIds: setIds }),
      countItems(allId, "open", "comments", undefined, { accountIds: setIds }),
    ]);
    return isFailure(dms) ? dms : isFailure(comments) ? comments : { dms: dms.count, comments: comments.count };
  }, `scoped ${allId} ${setIds?.join(",")}`);
  // The two numbers, or null while they are unknown: a call is out or down, or brain sent no count.
  const tally =
    !open || !Array.isArray(accounts) || scoped === null || isFailure(scoped)
      ? null
      : scoped || (open.dms === null || open.comments === null ? null : { dms: open.dms, comments: open.comments });
  const pending = posts === null || accounts === null || inbox === null || scoped === null;
  // With the accounts down the set cannot be told, and their own row says so.
  const countsDown = !pending && tally === null && !isFailure(accounts);
  const rowCount = failures.length + (waiting > 0 ? 1 : 0) + (tally?.dms ? 1 : 0) + (tally?.comments ? 1 : 0) + (countsDown ? 1 : 0) + (isFailure(accounts) ? 1 : 0);
  // Nobody knows whether anything needs a person while a source is out, down or unknown, so "All clear" waits for them all.
  const calm = Array.isArray(posts) && Array.isArray(accounts) && tally !== null && rowCount === 0 && reconnect.length === 0;
  // The first-run checklist, when every count it reads is in (a failed one hides the card, never
  // guesses). "Posts" is any scheduled, queued or published post: a draft is not a step done.
  const ready =
    Array.isArray(posts) && Array.isArray(recent) && Array.isArray(accounts) && inbox !== null && !isFailure(inbox) && !isFailure(recent);
  // Two optional steps for owners and admins: teammates (members besides me, and open invitations) and the AI reply setup.
  // A failed read leaves its step out rather than guessing.
  const admin = manages(user.current_team.role);
  const [teammates] = useLoad(async () => {
    if (!admin) return -1;
    const [members, invitations] = await Promise.all([listMembers(), listInvitations()]);
    return isFailure(members) ? members : isFailure(invitations) ? invitations : Math.max(0, members.length - 1) + invitations.length;
  }, `teammates ${user.current_team.id}`);
  const [aiSetup] = useLoad(async () => (admin ? getReplySetup() : ({ setup: false } as const)), `ai-setup ${user.current_team.id}`);
  const counts: ChecklistCounts | null = ready
    ? {
        accounts: accounts.length,
        inboxAccounts: inboxCapable(accounts).length,
        inboxes: inbox.inboxes,
        posts: list.some((p) => p.status === "scheduled" || p.status === "queued" || p.status === "published") || recent.length > 0 ? 1 : 0,
        replies: inbox.replies,
        role: user.current_team.role,
        teammates: typeof teammates === "number" && teammates >= 0 ? teammates : undefined,
        aiSetup: admin && aiSetup && !isFailure(aiSetup) ? aiSetup.setup : undefined,
      }
    : null;

  return (
    // One column up to a laptop. From xl the work sits on the left (what needs attention, what goes out next) and the
    // setup, the notes and the week's numbers on the right, so the page uses its width and the right side is never bare.
    <div className="grid max-w-3xl gap-10 xl:max-w-6xl xl:grid-cols-[minmax(0,1fr)_23rem] xl:grid-rows-[auto_auto_1fr] xl:gap-x-12">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 xl:col-span-2">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">
            Good {hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening"}
            {firstName && `, ${firstName}`}
          </h2>
          <p className="text-ink-soft">{new Date(now).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</p>
        </div>
        <Link href="/posts/new" className="btn btn-primary">
          <Icon name="plus" className="size-4" />
          New post
        </Link>
      </div>

      <div className="grid content-start gap-10 empty:hidden xl:col-start-2 xl:row-start-3">
        <PlanNote />

        {counts && <HomeChecklist counts={counts} />}

        <AccountNote />
      </div>

      <div className="grid content-start gap-10 xl:col-start-1 xl:row-start-2 xl:row-span-2">
        {calm ? (
          <p className="enter flex items-center gap-2 text-ink-soft">
            <Icon name="check" className="size-4 text-[#2f9e5b]" />
            All clear. Nothing needs your attention.
          </p>
        ) : pending ? (
          <Skeleton className="my-0.5 h-4 w-64 max-w-full" />
        ) : (
          (rowCount > 0 || reconnect.length > 0) && (
            <div className="enter grid gap-3">
              {rowCount > 0 && (
                <section id="needs-attention" aria-labelledby="needs-attention-heading" className="scroll-mt-16">
                  <h2 id="needs-attention-heading" className="pb-2 font-semibold">
                    Needs attention
                  </h2>
                  <ul className="card divide-y divide-[var(--line-soft)] overflow-hidden">
                    {failures.map((group) => (
                      <FailureGroup key={`${group[0]!.platform} ${group[0]!.error}`} posts={group} />
                    ))}
                    {waiting > 0 && <Waiting href="/posts?approval=pending" text={plural(waiting, "post needs approval", "posts need approval")} action="Review" approval />}
                    {!!tally?.dms && <Waiting href="/inbox" text={plural(tally.dms, "open message", "open messages")} action="Open inbox" />}
                    {!!tally?.comments && <Waiting href="/comments" text={plural(tally.comments, "open comment", "open comments")} action="Open comments" />}
                    {countsDown && (
                      <Unknown
                        what="the inbox counts"
                        problem={isFailure(inbox) ? inbox : isFailure(scoped) ? scoped : undefined}
                        retry={() => {
                          if (!open) retryInbox();
                          else retryScoped();
                        }}
                      />
                    )}
                    {isFailure(accounts) && <Unknown what="the accounts" problem={accounts} retry={retryAccounts} />}
                  </ul>
                </section>
              )}
              <ReconnectNotice
                accounts={reconnect}
                canManage={canManage}
                title="Accounts need reconnecting"
                lead="A sign-in that has ended, or ends within a week, stops posts to that account. Reconnect it to keep posting."
              />
            </div>
          )
        )}

        <section id="next" aria-labelledby="next-heading" className="scroll-mt-16">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 pb-2">
            <h2 id="next-heading" className="font-semibold">
              Going out next
            </h2>
            <Link href="/calendar" className="text-sm font-semibold text-signal-deep hover:underline">
              Open calendar
            </Link>
          </div>
          {posts === null ? (
            <div role="status" className="grid gap-3 py-2">
              <span className="sr-only">Loading the next posts...</span>
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} className={`h-4 ${i % 2 ? "w-1/2" : "w-2/3"}`} />
              ))}
            </div>
          ) : isFailure(posts) ? (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2">
              <p className="waitlist-error">This couldn&apos;t be loaded. {problemText(posts)}</p>
              <button type="button" className="btn btn-secondary btn-sm" onClick={retryPosts}>
                Retry<span className="sr-only"> the next posts</span>
              </button>
            </div>
          ) : (
            <div className="enter">
              {upcoming.length === 0 && (
                <p className="py-2 text-ink-soft">
                  Nothing is scheduled.{" "}
                  <Link href="/posts/new" className="font-bold underline">
                    Schedule a post
                  </Link>
                </p>
              )}
              {[...days].map(([label, group]) => (
                <div key={label} className="pt-3 first:pt-0">
                  <h3 className="pb-1 text-sm font-medium text-ink-soft">{label}</h3>
                  <ul>
                    {group.map((r) => (
                      <li key={r[0]!.id}>
                        <Link href={`/posts/${postRef(r[0]!)}`} className="-mx-2 grid grid-cols-[4.25rem_minmax(0,1fr)_auto] items-center gap-3 rounded-md px-2 py-2 hover:bg-ink/[0.04]">
                          <span className="text-sm font-medium tabular-nums">{clock(r[0]!.scheduled_at!, zoneOf(r[0]!))}</span>
                          <span className="min-w-0 truncate">
                            {r.map((v) => (
                              <PlatformMark key={v.id} platform={v.platform} />
                            ))}{" "}
                            {snippet(r[0]!)}
                          </span>
                          {approvalState(r[0]!) ? <ApprovalBadge post={r[0]!} /> : r[0]!.status === "queued" && <StatusBadge status="queued" />}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <ul aria-label="This week" className="grid grid-cols-3 gap-4 border-t border-[var(--line-soft)] pt-6 xl:col-start-2 xl:row-start-2 xl:self-start xl:border-t-0 xl:pt-0">
        <Stat href="/calendar" label="Scheduled" sub="next 7 days" value={number(upcoming.filter((r) => Date.parse(r[0]!.scheduled_at!) < now + 7 * DAY).length)} />
        <Stat href="/posts?status=published" label="Published" sub="last 7 days" value={number(published.filter((r) => Date.parse(postTime(r[0]!)) > now - 7 * DAY).length)} />
        <Stat
          href="/analytics?range=7"
          label="Engagement"
          sub="last 7 days"
          title={STATS_NOTE}
          value={stats === null ? null : isFailure(stats) ? "-" : compact(stats.totals ? engagement(stats.totals) : 0)}
        />
      </ul>
    </div>
  );
}

// One number of the week, a link to its page. The height is fixed, so the number arriving moves nothing.
function Stat({ href, label, sub, value, title }: { href: string; label: string; sub: string; value: string | null; title?: string }) {
  return (
    <li>
      <Link href={href} title={title} className="-mx-2 grid rounded-md px-2 py-1 hover:bg-ink/[0.04]">
        <span className="flex h-9 items-center text-2xl font-semibold tabular-nums">
          {value === null ? (
            <>
              <span className="sr-only">Loading</span>
              <Skeleton className="h-6 w-10" />
            </>
          ) : (
            <span className="enter">{value}</span>
          )}
        </span>
        <span className="text-sm font-medium">{label}</span>
        <span className="text-xs text-ink-soft">{sub}</span>
      </Link>
    </li>
  );
}

// A source Home could not read: it may hold something that needs a person, so it is a row with Retry, never silence.
function Unknown({ what, problem, retry }: { what: string; problem?: Failure; retry: () => void }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
      <p role="alert" className="waitlist-error">
        {what[0]!.toUpperCase() + what.slice(1)} couldn&apos;t be loaded. {problem && problemText(problem)}
      </p>
      <button type="button" className="btn btn-secondary btn-sm" onClick={retry}>
        Retry<span className="sr-only"> {what}</span>
      </button>
    </li>
  );
}

// One line of things waiting on a person, a link to where they are answered.
function Waiting({ href, text, action, approval }: { href: string; text: string; action: string; approval?: boolean }) {
  return (
    <li>
      <Link href={href} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-ink/[0.025]">
        <span className="flex items-center gap-2 font-medium">
          <span aria-hidden="true" className="dot" data-approval={approval ? "pending" : undefined} />
          {text}
        </span>
        <span className="text-sm font-semibold text-signal-deep">{action}</span>
      </Link>
    </li>
  );
}

// The posts one reason stopped on one network: the count, the reason once, and one link (to the post, or to the list when there are several).
function FailureGroup({ posts }: { posts: Post[] }) {
  const { platform, error } = posts[0]!;
  const name = platformName(platform);
  return (
    <li className="grid gap-1 px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <p className="flex items-center gap-2 font-semibold">
          <span aria-hidden="true" className="dot" data-status="failed" />
          <span aria-hidden="true">
            <PlatformMark platform={platform} />
          </span>
          {plural(posts.length, "post", "posts")} failed on {name}
        </p>
        {posts.length === 1 ? (
          <Link href={`/posts/${postRef(posts[0]!)}`} className="text-sm font-semibold text-signal-deep hover:underline">
            View the post<span className="sr-only"> that failed on {name}</span>
          </Link>
        ) : (
          <Link href={`/posts?status=failed&network=${encodeURIComponent(platform)}`} className="text-sm font-semibold text-signal-deep hover:underline">
            View failed posts<span className="sr-only"> on {name}</span>
          </Link>
        )}
      </div>
      <p className="text-ink-soft">{error ?? "The network gave no reason."}</p>
    </li>
  );
}
