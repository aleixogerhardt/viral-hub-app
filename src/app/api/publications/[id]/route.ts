import { NextRequest } from "next/server";
import { apiError, authRoute, ok, parseBody } from "@/lib/http";
import { publicationEvents, getPublication, reschedulePublication } from "@/lib/publications";
import { publicationPatchSchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    return await authRoute(request, async (user) => {
      const publication = getPublication(user.id, id);
      if (!publication) return ok({ error: "Publicação não encontrada." }, { status: 404 });
      return ok({ publication, events: publicationEvents(id) });
    });
  } catch (error) {
    return apiError(error);
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    return await authRoute(request, async (user) => {
      const patch = await parseBody(request, publicationPatchSchema);
      const publication = reschedulePublication(user.id, id, patch);
      return ok({ publication });
    });
  } catch (error) {
    return apiError(error);
  }
}
