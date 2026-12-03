import { NextRequest } from "next/server";
import { apiError, authRoute, ok } from "@/lib/http";
import { requireAccount } from "@/lib/accounts";
import { syncAccountAnalytics } from "@/lib/analytics";
import { logAction } from "@/lib/activity";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    return await authRoute(request, async (user) => {
      const account = requireAccount(user.id, id);
      if (account.is_demo) {
        return ok({ synced: 0, demo: true, message: "Conta DEMO usa métricas simuladas; não há sincronização real." });
      }
      const result = await syncAccountAnalytics(user.id, account, { metricsLimit: 10 });
      logAction({ userId: user.id, action: "account.synced", message: `Sincronização de @${account.username}.`, entityType: "account", entityId: id, meta: result });
      return ok(result);
    });
  } catch (error) {
    return apiError(error);
  }
}
