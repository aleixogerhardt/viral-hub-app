import { getDb, newId, nowIso } from "./db";
import { dayEndUtc, dayStartUtc, lastNDayKeys, todayKey, zonedDayKey } from "./time";
import { getAccountToken, updateAccountMetrics } from "./accounts";
import { getAccountProfile, getMediaInsights } from "./meta/publish";
import { MetaApiError } from "./meta/graph";
import { logAction, notify } from "./activity";
import type { InstagramAccount } from "./types";

export interface AnalyticsFilters {
  accountId?: string;
  categoryId?: string;
  videoId?: string;
  from?: string;
  to?: string;
}

export interface AnalyticsTotals {
  views: number | null;
  reach: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saved: number | null;
  interactions: number | null;
  publications: number;
  published: number;
}

export interface AnalyticsOverview {
  totals: AnalyticsTotals;
  series: { date: string; views: number; published: number; failed: number }[];
  topVideos: {
    id: string;
    title: string;
    thumb_key: string | null;
    category: string | null;
    is_demo: number;
    views: number | null;
    reach: number | null;
    likes: number | null;
    comments: number | null;
    interactions: number | null;
    publications: number;
  }[];
  accounts: {
    id: string;
    username: string;
    avatar: string | null;
    is_demo: number;
    followers: number | null;
    views: number | null;
    reach: number | null;
    likes: number | null;
    comments: number | null;
    interactions: number | null;
    published: number;
  }[];
  sources: string[];
  followersSeries: { date: string; followers: number }[];
  period: { from: string; to: string };
  hasData: boolean;
}

function metricFilter(filters: AnalyticsFilters, alias = "p"): { sql: string; params: unknown[] } {
  const parts: string[] = [];
  const params: unknown[] = [];
  if (filters.accountId) {
    parts.push(`${alias}.account_id = ?`);
    params.push(filters.accountId);
  }
  if (filters.videoId) {
    parts.push(`${alias}.video_id = ?`);
    params.push(filters.videoId);
  }
  if (filters.categoryId) {
    parts.push("v.category_id = ?");
    params.push(filters.categoryId);
  }
  return { sql: parts.length ? ` AND ${parts.join(" AND ")}` : "", params };
}

export function resolvePeriod(filters: AnalyticsFilters): { from: string; to: string; fromIso: string; toIso: string } {
  const to = filters.to || todayKey();
  const from = filters.from || lastNDayKeys(30, to)[0];
  return { from, to, fromIso: dayStartUtc(from), toIso: dayEndUtc(to) };
}

