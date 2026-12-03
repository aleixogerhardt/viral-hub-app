import { NextRequest } from "next/server";
import { authRoute, ok } from "@/lib/http";
import { processQueue } from "@/lib/publications";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function POST(request: NextRequest) {
  return authRoute(request, async (user) => {
    const body = (await request.json().catch(() => ({}))) as { limit?: number };
    const result = await processQueue({ limit: Math.min(10, Math.max(1, Number(body.limit || 5))), owner: `manual:${user.id}` });
    return ok(result);
  });
}
