"use client";

import Link from "next/link";
import { AdminSettingsGroup } from "@/components/admin-settings-group";
import { BILLING_PATH } from "@/lib/admin";

export function AdminModules() {
  return (
    <AdminSettingsGroup
      group="modules"
      intro={
        <>
          Optional parts of SocialReins, off until you turn one on. Billing needs your Stripe keys, so it is switched on{" "}
          <Link href={BILLING_PATH} className="underline decoration-2 underline-offset-4">
            its own page
          </Link>
          . A change takes effect within a minute.
        </>
      }
      toggles={["module.docs"]}
    />
  );
}
