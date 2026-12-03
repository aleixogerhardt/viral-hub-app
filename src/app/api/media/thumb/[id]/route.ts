import { NextRequest } from "next/server";
import { apiError } from "@/lib/http";
import { requireUser } from "@/lib/auth";
import { getVideo } from "@/lib/videos";
import { readThumb } from "@/lib/media";

export const runtime = "nodejs";

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = await requireUser();
    const video = getVideo(user.id, id);
    if (!video?.thumb_key) return new Response("Sem miniatura.", { status: 404 });
    const buffer = readThumb(video.thumb_key);
    if (!buffer) return new Response("Sem miniatura.", { status: 404 });
    return new Response(new Uint8Array(buffer), {
      headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    return apiError(error);
  }
}
