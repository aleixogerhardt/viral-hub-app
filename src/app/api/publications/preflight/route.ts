import { NextRequest } from "next/server";
import { authRoute, ok, parseBody } from "@/lib/http";
import { publicationBatchSchema } from "@/lib/validation";
import { preflightBatch } from "@/lib/publications";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  return authRoute(request, async (user) => {
    const body = await parseBody(request, publicationBatchSchema);
    const preflight = preflightBatch(user.id, body.items);
    return ok(preflight);
  });
}