export function getAnalytics(userId: string, filters: AnalyticsFilters): AnalyticsOverview {
  const db = getDb();
  const period = resolvePeriod(filters);
  const filter = metricFilter(filters);
  const baseJoins = `FROM metrics m JOIN publications p ON p.id = m.publication_id JOIN videos v ON v.id = p.video_id`;
  const where = `WHERE m.user_id = ? AND p.status = 'published' AND p.published_at >= ? AND p.published_at <= ?${filter.sql}`;
  const params = [userId, period.fromIso, period.toIso, ...filter.params];
  const latest = `WITH latest AS (
    SELECT m.*, ROW_NUMBER() OVER (PARTITION BY m.account_id, m.remote_media_id ORDER BY m.captured_at DESC) AS rn
    ${baseJoins} ${where}
  )`;

  const totalsRow = db
    .prepare(
      `${latest}
       SELECT SUM(views) views, SUM(reach) reach, SUM(likes) likes, SUM(comments) comments, SUM(shares) shares,
              SUM(saved) saved, SUM(interactions) interactions, COUNT(*) metric_rows
       FROM latest WHERE rn = 1`,
    )
    .get(...params) as Record<string, number | null> | undefined;

  const pubCounts = db
    .prepare(
      `SELECT
         SUM(CASE WHEN p.status = 'published' THEN 1 ELSE 0 END) published,
         SUM(CASE WHEN p.status = 'failed' THEN 1 ELSE 0 END) failed
       FROM publications p JOIN videos v ON v.id = p.video_id
       WHERE p.user_id = ? AND p.scheduled_at >= ? AND p.scheduled_at <= ?${filter.sql}`,
    )
    .get(userId, period.fromIso, period.toIso, ...filter.params) as { published: number | null; failed: number | null };

  const totals: AnalyticsTotals = {
    views: totalsRow?.views ?? null,
    reach: totalsRow?.reach ?? null,
    likes: totalsRow?.likes ?? null,
    comments: totalsRow?.comments ?? null,
    shares: totalsRow?.shares ?? null,
    saved: totalsRow?.saved ?? null,
    interactions: totalsRow?.interactions ?? null,
    publications: (pubCounts?.published || 0) + (pubCounts?.failed || 0),
    published: pubCounts?.published || 0,
  };

  const sourceRows = db
    .prepare(
      `SELECT DISTINCT m.source FROM metrics m JOIN publications p ON p.id = m.publication_id JOIN videos v ON v.id = p.video_id
       WHERE m.user_id = ? AND p.status = 'published' AND p.published_at >= ? AND p.published_at <= ?${filter.sql}`,
    )
    .all(userId, period.fromIso, period.toIso, ...filter.params) as { source: string }[];

  const topVideos = db
    .prepare(
      `${latest}
       SELECT v.id, v.title, v.thumb_key, v.is_demo, c.name AS category,
         SUM(l.views) views, SUM(l.reach) reach, SUM(l.likes) likes, SUM(l.comments) comments, SUM(l.interactions) interactions,
         COUNT(DISTINCT p.id) publications
       FROM latest l
       JOIN publications p ON p.id = l.publication_id
       JOIN videos v ON v.id = p.video_id
       LEFT JOIN categories c ON c.id = v.category_id
       WHERE l.rn = 1
       GROUP BY v.id ORDER BY COALESCE(views, 0) DESC LIMIT 10`,
    )
    .all(...params) as AnalyticsOverview["topVideos"];

  const accounts = db
    .prepare(
      `${latest}
       SELECT a.id, a.username, a.profile_picture_url AS avatar, a.is_demo, a.followers_count AS followers,
         SUM(l.views) views, SUM(l.reach) reach, SUM(l.likes) likes, SUM(l.comments) comments, SUM(l.interactions) interactions,
         COUNT(DISTINCT p.id) published
       FROM latest l
       JOIN instagram_accounts a ON a.id = l.account_id
       JOIN publications p ON p.id = l.publication_id
       WHERE l.rn = 1
       GROUP BY a.id ORDER BY COALESCE(views, 0) DESC`,
    )
    .all(...params) as AnalyticsOverview["accounts"];

  // Série de visualizações: último valor por mídia em cada dia, com carry-forward.
  const startDay = lastNDayKeys(90, period.from)[0];
  const dailyRows = db
    .prepare(
      `WITH ranked AS (
         SELECT date(datetime(m.captured_at, '-3 hours')) day, m.remote_media_id, m.views,
           ROW_NUMBER() OVER (PARTITION BY date(datetime(m.captured_at, '-3 hours')), m.remote_media_id ORDER BY m.captured_at DESC) rn
         FROM metrics m JOIN publications p ON p.id = m.publication_id JOIN videos v ON v.id = p.video_id
         WHERE m.user_id = ? AND p.status = 'published' AND p.published_at >= ? AND p.published_at <= ?${filter.sql}
           AND m.views IS NOT NULL AND date(datetime(m.captured_at, '-3 hours')) >= ?
       )
       SELECT day, remote_media_id, views FROM ranked WHERE rn = 1 ORDER BY day ASC`,
    )
    .all(userId, period.fromIso, period.toIso, ...filter.params, startDay) as { day: string; remote_media_id: string; views: number }[];

  const mediaViews = new Map<string, number>();
  const byDay = new Map<string, { remote_media_id: string; views: number }[]>();
  for (const row of dailyRows) {
    const arr = byDay.get(row.day) || [];
    arr.push(row);
    byDay.set(row.day, arr);
  }
  const seriesDays = lastNDayKeys(
    Math.max(1, Math.min(120, Math.round((new Date(period.toIso).getTime() - new Date(period.fromIso).getTime()) / 86400000) + 1)),
    period.to,
  );
  const pubRows = db
    .prepare(
      `SELECT p.scheduled_at, p.status FROM publications p JOIN videos v ON v.id = p.video_id
       WHERE p.user_id = ? AND p.scheduled_at >= ? AND p.scheduled_at <= ? AND p.status IN ('published','failed')${filter.sql}`,
    )
    .all(userId, period.fromIso, period.toIso, ...filter.params) as { scheduled_at: string; status: string }[];
  const pubByDay = new Map<string, { published: number; failed: number }>();
  for (const row of pubRows) {
    const key = zonedDayKey(row.scheduled_at);
    const entry = pubByDay.get(key) || { published: 0, failed: 0 };
    if (row.status === "published") entry.published++;
    else entry.failed++;
    pubByDay.set(key, entry);
  }
  const series = seriesDays.map((day) => {
    for (const row of byDay.get(day) || []) mediaViews.set(row.remote_media_id, row.views);
    let views = 0;
    for (const value of mediaViews.values()) views += value;
    return { date: day, views, published: pubByDay.get(day)?.published || 0, failed: pubByDay.get(day)?.failed || 0 };
  });

  // Evolução de seguidores (último snapshot por dia, carry-forward).
  const snapshots = db
    .prepare(
      `SELECT date(datetime(captured_at, '-3 hours')) day, account_id, followers_count,
         ROW_NUMBER() OVER (PARTITION BY date(datetime(captured_at, '-3 hours')), account_id ORDER BY captured_at DESC) rn
       FROM account_snapshots WHERE account_id IN (
         SELECT id FROM instagram_accounts WHERE user_id = ?${filters.accountId ? " AND id = ?" : ""}
       ) AND followers_count IS NOT NULL
       ORDER BY day ASC`,
    )
    .all(...(filters.accountId ? [userId, filters.accountId] : [userId])) as { day: string; account_id: string; followers_count: number; rn: number }[];
  const followerMap = new Map<string, number>();
  const snapByDay = new Map<string, { account_id: string; followers_count: number }[]>();
  for (const row of snapshots) {
    if (row.rn !== 1) continue;
    const arr = snapByDay.get(row.day) || [];
    arr.push(row);
    snapByDay.set(row.day, arr);
  }
  const followersSeries = seriesDays.map((day) => {
    for (const row of snapByDay.get(day) || []) followerMap.set(row.account_id, row.followers_count);
    return { date: day, followers: [...followerMap.values()].reduce((a, b) => a + b, 0) };
  });

  const hasData = (totalsRow?.metric_rows || 0) > 0 || sourceRows.length > 0;

  return {
    totals,
    series,
    topVideos,
    accounts,
    sources: sourceRows.map((s) => s.source),
    followersSeries,
    period: { from: period.from, to: period.to },
    hasData,
  };
}

