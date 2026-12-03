import { NextRequest } from "next/server";
import { authRoute, ok } from "@/lib/http";
import { getAnalytics, duplicateDistributionAlerts } from "@/lib/analytics";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  return authRoute(request, async (user) => {
    const url = new URL(request.url);
    const analytics = getAnalytics(user.id, {
      accountId: url.searchParams.get("account") || undefined,
      categoryId: url.searchParams.get("category") || undefined,
      videoId: url.searchParams.get("video") || undefined,
      from: url.searchParams.get("from") || undefined,
      to: url.searchParams.get("to") || undefined,
    });
    return ok({ ...analytics, duplicateAlerts: duplicateDistributionAlerts(user.id) });
  });
}
