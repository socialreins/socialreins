import Link from "next/link";
import { FeaturesMenu } from "@/components/features-menu";
import { GitHubStars } from "@/components/github-link";
import { LogoMark } from "@/components/logo";
import { MoreMenu } from "@/components/more-menu";
import { SessionActions } from "@/components/session-link";
import { SocialsMenu } from "@/components/socials-menu";

const button = "inline-flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-full bg-ink px-3.5 py-1.5 text-sm font-bold text-paper hover:bg-signal-deep sm:px-4 sm:text-base";
const navLink = "whitespace-nowrap font-bold underline-offset-4 hover:text-signal-deep hover:underline";

// Every public page sits in this one column, so the menu bar and the left edge never move between pages.
export const sitePage = "mx-auto grid w-full max-w-6xl gap-8 px-5 pt-6 pb-12 sm:px-8";

// The one menu bar for every public page: the mark on the left, the menus in the middle (Features, Social media, Pricing, More), the account on the right.
// The side columns share the width, so the menus sit in the middle of the page. `relative` because an open menu panel spans it on a phone.
export function SiteHeader({ className = "" }: { className?: string }) {
  return (
    <header className={`relative grid grid-cols-[auto_1fr_auto] items-center gap-x-3 max-[359px]:gap-x-2 lg:grid-cols-[1fr_auto_1fr] ${className}`}>
      <Link href="/" className="flex items-center gap-2.5 justify-self-start font-display text-xl font-extrabold tracking-tight">
        <LogoMark className="size-9 max-[359px]:size-8" />
        {/* On a phone the mark alone leaves room for Features, Pricing, More and Get started; the GitHub link is hidden below a wide laptop and the footer links to GitHub. */}
        <span className="max-sm:sr-only">SocialReins</span>
      </Link>
      <nav aria-label="Site" className="flex items-center justify-center gap-5 max-[359px]:gap-2 max-[359px]:text-sm sm:gap-6">
        <FeaturesMenu className={navLink} />
        {/* No room below a laptop: the Features menu lists the networks there instead. */}
        <div className="max-lg:hidden">
          <SocialsMenu className={navLink} />
        </div>
        {/* No room below a tablet: the Features menu lists Pricing there too. */}
        <Link href="/pricing" className={`${navLink} max-md:hidden`}>
          Pricing
        </Link>
        {/* No room below 400px: the footer links to Docs and Contact. */}
        <div className="max-[399px]:hidden">
          <MoreMenu className={navLink} />
        </div>
      </nav>
      <div className="flex items-center justify-end gap-4 sm:gap-5">
        <div className="max-xl:hidden">
          <GitHubStars className="rounded-full border-2 border-ink px-3 py-1.5 hover:bg-ink hover:text-paper" />
        </div>
        <SessionActions linkClass={navLink} buttonClass={button} />
      </div>
    </header>
  );
}
