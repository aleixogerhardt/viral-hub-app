import { getDb, newId, nowIso, parseJson } from "./db";
import { HttpError } from "./http";
import { createPublications, type BatchItem, preflightBatch } from "./publications";
import { computeIdempotencyKey } from "./queue-policy";
import { getAccount } from "./accounts";
import { getUserSettings } from "./settings";
import { fromZonedTime } from "date-fns-tz";
import { addDaysKey, dayOfWeek, todayKey } from "./time";
import { getMetaConfig, hasPublicMediaBase } from "./meta/config";
import { publicMediaProvider } from "./media";
import { logAction, notify } from "./activity";
import { findScheduleConflicts } from "./queue-policy";
import type { AutoPlan, Video } from "./types";

export interface PlanInput {
  name: string;
  accountIds: string[];
  categoryId?: string | null;
  videosPerDay: number;
  times: string[];
  weekdays: number[];
  startDate: string;
  endDate?: string | null;
  includeUsed: boolean;
  baseCaption: string;
  hashtags: string;
  active: boolean;
}

export interface PlanSlot {
  scheduledAt: string;
  dayKey: string;
  time: string;
  accountId: string;
  username: string;
  videoId: string;
  videoTitle: string;
  thumbKey: string | null;
  caption: string;
  hashtags: string;
}

export interface PlanPreview {
  slots: PlanSlot[];
  byDay: { dayKey: string; count: number }[];
  byAccount: { accountId: string; username: string; count: number }[];
  warnings: string[];
  videosAvailable: number;
  daysCovered: number;
}

export function rowToPlan(row: AutoPlan): PlanInput {
  return {
    name: row.name,
    accountIds: parseJson<string[]>(row.account_ids_json, []),
    categoryId: row.category_id,
    videosPerDay: row.videos_per_day,
    times: parseJson<string[]>(row.times_json, []),
    weekdays: parseJson<number[]>(row.weekdays_json, [0, 1, 2, 3, 4, 5, 6]),
    startDate: row.start_date,
    endDate: row.end_date,
    includeUsed: !!row.include_used,
    baseCaption: row.base_caption,
    hashtags: row.hashtags,
    active: !!row.active,
  };
}

export function listPlans(userId: string): AutoPlan[] {
  return getDb().prepare("SELECT * FROM auto_plans WHERE user_id = ? ORDER BY created_at DESC").all(userId) as AutoPlan[];
}

export function getPlan(userId: string, id: string): AutoPlan | null {
  return (getDb().prepare("SELECT * FROM auto_plans WHERE id = ? AND user_id = ?").get(id, userId) as AutoPlan) || null;
}

export function createPlan(userId: string, input: PlanInput): AutoPlan {
  const db = getDb();
  validatePlanInput(userId, input);
  const id = newId();
  const now = nowIso();
  db.prepare(
    `INSERT INTO auto_plans (id, user_id, name, account_ids_json, category_id, videos_per_day, times_json, weekdays_json,
      start_date, end_date, timezone, active, include_used, base_caption, hashtags, last_generated_date, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'America/Sao_Paulo', ?, ?, ?, ?, NULL, ?, ?)`,
  ).run(
    id,
    userId,
    input.name,
    JSON.stringify(input.accountIds),
    input.categoryId || null,
    input.videosPerDay,
    JSON.stringify(input.times),
    JSON.stringify(input.weekdays),
    input.startDate,
    input.endDate || null,
    input.active ? 1 : 0,
    input.includeUsed ? 1 : 0,
    input.baseCaption,
    input.hashtags,
    now,
    now,
  );
  logAction({ userId, action: "plan.created", message: `Fila automática "${input.name}" criada.`, entityType: "plan", entityId: id });
  return getPlan(userId, id)!;
}

export function updatePlan(userId: string, id: string, patch: Partial<PlanInput>): AutoPlan {
  const existing = getPlan(userId, id);
  if (!existing) throw new HttpError(404, "Fila automática não encontrada.");
  const current = rowToPlan(existing);
  const merged: PlanInput = { ...current, ...patch };
  validatePlanInput(userId, merged);
  getDb()
    .prepare(
      `UPDATE auto_plans SET name = ?, account_ids_json = ?, category_id = ?, videos_per_day = ?, times_json = ?, weekdays_json = ?,
       start_date = ?, end_date = ?, active = ?, include_used = ?, base_caption = ?, hashtags = ?, updated_at = ? WHERE id = ? AND user_id = ?`,
    )
    .run(
      merged.name,
      JSON.stringify(merged.accountIds),
      merged.categoryId || null,
      merged.videosPerDay,
      JSON.stringify(merged.times),
      JSON.stringify(merged.weekdays),
      merged.startDate,
      merged.endDate || null,
      merged.active ? 1 : 0,
      merged.includeUsed ? 1 : 0,
      merged.baseCaption,
      merged.hashtags,
      nowIso(),
      id,
      userId,
    );
  return getPlan(userId, id)!;
}

