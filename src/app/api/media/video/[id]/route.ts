import { NextRequest } from "next/server";
import { apiError } from "@/lib/http";
import { requireUser } from "@/lib/auth";
import { getVideo } from "@/lib/videos";
import { streamFile, videoAbsolutePath } from "@/lib/media";

export const runtime = "nodejs";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = await requireUser();
    const video = getVideo(user.id, id);
    if (!video) return new Response("Vídeo não encontrado.", { status: 404 });
    return streamFile(request, videoAbsolutePath(video.file_key), video.mime_type, "private, max-age=3600");
  } catch (error) {
    return apiError(error);
  }
}
