import type { Metadata } from "next";
import { ApiTokens } from "@/components/api-tokens";
import { PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "SocialReins settings" };

// The team's settings. API tokens are the first; /api-tokens leads here (lib/team-path.ts).
export default function Page() {
  return (
    <div className="max-w-3xl">
      <PageHeader title="Settings" />
      <div className="grid gap-10">
        <ApiTokens />
      </div>
    </div>
  );
}
