import { NextRequest } from "next/server";
import { apiError, authRoute, ok } from "@/lib/http";
import { cancelPublication } from "@/lib/publications";

export const runtime = "nodejs";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    return await authRoute(request, async (user) => {
      cancelPublication(user.id, id);
      return ok({ success: true });
    });
  } catch (error) {
    return apiError(error);
  }
}
