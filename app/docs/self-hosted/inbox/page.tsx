import { DocPage, docMetadata } from "@/modules/docs/docs";

export const metadata = docMetadata("self-hosted", "inbox");

export default function Page() {
  return <DocPage mode="self-hosted" guide="inbox" />;
}
