import { NextRequest } from "next/server";
import { apiError, authRoute, ok, parseBody } from "@/lib/http";
import { categorySchema } from "@/lib/validation";
import { deleteCategory, updateCategory } from "@/lib/videos";

export const runtime = "nodejs";

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    return await authRoute(request, async (user) => {
      const body = await parseBody(request, categorySchema.partial());
      const category = updateCategory(user.id, id, body);
      return ok({ category });
    });
  } catch (error) {
    return apiError(error);
  }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    return await authRoute(request, async (user) => {
      deleteCategory(user.id, id);
      return ok({ success: true });
    });
  } catch (error) {
    return apiError(error);
  }
}
