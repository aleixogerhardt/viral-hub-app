import { Suspense } from "react";
import { requirePageUser } from "@/lib/auth";
import { HistoryView } from "@/components/history/history-view";
import { Skeleton } from "@/components/ui/primitives";

export const dynamic = "force-dynamic";
export const metadata = { title: "Histórico" };

export default async function HistoryPage() {
  await requirePageUser("/history");
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-16" />
          <Skeleton className="h-24" />
          <Skeleton className="h-72" />
        </div>
      }
    >
      <HistoryView />
    </Suspense>
  );
}
