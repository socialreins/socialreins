import type { Metadata } from "next";
import { Connections } from "@/components/connections";
import { TeamArea } from "@/components/team-tabs";
import { PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "SocialReins accounts" };

export default function Page() {
  return (
    <TeamArea wide>
      <PageHeader title="Accounts" />
      <Connections />
    </TeamArea>
  );
}