/* ─── Sincronização com a API oficial ───────────────────────────────────── */

export async function syncAccountAnalytics(
  userId: string,
  account: InstagramAccount,
  options: { metricsLimit?: number } = {},
): Promise<{ synced: number; errors: string[] }> {
  if (account.is_demo) return { synced: 0, errors: [] };
  const db = getDb();
  const result = { synced: 0, errors: [] as string[] };
  let token: string;
  try {
    token = await getAccountToken(account);
  } catch (error) {
    result.errors.push(error instanceof Error ? error.message : "Token indisponível");
    return result;
  }
  try {
    const profile = await getAccountProfile(account.ig_user_id, token);
    updateAccountMetrics(account.id, profile, "api");
    db.prepare("UPDATE instagram_accounts SET status = 'connected', last_error = NULL, updated_at = ? WHERE id = ?").run(nowIso(), account.id);
  } catch (error) {
    if (error instanceof MetaApiError && error.code === 190) {
      db.prepare("UPDATE instagram_accounts SET status = 'needs_reauth', last_error = ?, updated_at = ? WHERE id = ?").run(
        "Autorização expirada ou revogada. Reconecte a conta.",
        nowIso(),
        account.id,
      );
      notify({
        userId,
        type: "error",
        title: `Reautorização necessária: @${account.username}`,
        message: "A Meta revogou ou expirou a autorização. Reconecte a conta em Minhas Contas.",
        dedupeMinutes: 240,
      });
    }
    result.errors.push(error instanceof Error ? error.message : "Falha ao buscar perfil");
    return result;
  }

  const cutoff = new Date(Date.now() - 6 * 3600_000).toISOString();
  const candidates = db
    .prepare(
      `SELECT p.id, p.remote_media_id FROM publications p
       WHERE p.account_id = ? AND p.status = 'published' AND p.remote_media_id IS NOT NULL
         AND p.remote_media_id NOT LIKE 'demo_%' AND p.published_at > ?
         AND NOT EXISTS (SELECT 1 FROM metrics m WHERE m.publication_id = p.id AND m.captured_at > ?)
       ORDER BY p.published_at DESC LIMIT ?`,
    )
    .all(account.id, new Date(Date.now() - 90 * 86400_000).toISOString(), cutoff, options.metricsLimit ?? 8) as {
    id: string;
    remote_media_id: string;
  }[];

  for (const pub of candidates) {
    try {
      const insights = await getMediaInsights(pub.remote_media_id, token);
      db.prepare(
        `INSERT INTO metrics (id, user_id, account_id, publication_id, remote_media_id, captured_at, views, reach, likes, comments,
          shares, saved, interactions, source, raw_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'api', ?)`,
      ).run(
        newId(),
        userId,
        account.id,
        pub.id,
        pub.remote_media_id,
        nowIso(),
        insights.views,
        insights.reach,
        insights.likes,
        insights.comments,
        insights.shares,
        insights.saved,
        insights.interactions,
        JSON.stringify(insights.raw),
      );
      result.synced++;
    } catch (error) {
      result.errors.push(error instanceof Error ? error.message : "Falha nos insights");
    }
  }
  logAction({
    userId,
    action: "analytics.synced",
    message: `Sincronização de @${account.username}: ${result.synced} publicação(ões).`,
    entityType: "account",
    entityId: account.id,
    meta: { errors: result.errors },
  });
  return result;
}

