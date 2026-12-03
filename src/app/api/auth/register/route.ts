import { NextRequest } from "next/server";
import { apiError, clientMeta, created, HttpError, ok, parseBody } from "@/lib/http";
import { registerSchema } from "@/lib/validation";
import { createUser, userExists } from "@/lib/users";
import { checkLoginRateLimit, createSession, getSessionUser, recordLoginFailure } from "@/lib/auth";
import { logAction } from "@/lib/activity";
import { getMetaConfig } from "@/lib/meta/config";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const meta = clientMeta(request);
    const body = await parseBody(request, registerSchema);
    const key = `register:${meta.ip}`;
    const rate = checkLoginRateLimit(key);
    if (!rate.allowed) throw new HttpError(429, `Muitas tentativas. Tente novamente em ${rate.retryMinutes} min.`);
    if (userExists(body.email)) {
      recordLoginFailure(key);
      throw new HttpError(409, "Já existe uma conta com este e-mail.", { code: "email_taken" });
    }
    const existing = await getSessionUser();
    const user = await createUser({ name: body.name, email: body.email, password: body.password });
    if (existing) {
      // Sessão anterior é substituída pela nova conta.
      const { destroySession } = await import("@/lib/auth");
      await destroySession();
    }
    await createSession(user.id, meta);
    logAction({ userId: user.id, action: "auth.registered", message: "Conta criada." });
    return created({
      user,
      metaConfigured: getMetaConfig().configured,
    });
  } catch (error) {
    return apiError(error);
  }
}
