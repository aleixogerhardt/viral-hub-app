import { NextRequest } from "next/server";
import { authRoute, ok, parseBody } from "@/lib/http";
import { bulkVideos } from "@/lib/videos";
import { videoBulkSchema } from "@/lib/validation";
import { logAction } from "@/lib/activity";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  return authRoute(request, async (user) => {
    const body = await parseBody(request, videoBulkSchema);
    const result = bulkVideos(user.id, body.ids, body.action, body.category_id);
    logAction({
      userId: user.id,
      action: `video.bulk_${body.action}`,
      message: `Ação em lote (${body.action}): ${result.affected} vídeo(s), ${result.skipped} ignorado(s).`,
      meta: { ids: body.ids, categoryId: body.category_id },
    });
    return ok(result);
  });
}
