"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { TeamLink as Link } from "@/components/team-link";
import type { Failure } from "@/lib/auth";
import { listConnections } from "@/lib/connections";
import { namedMentions } from "@/lib/mentions";
import { approvalName, approvalState, isPlatform, isTrialReel, NOTE_MAX, repeatSummary, type Post, type PostStatus } from "@/lib/posts";
import { PlatformIcon, platformOf } from "@/components/platform-icons";
import { Icon } from "@/components/ui";

// The small parts of a post that other pages show too, so Home, Lists and Analytics do not load the calendar for them.
export const postMessages: Partial<Record<Failure, ReactNode>> = {
  x_posting_off: "Posting is off for this X account. Turn it on in Accounts.",
  too_long:
    "The post is too long: at most 300 characters (and 3000 bytes) on Bluesky, 500 on Threads, 3000 on LinkedIn, 2200 on Instagram, 280 on X (a link counts as 23, an emoji as 2), 2200 on TikTok, 800 on Pinterest, 4096 on Telegram. On YouTube the first line is the title, at most 100 characters, and the rest the description, at most 5000 bytes.",
  too_many_images: "Too many images: at most 4 on Bluesky and X, 20 on Threads, Instagram and LinkedIn (or one PDF), 10 on Facebook, one video on YouTube, one video or 35 photos on TikTok, 5 images or one video on Pinterest, 10 photos and videos on Telegram.",
  media_required: "Instagram and Pinterest need at least one image or video, and YouTube and TikTok need a video (TikTok also takes photos).",
  invalid_text: "YouTube doesn't allow < or > in a title or description.",
  thread_not_supported: "LinkedIn, Facebook, Instagram, YouTube, TikTok, Pinterest and Telegram can't post threads.",
  invalid_labels: "A label on this post is gone or is not the team's. Reload the page and pick the labels again.",
  invalid_utm: "The link tags aren't valid: use letters and digits in the campaign.",
  first_comment_not_supported: "Only Facebook, Instagram, LinkedIn and YouTube can post a first comment.",
  first_comment_too_long: "The first comment is too long: at most 8000 characters on Facebook, 2200 on Instagram, 1250 on LinkedIn, 10000 on YouTube.",
  cover_not_supported: "Only Instagram, Facebook and YouTube take a cover image. TikTok can only pick a frame of the video.",
  invalid_cover: "The cover image needs a public https link.",
  cover_needs_one_video: "A cover image goes with exactly one video: add one link to the video.",
  trial_reel_needs_one_video: "A trial reel is an Instagram Reel: the post needs exactly one video. Turn Trial reel off or use one video.",
  trial_reel_unavailable: "Trial reels aren't available yet. Post it as a normal Reel.",
  media_type_not_supported: "A media file is a type this platform doesn't take. Bluesky and X take JPEG, PNG, WebP or GIF images or an MP4 or MOV video, Instagram JPEG, PNG or WebP images or videos, TikTok a video or JPEG, PNG or WebP photos, Pinterest JPEG, PNG or WebP images or one video, Telegram JPEG, PNG or WebP images or MP4 videos, YouTube one MP4 or MOV video, and only LinkedIn takes a PDF.",
  mixed_media: "A video goes on its own on Bluesky, Facebook, LinkedIn, X, TikTok and Pinterest (a PDF on LinkedIn and a GIF on X too): post it without the other images.",
  media_source_unreadable: "A video from Google Drive can't be read now. Check that it is an MP4 or MOV and that the team's Google Drive is still connected (Team, Google Drive), then pick the video again.",
  media_too_large: "A media file is too large: up to 100 MB, or a video up to 1 GB, and less on some networks.",
  invalid_cover_type: "The cover image must be a JPEG or PNG (Instagram also takes WebP).",
  alt_text_too_long: "An image's alt text is too long: at most 1000 characters.",
  invalid_alt_text: "An image's alt text has a character that is not allowed. Use plain text.",
  cover_too_large: "The cover image is too large: at most 8 MB on Instagram, 10 MB on Facebook, 2 MB on YouTube.",
  tiktok_privacy_not_offered: "TikTok doesn't offer that visibility to this account now. Pick one of the choices shown and save again.",
  tiktok_privacy_required: "Choose who can see the TikTok post.",
  invalid_tiktok_privacy: "That TikTok visibility isn't one TikTok knows.",
  invalid_tiktok_disclosure: "Turn on the content disclosure before choosing Your brand or Branded content.",
  tiktok_disclosure_incomplete: "You need to indicate if your content promotes yourself, a third party, or both.",
  tiktok_branded_content_private: "Branded content visibility cannot be set to private.",
  tiktok_not_supported: "Only a TikTok post takes TikTok settings.",
  pinterest_not_supported: "Only a Pinterest post takes Pinterest settings.",
  invalid_pinterest_board: "That isn't a Pinterest board id. Pick one of the account's boards.",
  pinterest_title_too_long: "A pin's title can have at most 100 characters.",
  invalid_pinterest_link: "The link must be a web address starting with http:// or https://, at most 2048 characters.",
  pinterest_board_required: "Choose a board for the pin, or set a default board for the Pinterest account under Accounts.",
  invalid_board: "That board isn't one of this Pinterest account's boards.",
  pinterest_failed: "Pinterest could not be reached. Try again in a moment.",
  reconnect_required: "The network refused the account's access. Reconnect it under Connections.",
  tiktok_failed: "TikTok could not be reached. Try again in a moment.",
  invalid_override: "A customized platform isn't one the post goes to.",
  no_accounts: "This set has no connected account to post to.",
  too_many_parts: "A thread can have at most 25 follow-up posts.",
  invalid_media: "Images must be public https links to JPEG, PNG, WebP or GIF files, or Google Drive or Dropbox share links. LinkedIn also takes one PDF.",
  empty_post: "Write something or add an image first. YouTube also needs a title: the first line.",
  invalid_set: "That set no longer exists. Pick another one.",
  invalid_with_post: "The post this version belongs to can't change any more, or was deleted. Start a new post instead.",
  platform_in_group: "That post already has a version for this platform. Open it to change it.",
  invalid_accounts: "Pick at least one account of each platform in this set; an account you picked may have left the set.",
  invalid_upload: "An uploaded file is no longer kept, or belongs to another team. Upload it again.",
  too_many_uploads: "Your team keeps too many uploads (200 files). An upload clears a day after it was made, once every post that names it has gone out.",
  storage_limit: "This team's upload storage is full. An admin can raise it, or add a link in the Library instead.",
  upload_interrupted: "The upload stopped before the whole file arrived. Try again.",
  uploads_in_progress: "Your team has 3 uploads running already. Wait for one to finish, then try again.",
  unsupported_platform: "That platform can't publish yet.",
  too_many_posts: "This team has 2000 drafts, scheduled or failed posts, the most allowed. Delete some first. Published posts do not count.",
  not_editable: "This post is publishing or already went out, so it can't change. Reload to see it.",
  not_deletable: "A post that is publishing, or failed with something still on a network, can't be deleted.",
  publish_quota: "The team reached its limit of 100 published posts today. Schedule this one for tomorrow.",
  rate_limited: "Too many publish or take down actions. Wait a minute, then try again.",
  not_found: "This post no longer exists.",
  queue_empty: "This set's queue has no times yet. Add some under Calendar, Time slots, or pick a time to schedule.",
  queue_with_scheduled_at: "A post goes in the queue or at a time you pick, not both.",
  queue_not_supported: "A saved post can't move to the queue. Pick a time to schedule it.",
  approval_required: "This team's posts need an owner or admin to approve them before they go out. Schedule the post to ask for approval.",
  not_awaiting_approval: "This post is no longer waiting for approval. Reload to see it.",
  not_scheduled: "Only a scheduled post can repeat. Schedule it first.",
  repeat_not_supported: "TikTok and YouTube posts can't repeat: each upload needs a person.",
  invalid_repeat: "That repeat isn't valid. Repeat every 1 to 12 days, weeks or months, and end it never, after 1 to 100 more posts or on a date after the post's own.",
  publish_in_progress: "This post is still going out. Wait for it to finish, then try again.",
  nothing_to_retry: "Nothing is left to retry. Reload to see the post as it is now.",
  outcome_unknown: "Every failure here may already have posted. Check the accounts on the networks first, and use Duplicate if a post is missing.",
  refreshed_recently: "The stats were refreshed less than a minute ago. Wait a minute, then try again.",
  too_many_repeats: "Too many repeating posts. Turn the repeat off on another post first.",
  mention_limit: "A post can mention one post.",
  mention_place: "Mention a post in the main text only, not in a thread part or the first comment.",
  mention_unknown: "The mentioned post doesn't exist.",
  mention_self: "A post can't mention itself.",
  mention_thread_empty: "The first post of a thread needs its own text or media, not only a mention.",
};

