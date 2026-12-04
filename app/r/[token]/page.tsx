import type { Metadata } from "next";
import { Suspense } from "react";
import { LogoMark } from "@/components/logo";
import { ReviewView } from "@/components/review-page";

// A client's review page at /r/<token>. The token is the whole secret, so the page is never indexed, cached or sent as a referrer
// (proxy.ts sets the headers), and nothing is read on the server: the browser asks brain with no cookie. `r` is one letter, so no team
// address or handle can be the same segment.
export const metadata: Metadata = { title: "Posts to review", robots: { index: false, follow: false }, referrer: "no-referrer" };

type Params = { params: Promise<{ token: string }> };

export default function ReviewPage({ params }: Params) {
  return (
    <main className="mx-auto grid min-h-dvh max-w-2xl content-start gap-8 px-4 py-10">
      <Suspense fallback={<p className="text-ink-soft">Loading the posts...</p>}>
        <Token params={params} />
      </Suspense>
      <footer className="border-t border-ink/10 pt-6 text-sm text-ink-soft">
        {/* A full page load, so the next page gets its own image policy (proxy.ts). */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/" className="inline-flex items-center gap-2 font-bold text-ink">
          <LogoMark className="size-6" />
          Shared with SocialReins
        </a>
      </footer>
    </main>
  );
}

async function Token({ params }: Params) {
  return <ReviewView token={(await params).token.trim().toLowerCase()} />;
}
