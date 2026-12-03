import { getDb, newId, nowIso } from "./db";
import { HttpError } from "./http";
import { getUserSettings } from "./settings";
import { logAction, notify } from "./activity";
import { getAccount, requireAccount } from "./accounts";
import { requireVideo } from "./videos";
import { computeIdempotencyKey, distributionWarnings, findScheduleConflicts, nextRetryIso, retryDelayMinutes } from "./queue-policy";
import { ensureReelsCompatible, publicMediaUrl, PublicMediaError, publicMediaProvider } from "./media";
import { getMetaConfig, hasPublicMediaBase } from "./meta/config";
import { createReelContainer, getContainerStatus, getMediaPermalink, publishContainer, getMediaInsights } from "./meta/publish";
import { MetaApiError, metaErrorInfo } from "./meta/graph";
import { decryptSecret } from "./crypto";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { addDaysKey, todayKey } from "./time";
import { APP_TIMEZONE, PUBLICATION_MAX_ATTEMPTS } from "./constants";
import type { InstagramAccount, PublicationDetail, Video } from "./types";

export interface BatchItem {
  videoId: string;
  accountId: string;
  caption: string;
  hashtags: string;
  scheduledAt: string;
}

export interface PreflightIssue {
  severity: "error" | "warning";
  code: string;
  message: string;
  accountId?: string;
  videoId?: string;
  itemIndex?: number;
}

export interface PreflightResult {
  ok: boolean;
  errors: PreflightIssue[];
  warnings: PreflightIssue[];
  summary: { items: number; videos: number; accounts: number; demoAccounts: number; realAccounts: number };
  perAccount: { accountId: string; username: string; items: number; limit: number; published24h: number }[];
  conflicts: { accountId: string; count: number; minGapMinutes: number | null }[];
  duplicates: { videoId: string; accounts: number }[];
  config: { metaConfigured: boolean; publicMedia: string; publicMediaReady: boolean };
}

function combineCaption(caption: string, hashtags: string): string {
  const tags = hashtags
    .split(/\s+/)
    .map((h) => (h && !h.startsWith("#") ? `#${h}` : h))
    .filter(Boolean)
    .join(" ");
  return [caption.trim(), tags].filter(Boolean).join("\n\n").slice(0, 2200);
}

