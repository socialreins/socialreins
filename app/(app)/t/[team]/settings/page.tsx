import type { Metadata } from "next";
import { ApiTokens } from "@/components/api-tokens";
import { TeamLink } from "@/components/team-link";
import { PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "SocialReins settings" };

// The team's settings. API tokens are the first; /api-tokens leads here (lib/team-path.ts).
export default function Page() {
  return (
    <div className="max-w-3xl">
      <PageHeader title="Settings" />
      <div className="grid gap-10">
        <section aria-labelledby="settings-ai-heading" className="grid gap-2">
          <h2 id="settings-ai-heading" className="font-display text-xl font-extrabold tracking-tight">
            AI
          </h2>
          <p>
            Where the team&apos;s AI calls go (off, SocialReins AI or your own key), the tone, and AI help with comments.{" "}
            <TeamLink href="/ai" className="font-bold underline">
              Open AI settings
            </TeamLink>
          </p>
        </section>
        <ApiTokens />
      </div>
    </div>
  );
}
