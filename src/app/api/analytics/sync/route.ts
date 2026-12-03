import { NextRequest } from "next/server";
import { apiError, authRoute, ok, parseBody } from "@/lib/http";
import { syncAnalyticsSchema } from "@/lib/validation";
import { syncAccountAnalytics, syncAllAnalytics } from "@/lib/analytics";
import { requireAccount } from "@/lib/accounts";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function POST(request: NextRequest) {
  try {
    return await authRoute(request, async (user) => {
      const body = await parseBody(request, syncAnalyticsSchema);
      if (body.accountId) {
        const account = requireAccount(user.id, body.accountId);
        if (account.is_demo) return ok({ synced: 0, demo: true, message: "Contas DEMO não sincronizam com a Meta." });
        const result = await syncAccountAnalytics(user.id, account, { metricsLimit: 10 });
        return ok(result);
      }
      const result = await syncAllAnalytics(user.id);
      return ok(result);
    });
  } catch (error) {
    return apiError(error);
  }
}
