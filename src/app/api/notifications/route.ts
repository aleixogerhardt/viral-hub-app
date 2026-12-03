import { NextRequest } from "next/server";
import { authRoute, ok, parseBody } from "@/lib/http";
import { listNotifications, markNotificationsRead, unreadNotificationCount } from "@/lib/activity";
import { notificationReadSchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  return authRoute(request, async (user) =>
    ok({ notifications: listNotifications(user.id, 30), unread: unreadNotificationCount(user.id) }),
  );
}

export async function PATCH(request: NextRequest) {
  return authRoute(request, async (user) => {
    const body = await parseBody(request, notificationReadSchema);
    markNotificationsRead(user.id, body.ids, body.all);
    return ok({ success: true, unread: unreadNotificationCount(user.id) });
  });
}
