import { DocPage, docMetadata } from "@/components/docs";

export const metadata = docMetadata("cloud", "inbox");

export default function Page() {
  return <DocPage mode="cloud" guide="inbox" />;
}
