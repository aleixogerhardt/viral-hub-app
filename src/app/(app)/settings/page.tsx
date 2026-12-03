import { Suspense } from "react";
import { requirePageUser } from "@/lib/auth";
import { SettingsView } from "@/components/settings/settings-view";
import { Skeleton } from "@/components/ui/primitives";

export const dynamic = "force-dynamic";
export const metadata = { title: "Configurações" };

export default async function SettingsPage() {
  await requirePageUser("/settings");
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-16" />
          <Skeleton className="h-10" />
          <Skeleton className="h-72" />
        </div>
      }
    >
      <SettingsView />
    </Suspense>
  );
}
