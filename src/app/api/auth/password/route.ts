import { NextRequest } from "next/server";
import { authRoute, clientMeta, HttpError, ok, parseBody } from "@/lib/http";
import { passwordChangeSchema } from "@/lib/validation";
import { changePassword, updateProfile } from "@/lib/users";
import { createSession, revokeAllSessions } from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  return authRoute(request, async (user) => {
    const body = await parseBody(request, passwordChangeSchema);
    await changePassword(user.id, body.currentPassword, body.newPassword);
    await createSession(user.id, clientMeta(request));
    updateProfile(user.id, { onboarding_completed: user.onboarding_completed === 1 });
    return ok({ success: true, message: "Senha alterada. Outras sessões foram encerradas." });
  });
}

export async function DELETE(request: NextRequest) {
  return authRoute(request, async (user) => {
    await revokeAllSessions(user.id);
    throw new HttpError(401, "Todas as sessões foram encerradas. Entre novamente.", { code: "sessions_revoked" });
  });
}
