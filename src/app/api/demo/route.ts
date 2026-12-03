import { NextRequest } from "next/server";
import { apiError, authRoute, ok } from "@/lib/http";
import { removeDemoForUser, seedDemoForUser } from "@/lib/demo";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(request: NextRequest) {
  try {
    return await authRoute(request, async (user) => {
      const body = (await request.json().catch(() => ({}))) as { action?: "seed" | "reset" };
      if (body.action === "reset") {
        return ok({ action: "reset", ...removeDemoForUser(user.id) });
      }
      const result = await seedDemoForUser(user.id);
      return ok({ action: "seed", ...result });
    });
  } catch (error) {
    return apiError(error);
  }
}
