import { NextRequest } from "next/server";
import { authRoute, ok } from "@/lib/http";
import { listLogs } from "@/lib/activity";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  return authRoute(request, async (user) => {
    const limit = Math.max(1, Math.min(200, Number(new URL(request.url).searchParams.get("limit") || 80)));
    return ok({ logs: listLogs(user.id, limit) });
  });
}
