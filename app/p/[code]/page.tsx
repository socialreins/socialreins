import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { brainUrl } from "@/lib/brain-url";
import { getPublicPost, pageMeta, publicPageCode } from "@/lib/posts";
import { sharedRead } from "@/lib/public-read";
import { PublicPostView } from "@/components/public-post";
import { LogoMark } from "@/components/logo";

// A team's own words, not SocialReins copy: kept out of search results.
const fallback: Metadata = { title: "A post on SocialReins", robots: { index: false } };

type Params = { params: Promise<{ code: string }> };

// The post, read once for the link preview, the page and every visitor of the next half minute.
const readPost = sharedRead((code) => getPublicPost(code, brainUrl(), 5000));
// The page does not wait longer than this for brain: the visitor's own browser asks instead.
const PAGE_WAIT_MS = 1_500;

// Page codes are 10 characters of the team code alphabet; anything else is not asked for.
const pageCode = /^[2-9a-hjkmnp-z]{10}$/;

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  try {
    const code = publicPageCode((await params).code);
    if (!pageCode.test(code)) return fallback;
    await connection();
    const post = await readPost(code);
    return post && post !== "error" ? pageMeta(post) : fallback;
  } catch {
    return fallback;
  }
}

export default function PublicPostPage({ params }: Params) {
  return (
    <main className="mx-auto grid min-h-dvh max-w-2xl content-start gap-8 px-4 py-10">
      <Suspense fallback={<p className="text-ink-soft">Loading the post...</p>}>
        <Code params={params} />
      </Suspense>
      <footer className="border-t border-ink/10 pt-6 text-sm text-ink-soft">
        {/* A full page load, so the next page gets its own stricter image policy (proxy.ts). */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/" className="inline-flex items-center gap-2 font-bold text-ink">
          <LogoMark className="size-6" />
          Shared with SocialReins
        </a>
      </footer>
    </main>
  );
}

async function Code({ params }: Params) {
  const code = publicPageCode((await params).code);
  await connection();
  const post = pageCode.test(code) ? await readPost(code, PAGE_WAIT_MS) : null;
  // No post yet is asked again by the browser, so a page switched on a moment ago shows at once.
  return <PublicPostView code={code} first={post && post !== "error" ? post : undefined} api={brainUrl()} />;
}
