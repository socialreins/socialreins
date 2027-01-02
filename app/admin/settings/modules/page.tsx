import type { Metadata } from "next";
import { AdminModules } from "@/components/admin-modules";
import { PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Modules: SocialReins admin" };

export default function AdminModulesPage() {
  return (
    <div className="max-w-3xl">
      <PageHeader title="Modules" />
      <AdminModules />
    </div>
  );
}
