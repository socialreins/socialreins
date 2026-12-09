import Link from "next/link";
import { FeaturesMenu } from "@/components/features-menu";
import { GitHubStars } from "@/components/github-link";
import { LogoMark } from "@/components/logo";
import { SessionLink } from "@/components/session-link";
import { SocialsMenu } from "@/components/socials-menu";

const navLink = "whitespace-nowrap font-bold underline-offset-4 hover:text-signal-deep hover:underline";

// Every public page sits in this one column, so the menu bar and the left edge never move between pages.
export const sitePage = "mx-auto grid w-full max-w-6xl gap-8 px-5 pt-6 pb-12 sm:px-8";

// The one menu bar for every public page. `relative` because an open menu panel spans it on a phone.
export function SiteHeader({ className = "" }: { className?: string }) {
  return (
    <header className={`relative flex items-center justify-between gap-3 ${className}`}>
      <Link href="/" className="flex items-center gap-2.5 font-display text-xl font-extrabold tracking-tight">
        <LogoMark className="size-9" />
        {/* On a phone the mark alone leaves room for Features, Pricing, Docs and Get started; the Socials menu (below a laptop) and the GitHub link (below a tablet) are hidden and the footer links to GitHub. */}
        <span className="max-sm:sr-only">SocialReins</span>
      </Link>
      <nav aria-label="Site" className="flex items-center gap-4 max-[359px]:gap-2.5 max-[359px]:text-sm sm:gap-6">
        <FeaturesMenu className={navLink} />
        {/* No room below a laptop: Features, Social media lists the same networks. */}
        <div className="max-lg:hidden">
          <SocialsMenu className={navLink} />
        </div>
        {/* No room below 400px: the Features menu lists Pricing there too. */}
        <Link href="/pricing" className={`${navLink} max-[399px]:hidden`}>
          Pricing
        </Link>
        {/* The right edge, left to right: where to go, the repo with its stars, then Docs as a book. */}
        <SessionLink className={navLink} />
        <div className="max-md:hidden">
          <GitHubStars className="rounded-full border-2 border-ink px-3 py-1.5 hover:bg-ink hover:text-paper" />
        </div>
        {/* The book is the Docs link; the name is its label and tooltip. */}
        <Link href="/docs" aria-label="Docs" title="Docs" className="-ml-4 inline-flex min-h-11 min-w-11 items-center justify-end hover:text-signal-deep">
          <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z" />
            <path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5" />
          </svg>
        </Link>
      </nav>
    </header>
  );
}
