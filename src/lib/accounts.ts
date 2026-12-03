import { getDb, nowIso } from "./db";
import { decryptSecret } from "./crypto";
import { HttpError } from "./http";
import type { AccountSnapshot, AccountWithStats, InstagramAccount, PublicationDetail } from "./types";

interface StatsRow {
  account_id: string;
  total: number;
  published: number;
  scheduled: number;
  failed: number;
}

export function listAccounts(userId: string): AccountWithStats[] {
  const db = getDb();
  const accounts = db
    .prepare("SELECT * FROM instagram_accounts WHERE user_id = ? ORDER BY is_demo ASC, username ASC")
    .all(userId) as InstagramAccount[];
  if (!accounts.length) return [];
  const counts = db
    .prepare(
      `SELECT account_id,
        COUNT(*) AS total,
        SUM(CASE WHEN status = 'published' THEN 1 ELSE 0 END) AS published,
        SUM(CASE WHEN status IN ('scheduled','queued','processing') THEN 1 ELSE 0 END) AS scheduled,
        SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed
      FROM publications WHERE user_id = ? GROUP BY account_id`,
    )
    .all(userId) as StatsRow[];
  const views = db
    .prepare(
      `SELECT account_id, SUM(views) AS total_views FROM (
         SELECT account_id, views, ROW_NUMBER() OVER (PARTITION BY account_id, remote_media_id ORDER BY captured_at DESC) AS rn
         FROM metrics WHERE user_id = ? AND views IS NOT NULL
       ) WHERE rn = 1 GROUP BY account_id`,
    )
    .all(userId) as { account_id: string; total_views: number | null }[];
  const countMap = new Map(counts.map((r) => [r.account_id, r]));
  const viewsMap = new Map(views.map((r) => [r.account_id, r.total_views]));
  return accounts.map((a) => {
    const c = countMap.get(a.id);
    const { access_token_encrypted: _secret, ...safe } = a;
    return {
      ...safe,
      publication_count: c?.total || 0,
      published_count: c?.published || 0,
      scheduled_count: c?.scheduled || 0,
      failed_count: c?.failed || 0,
      total_views: viewsMap.get(a.id) ?? null,
    };
  });
}

export function getAccount(userId: string, accountId: string): InstagramAccount | null {
  return (getDb().prepare("SELECT * FROM instagram_accounts WHERE id = ? AND user_id = ?").get(accountId, userId) as InstagramAccount) || null;
}

export function requireAccount(userId: string, accountId: string): InstagramAccount {
  const account = getAccount(userId, accountId);
  if (!account) throw new HttpError(404, "Conta do Instagram não encontrada.", { code: "account_not_found" });
  return account;
}

export async function getAccountToken(account: InstagramAccount): Promise<string> {
  if (account.status === "disconnected") throw new HttpError(409, "Conta desconectada. Reconecte antes de publicar.");
  if (account.is_demo) throw new HttpError(400, "Conta de demonstração não usa token da Meta.");
  if (!account.access_token_encrypted) throw new HttpError(409, "Autorização ausente. Reconecte esta conta.", { code: "missing_token" });
  try {
    return await decryptSecret(account.access_token_encrypted);
  } catch {
    throw new HttpError(409, "Não foi possível ler a autorização salva. Reconecte a conta.", { code: "token_decrypt_failed" });
  }
}

export function disconnectAccount(userId: string, accountId: string): void {
  const account = requireAccount(userId, accountId);
  const db = getDb();
  const active = db
    .prepare("SELECT COUNT(*) c FROM publications WHERE account_id = ? AND status IN ('scheduled','queued','processing')")
    .get(account.id) as { c: number };
  db.prepare(
    "UPDATE instagram_accounts SET status = 'disconnected', access_token_encrypted = NULL, disconnected_at = ?, updated_at = ? WHERE id = ? AND user_id = ?",
  ).run(nowIso(), nowIso(), account.id, userId);
  if (active.c > 0) {
    db.prepare(
      "UPDATE publications SET status = 'failed', last_error = ?, error_code = 'account_disconnected', updated_at = ? WHERE account_id = ? AND status IN ('scheduled','queued','processing')",
    ).run("Conta desconectada antes da publicação.", nowIso(), account.id);
  }
}

export function updateAccountMetrics(
  accountId: string,
  metrics: { followers_count?: number; media_count?: number; profile_picture_url?: string; username?: string },
  source: "api" | "demo" | "manual" = "api",
): void {
  const db = getDb();
  const now = nowIso();
  db.prepare(
    "UPDATE instagram_accounts SET followers_count = COALESCE(?, followers_count), media_count = COALESCE(?, media_count), profile_picture_url = COALESCE(?, profile_picture_url), username = COALESCE(?, username), last_sync_at = ?, updated_at = ? WHERE id = ?",
  ).run(
    metrics.followers_count ?? null,
    metrics.media_count ?? null,
    metrics.profile_picture_url ?? null,
    metrics.username ?? null,
    now,
    now,
    accountId,
  );
  if (metrics.followers_count !== undefined || metrics.media_count !== undefined) {
    db.prepare(
      "INSERT INTO account_snapshots (id, account_id, followers_count, media_count, captured_at, source) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(account_id, captured_at) DO NOTHING",
    ).run(crypto.randomUUID(), accountId, metrics.followers_count ?? null, metrics.media_count ?? null, now, source);
  }
}

export function listAccountSnapshots(accountId: string, limit = 60): AccountSnapshot[] {
  return getDb()
    .prepare("SELECT * FROM account_snapshots WHERE account_id = ? ORDER BY captured_at DESC LIMIT ?")
    .all(accountId, limit) as AccountSnapshot[];
}

export function recentAccountPublications(accountId: string, limit = 20): PublicationDetail[] {
  return getDb()
    .prepare(
      `SELECT p.*, v.title AS video_title, v.thumb_key AS video_thumb_key, v.duration_sec AS video_duration_sec, v.is_demo AS video_is_demo,
        a.username AS account_username, a.profile_picture_url AS account_avatar, a.is_demo AS account_is_demo, a.status AS account_status
       FROM publications p JOIN videos v ON v.id = p.video_id JOIN instagram_accounts a ON a.id = p.account_id
       WHERE p.account_id = ? ORDER BY p.scheduled_at DESC LIMIT ?`,
    )
    .all(accountId, limit) as PublicationDetail[];
}

export function accountTokenExpiringSoon(account: InstagramAccount): boolean {
  if (!account.token_expires_at) return false;
  return new Date(account.token_expires_at).getTime() - Date.now() < 10 * 86400_000;
}
