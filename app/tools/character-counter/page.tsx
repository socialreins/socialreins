import type { Metadata } from "next";
import Link from "next/link";
import { CharacterCounter } from "@/components/character-counter";
import { JsonLd } from "@/components/json-ld";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader, sitePage } from "@/components/site-header";
import { breadcrumbSchema, faqSchema, pageMetadata } from "@/lib/seo";
import { counterQuestions } from "@/lib/tools";

export const metadata: Metadata = pageMetadata("/tools/character-counter");

const link = "font-bold underline decoration-signal decoration-2 underline-offset-4 hover:text-signal-deep";

export default function CharacterCounterPage() {
  return (
    <main className={sitePage}>
      <SiteHeader />
      <JsonLd
        data={breadcrumbSchema([
          { name: "Home", path: "/" },
          { name: "Tools", path: "/tools" },
          { name: "Character counter", path: "/tools/character-counter" },
        ])}
      />
      <JsonLd data={faqSchema(counterQuestions)} />
      <div className="grid w-full gap-8">
        <div className="grid max-w-2xl gap-3">
          <h1 className="font-display text-4xl font-extrabold tracking-tight">Character counter for every network</h1>
          <p className="text-lg text-ink-soft">
            This character counter shows how long one piece of text is on each of nine networks at once, and which of them it is too long for.
          </p>
          <p className="text-ink-soft">
            It counts the way each network&apos;s own API counts: graphemes on Bluesky, weighted characters on X with every link as 23, UTF-16 on
            TikTok and Unicode code points elsewhere, and YouTube only against the first line, its title. The limits are the ones SocialReins
            checks before it saves a post.
          </p>
        </div>

        <CharacterCounter />

        <div className="legal grid max-w-2xl gap-4 leading-relaxed">
          <h2>The limits it counts against</h2>
          <p>
            <Link href="/tools/character-limits" className={link}>
              Every limit in one table
            </Link>
            , with the counting rule behind each one and the first comment limits.
          </p>
          <ul>
            <li>X: 280 weighted characters, links counting as 23 each.</li>
            <li>Bluesky: 300 graphemes.</li>
            <li>Threads: 500, with an emoji counting as its bytes.</li>
            <li>LinkedIn: 3,000.</li>
            <li>Instagram: 2,200.</li>
            <li>Facebook Page: 63,206.</li>
            <li>TikTok: 2,200 UTF-16 code units.</li>
            <li>Pinterest: 800 for the description.</li>
            <li>YouTube: 100 for the title, which is the first line of the text.</li>
          </ul>
          <p>
            A link makes a bigger difference than its length, since X counts every one as 23. Cutting a link is often what brings a post back
            under 280.
          </p>
          <h2>What to do when a post is too long</h2>
          <p>
            Split it into a thread with the{" "}
            <Link href="/tools/thread-splitter" className={link}>
              thread splitter
            </Link>
            , or give the long version its own text on the network that takes it and a shorter one on the rest: SocialReins keeps a separate
            caption for each network.
          </p>
          <h2>Questions</h2>
          <dl className="grid gap-4">
            {counterQuestions.map(([q, a]) => (
              <div key={q} className="grid gap-1">
                <dt className="font-bold">{q}</dt>
                <dd>{a}</dd>
              </div>
            ))}
          </dl>
          <p>
            The{" "}
            <Link href="/post-types" className={link}>
              post types page
            </Link>{" "}
            lists images, video, threads and first comments per network.
          </p>
        </div>
      </div>
      <SiteFooter className="border-t border-ink/10 pt-6" />
    </main>
  );
}
