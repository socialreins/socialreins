import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/json-ld";
import { platformName } from "@/components/platform-icons";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader, sitePage } from "@/components/site-header";
import { breadcrumbSchema, faqSchema, pageMetadata } from "@/lib/seo";
import { limitQuestions, limitRows } from "@/lib/tools";

export const metadata: Metadata = pageMetadata("/tools/character-limits");

const link = "font-bold underline decoration-signal decoration-2 underline-offset-4 hover:text-signal-deep";
const cell = "border-t border-ink/10 px-3 py-2.5 align-top";

export default function CharacterLimits() {
  return (
    <main className={sitePage}>
      <SiteHeader />
      <JsonLd
        data={breadcrumbSchema([
          { name: "Home", path: "/" },
          { name: "Tools", path: "/tools" },
          { name: "Character limits", path: "/tools/character-limits" },
        ])}
      />
      <JsonLd data={faqSchema(limitQuestions)} />
      <div className="grid w-full gap-8">
        <div className="grid max-w-2xl gap-3">
          <h1 className="font-display text-4xl font-extrabold tracking-tight">Social media character limits</h1>
          <p className="text-lg text-ink-soft">
            This page lists the character limit of every network SocialReins posts to, and what each limit actually counts.
          </p>
          <p className="text-ink-soft">
            The numbers are the ones SocialReins checks before it saves a post, which mirror what each network&apos;s API accepts. A limit is not
            one number everywhere: X counts a weighted 280, Bluesky 300 graphemes, TikTok 2,200 UTF-16 code units, and YouTube only the first
            line, which becomes the video&apos;s title.
          </p>
        </div>

        <div className="min-w-0 overflow-x-auto rounded-lg border border-ink/10 bg-paper" tabIndex={0} role="region" aria-label="Character limits by network">
          <table className="w-full min-w-[40rem] border-collapse text-left text-[0.95rem] leading-snug">
            <caption className="sr-only">The character limit of each network, what it counts and the first comment limit</caption>
            <thead>
              <tr>
                <th scope="col" className="px-3 py-3 font-display font-extrabold">
                  Network
                </th>
                <th scope="col" className="px-3 py-3 font-display font-extrabold">
                  Limit
                </th>
                <th scope="col" className="px-3 py-3 font-display font-extrabold">
                  What it counts
                </th>
                <th scope="col" className="px-3 py-3 font-display font-extrabold">
                  First comment
                </th>
              </tr>
            </thead>
            <tbody>
              {limitRows.map((r) => (
                <tr key={r.platform}>
                  <th scope="row" className={`${cell} whitespace-nowrap font-bold`}>
                    {platformName(r.platform)}
                  </th>
                  <td className={`${cell} font-semibold tabular-nums`}>{r.limit}</td>
                  <td className={`${cell} text-ink-soft`}>{r.counts}</td>
                  <td className={`${cell} text-ink-soft`}>{r.comment}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="max-w-2xl text-sm text-ink-soft">
          Networks change these, and a limit here is the one SocialReins knows about today. A limit that does not depend on your account is
          shown as one number; X takes longer posts from some paid accounts, and SocialReins keeps its 280 unless every X account in the set has
          it.
        </p>

        <div className="legal grid max-w-2xl gap-4 leading-relaxed">
          <h2>What counts as a character</h2>
          <p>
            Most networks count Unicode code points, which is what a person means by a character. The exceptions are the ones worth knowing:
          </p>
          <ul>
            <li>Bluesky counts graphemes, so a family emoji is one character, and it also caps the whole post at 3,000 bytes.</li>
            <li>X counts most characters as 1, Chinese, Japanese and Korean characters and emoji as 2, and every link as 23. A bare domain counts as a link.</li>
            <li>Threads counts an emoji as its bytes, so most are 4, and everything else as 1.</li>
            <li>TikTok counts UTF-16 code units, where an emoji outside the basic range is 2.</li>
            <li>YouTube counts only the first line against its 100, because that line becomes the title.</li>
          </ul>
          <p>
            Those rules are why the same paragraph can fit one network and not another. The{" "}
            <Link href="/tools/character-counter" className={link}>
              character counter
            </Link>{" "}
            shows one text against all nine at once, and the{" "}
            <Link href="/tools/thread-splitter" className={link}>
              thread splitter
            </Link>{" "}
            cuts a long one into parts for X, Bluesky or Threads.
          </p>

          <h2>Questions</h2>
          <dl className="grid gap-4">
            {limitQuestions.map(([q, a]) => (
              <div key={q} className="grid gap-1">
                <dt className="font-bold">{q}</dt>
                <dd>{a}</dd>
              </div>
            ))}
          </dl>

          <p>
            Images, video, threads and first comments per network are on the{" "}
            <Link href="/post-types" className={link}>
              post types page
            </Link>
            .
          </p>
        </div>
      </div>
      <SiteFooter className="border-t border-ink/10 pt-6" />
    </main>
  );
}
