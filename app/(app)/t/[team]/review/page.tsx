import type { Metadata } from "next";
import { ReviewLinks } from "@/components/review-links";
import { PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Client review on SocialReins" };

export default function Page() {
  return (
    <div className="max-w-5xl">
      <PageHeader title="Client review" />
      <ReviewLinks />
    </div>
  );
}
