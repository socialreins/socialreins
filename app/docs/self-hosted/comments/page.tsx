import { DocPage, docMetadata } from "@/modules/docs/docs";

export const metadata = docMetadata("self-hosted", "comments");

export default function Page() {
  return <DocPage mode="self-hosted" guide="comments" />;
}
