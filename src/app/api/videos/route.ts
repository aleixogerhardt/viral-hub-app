import { NextRequest } from "next/server";
import { apiError, assertSameOrigin, created, HttpError, ok, parseBody } from "@/lib/http";
import { requireUser } from "@/lib/auth";
import { listVideos } from "@/lib/videos";
import { getDb } from "@/lib/db";
import { saveVideoUpload } from "@/lib/media";
import { MAX_UPLOAD_MB } from "@/lib/constants";
import { logAction } from "@/lib/activity";
import { insertVideo } from "@/lib/videos";


export const runtime = "nodejs";
export const maxDuration = 300;
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const user = await requireUser();
    const url = new URL(request.url);
    const result = listVideos(user.id, {
      query: url.searchParams.get("q") || undefined,
      categoryId: url.searchParams.get("category") || undefined,
      status: url.searchParams.get("status") || undefined,
      includeArchived: url.searchParams.get("archived") === "1",
      sort: (url.searchParams.get("sort") as "recent" | "title" | "duration") || "recent",
      limit: Number(url.searchParams.get("limit") || 200),
      offset: Number(url.searchParams.get("offset") || 0),
    });
    return ok(result);
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: NextRequest) {
  let savedKeys: { fileKey: string | null; thumbKey: string | null } = { fileKey: null, thumbKey: null };
  try {
    await assertSameOrigin(request);
    const user = await requireUser();
    const contentLength = Number(request.headers.get("content-length") || 0);
    if (contentLength > MAX_UPLOAD_MB * 1024 * 1024) {
      throw new HttpError(413, `O arquivo excede o limite de ${MAX_UPLOAD_MB} MB.`);
    }
    const rawName = request.headers.get("x-file-name");
    if (!rawName) throw new HttpError(400, "Nome do arquivo ausente.");
    let fileName: string;
    try {
      fileName = decodeURIComponent(rawName);
    } catch {
      fileName = rawName;
    }
    fileName = fileName.replace(/[\\/:*?"<>|]/g, "-").slice(0, 180);
    const mimeType = request.headers.get("content-type") || "application/octet-stream";
    const categoryId = request.headers.get("x-category-id") || null;
    if (categoryId) {
      const owns = getDb().prepare("SELECT 1 FROM categories WHERE id = ? AND user_id = ?").get(categoryId, user.id);
      if (!owns) throw new HttpError(400, "Categoria inválida.");
    }
    const titleHeader = request.headers.get("x-video-title");
    const saved = await saveVideoUpload(request.body, { userId: user.id, fileName, mimeType });
    savedKeys = { fileKey: saved.fileKey, thumbKey: saved.thumbKey };
    const title = (titleHeader ? decodeURIComponent(titleHeader) : fileName.replace(/\.[^.]+$/, "")).slice(0, 160).trim() || "Vídeo sem título";
    const video = insertVideo({
      userId: user.id,
      categoryId,
      title,
      originalName: fileName,
      fileKey: saved.fileKey,
      thumbKey: saved.thumbKey,
      mimeType: saved.mimeType,
      size: saved.size,
      duration: saved.probe.duration,
      width: saved.probe.width,
      height: saved.probe.height,
    });
    logAction({
      userId: user.id,
      action: "video.uploaded",
      message: `Vídeo "${video.title}" enviado.`,
      entityType: "video",
      entityId: video.id,
      meta: { size: saved.size, duration: saved.probe.duration, codec: saved.probe.videoCodec },
    });
    return created({ video, warnings: saved.probe.videoCodec && !["h264", "hevc"].includes(saved.probe.videoCodec) ? ["Codec não ideal para Reels."] : [] });
  } catch (error) {
    if (savedKeys.fileKey) {
      const { removeVideoFiles } = await import("@/lib/media");
      removeVideoFiles(savedKeys.fileKey, savedKeys.thumbKey);
    }
    return apiError(error);
  }
}