export function deletePlan(userId: string, id: string): void {
  const db = getDb();
  const plan = getPlan(userId, id);
  if (!plan) throw new HttpError(404, "Fila automática não encontrada.");
  db.prepare("DELETE FROM auto_plans WHERE id = ? AND user_id = ?").run(id, userId);
  logAction({ userId, action: "plan.deleted", message: `Fila automática "${plan.name}" removida.`, entityType: "plan", entityId: id });
}

function validatePlanInput(userId: string, input: PlanInput): void {
  if (!input.accountIds.length) throw new HttpError(400, "Selecione ao menos uma conta.");
  for (const accountId of input.accountIds) {
    const account = getAccount(userId, accountId);
    if (!account) throw new HttpError(400, "Conta inválida na fila.");
    if (account.status === "disconnected") throw new HttpError(400, `A conta @${account.username} está desconectada.`);
  }
  if (!input.times.length) throw new HttpError(400, "Informe ao menos um horário.");
  if (!input.weekdays.length) throw new HttpError(400, "Selecione ao menos um dia da semana.");
  if (input.videosPerDay > input.times.length) {
    // Permitido: usa a quantidade de horários disponível e avisa no preview.
  }
  if (input.endDate && input.endDate < input.startDate) throw new HttpError(400, "Data final anterior à inicial.");
}

export function previewPlan(userId: string, plan: AutoPlan | PlanInput, days = 7): PlanPreview {
  const input = "id" in plan ? rowToPlan(plan as AutoPlan) : (plan as PlanInput);
  const db = getDb();
  const settings = getUserSettings(userId);
  const accounts = input.accountIds
    .map((id) => getAccount(userId, id))
    .filter((a): a is NonNullable<typeof a> => !!a);
  const warnings: string[] = [];
  if (!accounts.length) warnings.push("Nenhuma conta válida selecionada.");
  const disconnected = accounts.filter((a) => a.status !== "connected");
  if (disconnected.length) warnings.push(`Contas com conexão pendente: ${disconnected.map((a) => `@${a.username}`).join(", ")}.`);
  if (accounts.some((a) => !a.is_demo) && !getMetaConfig().configured) {
    warnings.push("A integração Meta não está configurada: publicações reais não serão concluídas até configurar.");
  }
  if (accounts.some((a) => !a.is_demo) && !hasPublicMediaBase() && publicMediaProvider() === "none") {
    warnings.push("Armazenamento público não configurado; a Meta não conseguirá baixar os vídeos.");
  }
  if (accounts.some((a) => a.is_demo)) warnings.push("Contas DEMO serão simuladas, sem envio à Meta.");

  let query = `SELECT v.* FROM videos v WHERE v.user_id = ? AND v.status = 'ready'`;
  const params: unknown[] = [userId];
  if (input.categoryId) {
    query += " AND v.category_id = ?";
    params.push(input.categoryId);
  }
  if (!input.includeUsed) {
    query += " AND NOT EXISTS (SELECT 1 FROM publications p WHERE p.video_id = v.id AND p.status <> 'canceled')";
  }
  query += " ORDER BY v.created_at ASC";
  const available = db.prepare(query).all(...params) as Video[];
  if (available.length === 0) warnings.push("Nenhum vídeo disponível com os filtros atuais. Adicione vídeos à biblioteca.");

  const times = [...input.times].sort().slice(0, Math.max(1, input.videosPerDay));
  if (input.videosPerDay > input.times.length) {
    warnings.push(`Foram configurados ${input.times.length} horário(s) para ${input.videosPerDay} vídeos/dia; serão usados até ${input.times.length} por dia.`);
  }
  const slots: PlanSlot[] = [];
  const today = todayKey();
  let day = input.startDate > today ? input.startDate : today;
  let daysCovered = 0;
  let videoIndex = 0;
  let accountIndex = 0;
  const maxDays = 120;

  for (let step = 0; step < maxDays && daysCovered < days; step++) {
    if (input.endDate && day > input.endDate) break;
    if (input.weekdays.includes(dayOfWeek(day))) {
      const now = Date.now();
      for (const time of times) {
        const scheduledAt = fromZonedTime(`${day}T${time}:00`, "America/Sao_Paulo").toISOString();
        if (new Date(scheduledAt).getTime() < now + 60_000) continue;
        if (videoIndex >= available.length) break;
        const video = available[videoIndex];
        const account = accounts[accountIndex % accounts.length];
        if (!account) break;
        videoIndex++;
        accountIndex++;
        slots.push({
          scheduledAt,
          dayKey: day,
          time,
          accountId: account.id,
          username: account.username,
          videoId: video.id,
          videoTitle: video.title,
          thumbKey: video.thumb_key,
          caption: input.baseCaption
            .replaceAll("{{conta}}", `@${account.username}`)
            .replaceAll("{{video}}", video.title),
          hashtags: input.hashtags,
        });
      }
      if (times.length && videoIndex >= available.length) {
        warnings.push("Os vídeos disponíveis terminaram antes do período completo.");
        break;
      }
      daysCovered++;
    }
    day = addDaysKey(day, 1);
  }

  const byDayMap = new Map<string, number>();
  const byAccountMap = new Map<string, number>();
  for (const slot of slots) {
    byDayMap.set(slot.dayKey, (byDayMap.get(slot.dayKey) || 0) + 1);
    byAccountMap.set(slot.accountId, (byAccountMap.get(slot.accountId) || 0) + 1);
  }
  const conflicts = findScheduleConflicts(slots, settings.min_interval_minutes);
  if (conflicts.length) warnings.push(`Há horários abaixo do intervalo mínimo de ${settings.min_interval_minutes} min; a fila vai espaçar automaticamente.`);
  for (const account of accounts) {
    const count = byAccountMap.get(account.id) || 0;
    if (count > 0) {
      const daysCount = Math.max(1, byDayMap.size);
      if (count / daysCount > settings.posting_limit_24h) {
        warnings.push(`@${account.username} pode exceder o limite diário de ${settings.posting_limit_24h}.`);
      }
    }
  }

  return {
    slots,
    byDay: [...byDayMap.entries()].map(([dayKey, count]) => ({ dayKey, count })),
    byAccount: accounts.map((a) => ({ accountId: a.id, username: a.username, count: byAccountMap.get(a.id) || 0 })),
    warnings,
    videosAvailable: available.length,
    daysCovered,
  };
}

