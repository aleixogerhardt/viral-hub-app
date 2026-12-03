import { Suspense } from "react";
import { requirePageUser } from "@/lib/auth";
import { AccountsView } from "@/components/accounts/accounts-view";
import { Skeleton } from "@/components/ui/primitives";

export const dynamic = "force-dynamic";
export const metadata = { title: "Minhas contas" };

export default async function AccountsPage() {
  await requirePageUser("/accounts");
  return (
    <Suspense fallback={<div className="space-y-4"><Skeleton className="h-16" /><Skeleton className="h-48" /></div>}>
      <AccountsView />
    </Suspense>
  );
}
