import type { Metadata } from "next";
import { TeamGeneral } from "@/components/team";
import { TeamArea } from "@/components/team-tabs";
import { PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "SocialReins team" };

export default function Page() {
  return (
    <TeamArea>
      <PageHeader title="Team" />
      <TeamGeneral />
    </TeamArea>
  );
}
