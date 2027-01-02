import { DocPage, docMetadata } from "@/modules/docs/docs";

export const metadata = docMetadata("cloud", "comments");

export default function Page() {
  return <DocPage mode="cloud" guide="comments" />;
}
