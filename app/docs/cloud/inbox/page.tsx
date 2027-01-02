import { DocPage, docMetadata } from "@/modules/docs/docs";

export const metadata = docMetadata("cloud", "inbox");

export default function Page() {
  return <DocPage mode="cloud" guide="inbox" />;
}
