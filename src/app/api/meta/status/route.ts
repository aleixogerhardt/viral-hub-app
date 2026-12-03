import { NextRequest } from "next/server";
import { authRoute, ok } from "@/lib/http";
import { getMetaConfig, getRedirectUri, META_ELIGIBILITY_NOTES } from "@/lib/meta/config";
import { publicMediaProvider, publicMediaReady } from "@/lib/media";
import { aiStatus } from "@/lib/ai";
import { workerStatus } from "@/lib/maintenance";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  return authRoute(request, async () => {
    const cfg = getMetaConfig();
    return ok({
      meta: {
        configured: cfg.configured,
        apiVersion: cfg.apiVersion,
        missing: cfg.missing,
        redirectUri: getRedirectUri(),
        notes: META_ELIGIBILITY_NOTES,
      },
      storage: { provider: publicMediaProvider(), ready: publicMediaReady() },
      ai: aiStatus(),
      worker: workerStatus(),
    });
  });
}

export async function POST(request: NextRequest) {
  return GET(request);
}
