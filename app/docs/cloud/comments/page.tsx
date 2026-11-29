import { DocPage, docMetadata } from "@/components/docs";

export const metadata = docMetadata("cloud", "comments");

export default function Page() {
  return <DocPage mode="cloud" guide="comments" />;
}
