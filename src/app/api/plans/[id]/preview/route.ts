import { NextRequest } from "next/server";
import { apiError, authRoute, ok } from "@/lib/http";
import { getPlan, previewPlan } from "@/lib/plans";

export const runtime = "nodejs";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    return await authRoute(request, async (user) => {
      const plan = getPlan(user.id, id);
      if (!plan) return ok({ error: "Fila não encontrada." }, { status: 404 });
      const days = Math.max(1, Math.min(31, Number(new URL(request.url).searchParams.get("days") || 7)));
      return ok(previewPlan(user.id, plan, days));
    });
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    return await authRoute(request, async (user) => {
      const plan = getPlan(user.id, id);
      if (!plan) return ok({ error: "Fila não encontrada." }, { status: 404 });
      const body = (await request.json().catch(() => ({}))) as { days?: number };
      return ok(previewPlan(user.id, plan, Math.max(1, Math.min(31, Number(body.days || 7)))));
    });
  } catch (error) {
    return apiError(error);
  }
}
