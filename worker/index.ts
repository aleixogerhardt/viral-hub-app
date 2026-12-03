import { loadEnv } from "../src/lib/load-env";

loadEnv();

async function main() {
  const os = await import("node:os");
  const { heartbeat, workerStatus, cleanupOldData } = await import("../src/lib/maintenance");
  const { processQueue } = await import("../src/lib/publications");
  const { syncAllAnalytics } = await import("../src/lib/analytics");
  const { generateActivePlans } = await import("../src/lib/plans");
  const { refreshExpiringMetaTokens } = await import("../src/lib/meta/refresh");
  const { getDb } = await import("../src/lib/db");

  getDb();
  const startedAt = new Date().toISOString();
  const workerId = `worker:${os.hostname()}:${process.pid}`;
  console.log(`\n◆ Viral Hub worker iniciado`);
  console.log(`  id: ${workerId}`);
  console.log(`  fila: processando publicações a cada 8s`);
  console.log(`  Ctrl+C para encerrar\n`);

  let queueRunning = false;
  let analyticsRunning = false;
  let maintenanceRunning = false;
  let stopping = false;

  const frequency = {
    analytics: 20 * 60_000,
    tokens: 60 * 60_000,
    plans: 30 * 60_000,
    cleanup: 6 * 60 * 60_000,
  };
  let lastAnalytics = 0;
  let lastTokens = 0;
  let lastPlans = 0;
  let lastCleanup = 0;

  const tickQueue = async () => {
    if (queueRunning || stopping) return;
    queueRunning = true;
    try {
      const result = await processQueue({ limit: 3, owner: workerId });
      if (result.processed > 0) {
        console.log(
          `[fila ${new Date().toLocaleTimeString("pt-BR")}] processadas=${result.processed} publicadas=${result.published} falhas=${result.failed} aguardando=${result.waiting} adiadas=${result.deferred} retry=${result.retry}`,
        );
      }
    } catch (error) {
      console.error("[fila] erro:", error);
    } finally {
      queueRunning = false;
    }
  };

  const tickAnalytics = async () => {
    if (analyticsRunning || Date.now() - lastAnalytics < frequency.analytics || stopping) return;
    analyticsRunning = true;
    try {
      const res = await syncAllAnalytics();
      if (res.accounts > 0) console.log(`[analytics] contas=${res.accounts} métricas=${res.synced} erros=${res.errors}`);
      lastAnalytics = Date.now();
    } catch (error) {
      console.error("[analytics] erro:", error);
      lastAnalytics = Date.now();
    } finally {
      analyticsRunning = false;
    }
  };

  const tickMaintenance = async () => {
    if (maintenanceRunning || stopping) return;
    maintenanceRunning = true;
    try {
      if (Date.now() - lastTokens > frequency.tokens) {
        const res = await refreshExpiringMetaTokens();
        if (res.refreshed || res.failed || res.reauth) console.log(`[tokens] renovados=${res.refreshed} falhas=${res.failed} reauth=${res.reauth}`);
        lastTokens = Date.now();
      }
      if (Date.now() - lastPlans > frequency.plans) {
        const res = await generateActivePlans(3);
        if (res.created) console.log(`[filas] ${res.created} publicação(ões) geradas por filas automáticas.`);
        lastPlans = Date.now();
      }
      if (Date.now() - lastCleanup > frequency.cleanup) {
        cleanupOldData();
        lastCleanup = Date.now();
      }
    } catch (error) {
      console.error("[manutenção] erro:", error);
    } finally {
      maintenanceRunning = false;
    }
  };

  heartbeat(workerId, startedAt);
  lastTokens = Date.now() - frequency.tokens + 60_000; // primeira checagem após 1 min
  lastPlans = Date.now() - frequency.plans + 60_000;

  await tickQueue();
  const timers = [
    setInterval(() => {
      heartbeat(workerId, startedAt);
      void tickQueue();
    }, 8_000),
    setInterval(() => {
      void tickAnalytics();
    }, 60_000),
    setInterval(() => {
      void tickMaintenance();
    }, 60_000),
  ];

  const shutdown = async () => {
    if (stopping) return;
    stopping = true;
    console.log("\n[worker] encerrando...");
    timers.forEach(clearInterval);
    await new Promise((resolve) => setTimeout(resolve, 500));
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  if (!workerStatus().online) console.warn("[worker] aviso: heartbeat não registrado.");
}

main().catch((error) => {
  console.error("[worker] falha fatal:", error);
  process.exit(1);
});