// The words of a post's real timeline (GET /v1/posts/{id}/events), one short label per kind
// brain logs. A kind brain adds later falls back to "Updated", so an old page still reads.
export const postEventMessages: Record<string, string> = {
  target_claimed: "Picked up to publish",
  attempt_started: "Sending started",
  published: "Published",
  failed: "Failed",
  retry_scheduled: "Automatic retry scheduled",
  late_to_draft: "More than an hour late, so it went back to draft",
  taken_down: "Taken down",
  comment_posted: "First comment posted",
  comment_failed: "First comment failed",
  cover_set: "Cover image set",
  cover_failed: "Cover image not set",
};

// One line of a post's real timeline: its label, the account it was about (`on`), and the detail
// that helps (a reason, an attempt's number, a retry's time in the set's zone).
export function eventText(kind: string, detail: string | null, on?: string, when?: (iso: string) => string): string {
  const at = on ? ` on ${on}` : "";
  const why = detail ? `: ${detail}` : "";
  switch (kind) {
    case "target_claimed":
      return `Picked up to publish${at}`;
    case "attempt_started":
      return `Sending started${at}${detail ? `, attempt ${detail}` : ""}`;
    case "published":
      return `Published${at}`;
    case "failed":
      return `Failed${at}${why}`;
    case "retry_scheduled":
      return `Automatic retry${at}${detail ? ` for ${when ? when(detail) : detail}` : ""}`;
    case "late_to_draft":
      return postEventMessages.late_to_draft!;
    case "taken_down":
      return `Taken down from${on ? ` ${on}` : " the network"}`;
    case "comment_posted":
      return `First comment posted${at}`;
    case "comment_failed":
      return `First comment failed${at}${why}`;
    case "cover_set":
      return `Cover image set${at}`;
    case "cover_failed":
      return `Cover image not set${at}${why}`;
    default:
      return postEventMessages[kind] ?? "Updated";
  }
}

