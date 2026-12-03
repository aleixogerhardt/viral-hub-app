import { NextRequest } from "next/server";
import { apiError, ok } from "@/lib/http";
import { runCronTasks } from "@/lib/maintenance";

export const runtime = "nodejs";
export const maxDuration = 300;

function authorized(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const bearer = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const query = new URL(request.url).searchParams.get("secret");
  return bearer === secret || query === secret;
}

async function run(request: NextRequest) {
  try {
    if (!process.env.CRON_SECRET) {
      return ok({ error: "CRON_SECRET não configurado. Endpoint desativado." }, { status: 503 });
    }
    if (!authorized(request)) return ok({ error: "Não autorizado." }, { status: 401 });
    const summary = await runCronTasks({ syncAnalytics: true, refreshTokens: true, generatePlans: true });
    return ok({ ok: true, at: new Date().toISOString(), ...summary });
  } catch (error) {
    return apiError(error);
  }
}

export async function GET(request: NextRequest) {
  return run(request);
}

export async function POST(request: NextRequest) {
  return run(request);
}
