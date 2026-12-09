import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/json-ld";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader, sitePage } from "@/components/site-header";
import { breadcrumbSchema, pageMetadata } from "@/lib/seo";
import { networkCounters, tools } from "@/lib/tools";

export const metadata: Metadata = pageMetadata("/tools");

const link = "font-bold underline decoration-signal decoration-2 underline-offset-4 hover:text-signal-deep";

export default function Tools() {
  return (
    <main className={sitePage}>
      <SiteHeader />
      <JsonLd
        data={breadcrumbSchema([
          { name: "Home", path: "/" },
          { name: "Tools", path: "/tools" },
        ])}
      />
      <div className="grid w-full gap-8">
        <div className="grid max-w-2xl gap-3">
          <h1 className="font-display text-4xl font-extrabold tracking-tight">Free social media tools</h1>
          <p className="text-lg text-ink-soft">
            Free tools and reference pages for how long a post can be on each social network: a counter, a thread splitter and the limits
            themselves.
          </p>
          <p className="text-ink-soft">
            They run in your browser and use the same character rules as the SocialReins composer, so what a tool says fits is what the app
            accepts. Nothing you type is sent to a server or saved.
          </p>
        </div>

        <ul className="grid gap-3 sm:grid-cols-2">
          {tools.map((t) => (
            <li key={t.slug} className="rounded-3xl border border-ink/10 bg-paper p-6">
              <h2 className="font-display text-xl font-bold">
                <Link href={`/tools/${t.slug}`} className={link}>
                  {t.name}
                </Link>
              </h2>
              <p className="mt-2 text-ink-soft">{t.what}</p>
            </li>
          ))}
        </ul>

        <section aria-labelledby="counters-title" className="grid gap-3">
          <h2 id="counters-title" className="font-display text-2xl font-extrabold tracking-tight">
            One counter per network
          </h2>
          <p className="max-w-2xl text-ink-soft">The same counter with one network first, and its counting rule said in full.</p>
          <ul className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
            {networkCounters.map((n) => (
              <li key={n.slug}>
                <Link href={`/tools/${n.slug}`} className={link}>
                  {n.name} character counter
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <div className="legal grid max-w-2xl gap-4 leading-relaxed">
          <h2>Why the numbers differ by network</h2>
          <p>
            A post is not the same length everywhere. Bluesky counts what a reader sees as one character, so an emoji family counts once. X counts
            most characters as 1, Chinese, Japanese and Korean characters and emoji as 2, and every link as 23, whatever its real length. TikTok
            counts UTF-16 code units, where an emoji is usually 2. Threads counts an emoji as its bytes, so most of them are 4. YouTube takes the
            first line as the video&apos;s title and counts only that against its 100 characters.
          </p>
          <p>
            The limits are the ones SocialReins checks before a post is saved. The{" "}
            <Link href="/post-types" className={link}>
              post types page
            </Link>{" "}
            lists what each network accepts, images and video included, and the{" "}
            <Link href="/tools/character-limits" className={link}>
              character limits table
            </Link>{" "}
            has every number in one place.
          </p>
          <p>
            SocialReins schedules and publishes to nine networks, with a calendar, a queue and a first comment per network.{" "}
            <Link href="/features" className={link}>
              See what it does
            </Link>
            , or{" "}
            <Link href="/docs/self-hosted" className={link}>
              install it on your own server
            </Link>
            .
          </p>
        </div>
      </div>
      <SiteFooter className="border-t border-ink/10 pt-6" />
    </main>
  );
}
