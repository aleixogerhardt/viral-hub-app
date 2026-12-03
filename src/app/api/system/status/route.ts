import { NextRequest } from "next/server";
import { authRoute, ok } from "@/lib/http";
import { getMetaConfig, getRedirectUri, getAppUrl, META_ELIGIBILITY_NOTES } from "@/lib/meta/config";
import { publicMediaProvider, publicMediaReady } from "@/lib/media";
import { aiStatus } from "@/lib/ai";
import { workerStatus } from "@/lib/maintenance";
import { getDb } from "@/lib/db";
import { MAX_UPLOAD_MB } from "@/lib/constants";
import fs from "node:fs";
import { dataPath } from "@/lib/paths";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  return authRoute(request, async (user) => {
    const db = getDb();
    const cfg = getMetaConfig();
    const count = (sql: string): number => (db.prepare(sql).get(user.id) as { c: number }).c;
    return ok({
      app: {
        name: "Viral Hub",
        version: "1.0.0",
        appUrl: getAppUrl(),
        timezone: "America/Sao_Paulo",
        maxUploadMb: MAX_UPLOAD_MB,
      },
      meta: {
        configured: cfg.configured,
        apiVersion: cfg.apiVersion,
        loginMode: cfg.loginConfigId ? "config_id" : "scope",
        missing: cfg.missing,
        redirectUri: getRedirectUri(),
        notes: META_ELIGIBILITY_NOTES,
      },
      storage: {
        provider: publicMediaProvider(),
        ready: publicMediaReady(),
        publicBaseConfigured: !!process.env.PUBLIC_MEDIA_BASE_URL,
        supabaseConfigured: !!(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY),
      },
      security: {
        encryptionKeyFromEnv: !!process.env.APP_ENCRYPTION_KEY,
        localKeyFile: fs.existsSync(dataPath("encryption.key")),
        cronConfigured: !!process.env.CRON_SECRET,
      },
      ai: aiStatus(),
      worker: workerStatus(),
      database: {
        persistent: true,
        accounts: count("SELECT COUNT(*) c FROM instagram_accounts WHERE user_id = ?"),
        videos: count("SELECT COUNT(*) c FROM videos WHERE user_id = ?"),
        publications: count("SELECT COUNT(*) c FROM publications WHERE user_id = ?"),
        demoAccounts: count("SELECT COUNT(*) c FROM instagram_accounts WHERE user_id = ? AND is_demo = 1"),
        demoVideos: count("SELECT COUNT(*) c FROM videos WHERE user_id = ? AND is_demo = 1"),
      },
    });
  });
}
