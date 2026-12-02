import { ComparePage, compareMetadata } from "@/components/compare-page";

export const metadata = compareMetadata("upload-post");

export default function Page() {
  return <ComparePage slug="upload-post" />;
}
