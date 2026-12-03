import { NextRequest } from "next/server";
import { apiError, authRoute, ok, parseBody } from "@/lib/http";
import { planSchema } from "@/lib/validation";
import { deletePlan, getPlan, updatePlan } from "@/lib/plans";
import type { PlanInput } from "@/lib/plans";

export const runtime = "nodejs";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    return await authRoute(request, async (user) => {
      const plan = getPlan(user.id, id);
      if (!plan) return ok({ error: "Fila não encontrada." }, { status: 404 });
      return ok({ plan });
    });
  } catch (error) {
    return apiError(error);
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    return await authRoute(request, async (user) => {
      const body = await parseBody(request, planSchema.partial());
      const patch: Partial<PlanInput> = { ...body };
      const plan = updatePlan(user.id, id, patch);
      return ok({ plan });
    });
  } catch (error) {
    return apiError(error);
  }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    return await authRoute(request, async (user) => {
      deletePlan(user.id, id);
      return ok({ success: true });
    });
  } catch (error) {
    return apiError(error);
  }
}
