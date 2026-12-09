import Link from "next/link";
import { Menu } from "@/components/menu";
import { PlatformIcon, publicPlatforms as platforms } from "@/components/platform-icons";
import { features } from "@/lib/features";

const items = [{ href: "/features", name: "All features", short: "Everything SocialReins does today" },
  { href: "/tools", name: "Free tools", short: "Check a post's length, split a thread" }, { href: "/pricing", name: "Pricing", short: "Plans, what each includes and what it costs" },
  ...features.map((f) => ({ href: `/features/${f.slug}`, name: f.name, short: f.short }))];

// The header's "Features" menu: the features on the left, and under Social media every network on the right, each with its own page.
// On a phone the two stack. It is taller than a phone screen, so the panel scrolls.
export function FeaturesMenu({ className }: { className: string }) {
  return (
    <Menu summary="Features" className={className} panel="max-h-[calc(100dvh-6rem)] overflow-y-auto sm:left-0 sm:right-auto sm:w-[34rem] sm:grid-cols-[1.25fr_1fr] sm:gap-3">
      <li>
        <ul className="grid gap-0.5">
          {items.map((i) => (
            <li key={i.href}>
              <Link href={i.href} className="grid rounded-lg px-2.5 py-2 hover:bg-ink/5">
                <span className="font-bold">{i.name}</span>
                <span className="text-sm text-ink-soft">{i.short}</span>
              </Link>
            </li>
          ))}
        </ul>
      </li>
      <li className="max-sm:border-t max-sm:border-ink/10 max-sm:pt-1 sm:border-l sm:border-ink/10 sm:pl-3">
        <Link href="/socials" className="grid rounded-lg px-2.5 py-2 hover:bg-ink/5">
          <span className="font-bold">Social media</span>
          <span className="text-sm text-ink-soft">Every network you can post to</span>
        </Link>
        <ul className="grid gap-0.5">
          {platforms.map((p) => (
            <li key={p.id}>
              <Link href={`/${p.id}`} className="flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 font-bold hover:bg-ink/5">
                <span className="grid size-6 shrink-0 place-items-center" style={{ color: p.color }}>
                  <PlatformIcon platform={p} className="size-4" />
                </span>
                {p.name}
              </Link>
            </li>
          ))}
          <li className="mt-1 border-t border-ink/10 pt-1">
            <Link href="/post-types" className="block rounded-lg px-2.5 py-1.5 text-sm text-ink-soft hover:bg-ink/5">
              Compare all networks
            </Link>
          </li>
        </ul>
      </li>
    </Menu>
  );
}