export function preflightBatch(userId: string, items: BatchItem[]): PreflightResult {
  const db = getDb();
  const settings = getUserSettings(userId);
  const errors: PreflightIssue[] = [];
  const warnings: PreflightIssue[] = [];
  const accountIds = [...new Set(items.map((i) => i.accountId))];
  const videoIds = [...new Set(items.map((i) => i.videoId))];
  const accounts = new Map<string, InstagramAccount>();
  for (const id of accountIds) {
    const acc = getAccount(userId, id);
    if (!acc) {
      errors.push({ severity: "error", code: "account_not_found", message: "Uma das contas selecionadas não existe.", accountId: id });
    } else accounts.set(id, acc);
  }
  const videoRows = db
    .prepare(`SELECT * FROM videos WHERE user_id = ? AND id IN (${videoIds.map(() => "?").join(",") || "NULL"})`)
    .all(userId, ...videoIds) as Video[];
  const videos = new Map(videoRows.map((v) => [v.id, v]));
  const metaCfg = getMetaConfig();
  const mediaProvider = publicMediaProvider();
  const mediaReady = mediaProvider === "supabase" || hasPublicMediaBase();
  const demoAccounts = [...accounts.values()].filter((a) => a.is_demo);
  const realAccounts = [...accounts.values()].filter((a) => !a.is_demo);
  const hasReal = realAccounts.length > 0;

  if (hasReal && !metaCfg.configured) {
    warnings.push({
      severity: "warning",
      code: "meta_not_configured",
      message: "A integração com a Meta ainda não está configurada. Publicações reais ficarão com erro até a configuração.",
    });
  }
  if (hasReal && !mediaReady) {
    warnings.push({
      severity: "warning",
      code: "media_not_public",
      message:
        mediaProvider === "url"
          ? "PUBLIC_MEDIA_BASE_URL precisa ser uma URL HTTPS pública (ou localhost em desenvolvimento). A Meta não conseguirá baixar os vídeos com a configuração atual."
          : "Nenhum armazenamento público está configurado. A Meta não conseguirá baixar os vídeos até configurar PUBLIC_MEDIA_BASE_URL ou Supabase Storage.",
    });
  }

  items.forEach((item, index) => {
    const account = accounts.get(item.accountId);
    const video = videos.get(item.videoId);
    if (!account) return;
    if (!video) {
      errors.push({ severity: "error", code: "video_not_found", message: "Um dos vídeos não foi encontrado.", videoId: item.videoId, itemIndex: index });
      return;
    }
    if (account.status === "disconnected") {
      errors.push({ severity: "error", code: "account_disconnected", message: `@${account.username} está desconectada. Reconecte antes de publicar.`, accountId: account.id, itemIndex: index });
    } else if (account.status === "needs_reauth") {
      errors.push({ severity: "error", code: "account_needs_reauth", message: `@${account.username} precisa de nova autorização.`, accountId: account.id, itemIndex: index });
    }
    if (video.status === "archived") {
      errors.push({ severity: "error", code: "video_archived", message: `O vídeo "${video.title}" está arquivado.`, videoId: video.id, itemIndex: index });
    }
    if (video.is_demo && !account.is_demo) {
      errors.push({ severity: "error", code: "demo_video_real_account", message: "Vídeos DEMO só podem ser usados em contas DEMO.", videoId: video.id, accountId: account.id, itemIndex: index });
    }
    if (item.caption.length + item.hashtags.length > 2200) {
      errors.push({ severity: "error", code: "caption_too_long", message: "Legenda + hashtags excedem 2.200 caracteres.", itemIndex: index });
    }
    if (!item.caption.trim() && !item.hashtags.trim()) {
      warnings.push({ severity: "warning", code: "empty_caption", message: `Publicação de @${account.username} sem legenda.`, accountId: account.id, itemIndex: index });
    }
    if (account.token_expires_at && new Date(account.token_expires_at).getTime() < Date.now() && !account.is_demo) {
      errors.push({ severity: "error", code: "token_expired", message: `A autorização de @${account.username} expirou. Reconecte a conta.`, accountId: account.id });
    }
    const key = computeIdempotencyKey({ userId, videoId: item.videoId, accountId: item.accountId, scheduledAt: item.scheduledAt });
    const exact = db.prepare("SELECT status FROM publications WHERE idempotency_key = ?").get(key) as { status: string } | undefined;
    if (exact && exact.status !== "canceled") {
      errors.push({
        severity: "error",
        code: "duplicate_item",
        message: `Já existe uma publicação idêntica (@${account.username} · ${video.title}) neste horário.`,
        accountId: account.id,
        videoId: video.id,
        itemIndex: index,
      });
    }
    const recent = db
      .prepare(
        `SELECT COUNT(*) c FROM publications WHERE account_id = ? AND video_id = ? AND status IN ('published','scheduled','queued','processing') AND scheduled_at > ?`,
      )
      .get(account.id, video.id, new Date(Date.now() - 7 * 86400_000).toISOString()) as { c: number };
    if (recent.c > 0) {
      warnings.push({
        severity: "warning",
        code: "repeated_video",
        message: `Este vídeo já foi ou está programado para @${account.username} nos últimos 7 dias.`,
        accountId: account.id,
        videoId: video.id,
        itemIndex: index,
      });
    }
  });

  const perAccount: PreflightResult["perAccount"] = [];
  for (const account of accounts.values()) {
    const accountItems = items.filter((i) => i.accountId === account.id);
    const published24h = (
      db
        .prepare("SELECT COUNT(*) c FROM publications WHERE account_id = ? AND status = 'published' AND published_at > ?")
        .get(account.id, new Date(Date.now() - 86400_000).toISOString()) as { c: number }
    ).c;
    for (const item of accountItems) {
      const from = new Date(new Date(item.scheduledAt).getTime() - 86400_000).toISOString();
      const existing = (
        db
          .prepare(
            `SELECT COUNT(*) c FROM publications WHERE account_id = ? AND status IN ('published','scheduled','queued','processing') AND scheduled_at > ? AND scheduled_at <= ?`,
          )
          .get(account.id, from, item.scheduledAt) as { c: number }
      ).c;
      const newOnes = accountItems.filter(
        (x) => new Date(x.scheduledAt) > new Date(from) && new Date(x.scheduledAt) <= new Date(item.scheduledAt),
      ).length;
      if (existing + newOnes > settings.posting_limit_24h) {
        errors.push({
          severity: "error",
          code: "daily_limit",
          message: `@${account.username} passaria de ${settings.posting_limit_24h} publicações em 24h. Ajuste os horários ou o limite nas configurações.`,
          accountId: account.id,
        });
        break;
      }
    }
    if (published24h >= settings.posting_limit_24h) {
      errors.push({
        severity: "error",
        code: "daily_limit_reached",
        message: `@${account.username} já atingiu o limite de ${settings.posting_limit_24h} publicações nas últimas 24h.`,
        accountId: account.id,
      });
    }
    perAccount.push({ accountId: account.id, username: account.username, items: accountItems.length, limit: settings.posting_limit_24h, published24h });
  }

  const conflicts = findScheduleConflicts(items, settings.min_interval_minutes);
  for (const conflict of conflicts) {
    const acc = accounts.get(conflict.accountId);
    warnings.push({
      severity: "warning",
      code: "min_interval",
      message: `@${acc?.username || "conta"} tem publicações a menos de ${settings.min_interval_minutes} min entre si (${conflict.minGapMinutes} min). A fila vai espaçar automaticamente.`,
      accountId: conflict.accountId,
    });
  }

  const duplicates = distributionWarnings(items, accounts.size);
  for (const dup of duplicates) {
    const video = videos.get(dup.videoId);
    warnings.push({
      severity: "warning",
      code: "distribution_warning",
      message: `"${video?.title || "Vídeo"}" será distribuído em ${dup.accounts} contas. Varie o conteúdo para reduzir risco de spam/não originalidade.`,
      videoId: dup.videoId,
    });
  }
  if (demoAccounts.length) {
    warnings.push({
      severity: "warning",
      code: "demo_accounts",
      message: `${demoAccounts.length} conta(s) DEMO serão simuladas. Nada será enviado ao Instagram.`,
    });
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    summary: {
      items: items.length,
      videos: videoIds.length,
      accounts: accountIds.length,
      demoAccounts: demoAccounts.length,
      realAccounts: realAccounts.length,
    },
    perAccount,
    conflicts,
    duplicates,
    config: { metaConfigured: metaCfg.configured, publicMedia: mediaProvider, publicMediaReady: mediaReady },
  };
}

