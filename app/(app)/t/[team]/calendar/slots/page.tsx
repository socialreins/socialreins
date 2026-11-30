import type { Metadata } from "next";
import { PageTabs } from "@/components/page-tabs";
import { QueuePage } from "@/components/queue";
import { PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "SocialReins time slots" };

export default function Page() {
  return (
    <div className="max-w-4xl">
      <PageHeader title="Time slots" />
      <PageTabs section="calendar" />
      <QueuePage />
    </div>
  );
}
