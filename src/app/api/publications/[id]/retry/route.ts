import { NextRequest } from "next/server";
import { apiError, authRoute, ok } from "@/lib/http";
import { retryPublication } from "@/lib/publications";
import { HttpError } from "@/lib/http";

export const runtime = "nodejs";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    return await authRoute(request, async (user) => {
      const body = (await request.json().catch(() => ({}))) as { mode?: "retry" | "requeue" };
      const mode = body.mode === "requeue" ? "requeue" : "retry";
      if (mode === "retry") {
        const { getPublication } = await import("@/lib/publications");
        const pub = getPublication(user.id, id);
        if (!pub) throw new HttpError(404, "Publicação não encontrada.");
        if (pub.requires_review) {
          throw new HttpError(
            409,
            "Esta publicação pode ter sido concluída na Meta. Confira o perfil do Instagram antes; para reenviar mesmo assim, use 'Forçar reenvio'.",
            { code: "requires_review" },
          );
        }
      }
      retryPublication(user.id, id, mode);
      return ok({ success: true, message: "Publicação reenfileirada." });
    });
  } catch (error) {
    return apiError(error);
  }
}
