import { NextRequest } from "next/server";
import { authRoute, ok, parseBody } from "@/lib/http";
import { profileSchema } from "@/lib/validation";
import { updateProfile } from "@/lib/users";
import { getUserSettings } from "@/lib/settings";
import { getDb } from "@/lib/db";
import { unreadNotificationCount } from "@/lib/activity";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  return authRoute(request, async (user) => {
    const fresh = getDb()
      .prepare("SELECT id, email, name, role, onboarding_completed, created_at FROM users WHERE id = ?")
      .get(user.id) as typeof user;
    return ok({ user: fresh, settings: getUserSettings(user.id), unreadNotifications: unreadNotificationCount(user.id) });
  });
}

export async function PATCH(request: NextRequest) {
  return authRoute(request, async (user) => {
    const patch = await parseBody(request, profileSchema);
    updateProfile(user.id, patch);
    const fresh = getDb()
      .prepare("SELECT id, email, name, role, onboarding_completed, created_at FROM users WHERE id = ?")
      .get(user.id) as typeof user;
    return ok({ user: fresh, settings: getUserSettings(user.id) });
  });
}
