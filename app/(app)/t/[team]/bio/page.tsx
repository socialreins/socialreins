import type { Metadata } from "next";
import { BioEditor } from "@/components/bio-editor";
import { PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Link in bio on SocialReins" };

export default function Page() {
  return (
    <div className="max-w-5xl">
      <PageHeader title="Link in bio" />
      <BioEditor />
    </div>
  );
}
