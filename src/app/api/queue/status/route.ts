import { NextRequest } from "next/server";
import { authRoute, ok } from "@/lib/http";
import { getDb } from "@/lib/db";
import { workerStatus } from "@/lib/maintenance";
import { getUserSettings } from "@/lib/settings";
import type { PublicationDetail } from "@/lib/types";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  return authRoute(request, async (user) => {
    const db = getDb();
    const byStatus = db
      .prepare("SELECT status, COUNT(*) c FROM publications WHERE user_id = ? GROUP BY status")
      .all(user.id) as { status: string; c: number }[];
    const next = db
      .prepare(
        `SELECT p.*, v.title AS video_title, v.thumb_key AS video_thumb_key, v.duration_sec AS video_duration_sec, v.is_demo AS video_is_demo,
          a.username AS account_username, a.profile_picture_url AS account_avatar, a.is_demo AS account_is_demo, a.status AS account_status
         FROM publications p JOIN videos v ON v.id = p.video_id JOIN instagram_accounts a ON a.id = p.account_id
         WHERE p.user_id = ? AND p.status IN ('scheduled','queued','processing') ORDER BY p.scheduled_at ASC LIMIT 10`,
      )
      .all(user.id) as PublicationDetail[];
    return ok({
      worker: workerStatus(),
      byStatus: Object.fromEntries(byStatus.map((s) => [s.status, s.c])),
      next,
      settings: getUserSettings(user.id),
    });
  });
}
