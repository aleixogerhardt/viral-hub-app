import { NextRequest } from "next/server";
import { apiError, clientMeta, HttpError, ok, parseBody } from "@/lib/http";
import { loginSchema } from "@/lib/validation";
import { createSession, checkLoginRateLimit, clearLoginFailures, recordLoginFailure, verifyPassword } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { logAction } from "@/lib/activity";
import type { SessionUser } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const meta = clientMeta(request);
    const body = await parseBody(request, loginSchema);
    const key = `login:${body.email}:${meta.ip}`;
    const rate = checkLoginRateLimit(key);
    if (!rate.allowed) throw new HttpError(429, `Muitas tentativas. Tente novamente em ${rate.retryMinutes} min.`, { code: "rate_limited" });
    const row = getDb()
      .prepare("SELECT id, email, name, role, onboarding_completed, created_at, password_hash FROM users WHERE email = ?")
      .get(body.email) as (SessionUser & { password_hash: string }) | undefined;
    const valid = row ? await verifyPassword(body.password, row.password_hash) : false;
    if (!row || !valid) {
      recordLoginFailure(key);
      throw new HttpError(401, "E-mail ou senha incorretos.", { code: "invalid_credentials" });
    }
    clearLoginFailures(key);
    await createSession(row.id, meta);
    logAction({ userId: row.id, action: "auth.login", message: "Login realizado.", meta: { ip: meta.ip } });
    const { password_hash: _omit, ...user } = row;
    return ok({ user });
  } catch (error) {
    return apiError(error);
  }
}
