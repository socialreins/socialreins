import { UtmAndShortLinks } from "@/components/guide-articles";
import { GuideArticle, guideMetadata } from "@/components/guides";
import { guide } from "@/lib/guides";

const g = guide("utm-tags-and-short-links-for-social-posts")!;

export const metadata = guideMetadata(g);

export default function Page() {
  return (
    <GuideArticle slug={g.slug}>
      <UtmAndShortLinks />
    </GuideArticle>
  );
}
