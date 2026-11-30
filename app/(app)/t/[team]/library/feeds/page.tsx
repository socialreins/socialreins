import type { Metadata } from "next";
import { FeedsPage } from "@/components/feeds";
import { PageTabs } from "@/components/page-tabs";
import { PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "SocialReins feeds" };

export default function Page() {
  return (
    <div className="max-w-4xl">
      <PageHeader title="Feeds" />
      <PageTabs section="library" />
      <FeedsPage />
    </div>
  );
}
