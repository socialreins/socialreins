import { DocPage, docMetadata } from "@/modules/docs/docs";

export const metadata = docMetadata("self-hosted", "networks");

export default function Page() {
  return <DocPage mode="self-hosted" guide="networks" />;
}
