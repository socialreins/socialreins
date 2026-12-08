import type { Metadata } from "next";
import { ApiDocs } from "@/components/dev-docs";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata("/docs/api");

export default function Page() {
  return <ApiDocs />;
}
