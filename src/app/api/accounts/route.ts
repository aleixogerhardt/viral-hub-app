import { NextRequest } from "next/server";
import { authRoute, ok } from "@/lib/http";
import { listAccounts } from "@/lib/accounts";
import { getMetaConfig } from "@/lib/meta/config";
import { getUserSettings } from "@/lib/settings";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  return authRoute(request, async (user) => {
    const accounts = listAccounts(user.id);
    return ok({
      accounts,
      demoActive: accounts.some((a) => a.is_demo === 1),
      metaConfigured: getMetaConfig().configured,
      settings: getUserSettings(user.id),
    });
  });
}
