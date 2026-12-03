import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { createOAuthState, buildOAuthUrl } from "@/lib/meta/oauth";
import { getMetaConfig } from "@/lib/meta/config";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const origin = new URL(request.url).origin;
  const user = await getSessionUser();
  if (!user) return NextResponse.redirect(new URL("/login?next=/accounts", origin));
  if (!getMetaConfig().configured) {
    return NextResponse.redirect(new URL(`/accounts?error=${encodeURIComponent("Configure META_APP_ID e META_APP_SECRET antes de conectar.")}`, origin));
  }
  try {
    const state = await createOAuthState(user.id);
    return NextResponse.redirect(buildOAuthUrl(state));
  } catch (error) {
    return NextResponse.redirect(
      new URL(`/accounts?error=${encodeURIComponent(error instanceof Error ? error.message : "Falha ao iniciar OAuth")}`, origin),
    );
  }
}