export async function syncAllAnalytics(userId?: string): Promise<{ accounts: number; synced: number; errors: number }> {
  const db = getDb();
  const staleCutoff = new Date(Date.now() - 20 * 60_000).toISOString();
  const accounts = (userId
    ? (db
        .prepare(
          "SELECT * FROM instagram_accounts WHERE user_id = ? AND is_demo = 0 AND status = 'connected' AND (last_sync_at IS NULL OR last_sync_at < ?)",
        )
        .all(userId, staleCutoff) as InstagramAccount[])
    : (db
        .prepare(
          "SELECT * FROM instagram_accounts WHERE is_demo = 0 AND status = 'connected' AND (last_sync_at IS NULL OR last_sync_at < ?)",
        )
        .all(staleCutoff) as InstagramAccount[])) as InstagramAccount[];
  let synced = 0;
  let errors = 0;
  for (const account of accounts) {
    const res = await syncAccountAnalytics(account.user_id, account, { metricsLimit: 6 });
    synced += res.synced;
    errors += res.errors.length;
  }
  return { accounts: accounts.length, synced, errors };
}

/** Alerta de distribuição repetida usado na área de IA e no dashboard. */
export function duplicateDistributionAlerts(userId: string): { videoId: string; title: string; accounts: number; thumb_key: string | null }[] {
  return getDb()
    .prepare(
      `SELECT v.id AS videoId, v.title, v.thumb_key, COUNT(DISTINCT p.account_id) AS accounts
       FROM publications p JOIN videos v ON v.id = p.video_id
       WHERE p.user_id = ? AND p.status IN ('published','scheduled','queued') AND p.scheduled_at > ?
       GROUP BY p.video_id HAVING COUNT(DISTINCT p.account_id) >= 3
       ORDER BY accounts DESC LIMIT 8`,
    )
    .all(userId, new Date(Date.now() - 30 * 86400_000).toISOString()) as { videoId: string; title: string; accounts: number; thumb_key: string | null }[];
}
