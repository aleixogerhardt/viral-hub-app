import { NextRequest } from "next/server";
import { authRoute, created, ok, parseBody } from "@/lib/http";
import { publicationBatchSchema } from "@/lib/validation";
import { createPublications, listPublications } from "@/lib/publications";
import { after } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  return authRoute(request, async (user) => {
    const url = new URL(request.url);
    const status = url.searchParams.get("status");
    const result = listPublications(user.id, {
      status: status ? status.split(",") : undefined,
      accountId: url.searchParams.get("account") || undefined,
      videoId: url.searchParams.get("video") || undefined,
      from: url.searchParams.get("from") || undefined,
      to: url.searchParams.get("to") || undefined,
      query: url.searchParams.get("q") || undefined,
      page: Number(url.searchParams.get("page") || 1),
      limit: Number(url.searchParams.get("limit") || 25),
    });
    return ok(result);
  });
}

export async function POST(request: NextRequest) {
  return authRoute(request, async (user) => {
    const body = await parseBody(request, publicationBatchSchema);
    const result = createPublications(user.id, body.items);
    // Inicia o processamento logo após a resposta, sem bloquear a requisição.
    after(async () => {
      const { processQueue } = await import("@/lib/publications");
      await processQueue({ limit: 3, owner: "api:after-create" }).catch(() => undefined);
    });
    return created({ ...result });
  });
}
