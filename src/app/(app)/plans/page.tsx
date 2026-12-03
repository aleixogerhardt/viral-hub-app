import { requirePageUser } from "@/lib/auth";
import { PlansView } from "@/components/plans/plans-view";

export const dynamic = "force-dynamic";
export const metadata = { title: "Filas automáticas" };

export default async function PlansPage() {
  await requirePageUser("/plans");
  return <PlansView />;
}
