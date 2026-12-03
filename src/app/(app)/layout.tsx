import { requirePageUser } from "@/lib/auth";
import { unreadNotificationCount } from "@/lib/activity";
import { getDb } from "@/lib/db";
import { AppShell } from "@/components/app-shell";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePageUser();
  const unread = unreadNotificationCount(user.id);
  const demo = getDb()
    .prepare("SELECT 1 FROM instagram_accounts WHERE user_id = ? AND is_demo = 1 LIMIT 1")
    .get(user.id);
  return (
    <AppShell user={{ name: user.name, email: user.email }} initialUnread={unread} demoActive={!!demo}>
      {children}
    </AppShell>
  );
}
