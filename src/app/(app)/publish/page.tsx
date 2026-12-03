import { Suspense } from "react";
import { requirePageUser } from "@/lib/auth";
import { PublishWizard } from "@/components/publish/publish-wizard";
import { Skeleton } from "@/components/ui/primitives";

export const dynamic = "force-dynamic";
export const metadata = { title: "Publicar vídeos" };

export default async function PublishPage() {
  await requirePageUser("/publish");
  return (
    <Suspense fallback={<div className="space-y-4"><Skeleton className="h-16" /><Skeleton className="h-96 rounded-xl" /></div>}>
      <PublishWizard />
    </Suspense>
  );
}
