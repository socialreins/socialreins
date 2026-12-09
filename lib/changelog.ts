// The public /changelog: what changed in SocialReins, newest first. Each entry is a thing a person using or
// hosting it can see, written plainly. Facts come from the project's own status notes and decisions; an entry
// says "in testing" wherever the status notes do, and nothing here is a promise about what comes next.
export type Change = {
  // The day it went live on socialreins.com, as YYYY-MM-DD.
  date: string;
  title: string;
  body: string;
  // An internal page that explains it, when there is one.
  link?: { href: string; label: string };
};

export const changes: Change[] = [
  {
    date: "2026-12-09",
    title: "Version 0.2.0, the first published release",
    body: "Self-hosters now have a numbered release to pin: v0.2.0 of the main repository and v0.2.0 of the API are published together as GitHub releases. The install guide now starts a new install with Sign up, because a new install has no account to sign in to.",
    link: { href: "/docs/self-hosted", label: "Install it yourself" },
  },
  {
    date: "2026-12-08",
    title: "Replies are sent in the background, once",
    body: "A reply to a comment or mention is saved first and sent behind it, never twice. A failed one comes back with its text kept. The next comment opens as soon as you reply. A Facebook or Instagram comment that Meta no longer has is flagged, and you choose to keep it as deleted.",
  },
  {
    date: "2026-12-08",
    title: "Reply languages",
    body: "AI reply suggestions are in English until a team picks a primary language and up to five more. A reply is then in the commenter's language when it is one of those, and in the primary one when it is not.",
    link: { href: "/docs/self-hosted/ai", label: "AI setup" },
  },
  {
    date: "2026-12-08",
    title: "AI replies learn from your team's replies",
    body: "Off by default. A team can switch on a learning run, weekly or daily depending on its plan, that writes short plain lines from the replies it typed or edited. Each line can be edited, pinned, deleted or made a rule, and the lines are used for that team only. Not yet tried against a real AI model.",
  },
  {
    date: "2026-12-08",
    title: "A disconnected account keeps its history for 30 days",
    body: "If you disconnect an account and connect the same one to the same team within 30 days, its inbox history comes back. After 30 days it is deleted.",
  },
  {
    date: "2026-12-08",
    title: "API and MCP documentation",
    body: "New pages for the REST API (tokens, scopes, creating and checking a post, idempotency, errors) and for the MCP server (sign-in and setup for Claude, ChatGPT, Cursor and VS Code, and the tools it offers).",
    link: { href: "/docs/api", label: "REST API" },
  },
  {
    date: "2026-12-07",
    title: "Short links with click counts",
    body: "Off by default, switched on per team. Links in a post go out as short links, and clicks are counted by link and day with nothing about the visitor. Counts show on the post, in analytics and in the CSV.",
  },
  {
    date: "2026-12-07",
    title: "Reply instructions and rules for AI suggestions",
    body: "A team writes free-text instructions and short rules for AI replies, and can set different ones for each set of accounts. The AI page can show the full prompt it sends.",
    link: { href: "/features", label: "Features" },
  },
  {
    date: "2026-12-07",
    title: "Analytics export",
    body: "Download the analytics report as a CSV, or print it or save it as a PDF.",
  },
  {
    date: "2026-12-05",
    title: "MCP sign-in with OAuth",
    body: "Claude, ChatGPT, Cursor and other MCP clients connect to a SocialReins server with only its address and a sign-in, with no token to copy.",
    link: { href: "/docs/mcp", label: "MCP server" },
  },
  {
    date: "2026-12-05",
    title: "A deploy waits for posts in progress",
    body: "An update of the API waits for uploads that are still going before it stops, so a deploy does not cut a post that was being published.",
  },
  {
    date: "2026-12-04",
    title: "Client review link",
    body: "Pick drafts or scheduled posts and send a link. A client with no account reads each one and approves it or asks for changes with a comment.",
    link: { href: "/guides/social-media-approval-workflow", label: "Approval workflow" },
  },
  {
    date: "2026-12-04",
    title: "Best time to post, post labels and Instagram trial Reels",
    body: "The schedule picker suggests days and hours from your own past posts. Posts can carry coloured labels that filter the list, the calendar and analytics. Instagram posts have a trial Reel setting.",
  },
  {
    date: "2026-12-03",
    title: "Chat alerts and UTM tags",
    body: "A team can send alerts to a Slack or Discord channel through an incoming webhook: a failed post, an account to reconnect, an approval and a daily count of comments waiting for an answer. A team template can also add UTM tags to the links in its posts.",
  },
];

export const lastChange = changes[0]!.date;
