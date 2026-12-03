import { NextRequest } from "next/server";
import { authRoute, created, ok, parseBody } from "@/lib/http";
import { planSchema } from "@/lib/validation";
import { createPlan, listPlans } from "@/lib/plans";
import { getMetaConfig } from "@/lib/meta/config";
import { publicMediaProvider } from "@/lib/media";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  return authRoute(request, async (user) =>
    ok({
      plans: listPlans(user.id),
      metaConfigured: getMetaConfig().configured,
      storage: publicMediaProvider(),
    }),
  );
}

export async function POST(request: NextRequest) {
  return authRoute(request, async (user) => {
    const body = await parseBody(request, planSchema);
    const plan = createPlan(user.id, {
      name: body.name,
      accountIds: body.accountIds,
      categoryId: body.categoryId ?? null,
      videosPerDay: body.videosPerDay,
      times: body.times,
      weekdays: body.weekdays,
      startDate: body.startDate,
      endDate: body.endDate ?? null,
      includeUsed: body.includeUsed ?? false,
      baseCaption: body.baseCaption ?? "",
      hashtags: body.hashtags ?? "",
      active: body.active ?? true,
    });
    return created({ plan });
  });
}
