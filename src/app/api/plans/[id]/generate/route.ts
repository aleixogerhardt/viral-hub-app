import { NextRequest } from "next/server";
import { apiError, authRoute, ok } from "@/lib/http";
import { generatePlanPublications } from "@/lib/plans";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    return await authRoute(request, async (user) => {
      const body = (await request.json().catch(() => ({}))) as { days?: number };
      const result = generatePlanPublications(user.id, id, Math.max(1, Math.min(31, Number(body.days || 7))));
      return ok(result);
    });
  } catch (error) {
    return apiError(error);
  }
}