export function createPublications(
  userId: string,
  items: BatchItem[],
): { ids: string[]; skipped: number; demoCount: number; preflight: PreflightResult } {
  const preflight = preflightBatch(userId, items);
  if (!preflight.ok) {
    throw new HttpError(409, "Existem conflitos que impedem a criação das publicações.", {
      code: "preflight_failed",
      details: preflight,
    });
  }
  const db = getDb();
  const settings = getUserSettings(userId);
  const ids: string[] = [];
  let skipped = 0;
  let demoCount = 0;
  const now = nowIso();
  const tx = db.transaction(() => {
    for (const item of items) {
      const account = getAccount(userId, item.accountId);
      const video = requireVideo(userId, item.videoId);
      if (!account) continue;
      const key = computeIdempotencyKey({ userId, videoId: item.videoId, accountId: item.accountId, scheduledAt: item.scheduledAt });
      const id = newId();
      const isDue = new Date(item.scheduledAt).getTime() <= Date.now() + 60_000;
      const status = isDue ? "queued" : "scheduled";
      try {
        db.prepare(
          `INSERT INTO publications (id, user_id, video_id, account_id, caption, hashtags, status, scheduled_at, timezone,
            attempts, max_attempts, priority, idempotency_key, is_demo, created_at, updated_at, next_attempt_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 0, ?, ?, ?, ?, ?)`,
        ).run(
          id,
          userId,
          item.videoId,
          item.accountId,
          item.caption,
          item.hashtags,
          status,
          item.scheduledAt,
          APP_TIMEZONE,
          PUBLICATION_MAX_ATTEMPTS,
          key,
          account.is_demo ? 1 : 0,
          now,
          now,
          status === "queued" ? now : item.scheduledAt,
        );
        db.prepare("INSERT INTO publication_events (id, publication_id, level, message, created_at) VALUES (?, ?, 'info', ?, ?)").run(
          newId(),
          id,
          status === "queued" ? "Publicação criada e enviada à fila." : "Publicação agendada.",
          now,
        );
        ids.push(id);
        if (account.is_demo) demoCount++;
      } catch (error) {
        const msg = String((error as Error).message);
        if (msg.includes("UNIQUE constraint failed")) {
          skipped++;
          continue;
        }
        throw error;
      }
    }
  });
  tx();
  if (ids.length) {
    logAction({
      userId,
      action: "publications.created",
      message: `${ids.length} publicação(ões) criada(s)${demoCount ? ` (${demoCount} demo)` : ""}.`,
      entityType: "publication",
      meta: { ids, demoCount, limit: settings.posting_limit_24h },
    });
  }
  return { ids, skipped, demoCount, preflight };
}

/* ─── Consultas ─────────────────────────────────────────────────────────── */

const DETAIL_SELECT = `
  SELECT p.*, v.title AS video_title, v.thumb_key AS video_thumb_key, v.duration_sec AS video_duration_sec, v.is_demo AS video_is_demo,
    a.username AS account_username, a.profile_picture_url AS account_avatar, a.is_demo AS account_is_demo, a.status AS account_status
  FROM publications p
  JOIN videos v ON v.id = p.video_id
  JOIN instagram_accounts a ON a.id = p.account_id`;

export interface PublicationFilters {
  status?: string[];
  accountId?: string;
  videoId?: string;
  from?: string;
  to?: string;
  query?: string;
  page?: number;
  limit?: number;
}

export function listPublications(userId: string, filters: PublicationFilters = {}): { items: PublicationDetail[]; total: number; page: number; pages: number } {
  const db = getDb();
  const where = ["p.user_id = ?"];
  const params: unknown[] = [userId];
  if (filters.status?.length) {
    where.push(`p.status IN (${filters.status.map(() => "?").join(",")})`);
    params.push(...filters.status);
  }
  if (filters.accountId) {
    where.push("p.account_id = ?");
    params.push(filters.accountId);
  }
  if (filters.videoId) {
    where.push("p.video_id = ?");
    params.push(filters.videoId);
  }
  if (filters.from) {
    where.push("p.scheduled_at >= ?");
    params.push(filters.from);
  }
  if (filters.to) {
    where.push("p.scheduled_at <= ?");
    params.push(filters.to);
  }
  if (filters.query) {
    where.push("(p.caption LIKE ? OR v.title LIKE ? OR a.username LIKE ?)");
    params.push(`%${filters.query}%`, `%${filters.query}%`, `%${filters.query}%`);
  }
  const limit = Math.min(filters.limit ?? 25, 100);
  const page = Math.max(filters.page ?? 1, 1);
  const whereSql = where.join(" AND ");
  const total = (db.prepare(`SELECT COUNT(*) c FROM publications p JOIN videos v ON v.id=p.video_id JOIN instagram_accounts a ON a.id=p.account_id WHERE ${whereSql}`).get(...params) as { c: number }).c;
  const items = db
    .prepare(`${DETAIL_SELECT} WHERE ${whereSql} ORDER BY p.scheduled_at DESC LIMIT ? OFFSET ?`)
    .all(...params, limit, (page - 1) * limit) as PublicationDetail[];
  return { items, total, page, pages: Math.max(1, Math.ceil(total / limit)) };
}

export function getPublication(userId: string, id: string): PublicationDetail | null {
  return (getDb().prepare(`${DETAIL_SELECT} WHERE p.id = ? AND p.user_id = ?`).get(id, userId) as PublicationDetail) || null;
}

export function publicationEvents(publicationId: string): { id: string; level: string; message: string; created_at: string; meta_json: string | null }[] {
  return getDb()
    .prepare("SELECT id, level, message, created_at, meta_json FROM publication_events WHERE publication_id = ? ORDER BY created_at DESC")
    .all(publicationId) as { id: string; level: string; message: string; created_at: string; meta_json: string | null }[];
}

