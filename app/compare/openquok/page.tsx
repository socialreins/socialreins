import { ComparePage, compareMetadata } from "@/components/compare-page";

export const metadata = compareMetadata("openquok");

export default function Page() {
  return <ComparePage slug="openquok" />;
}
