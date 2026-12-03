import { requirePageUser } from "@/lib/auth";
import { getDashboard } from "@/lib/dashboard";
import { DashboardView } from "@/components/dashboard/dashboard-view";

export const dynamic = "force-dynamic";
export const metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const user = await requirePageUser("/dashboard");
  const data = getDashboard(user.id);
  return <DashboardView data={data} userName={user.name} generatedAt={new Date().toISOString()} />;
}
