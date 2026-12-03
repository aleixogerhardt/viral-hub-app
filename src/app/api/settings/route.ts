import { NextRequest } from "next/server";
import { authRoute, ok, parseBody } from "@/lib/http";
import { settingsSchema } from "@/lib/validation";
import { getUserSettings, updateUserSettings } from "@/lib/settings";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  return authRoute(request, async (user) => ok({ settings: getUserSettings(user.id) }));
}

export async function PATCH(request: NextRequest) {
  return authRoute(request, async (user) => {
    const body = await parseBody(request, settingsSchema);
    const settings = updateUserSettings(user.id, body);
    return ok({ settings });
  });
}
