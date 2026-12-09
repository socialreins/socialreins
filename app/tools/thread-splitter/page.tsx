import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/json-ld";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader, sitePage } from "@/components/site-header";
import { ThreadSplitter } from "@/components/thread-splitter";
import { breadcrumbSchema, faqSchema, pageMetadata } from "@/lib/seo";
import { splitterQuestions } from "@/lib/tools";

export const metadata: Metadata = pageMetadata("/tools/thread-splitter");

const link = "font-bold underline decoration-signal decoration-2 underline-offset-4 hover:text-signal-deep";

export default function ThreadSplitterPage() {
  return (
    <main className={sitePage}>
      <SiteHeader />
      <JsonLd
        data={breadcrumbSchema([
          { name: "Home", path: "/" },
          { name: "Tools", path: "/tools" },
          { name: "Thread splitter", path: "/tools/thread-splitter" },
        ])}
      />
      <JsonLd data={faqSchema(splitterQuestions)} />
      <div className="grid w-full gap-8">
        <div className="grid max-w-2xl gap-3">
          <h1 className="font-display text-4xl font-extrabold tracking-tight">Thread splitter for X, Bluesky and Threads</h1>
          <p className="text-lg text-ink-soft">
            This thread splitter cuts one long text into numbered parts that each fit X, Bluesky or Threads, so the whole thing can go out as a
            reply chain.
          </p>
          <p className="text-ink-soft">
            It breaks at a paragraph first, then at a sentence, then at a word, and counts each part the way the chosen network counts, so a link
            counts as 23 on X and an emoji as 2 there. A part is never over the limit.
          </p>
        </div>

        <ThreadSplitter />

        <div className="legal grid max-w-2xl gap-4 leading-relaxed">
          <h2>How the split works</h2>
          <p>
            A paragraph that fits a part stays whole. When it does not, the paragraph is broken into sentences and as many as fit are packed into
            the part together. Only a sentence longer than a whole part is broken by words, and only a word longer than a whole part is cut by
            characters.
          </p>
          <p>
            Every part is then counted again, not estimated: the same rules the SocialReins composer uses, which mirror what each network&apos;s API
            accepts.
          </p>
          <h2>Posting the thread</h2>
          <p>
            SocialReins takes a thread of up to 25 follow-up posts on X, Bluesky and Threads, each with its own images and alt text. The{" "}
            <Link href="/post-types" className={link}>
              post types page
            </Link>{" "}
            says what else each network takes, the{" "}
            <Link href="/tools/character-limits" className={link}>
              character limits
            </Link>{" "}
            are in one table, and the{" "}
            <Link href="/tools/character-counter" className={link}>
              character counter
            </Link>{" "}
            shows a single post against all nine networks.
          </p>
          <h2>Questions</h2>
          <dl className="grid gap-4">
            {splitterQuestions.map(([q, a]) => (
              <div key={q} className="grid gap-1">
                <dt className="font-bold">{q}</dt>
                <dd>{a}</dd>
              </div>
            ))}
          </dl>
          <p>
            <Link href="/docs/self-hosted/use" className={link}>
              Read how threads are written and scheduled
            </Link>
            .
          </p>
        </div>
      </div>
      <SiteFooter className="border-t border-ink/10 pt-6" />
    </main>
  );
}
