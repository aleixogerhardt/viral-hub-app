import { getDb, nowIso } from "./db";
import { getAnalytics } from "./analytics";
import { getMetaConfig } from "./meta/config";
import { listNotifications } from "./activity";
import { lastNDayKeys } from "./time";
import type { DashboardData, PublicationDetail } from "./types";

function detailSelect(whereSql: string, orderSql: string, limit: number, params: unknown[]): PublicationDetail[] {
  return getDb()
    .prepare(
      `SELECT p.*, v.title AS video_title, v.thumb_key AS video_thumb_key, v.duration_sec AS video_duration_sec, v.is_demo AS video_is_demo,
        a.username AS account_username, a.profile_picture_url AS account_avatar, a.is_demo AS account_is_demo, a.status AS account_status
       FROM publications p JOIN videos v ON v.id = p.video_id JOIN instagram_accounts a ON a.id = p.account_id
       WHERE ${whereSql} ORDER BY ${orderSql} LIMIT ${limit}`,
    )
    .all(...params) as PublicationDetail[];
}

export function getDashboard(userId: string): DashboardData {
  const db = getDb();
  const count = (table: string, extra = ""): number =>
    (db.prepare(`SELECT COUNT(*) c FROM ${table} WHERE user_id = ?${extra}`).get(userId) as { c: number }).c;

  const accounts = count("instagram_accounts", " AND status <> 'disconnected'");
  const videos = count("videos", " AND status <> 'archived'");
  const published = count("publications", " AND status = 'published'");
  const scheduled = count("publications", " AND status = 'scheduled'");
  const pending = count("publications", " AND status IN ('queued','processing')");
  const failed = count("publications", " AND status = 'failed'");

  const viewsRow = db
    .prepare(
      `SELECT SUM(views) total, COUNT(*) n FROM (
         SELECT m.views, ROW_NUMBER() OVER (PARTITION BY m.account_id, m.remote_media_id ORDER BY m.captured_at DESC) rn
         FROM metrics m WHERE m.user_id = ? AND m.views IS NOT NULL
       ) WHERE rn = 1`,
    )
    .get(userId) as { total: number | null; n: number };
  const sources = (
    db.prepare("SELECT DISTINCT source FROM metrics WHERE user_id = ?").all(userId) as { source: string }[]
  ).map((s) => s.source);
  const viewsSource: DashboardData["kpis"]["viewsSource"] = sources.length === 0 ? "none" : sources.length > 1 ? "mixed" : (sources[0] as "api" | "demo" | "manual");

  const analytics = getAnalytics(userId, { from: lastNDayKeys(30)[0] });
  const accountsPerformance = db
    .prepare(
      `SELECT a.id, a.username, a.is_demo, a.profile_picture_url AS avatar,
         COUNT(DISTINCT p.id) AS published,
         COALESCE((SELECT SUM(l.views) FROM (
            SELECT m.views, ROW_NUMBER() OVER (PARTITION BY m.remote_media_id ORDER BY m.captured_at DESC) rn
            FROM metrics m WHERE m.account_id = a.id AND m.views IS NOT NULL
         ) l WHERE l.rn = 1), 0) AS views
       FROM instagram_accounts a
       LEFT JOIN publications p ON p.account_id = a.id AND p.status = 'published'
       WHERE a.user_id = ? AND a.status <> 'disconnected'
       GROUP BY a.id ORDER BY views DESC, published DESC LIMIT 8`,
    )
    .all(userId) as { id: string; username: string; is_demo: number; avatar: string | null; published: number; views: number }[];

  const upcoming = detailSelect(
    "p.user_id = ? AND p.status IN ('scheduled','queued','processing') AND p.scheduled_at >= ?",
    "p.scheduled_at ASC",
    6,
    [userId, new Date(Date.now() - 30 * 60_000).toISOString()],
  );
  const recent = detailSelect("p.user_id = ? AND p.status = 'published'", "p.published_at DESC", 6, [userId]);

  const health = db
    .prepare(
      `SELECT
        SUM(CASE WHEN status = 'connected' THEN 1 ELSE 0 END) connected,
        SUM(CASE WHEN status IN ('needs_reauth','error') THEN 1 ELSE 0 END) attention,
        SUM(CASE WHEN status = 'disconnected' THEN 1 ELSE 0 END) disconnected
       FROM instagram_accounts WHERE user_id = ?`,
    )
    .get(userId) as { connected: number | null; attention: number | null; disconnected: number | null };

  const demoAccount = db.prepare("SELECT 1 FROM instagram_accounts WHERE user_id = ? AND is_demo = 1 LIMIT 1").get(userId);
  const demoVideo = db.prepare("SELECT 1 FROM videos WHERE user_id = ? AND is_demo = 1 LIMIT 1").get(userId);
  const user = db.prepare("SELECT onboarding_completed FROM users WHERE id = ?").get(userId) as { onboarding_completed: number };

  return {
    kpis: {
      accounts,
      videos,
      published,
      scheduled,
      pending,
      failed,
      views: viewsRow?.n ? viewsRow.total : null,
      viewsSource,
    },
    charts: {
      viewsSeries: analytics.series.map((s) => ({ date: s.date, views: s.views })),
      publicationsSeries: analytics.series.map((s) => ({ date: s.date, published: s.published, failed: s.failed })),
      accountsPerformance,
      growthSeries: analytics.followersSeries,
    },
    upcoming,
    recent,
    notifications: listNotifications(userId, 6),
    accountHealth: {
      connected: health?.connected || 0,
      needs_attention: health?.attention || 0,
      disconnected: health?.disconnected || 0,
    },
    demo: { active: !!(demoAccount || demoVideo) },
    onboarding: {
      accounts: accounts > 0,
      videos: videos > 0,
      publications: published + scheduled + pending > 0,
      meta: getMetaConfig().configured,
      dismissed: user.onboarding_completed === 1,
    },
  };
}