export function cancelPublication(userId: string, id: string): void {
  const db = getDb();
  const pub = db.prepare("SELECT * FROM publications WHERE id = ? AND user_id = ?").get(id, userId) as
    | { id: string; status: string; container_id: string | null }
    | undefined;
  if (!pub) throw new HttpError(404, "Publicação não encontrada.");
  if (["published", "canceled"].includes(pub.status)) throw new HttpError(409, "Esta publicação não pode ser cancelada.");
  if (pub.status === "processing") throw new HttpError(409, "A publicação está em processamento na Meta e não pode ser cancelada com segurança.");
  db.prepare(
    "UPDATE publications SET status = 'canceled', idempotency_key = idempotency_key || ':canceled:' || id, locked_at = NULL, next_attempt_at = NULL, updated_at = ? WHERE id = ?",
  ).run(nowIso(), id);
  db.prepare("INSERT INTO publication_events (id, publication_id, level, message, created_at) VALUES (?, ?, 'info', 'Publicação cancelada pelo usuário.', ?)").run(
    newId(),
    id,
    nowIso(),
  );
  logAction({ userId, action: "publication.canceled", message: "Publicação cancelada.", entityType: "publication", entityId: id });
}

export function retryPublication(userId: string, id: string, mode: "retry" | "requeue" = "retry"): void {
  const db = getDb();
  const pub = db.prepare("SELECT * FROM publications WHERE id = ? AND user_id = ?").get(id, userId) as
    | { id: string; status: string; published_at: string | null; remote_media_id: string | null }
    | undefined;
  if (!pub) throw new HttpError(404, "Publicação não encontrada.");
  if (pub.status === "published" || pub.remote_media_id) throw new HttpError(409, "Esta publicação já foi concluída.");
  if (pub.status === "processing") throw new HttpError(409, "Publicação em processamento. Aguarde a conclusão.");
  if (!["failed", "canceled", "scheduled", "queued"].includes(pub.status)) throw new HttpError(409, "Status não permite reenfileirar.");
  const now = nowIso();
  db.prepare(
    `UPDATE publications SET status = 'queued', scheduled_at = ?, next_attempt_at = ?, attempts = 0, requires_review = 0,
     last_error = NULL, error_code = NULL, container_id = NULL, container_created_at = NULL, publish_attempted_at = NULL,
     locked_at = NULL, lock_owner = NULL, updated_at = ? WHERE id = ?`,
  ).run(now, now, now, id);
  db.prepare("INSERT INTO publication_events (id, publication_id, level, message, created_at) VALUES (?, ?, 'info', ?, ?)").run(
    newId(),
    id,
    mode === "retry" ? "Nova tentativa solicitada pelo usuário." : "Publicação reenfileirada para agora.",
    now,
  );
  logAction({ userId, action: "publication.retried", message: "Publicação reenfileirada.", entityType: "publication", entityId: id });
}

export function reschedulePublication(
  userId: string,
  id: string,
  patch: { scheduledAt?: string; caption?: string; hashtags?: string },
): PublicationDetail {
  const db = getDb();
  const pub = db.prepare("SELECT * FROM publications WHERE id = ? AND user_id = ?").get(id, userId) as
    | { id: string; status: string; scheduled_at: string; caption: string; hashtags: string }
    | undefined;
  if (!pub) throw new HttpError(404, "Publicação não encontrada.");
  if (["published", "processing"].includes(pub.status)) throw new HttpError(409, "Publicação concluída ou em processamento não pode ser editada.");
  const nextAt = patch.scheduledAt ?? pub.scheduled_at;
  const status = new Date(nextAt).getTime() <= Date.now() + 60_000 ? "queued" : "scheduled";
  db.prepare(
    "UPDATE publications SET scheduled_at = ?, caption = ?, hashtags = ?, status = ?, next_attempt_at = ?, locked_at = NULL, updated_at = ? WHERE id = ?",
  ).run(
    nextAt,
    patch.caption ?? pub.caption,
    patch.hashtags ?? pub.hashtags,
    status,
    status === "queued" ? nowIso() : nextAt,
    nowIso(),
    id,
  );
  db.prepare("INSERT INTO publication_events (id, publication_id, level, message, created_at) VALUES (?, ?, 'info', ?, ?)").run(
    newId(),
    id,
    patch.scheduledAt ? `Reagendada para ${patch.scheduledAt}.` : "Legenda/hashtags atualizadas.",
    nowIso(),
  );
  return getPublication(userId, id)!;
}

/* ─── Fila / processamento ──────────────────────────────────────────────── */

interface ClaimedPublication extends PublicationDetail {
  file_key: string;
  thumb_key: string | null;
  video_is_demo: number;
  account_is_demo: number;
  account_status: string;
  ig_user_id: string;
  access_token_encrypted: string | null;
  publish_attempted_at: string | null;
  container_created_at: string | null;
}

function detailWithSecrets(id: string): ClaimedPublication | null {
  return getDb()
    .prepare(
      `SELECT p.*, v.title AS video_title, v.thumb_key AS video_thumb_key, v.duration_sec AS video_duration_sec,
        v.file_key, v.is_demo AS video_is_demo, v.thumb_key,
        a.username AS account_username, a.profile_picture_url AS account_avatar, a.is_demo AS account_is_demo,
        a.status AS account_status, a.ig_user_id, a.access_token_encrypted
       FROM publications p JOIN videos v ON v.id = p.video_id JOIN instagram_accounts a ON a.id = p.account_id
       WHERE p.id = ?`,
    )
    .get(id) as ClaimedPublication | null;
}

