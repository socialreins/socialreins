import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { brainUrl } from "@/lib/brain-url";
import { getWall, wallMeta } from "@/lib/testimonials";
import { sharedRead } from "@/lib/public-read";
import { PublicReport } from "@/components/public-report";
import { PublicWallView } from "@/components/public-wall";
import { LogoMark } from "@/components/logo";

// The public wall of a team: the quotes it granted and chose to show, at /wall/<team>. `wall` is a
// reserved team address in brain (RESERVED_SLUGS), so no team can take it for its own page, and a
// team page lives under /t/ anyway. Indexable, with its own metadata, and no Review or
// AggregateRating structured data.

type Params = { params: Promise<{ team: string }> };

// The wall, read once for the link preview, the page and every visitor of the next half minute, as /p/<code> does.
const readWall = sharedRead((team) => getWall(team, brainUrl(), 5000));
const wallKey = (team: string) => team.trim().toLowerCase();
// The page does not wait longer than this for brain: the visitor's own browser asks instead.
const PAGE_WAIT_MS = 1_500;
// 200 quotes of 5,000 characters make a page of up to 10 MB, built for every visitor. Past this the browser reads the wall itself.
const MAX_CHARS = 100_000;

const missing: Metadata = { title: "No wall at this address", robots: { index: false } };
// Brain could not say: nothing that tells a crawler to drop a wall that is there.
const unknown: Metadata = { title: "A wall on SocialReins" };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  try {
    const { team } = await params;
    await connection();
    const wall = await readWall(wallKey(team));
    if (wall === "error") return unknown;
    return wall ? wallMeta(wall) : missing;
  } catch {
    // brain is away: the page still answers, and its reader offers Retry.
    return unknown;
  }
}

export default async function WallPage({ params }: Params) {
  const { team } = await params;
  // An address that is no team's, or a wall an admin took down, renders the site's not-found page.
  // proxy.ts has already answered the full page load with a 404; this covers a visit from inside
  // the app, where the response status is not in question.
  await connection();
  const found = await readWall(wallKey(team), PAGE_WAIT_MS);
  if (found === null) notFound();
  const first = found !== "error" && found.items.reduce((sum, q) => sum + q.text.length, 0) <= MAX_CHARS ? found : undefined;
  return (
    <main className="mx-auto grid min-h-dvh max-w-2xl content-start gap-8 px-4 py-10">
      <PublicWallView team={team} first={first} />
      <footer className="grid gap-3 border-t border-ink/10 pt-6 text-sm text-ink-soft">
        {/* A full page load, so the next page gets its own stricter image policy (proxy.ts). */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/" className="inline-flex items-center gap-2 font-bold text-ink">
          <LogoMark className="size-6" />
          Made with SocialReins
        </a>
        <PublicReport kind="wall" target={team} />
      </footer>
    </main>
  );
}
