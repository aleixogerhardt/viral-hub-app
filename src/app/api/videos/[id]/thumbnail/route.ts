import { NextRequest } from "next/server";
import { apiError, assertSameOrigin, HttpError, ok } from "@/lib/http";
import { requireUser } from "@/lib/auth";
import { requireVideo, updateVideoThumb } from "@/lib/videos";
import { removeVideoFiles, saveVideoThumbnail } from "@/lib/media";
import { logAction } from "@/lib/activity";

export const runtime = "nodejs";
export const maxDuration = 60;

const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await assertSameOrigin(request);
    const user = await requireUser();
    const { id } = await params;
    const video = requireVideo(user.id, id);
    const mime = (request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (!ALLOWED_IMAGE_TYPES.includes(mime)) {
      throw new HttpError(400, "Envie uma imagem JPEG, PNG ou WebP.");
    }
    const contentLength = Number(request.headers.get("content-length") || 0);
    if (contentLength > 15 * 1024 * 1024) {
      throw new HttpError(413, "A imagem excede o limite de 15 MB.");
    }

    let thumbKey: string;
    try {
      thumbKey = await saveVideoThumbnail(request.body, { userId: user.id, videoId: video.id, mimeType: mime });
    } catch (error) {
      throw new HttpError(400, error instanceof Error ? error.message : "Falha ao processar a imagem.");
    }

    const oldThumb = video.thumb_key;
    const updated = updateVideoThumb(user.id, video.id, thumbKey);
    if (oldThumb && oldThumb !== thumbKey) removeVideoFiles(null, oldThumb);

    logAction({
      userId: user.id,
      action: "video.thumbnail_updated",
      message: `Capa do vídeo "${video.title}" atualizada.`,
      entityType: "video",
      entityId: video.id,
    });

    return ok({ video: updated });
  } catch (error) {
    return apiError(error);
  }
}
