import { requirePageUser } from "@/lib/auth";
import { AnalyticsView } from "@/components/analytics/analytics-view";

export const dynamic = "force-dynamic";
export const metadata = { title: "Analytics" };

export default async function AnalyticsPage() {
  await requirePageUser("/analytics");
  return <AnalyticsView />;
}
