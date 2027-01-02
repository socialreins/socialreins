import { DocPage, docMetadata } from "@/modules/docs/docs";

export const metadata = docMetadata("cloud", "start");

export default function Page() {
  return <DocPage mode="cloud" guide="start" />;
}
