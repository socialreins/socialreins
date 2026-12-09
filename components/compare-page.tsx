import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/json-ld";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader, sitePage } from "@/components/site-header";
import { rival, rivals, usIntro } from "@/lib/compare";
import { guide } from "@/lib/guides";
import { breadcrumbSchema, pageMetadata } from "@/lib/seo";

// One public page per tool: app/compare/<slug>/page.tsx calls these with its slug.
export function compareMetadata(slug: string): Metadata {
  return pageMetadata(`/compare/${rival(slug)!.slug}`);
}

const link = "font-bold underline decoration-signal decoration-2 underline-offset-4 hover:text-signal-deep";
const cell = "border-t border-ink/10 px-3 py-2.5 align-top";

// The guides worth reading after a comparison: the comment and DM tools are read for the inbox, every other tool for
// self-hosting, the open-source choice and the MCP server.
const inboxTools = ["manychat", "chatfuel"];
function relatedGuides(slug: string): string[] {
  return inboxTools.includes(slug)
    ? ["social-inbox-automations", "answering-social-comments-at-scale", "x-inbox-cost"]
    : ["self-hosting-a-social-media-scheduler", "open-source-vs-hosted-social-media-tools", "social-media-mcp-server"];
}

export function ComparePage({ slug }: { slug: string }) {
  const r = rival(slug)!;
  return (
    <main className={sitePage}>
      <SiteHeader />
      <JsonLd
        data={breadcrumbSchema([
          { name: "Home", path: "/" },
          { name: "Compare", path: "/compare" },
          { name: `SocialReins vs ${r.name}`, path: `/compare/${r.slug}` },
        ])}
      />
      <div className="grid w-full gap-8">
      <div className="grid max-w-3xl gap-2">
        <h1 className="font-display text-4xl font-extrabold tracking-tight">SocialReins vs {r.name}</h1>
        <p className="text-ink-soft">
          {usIntro} {r.intro}
        </p>
        <p className="text-sm text-ink-soft">
          What we say about {r.name} comes from its own website, checked on {r.checked}. Prices and plans change, so check its site before you
          decide.
        </p>
      </div>

      <div className="min-w-0 overflow-x-auto rounded-lg border border-ink/10 bg-paper" tabIndex={0} role="region" aria-label={`SocialReins and ${r.name} compared`}>
        <table className="w-full min-w-[36rem] border-collapse text-left text-[0.95rem] leading-snug">
          <thead>
            <tr>
              <th scope="col" className="px-3 py-3">
                <span className="sr-only">Topic</span>
              </th>
              <th scope="col" className="px-3 py-3 font-display font-extrabold">
                SocialReins
              </th>
              <th scope="col" className="px-3 py-3 font-display font-extrabold">
                {r.name}
              </th>
            </tr>
          </thead>
          <tbody>
            {r.rows.map((row) => (
              <tr key={row.topic}>
                <th scope="row" className={`${cell} w-1/5 border-r font-bold`}>
                  {row.topic}
                </th>
                <td className={cell}>{row.us}</td>
                <td className={cell}>{row.them}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="legal grid max-w-4xl gap-4 leading-relaxed">
        <h2>Which one fits you</h2>
        <div className="grid gap-6 sm:grid-cols-2">
          <section className="grid content-start gap-3">
            <h3 className="font-bold">Pick {r.name} if</h3>
            <ul>
              {r.pickThem.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </section>
          <section className="grid content-start gap-3">
            <h3 className="font-bold">Pick SocialReins if</h3>
            <ul>
              {r.pickUs.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </section>
        </div>

        <h2>Sources</h2>
        <ul>
          {r.sources.map((s) => (
            <li key={s} className="break-all">
              <a href={s} target="_blank" rel="noopener noreferrer nofollow" className={link}>
                {s.replace(/^https:\/\/(www\.)?/, "")}
              </a>
            </li>
          ))}
        </ul>
        <p>
          Found something wrong or out of date?{" "}
          <Link href="/contact" className={link}>
            Tell us
          </Link>{" "}
          and we will fix it. {r.name} is a trademark of its owner; SocialReins is not connected to it.
        </p>
        <h2>Related guides</h2>
        <ul>
          {relatedGuides(r.slug).map((slug) => {
            const g = guide(slug)!;
            return (
              <li key={slug}>
                <Link href={`/guides/${slug}`} className={link}>
                  {g.title}
                </Link>
              </li>
            );
          })}
        </ul>
        <nav aria-label="Other comparisons">
          <ul className="!flex !list-none flex-wrap !gap-x-4 !gap-y-1 !pl-0">
            {rivals
              .filter((o) => o.slug !== r.slug)
              .map((o) => (
                <li key={o.slug}>
                  <Link href={`/compare/${o.slug}`} className={link}>
                    vs {o.name}
                  </Link>
                </li>
              ))}
          </ul>
        </nav>
      </div>
      </div>
      <SiteFooter className="border-t border-ink/10 pt-6" />
    </main>
  );
}