export function generatePlanPublications(
  userId: string,
  planId: string,
  days = 7,
): { created: number; skipped: number; errors: string[] } {
  const db = getDb();
  const plan = getPlan(userId, planId);
  if (!plan) throw new HttpError(404, "Fila automática não encontrada.");
  const preview = previewPlan(userId, plan, days);
  const existing = new Set(
    (db.prepare("SELECT idempotency_key FROM publications WHERE user_id = ? AND status <> 'canceled'").all(userId) as { idempotency_key: string }[]).map(
      (r) => r.idempotency_key,
    ),
  );
  const items: BatchItem[] = preview.slots
    .filter((slot) => new Date(slot.scheduledAt).getTime() > Date.now() + 2 * 60_000)
    .map((slot) => ({
      videoId: slot.videoId,
      accountId: slot.accountId,
      caption: slot.caption,
      hashtags: slot.hashtags,
      scheduledAt: slot.scheduledAt,
    }));
  if (!items.length) return { created: 0, skipped: 0, errors: preview.warnings };
  const pre = preflightBatch(userId, items);
  const blocking = pre.errors.filter((e) => e.code !== "duplicate_item");
  if (blocking.length) {
    return { created: 0, skipped: 0, errors: blocking.map((e) => e.message) };
  }
  const fresh = items.filter((item) => {
    const key = computeIdempotencyKey({ userId, videoId: item.videoId, accountId: item.accountId, scheduledAt: item.scheduledAt });
    return !existing.has(key);
  });
  if (!fresh.length) return { created: 0, skipped: items.length, errors: preview.warnings };
  const result = createPublications(userId, fresh);
  db.prepare("UPDATE auto_plans SET last_generated_date = ?, updated_at = ? WHERE id = ? AND user_id = ?").run(todayKey(), nowIso(), planId, userId);
  logAction({
    userId,
    action: "plan.generated",
    message: `Fila "${plan.name}": ${result.ids.length} publicação(ões) geradas.`,
    entityType: "plan",
    entityId: planId,
    meta: { created: result.ids.length, skipped: result.skipped },
  });
  return { created: result.ids.length, skipped: result.skipped, errors: preview.warnings };
}

export async function generateActivePlans(days = 3): Promise<{ plans: number; created: number }> {
  const db = getDb();
  const plans = db.prepare("SELECT * FROM auto_plans WHERE active = 1").all() as AutoPlan[];
  let created = 0;
  for (const plan of plans) {
    try {
      const res = generatePlanPublications(plan.user_id, plan.id, days);
      created += res.created;
    } catch (error) {
      notify({
        userId: plan.user_id,
        type: "error",
        title: `Fila automática "${plan.name}" falhou`,
        message: error instanceof Error ? error.message : "Erro ao gerar publicações.",
        dedupeMinutes: 240,
      });
    }
  }
  return { plans: plans.length, created };
}
