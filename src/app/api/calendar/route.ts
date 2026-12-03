import { NextRequest } from "next/server";
import { authRoute, ok } from "@/lib/http";
import { getDb } from "@/lib/db";
import { dayEndUtc, dayStartUtc } from "@/lib/time";
import type { PublicationDetail } from "@/lib/types";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  return authRoute(request, async (user) => {
    const url = new URL(request.url);
    const from = url.searchParams.get("from");
    const to = url.searchParams.get("to");
    if (!from || !to) return ok({ items: [], error: "Informe from e to (YYYY-MM-DD)." }, { status: 400 });
    const items = getDb()
      .prepare(
        `SELECT p.*, v.title AS video_title, v.thumb_key AS video_thumb_key, v.duration_sec AS video_duration_sec, v.is_demo AS video_is_demo,
          a.username AS account_username, a.profile_picture_url AS account_avatar, a.is_demo AS account_is_demo, a.status AS account_status
         FROM publications p JOIN videos v ON v.id = p.video_id JOIN instagram_accounts a ON a.id = p.account_id
         WHERE p.user_id = ? AND p.scheduled_at >= ? AND p.scheduled_at <= ?
         ORDER BY p.scheduled_at ASC LIMIT 1000`,
      )
      .all(user.id, dayStartUtc(from), dayEndUtc(to)) as PublicationDetail[];
    const summary = items.reduce(
      (acc, item) => {
        acc.total++;
        acc.byStatus[item.status] = (acc.byStatus[item.status] || 0) + 1;
        return acc;
      },
      { total: 0, byStatus: {} as Record<string, number> },
    );
    return ok({ items, summary, from, to });
  });
}
