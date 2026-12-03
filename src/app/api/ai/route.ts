import { NextRequest } from "next/server";
import { authRoute, ok, parseBody } from "@/lib/http";
import { aiRequestSchema } from "@/lib/validation";
import { aiStatus, generateSuggestions } from "@/lib/ai";
import { duplicateDistributionAlerts } from "@/lib/analytics";
import { logAction } from "@/lib/activity";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  return authRoute(request, async (user) =>
    ok({
      ...aiStatus(),
      duplicateAlerts: duplicateDistributionAlerts(user.id),
    }),
  );
}

export async function POST(request: NextRequest) {
  return authRoute(request, async (user) => {
    const body = await parseBody(request, aiRequestSchema);
    const result = await generateSuggestions({
      ...body,
      tone: body.tone || "engajador",
      count: body.count || 3,
    });
    logAction({
      userId: user.id,
      action: "ai.generated",
      message: `Sugestões de ${body.tool} geradas (${result.provider}).`,
      meta: { tool: body.tool, provider: result.provider },
    });
    return ok(result);
  });
}
