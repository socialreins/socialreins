import type { Metadata } from "next";
import { McpDocs } from "@/components/dev-docs";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata("/docs/mcp");

export default function Page() {
  return <McpDocs />;
}
