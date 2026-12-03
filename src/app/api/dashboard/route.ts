import { NextRequest } from "next/server";
import { authRoute, ok } from "@/lib/http";
import { getDashboard } from "@/lib/dashboard";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  return authRoute(request, async (user) => ok(getDashboard(user.id)));
}
