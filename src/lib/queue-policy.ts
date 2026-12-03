import { createHash } from "node:crypto";

/** Regras puras de fila — testáveis sem banco de dados. */

export function violatesMinInterval(publishedIso: string[], candidateIso: string, minMinutes: number): boolean {
  const candidate = new Date(candidateIso).getTime();
  const window = minMinutes * 60_000;
  return publishedIso.some((iso) => Math.abs(new Date(iso).getTime() - candidate) < window);
}

export function dailyLimitReached(publishedIn24h: number, limit: number): boolean {
  return publishedIn24h >= limit;
}

export function retryDelayMinutes(attempt: number): number {
  return Math.min(60, 2 ** Math.max(0, attempt - 1) * 5);
}

export function computeIdempotencyKey(parts: { userId: string; videoId: string; accountId: string; scheduledAt: string }): string {
  return createHash("sha256")
    .update(`${parts.userId}|${parts.videoId}|${parts.accountId}|${parts.scheduledAt}`)
    .digest("hex");
}

export function nextRetryIso(attempt: number, from = new Date()): string {
  return new Date(from.getTime() + retryDelayMinutes(attempt) * 60_000).toISOString();
}

export interface SlotInput {
  scheduledAt: string;
  accountId: string;
}

export interface ConflictSummary {
  accountId: string;
  count: number;
  minGapMinutes: number | null;
}

/** Detecta publicações no mesmo minuto ou abaixo do intervalo mínimo por conta. */
export function findScheduleConflicts(items: SlotInput[], minIntervalMinutes: number): ConflictSummary[] {
  const byAccount = new Map<string, number[]>();
  for (const item of items) {
    const arr = byAccount.get(item.accountId) || [];
    arr.push(new Date(item.scheduledAt).getTime());
    byAccount.set(item.accountId, arr);
  }
  const out: ConflictSummary[] = [];
  for (const [accountId, times] of byAccount) {
    times.sort((a, b) => a - b);
    let minGap: number | null = null;
    for (let i = 1; i < times.length; i++) {
      const gap = (times[i] - times[i - 1]) / 60_000;
      minGap = minGap === null ? gap : Math.min(minGap, gap);
    }
    if (minGap !== null && minGap < minIntervalMinutes) {
      out.push({ accountId, count: times.length, minGapMinutes: Math.round(minGap) });
    }
  }
  return out;
}

/** Hash de distribuição: detecta o mesmo vídeo em muitas contas. */
export function distributionWarnings(items: { videoId: string; accountId: string }[], accountCount: number): { videoId: string; accounts: number }[] {
  const map = new Map<string, Set<string>>();
  for (const item of items) {
    const set = map.get(item.videoId) || new Set<string>();
    set.add(item.accountId);
    map.set(item.videoId, set);
  }
  return [...map.entries()]
    .filter(([, accounts]) => accounts.size >= 3 || (accountCount > 1 && accounts.size / accountCount >= 0.75 && accounts.size >= 2))
    .map(([videoId, accounts]) => ({ videoId, accounts: accounts.size }));
}
