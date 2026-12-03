import { DocPage, docMetadata } from "@/components/docs";

export const metadata = docMetadata("cloud", "networks");

export default function Page() {
  return <DocPage mode="cloud" guide="networks" />;
}
