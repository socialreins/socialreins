import Link from "next/link";
import { CookieSettings } from "@/components/cookie-settings";
import { FeaturedBadges } from "@/components/featured-badges";
import { LogoMark } from "@/components/logo";

const repo = "https://github.com/socialreins/socialreins";

const footerLink = "whitespace-nowrap font-bold underline decoration-signal decoration-2 underline-offset-4 hover:text-signal-deep";

// The one footer for every public page: who runs and built the service, then the links.
// `badges` adds the directory badges, which only the home page carries.
export function SiteFooter({ className = "", badges = false }: { className?: string; badges?: boolean }) {
  return (
    <footer className={`flex min-w-0 flex-wrap items-center justify-between gap-4 text-ink-soft ${className}`}>
      <span className="flex items-center gap-2">
        <LogoMark className="size-6" />
        Run by Binary Labs LLC, built with Bytech
      </span>
      <span className="flex flex-wrap gap-x-6 gap-y-2">
        <Link href="/privacy" className={footerLink}>
          Privacy
        </Link>
        <Link href="/terms" className={footerLink}>
          Terms
        </Link>
        <CookieSettings className={`${footerLink} inline-flex min-h-11 items-center`} />
        <Link href="/docs" className={footerLink}>
          Docs
        </Link>
        <Link href="/guides" className={footerLink}>
          Guides
        </Link>
        <Link href="/features" className={footerLink}>
          Features
        </Link>
        <Link href="/pricing" className={footerLink}>
          Pricing
        </Link>
        <Link href="/post-types" className={footerLink}>
          Post types
        </Link>
        <Link href="/tools" className={footerLink}>
          Tools
        </Link>
        <Link href="/compare" className={footerLink}>
          Compare
        </Link>
        <Link href="/changelog" className={footerLink}>
          Changelog
        </Link>
        <Link href="/contact" className={footerLink}>
          Contact
        </Link>
        <Link href="/status" className={footerLink}>
          Status
        </Link>
        <a href={repo} target="_blank" rel="noopener noreferrer" className={footerLink}>
          SocialReins on GitHub
        </a>
        <a href="https://github.com/sponsors/HarunRRayhan" target="_blank" rel="noopener noreferrer" className={footerLink}>
          Sponsor
        </a>
      </span>
      {badges && (
        <div className="min-w-0 basis-full">
          <FeaturedBadges />
        </div>
      )}
    </footer>
  );
}
