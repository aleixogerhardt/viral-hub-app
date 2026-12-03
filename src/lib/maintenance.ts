import { getDb, nowIso } from "./db";
import { processQueue } from "./publications";
import { syncAllAnalytics } from "./analytics";
import { generateActivePlans } from "./plans";
import { refreshExpiringMetaTokens } from "./meta/refresh";

export function heartbeat(workerId: string, startedAt: string): void {
  getDb()
    .prepare(
      `INSERT INTO worker_heartbeats (worker_id, host, started_at, last_seen_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(worker_id) DO UPDATE SET last_seen_at = excluded.last_seen_at`,
    )
    .run(workerId, process.env.COMPUTERNAME || "local", startedAt, nowIso());
}

export function workerStatus(): { online: boolean; lastSeenAt: string | null; workers: number } {
  const db = getDb();
  const rows = db.prepare("SELECT last_seen_at FROM worker_heartbeats").all() as { last_seen_at: string }[];
  if (!rows.length) return { online: false, lastSeenAt: null, workers: 0 };
  const latest = rows.map((r) => r.last_seen_at).sort().at(-1) || null;
  const online = !!latest && Date.now() - new Date(latest).getTime() < 45_000;
  return { online, lastSeenAt: latest, workers: rows.length };
}

export function cleanupOldData(): void {
  const db = getDb();
  const now = new Date();
  db.prepare("DELETE FROM sessions WHERE expires_at < ?").run(now.toISOString());
  db.prepare("DELETE FROM oauth_states WHERE expires_at < ?").run(now.toISOString());
  db.prepare("DELETE FROM auth_attempts WHERE window_start < ?").run(new Date(now.getTime() - 86400_000).toISOString());
  db.prepare("DELETE FROM worker_heartbeats WHERE last_seen_at < ?").run(new Date(now.getTime() - 7 * 86400_000).toISOString());
}

export interface CronSummary {
  queue: Awaited<ReturnType<typeof processQueue>>;
  analytics?: Awaited<ReturnType<typeof syncAllAnalytics>>;
  tokens?: Awaited<ReturnType<typeof refreshExpiringMetaTokens>>;
  plans?: Awaited<ReturnType<typeof generateActivePlans>>;
  errors: string[];
}

/** Tarefas periódicas usadas pelo worker local e pelo endpoint de cron. */
export async function runCronTasks(options: { syncAnalytics?: boolean; refreshTokens?: boolean; generatePlans?: boolean } = {}): Promise<CronSummary> {
  const errors: string[] = [];
  cleanupOldData();
  const queue = await processQueue({ limit: 5, owner: "cron" });
  let analytics: CronSummary["analytics"];
  let tokens: CronSummary["tokens"];
  let plans: CronSummary["plans"];
  if (options.syncAnalytics !== false) {
    try {
      analytics = await syncAllAnalytics();
    } catch (error) {
      errors.push(error instanceof Error ? error.message : "Falha na sincronização");
    }
  }
  if (options.refreshTokens) {
    try {
      tokens = await refreshExpiringMetaTokens();
    } catch (error) {
      errors.push(error instanceof Error ? error.message : "Falha ao renovar tokens");
    }
  }
  if (options.generatePlans) {
    try {
      plans = await generateActivePlans(3);
    } catch (error) {
      errors.push(error instanceof Error ? error.message : "Falha ao gerar filas");
    }
  }
  return { queue, analytics, tokens, plans, errors };
}