export const statusName: Record<PostStatus, string> = {
  draft: "Draft",
  scheduled: "Scheduled",
  queued: "Publishing",
  published: "Published",
  failed: "Failed",
  deleted: "Taken down",
};

export const snippet = (p: Post) => {
  const text = namedMentions(p.body).trim();
  return text ? text.slice(0, 60) + (text.length > 60 ? "..." : "") : "(images only)";
};
const bluesky = platformOf("bluesky")!;

export function StatusBadge({ status }: { status: PostStatus }) {
  return (
    <span className="badge tone" data-status={status}>
      {statusName[status]}
    </span>
  );
}

// "Needs approval" or "Changes requested"; nothing for a post with neither.
export function ApprovalBadge({ post }: { post: Post }) {
  const a = approvalState(post);
  return a && (
    <span className="badge tone" data-approval={a}>
      {approvalName[a]}
    </span>
  );
}
// "Repeats" on a post that goes out again, with the rule in plain words as its title.
export function RepeatBadge({ post }: { post: Post }) {
  return post.repeat ? (
    <span className="badge tone" title={repeatSummary(post.repeat)}>
      <Icon name="repeat" className="size-3" />
      Repeats
      <span className="sr-only">: {repeatSummary(post.repeat)}</span>
    </span>
  ) : null;
}
// "Trial reel" on a post whose Instagram version is shown first only to non-followers.
export function TrialBadge({ posts }: { posts: Post[] }) {
  return isTrialReel(posts) ? (
    <span className="badge tone" title="Instagram trial reel: shown first only to people who don't follow the account">
      Trial reel
    </span>
  ) : null;
}

// "Request changes": an optional note for the author, sent with the rejection.
export function ChangesDialog({ posts, onClose, onSend }: { posts: Post[]; onClose: () => void; onSend: (posts: Post[], note: string) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [note, setNote] = useState("");
  useEffect(() => ref.current?.showModal(), []);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    ref.current?.close();
    onSend(posts, note);
  };
  return (
    <dialog ref={ref} aria-labelledby={id} onClose={onClose} className="m-auto w-[min(26rem,calc(100vw-1rem))] rounded-lg bg-paper p-0 text-ink shadow-2xl backdrop:bg-ink/20">
      <form onSubmit={submit} className="grid gap-3 p-4">
        <h3 id={id} className="text-sm font-bold">
          Request changes: {snippet(posts[0]!)}
        </h3>
        <div className="grid gap-1.5">
          <label htmlFor={`${id}-note`} className="label">
            Note for the author (optional)
          </label>
          <textarea id={`${id}-note`} className="field min-h-24" maxLength={NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} aria-describedby={`${id}-hint`} />
          <p id={`${id}-hint`} className="hint">
            The post is not published{posts.length > 1 ? ` on any of its ${posts.length} networks` : ""} until the author edits it and it is approved.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="btn btn-primary btn-sm">
            Request changes
          </button>
          <button type="button" className="btn btn-quiet btn-sm" onClick={() => ref.current?.close()}>
            Cancel
          </button>
        </div>
      </form>
    </dialog>
  );
}

// Shown when the team has no account brain publishes to, since posts go to the accounts of their set.
export function AccountNote() {
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    listConnections().then((r) => setMissing(Array.isArray(r) && !r.some((c) => isPlatform(c.provider))));
  }, []);
  if (!missing) return null;
  return (
    <div className="card flex flex-wrap items-center gap-4 border-signal/40 p-5">
      <span className="grid size-11 place-items-center rounded-xl bg-[#1185FE]/10" style={{ color: bluesky.color }}>
        <PlatformIcon platform={bluesky} className="size-6" />
      </span>
      <p className="min-w-0 flex-1 basis-60">
        <strong className="block">Connect an account first</strong>
        <span className="text-ink-soft">No social account is connected to this team yet, so posts have nowhere to go.</span>
      </p>
      <Link href="/connections" className="btn btn-primary">
        Connect an account
      </Link>
    </div>
  );
}