function addEvent(publicationId: string, message: string, level: "info" | "warn" | "error" = "info", meta?: unknown): void {
  try {
    getDb()
      .prepare("INSERT INTO publication_events (id, publication_id, level, message, meta_json, created_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run(newId(), publicationId, level, message, meta ? JSON.stringify(meta) : null, nowIso());
  } catch {
    /* não interrompe a fila por falha de log */
  }
}

function claimDue(limit: number, owner: string): string[] {
  const db = getDb();
  const now = nowIso();
  const staleCutoff = new Date(Date.now() - 2 * 60_000).toISOString();
  // Um contêiner em processamento na Meta pode levar até 30 min. Enquanto isso,
  // nenhuma outra publicação da mesma conta deve ser enviada, para evitar dois
  // downloads/processamentos simultâneos e falsos erros 2207077.
  const containerCutoff = new Date(Date.now() - 31 * 60_000).toISOString();
  const claim = db.transaction(() => {
    const rows = db
      .prepare(
        `SELECT id FROM (
           SELECT p.id, p.priority, p.scheduled_at,
             ROW_NUMBER() OVER (PARTITION BY p.account_id ORDER BY p.priority DESC, p.scheduled_at ASC) AS rn
           FROM publications p
           WHERE p.status IN ('scheduled','queued','processing')
             AND ((p.status = 'processing' AND COALESCE(p.next_attempt_at, p.scheduled_at) <= ?)
               OR (p.status IN ('scheduled','queued') AND p.scheduled_at <= ? AND (p.next_attempt_at IS NULL OR p.next_attempt_at <= ?)))
             AND (p.locked_at IS NULL OR p.locked_at < ?)
             AND NOT EXISTS (
               SELECT 1 FROM publications p2 WHERE p2.account_id = p.account_id AND p2.id <> p.id
               AND p2.status = 'processing'
               AND (
                 (p2.locked_at IS NOT NULL AND p2.locked_at > ?)
                 OR (p2.container_id IS NOT NULL AND COALESCE(p2.container_created_at, p2.updated_at) > ?)
               )
             )
         ) WHERE rn = 1
         ORDER BY priority DESC, scheduled_at ASC LIMIT ?`,
      )
      .all(now, now, now, staleCutoff, staleCutoff, containerCutoff, limit) as { id: string }[];
    const ids: string[] = [];
    for (const row of rows) {
      const res = db
        .prepare(
          `UPDATE publications SET locked_at = ?, lock_owner = ?, status = 'processing', updated_at = ?
           WHERE id = ? AND (locked_at IS NULL OR locked_at < ?)`,
        )
        .run(now, owner, now, row.id, staleCutoff);
      if (res.changes === 1) ids.push(row.id);
    }
    return ids;
  });
  return claim();
}

function failPublication(
  pub: ClaimedPublication,
  options: { code: string; message: string; retryable: boolean; requiresReview?: boolean; requiresReauth?: boolean; clearContainer?: boolean },
): "retry" | "failed" {
  const db = getDb();
  const now = nowIso();
  const fresh = db.prepare("SELECT attempts, max_attempts FROM publications WHERE id = ?").get(pub.id) as
    | { attempts: number; max_attempts: number }
    | undefined;
  const attempts = fresh?.attempts ?? pub.attempts;
  const maxAttempts = fresh?.max_attempts ?? pub.max_attempts;
  const shouldRetry = options.retryable && attempts < maxAttempts && !options.requiresReview;
  if (options.requiresReauth) {
    db.prepare("UPDATE instagram_accounts SET status = 'needs_reauth', last_error = ?, updated_at = ? WHERE id = ?").run(options.message, now, pub.account_id);
    notify({
      userId: pub.user_id,
      type: "error",
      title: `Reautorização necessária: @${pub.account_username}`,
      message: options.message,
      dedupeMinutes: 180,
    });
  }
  db.prepare(
    `UPDATE publications SET status = ?, last_error = ?, error_code = ?, requires_review = ?, next_attempt_at = ?, locked_at = NULL,
     lock_owner = NULL, container_id = ?, container_created_at = ?, updated_at = ? WHERE id = ?`,
  ).run(
    shouldRetry ? "scheduled" : "failed",
    options.message,
    options.code,
    options.requiresReview ? 1 : 0,
    shouldRetry ? nextRetryIso(attempts) : null,
    options.clearContainer ? null : pub.container_id,
    options.clearContainer ? null : pub.container_created_at,
    now,
    pub.id,
  );
  addEvent(pub.id, shouldRetry ? `Falha temporária: ${options.message} Nova tentativa em ${retryDelayMinutes(attempts)} min.` : `Falhou: ${options.message}`, "error", { code: options.code });
  logAction({
    userId: pub.user_id,
    action: shouldRetry ? "publication.retry_scheduled" : "publication.failed",
    message: `${shouldRetry ? "Nova tentativa agendada" : "Publicação falhou"}: ${options.message}`,
    level: "error",
    entityType: "publication",
    entityId: pub.id,
    meta: { code: options.code, attempts },
  });
  if (!shouldRetry) {
    notify({
      userId: pub.user_id,
      type: "error",
      title: `Falha ao publicar em @${pub.account_username}`,
      message: options.message,
      dedupeMinutes: 30,
    });
  }
  return shouldRetry ? "retry" : "failed";
}

function deferForSpacing(pub: ClaimedPublication, reason: string, untilIso: string): "deferred" {
  const db = getDb();
  const now = nowIso();
  db.prepare(
    `UPDATE publications SET status = 'scheduled', scheduled_at = ?, next_attempt_at = ?, locked_at = NULL, lock_owner = NULL,
     last_error = ?, error_code = 'rate_spacing', updated_at = ? WHERE id = ?`,
  ).run(untilIso, untilIso, reason, now, pub.id);
  addEvent(pub.id, `Reagendada automaticamente: ${reason}`, "warn");
  logAction({
    userId: pub.user_id,
    action: "publication.deferred",
    message: reason,
    level: "warn",
    entityType: "publication",
    entityId: pub.id,
  });
  return "deferred";
}

function nextDaySameLocalTime(): string {
  const time = formatInTimeZone(new Date(), APP_TIMEZONE, "HH:mm");
  const day = addDaysKey(todayKey(), 1);
  return fromZonedTime(`${day}T${time}:00`, APP_TIMEZONE).toISOString();
}

async function processOne(id: string): Promise<"published" | "failed" | "waiting" | "deferred" | "retry"> {
  const pub = detailWithSecrets(id);
  if (!pub) return "failed";
  if (!["processing", "scheduled", "queued"].includes(pub.status)) {
    getDb().prepare("UPDATE publications SET locked_at = NULL, lock_owner = NULL WHERE id = ?").run(id);
    return "waiting";
  }
  const db = getDb();
  const now = nowIso();

  if (pub.account_is_demo) {
    if (pub.video_is_demo === 0) {
      return failPublication(pub, {
        code: "demo_mix",
        message: "Esta conta é DEMO e só aceita vídeos DEMO. Nada foi enviado à Meta.",
        retryable: false,
      });
    }
    const demoMediaId = `demo_${pub.id.slice(0, 8)}`;
    db.prepare(
      `UPDATE publications SET status = 'published', remote_media_id = ?, published_at = ?, attempts = attempts + 1,
       last_error = NULL, error_code = NULL, requires_review = 0, locked_at = NULL, lock_owner = NULL, next_attempt_at = NULL,
       container_id = NULL, container_created_at = NULL, publish_attempted_at = NULL, updated_at = ? WHERE id = ?`,
    ).run(demoMediaId, now, now, pub.id);
    db.prepare("UPDATE instagram_accounts SET last_published_at = ?, updated_at = ? WHERE id = ?").run(now, now, pub.account_id);
    db.prepare(
      "INSERT INTO publication_events (id, publication_id, level, message, created_at) VALUES (?, ?, 'info', ?, ?)",
    ).run(newId(), pub.id, "Publicação SIMULADA (conta DEMO). Nada foi enviado ao Instagram.", now);
    logAction({
      userId: pub.user_id,
      action: "publication.demo_published",
      message: `Simulação concluída para @${pub.account_username} (DEMO).`,
      entityType: "publication",
      entityId: pub.id,
      meta: { demo: true },
    });
    return "published";
  }

  if (pub.video_is_demo) {
    return failPublication(pub, {
      code: "demo_video",
      message: "Este vídeo é DEMO e não pode ser publicado em uma conta real.",
      retryable: false,
    });
  }

  const account = getAccount(pub.user_id, pub.account_id);
  if (!account) return failPublication(pub, { code: "account_missing", message: "Conta removida.", retryable: false });
  if (account.status === "disconnected") {
    return failPublication(pub, { code: "account_disconnected", message: "Conta desconectada.", retryable: false });
  }
  if (account.status === "needs_reauth") {
    return failPublication(pub, { code: "account_needs_reauth", message: "Conta precisa de nova autorização da Meta.", retryable: false, requiresReauth: true });
  }
  if (!pub.access_token_encrypted) {
    return failPublication(pub, { code: "missing_token", message: "Autorização ausente. Reconecte a conta.", retryable: false, requiresReauth: true });
  }
  if (account.token_expires_at && new Date(account.token_expires_at).getTime() < Date.now()) {
    return failPublication(pub, { code: "token_expired", message: "Autorização expirada. Reconecte a conta.", retryable: false, requiresReauth: true });
  }
  if (!getMetaConfig().configured) {
    return failPublication(pub, {
      code: "meta_not_configured",
      message: "Integração Meta não configurada. Defina META_APP_ID e META_APP_SECRET e reconecte a conta.",
      retryable: false,
    });
  }
  const mediaProvider = publicMediaProvider();
  if (mediaProvider === "none" || (mediaProvider === "url" && !hasPublicMediaBase())) {
    return failPublication(pub, {
      code: "media_not_public",
      message: "Configure PUBLIC_MEDIA_BASE_URL (HTTPS público) ou Supabase Storage para a Meta baixar o vídeo.",
      retryable: false,
    });
  }

  const settings = getUserSettings(pub.user_id);
  let token: string;
  try {
    token = await decryptSecret(pub.access_token_encrypted);
  } catch {
    return failPublication(pub, { code: "token_decrypt_failed", message: "Não foi possível ler o token. Reconecte a conta.", retryable: false, requiresReauth: true });
  }

  const publishedLast24h = (
    db.prepare("SELECT COUNT(*) c FROM publications WHERE account_id = ? AND status = 'published' AND published_at > ?").get(
      pub.account_id,
      new Date(Date.now() - 86400_000).toISOString(),
    ) as { c: number }
  ).c;
  if (publishedLast24h >= settings.posting_limit_24h && !pub.container_id) {
    const until = nextDaySameLocalTime();
    notify({
      userId: pub.user_id,
      type: "warning",
      title: `Limite diário de @${pub.account_username}`,
      message: `A publicação foi movida para ${new Date(until).toLocaleString("pt-BR")} (limite de ${settings.posting_limit_24h}/24h).`,
      dedupeMinutes: 60,
    });
    return deferForSpacing(pub, `limite de ${settings.posting_limit_24h} publicações em 24h atingido`, until);
  }

  const lastPublished = (
    db.prepare("SELECT MAX(published_at) p FROM publications WHERE account_id = ? AND status = 'published'").get(pub.account_id) as { p: string | null }
  ).p;
  if (!pub.container_id && lastPublished) {
    const gapMs = Date.now() - new Date(lastPublished).getTime();
    if (gapMs < settings.min_interval_minutes * 60_000) {
      const until = new Date(new Date(lastPublished).getTime() + settings.min_interval_minutes * 60_000).toISOString();
      return deferForSpacing(pub, `intervalo mínimo de ${settings.min_interval_minutes} min entre publicações`, until);
    }
  }

  const dbPub = db.prepare("SELECT attempts, max_attempts FROM publications WHERE id = ?").get(pub.id) as { attempts: number; max_attempts: number };
  if (!pub.container_id && dbPub.attempts >= dbPub.max_attempts) {
    return failPublication(pub, {
      code: "max_attempts",
      message: `Limite de ${dbPub.max_attempts} tentativas atingido. Revise o erro e tente novamente.`,
      retryable: false,
      requiresReview: true,
    });
  }

  const video = { id: pub.video_id, file_key: pub.file_key, thumb_key: pub.thumb_key };
  let publishStage = false;

  try {
    let containerId = pub.container_id;
    if (!containerId) {
      const normalized = await ensureReelsCompatible(pub.video_id, pub.file_key);
      if (normalized.changed) {
        addEvent(pub.id, "Vídeo ajustado automaticamente para o formato de Reels (9:16, H.264/AAC).");
      }
      const videoUrl = await publicMediaUrl(video, "video");
      let coverUrl: string | null = null;
      try {
        if (pub.thumb_key) coverUrl = await publicMediaUrl(video, "thumb");
      } catch {
        coverUrl = null;
      }
      const caption = combineCaption(pub.caption, pub.hashtags);
      const container = await createReelContainer(pub.ig_user_id, token, { videoUrl, caption, coverUrl });
      containerId = container.id;
      const nextCheck = new Date(Date.now() + 30_000).toISOString();
      db.prepare(
        `UPDATE publications SET container_id = ?, container_created_at = ?, attempts = attempts + 1, status = 'processing',
         next_attempt_at = ?, locked_at = NULL, lock_owner = NULL, last_error = NULL, error_code = NULL, updated_at = ? WHERE id = ?`,
      ).run(containerId, now, nextCheck, now, pub.id);
      addEvent(pub.id, `Contêiner de mídia criado na Meta (${containerId}). Aguardando processamento do vídeo.`);
      logAction({ userId: pub.user_id, action: "publication.container_created", message: "Contêiner criado.", entityType: "publication", entityId: pub.id, meta: { containerId } });
      return "waiting";
    }

    const status = await getContainerStatus(containerId, token);
    if (status.status_code === "ERROR" || status.status_code === "EXPIRED") {
      db.prepare(
        "UPDATE publications SET container_id = NULL, container_created_at = NULL, publish_attempted_at = NULL, updated_at = ? WHERE id = ?",
      ).run(now, pub.id);
      return failPublication(pub, {
        code: `container_${status.status_code.toLowerCase()}`,
        message: `A Meta não conseguiu processar o vídeo: ${status.status || status.status_code}. Verifique formato (MP4 H.264/AAC) e duração.`,
        retryable: true,
        clearContainer: true,
      });
    }
    if (status.status_code === "PUBLISHED" && !pub.remote_media_id) {
      return failPublication(pub, {
        code: "container_already_published",
        message: "A Meta indica que este contêiner já foi publicado, mas não há ID registrado. Verifique o perfil antes de tentar novamente.",
        retryable: false,
        requiresReview: true,
      });
    }
    if (status.status_code !== "FINISHED") {
      if (pub.container_created_at && Date.now() - new Date(pub.container_created_at).getTime() > 30 * 60_000) {
        return failPublication(pub, {
          code: "container_timeout",
          message: "A Meta não terminou de processar o vídeo em 30 minutos. Tente novamente ou use outro arquivo.",
          retryable: true,
          clearContainer: true,
        });
      }
      db.prepare("UPDATE publications SET next_attempt_at = ?, locked_at = NULL, lock_owner = NULL, updated_at = ? WHERE id = ?").run(
        new Date(Date.now() + 30_000).toISOString(),
        now,
        pub.id,
      );
      addEvent(pub.id, `A Meta ainda está processando o vídeo (${status.status_code}).`);
      return "waiting";
    }

    if (pub.publish_attempted_at) {
      return failPublication(pub, {
        code: "publish_unconfirmed",
        message: "Uma tentativa anterior de publicação pode ter sido concluída. Confira o perfil do Instagram antes de reenviar para evitar duplicidade.",
        retryable: false,
        requiresReview: true,
      });
    }

    // Confere espaçamento e cota imediatamente antes de publicar de verdade.
    const lastPub = (
      db.prepare("SELECT MAX(published_at) p FROM publications WHERE account_id = ? AND status = 'published'").get(pub.account_id) as { p: string | null }
    ).p;
    if (lastPub && Date.now() - new Date(lastPub).getTime() < settings.min_interval_minutes * 60_000) {
      const until = new Date(new Date(lastPub).getTime() + settings.min_interval_minutes * 60_000).toISOString();
      db.prepare("UPDATE publications SET status = 'processing', next_attempt_at = ?, locked_at = NULL, lock_owner = NULL, updated_at = ? WHERE id = ?").run(
        until,
        now,
        pub.id,
      );
      addEvent(pub.id, `Vídeo pronto; publicação aguarda o intervalo mínimo de ${settings.min_interval_minutes} min.`, "warn");
      return "waiting";
    }

    db.prepare("UPDATE publications SET publish_attempted_at = ?, updated_at = ? WHERE id = ?").run(now, now, pub.id);
    publishStage = true;
    const published = await publishContainer(pub.ig_user_id, token, containerId);
    const permalink = await getMediaPermalink(published.id, token);
    db.prepare(
      `UPDATE publications SET status = 'published', remote_media_id = ?, permalink = ?, published_at = ?, attempts = attempts + 1,
       last_error = NULL, error_code = NULL, requires_review = 0, locked_at = NULL, lock_owner = NULL, next_attempt_at = NULL,
       publish_attempted_at = NULL, updated_at = ? WHERE id = ?`,
    ).run(published.id, permalink, now, now, pub.id);
    db.prepare("UPDATE instagram_accounts SET last_published_at = ?, updated_at = ? WHERE id = ?").run(now, now, pub.account_id);
    addEvent(pub.id, `Publicado na Meta com sucesso (media ${published.id}).${permalink ? ` ${permalink}` : ""}`);
    logAction({
      userId: pub.user_id,
      action: "publication.published",
      message: `Publicado em @${pub.account_username}.`,
      entityType: "publication",
      entityId: pub.id,
      meta: { mediaId: published.id, permalink },
    });
    return "published";
  } catch (error) {
    if (error instanceof PublicMediaError) {
      return failPublication(pub, { code: "media_not_public", message: error.message, retryable: false });
    }
    const info = metaErrorInfo(error);
    // Só existe risco de duplicidade quando o erro aconteceu durante media_publish
    // e não recebemos uma resposta definitiva da Meta.
    const uncertain =
      publishStage &&
      (!(error instanceof MetaApiError) || (error as MetaApiError).code === undefined || (error as MetaApiError).status >= 500);
    if (!uncertain) {
      db.prepare("UPDATE publications SET publish_attempted_at = NULL WHERE id = ?").run(pub.id);
    }
    return failPublication(pub, {
      code: uncertain ? "publish_unconfirmed" : info.code,
      message: uncertain
        ? "Não foi possível confirmar se a Meta concluiu a publicação. Confira o perfil antes de reenviar para evitar duplicidade."
        : info.message,
      retryable: uncertain ? false : info.retryable,
      requiresReauth: info.requiresReauth,
      requiresReview: uncertain,
    });
  } finally {
    db.prepare("UPDATE publications SET locked_at = NULL, lock_owner = NULL WHERE id = ? AND status <> 'processing'").run(pub.id);
  }
}

export interface ProcessQueueResult {
  processed: number;
  published: number;
  failed: number;
  deferred: number;
  waiting: number;
  retry: number;
  details: string[];
}

export async function processQueue(options: { limit?: number; owner?: string } = {}): Promise<ProcessQueueResult> {
  const owner = options.owner || `worker:${process.pid}:${Date.now()}`;
  const limit = Math.min(Math.max(options.limit ?? 3, 1), 20);
  const ids = claimDue(limit, owner);
  const result: ProcessQueueResult = { processed: 0, published: 0, failed: 0, deferred: 0, waiting: 0, retry: 0, details: [] };
  for (const id of ids) {
    result.processed++;
    try {
      const outcome = await processOne(id);
      if (outcome === "published") result.published++;
      else if (outcome === "failed") result.failed++;
      else if (outcome === "deferred") result.deferred++;
      else if (outcome === "retry") result.retry++;
      else result.waiting++;
      result.details.push(`${id.slice(0, 8)}:${outcome}`);
    } catch (error) {
      result.failed++;
      result.details.push(`${id.slice(0, 8)}:exception`);
      console.error(`[queue] erro inesperado em ${id}:`, error);
      getDb()
        .prepare(
          "UPDATE publications SET status = 'failed', requires_review = 1, last_error = ?, error_code = 'unexpected_error', locked_at = NULL, lock_owner = NULL, updated_at = ? WHERE id = ?",
        )
        .run(error instanceof Error ? error.message : "Erro inesperado", nowIso(), id);
    }
  }
  return result;
}

export async function syncMetricsForPublication(publicationId: string, token: string): Promise<void> {
  const db = getDb();
  const pub = db.prepare("SELECT * FROM publications WHERE id = ?").get(publicationId) as
    | { id: string; user_id: string; account_id: string; remote_media_id: string | null; is_demo: number }
    | undefined;
  if (!pub?.remote_media_id || pub.is_demo) return;
  const insights = await getMediaInsights(pub.remote_media_id, token);
  db.prepare(
    `INSERT INTO metrics (id, user_id, account_id, publication_id, remote_media_id, captured_at, views, reach, likes, comments,
      shares, saved, interactions, source, raw_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'api', ?)`,
  ).run(
    newId(),
    pub.user_id,
    pub.account_id,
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
}
