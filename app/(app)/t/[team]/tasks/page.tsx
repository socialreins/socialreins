import type { Metadata } from "next";
import { Suspense } from "react";
import { TasksPage } from "@/components/tasks";

export const metadata: Metadata = { title: "Tasks on SocialReins" };

export default function Page() {
  return (
    <Suspense fallback={<p className="text-ink-soft">Loading the tasks...</p>}>
      <TasksPage />
    </Suspense>
  );
}
