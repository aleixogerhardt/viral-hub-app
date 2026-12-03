import { NextRequest } from "next/server";
import { apiError, HttpError } from "@/lib/http";
import { getDb } from "@/lib/db";
import { verifyMediaToken } from "@/lib/crypto";
import { readThumb, streamFile, thumbAbsolutePath, videoAbsolutePath } from "@/lib/media";
import type { Video } from "@/lib/types";

export const runtime = "nodejs";

/** URL pública assinada (HMAC de curta duração) usada pela Meta para baixar mídia. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ kind: string; id: string }> }) {
  try {
    const { kind, id } = await params;
    if (kind !== "video" && kind !== "thumb") throw new HttpError(404, "Recurso não encontrado.");
    const token = new URL(request.url).searchParams.get("token");
    if (!token) throw new HttpError(403, "Token ausente.");
    const verified = await verifyMediaToken(token, kind);
    if (!verified || verified.id !== id) throw new HttpError(403, "Token inválido ou expirado.");
    const video = getDb().prepare("SELECT * FROM videos WHERE id = ?").get(id) as Video | undefined;
    if (!video) throw new HttpError(404, "Mídia não encontrada.");
    if (kind === "thumb") {
      if (!video.thumb_key) throw new HttpError(404, "Sem miniatura.");
      const buffer = readThumb(video.thumb_key);
      if (!buffer) throw new HttpError(404, "Sem miniatura.");
      return new Response(new Uint8Array(buffer), {
        headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=3600" },
      });
    }
    return streamFile(request, videoAbsolutePath(video.file_key), video.mime_type, "public, max-age=3600");
  } catch (error) {
    return apiError(error);
  }
}
