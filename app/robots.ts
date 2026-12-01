import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo";

// The public pages are open to crawlers; the app, team, public post, admin and sign-in addresses are not.
// Their pages also carry a noindex meta tag, for a crawler that lands on one from a link anyway.
//
// The AI crawlers are named one by one and allowed on the public pages, because a crawler that only matches the
// `*` group is still one a site owner can be said not to have invited. Two kinds are named: the search crawlers
// whose index answers a person's question (OAI-SearchBot, PerplexityBot), and the ones that fetch a page because
// someone asked about it (ChatGPT-User, Claude-User, Claude-SearchBot). Training-only crawlers (GPTBot,
// Google-Extended, CCBot) are allowed too: the pages are public and already indexable. The private paths are
// disallowed for every group at the foot of this file, so an explicit Allow above them never opens the app.
const aiCrawlers = [
  "GPTBot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "PerplexityBot",
  "ClaudeBot",
  "Claude-User",
  "Claude-SearchBot",
  "anthropic-ai",
  "Google-Extended",
];

const privatePaths = ["/app", "/t", "/p", "/admin", "/login", "/invitations"];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: privatePaths },
      ...aiCrawlers.map((userAgent) => ({ userAgent, allow: "/", disallow: privatePaths })),
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
