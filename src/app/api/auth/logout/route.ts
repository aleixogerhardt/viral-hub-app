import { apiError, ok } from "@/lib/http";
import { destroySession, getSessionUser } from "@/lib/auth";
import { logAction } from "@/lib/activity";

export const runtime = "nodejs";

export async function POST() {
  try {
    const user = await getSessionUser();
    await destroySession();
    if (user) logAction({ userId: user.id, action: "auth.logout", message: "Sessão encerrada." });
    return ok({ success: true });
  } catch (error) {
    return apiError(error);
  }
}
