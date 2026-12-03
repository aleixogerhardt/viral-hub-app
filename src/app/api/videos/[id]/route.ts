import { NextRequest } from "next/server";
import { apiError, authRoute, ok, parseBody } from "@/lib/http";
import { deleteVideo, requireVideo, updateVideo } from "@/lib/videos";
import { videoUpdateSchema } from "@/lib/validation";
import { logAction } from "@/lib/activity";

export const runtime = "nodejs";

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    return await authRoute(request, async (user) => {
      const patch = await parseBody(request, videoUpdateSchema);
      const video = updateVideo(user.id, id, { title: patch.title, category_id: patch.category_id });
      logAction({ userId: user.id, action: "video.updated", message: `Vídeo "${video.title}" atualizado.`, entityType: "video", entityId: id });
      return ok({ video });
    });
  } catch (error) {
    return apiError(error);
  }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    return await authRoute(request, async (user) => {
      const video = requireVideo(user.id, id);
      deleteVideo(user.id, id);
      logAction({ userId: user.id, action: "video.deleted", message: `Vídeo "${video.title}" removido/arquivado.`, entityType: "video", entityId: id });
      return ok({ success: true });
    });
  } catch (error) {
    return apiError(error);
  }
}
