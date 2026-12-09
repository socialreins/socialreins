import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CharacterCounter } from "@/components/character-counter";
import { JsonLd } from "@/components/json-ld";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader, sitePage } from "@/components/site-header";
import { breadcrumbSchema, pageMetadata } from "@/lib/seo";
import { networkCounter, networkCounters } from "@/lib/tools";

// One page per network: /tools/x-character-counter and its eight siblings. Each is the same counter with that network
// first and its own counting rule in full, because the rule is what changes between networks. The nine slugs live in
// lib/tools.ts (networkCounters), which also holds lib/seo.ts's entries for them.

export function generateStaticParams() {
  return networkCounters.map((n) => ({ counter: n.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ counter: string }> }): Promise<Metadata> {
  const { counter } = await params;
  const page = networkCounter(counter);
  if (!page) return {};
  return pageMetadata(`/tools/${page.slug}`);
}

const link = "font-bold underline decoration-signal decoration-2 underline-offset-4 hover:text-signal-deep";

export default async function NetworkCounterPage({ params }: { params: Promise<{ counter: string }> }) {
  const { counter } = await params;
  const page = networkCounter(counter);
  if (!page) notFound();
  const title = `${page.name} character counter`;

  return (
    <main className={sitePage}>
      <SiteHeader />
      <JsonLd
        data={breadcrumbSchema([
          { name: "Home", path: "/" },
          { name: "Tools", path: "/tools" },
          { name: title, path: `/tools/${page.slug}` },
        ])}
      />
      <div className="grid w-full gap-8">
        <div className="grid max-w-2xl gap-3">
          <h1 className="font-display text-4xl font-extrabold tracking-tight">{title}</h1>
          <p className="text-lg text-ink-soft">
            This {page.name} character counter shows how much of the network&apos;s limit a post uses, and what the same text counts on the
            other eight networks.
          </p>
          <p className="text-ink-soft">
            {page.rule} The counter below uses that rule, not an estimate, because it is the same one SocialReins checks before it saves a post.
          </p>
        </div>

        <CharacterCounter focus={page.platform} />

        <div className="legal grid max-w-2xl gap-4 leading-relaxed">
          <h2>The {page.name} limit</h2>
          <p>
            {page.rule} {page.more}
          </p>
          <p>
            Every limit in one place is on the{" "}
            <Link href="/tools/character-limits" className={link}>
              character limits page
            </Link>
            , and the{" "}
            <Link href="/tools/character-counter" className={link}>
              counter for all nine networks
            </Link>{" "}
            shows the same table without one network first.
          </p>
          <h2>What else {page.name} takes</h2>
          <p>
            The{" "}
            <Link href="/post-types" className={link}>
              post types page
            </Link>{" "}
            lists the images, video, threads and first comments each network accepts.{" "}
            <Link href={`/${page.platform}`} className={link}>
              What you can post to {page.name}
            </Link>{" "}
            is the same for this network alone.
          </p>
          <h2>Every network</h2>
          <ul className="grid gap-1 sm:grid-cols-2">
            {networkCounters
              .filter((n) => n.slug !== page.slug)
              .map((n) => (
                <li key={n.slug}>
                  <Link href={`/tools/${n.slug}`} className={link}>
                    {n.name} character counter
                  </Link>
                </li>
              ))}
          </ul>
        </div>
      </div>
      <SiteFooter className="border-t border-ink/10 pt-6" />
    </main>
  );
}
