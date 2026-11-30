import type { Metadata } from "next";
import { AiSettingsPage } from "@/components/ai-settings";
import { PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "SocialReins AI settings" };

export default function Page() {
  return (
    <>
      <PageHeader title="AI" />
      <AiSettingsPage />
    </>
  );
}
