import type { Metadata } from "next";
import { headers } from "next/headers";
import { LogoMark } from "@/components/logo";
import { WallMissing } from "@/components/public-wall";

// The title says which thing is missing, the same words the page shows.
export async function generateMetadata(): Promise<Metadata> {
  const wall = (await headers()).get("x-wall-missing") === "1";
  return { title: wall ? "No wall at this address" : "This page could not be found", robots: { index: false } };
}

// The site's not-found page. An address that is no team's is a real 404 answered by proxy.ts, which
// marks it so; the wall's own notFound() lands here too when the visit came from inside the app.
export default async function NotFound() {
  const wall = (await headers()).get("x-wall-missing") === "1";
  return (
    <main className="mx-auto grid min-h-dvh max-w-2xl content-start gap-8 px-4 py-10">
      {wall ? (
        <WallMissing />
      ) : (
        <>
          <h1 className="font-display text-2xl font-extrabold tracking-tight">This page could not be found</h1>
          <p className="text-ink-soft">The address may have changed, or it may never have existed.</p>
        </>
      )}
      <footer className="border-t border-ink/10 pt-6 text-sm text-ink-soft">
        {/* A full page load, so the home page gets its own image policy (proxy.ts). */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/" className="inline-flex items-center gap-2 font-bold text-ink">
          <LogoMark className="size-6" />
          Made with SocialReins
        </a>
      </footer>
    </main>
  );
}
