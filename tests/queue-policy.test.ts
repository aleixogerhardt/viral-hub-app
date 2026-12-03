import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  computeIdempotencyKey,
  dailyLimitReached,
  distributionWarnings,
  findScheduleConflicts,
  nextRetryIso,
  retryDelayMinutes,
  violatesMinInterval,
} from "../src/lib/queue-policy";

describe("violatesMinInterval", () => {
  const published = ["2026-01-15T12:00:00.000Z"];

  it("bloqueia candidato dentro da janela mínima", () => {
    assert.equal(violatesMinInterval(published, "2026-01-15T12:10:00.000Z", 15), true);
    assert.equal(violatesMinInterval(published, "2026-01-15T11:59:00.000Z", 15), true);
  });

  it("permite exatamente no limite e fora da janela", () => {
    assert.equal(violatesMinInterval(published, "2026-01-15T12:15:00.000Z", 15), false);
    assert.equal(violatesMinInterval(published, "2026-01-15T12:20:00.000Z", 15), false);
  });

  it("sem publicações anteriores não há conflito", () => {
    assert.equal(violatesMinInterval([], "2026-01-15T12:00:00.000Z", 15), false);
  });
});

describe("dailyLimitReached", () => {
  it("respeita o limite configurado", () => {
    assert.equal(dailyLimitReached(0, 20), false);
    assert.equal(dailyLimitReached(19, 20), false);
    assert.equal(dailyLimitReached(20, 20), true);
    assert.equal(dailyLimitReached(25, 20), true);
  });
});

describe("retryDelayMinutes / nextRetryIso", () => {
  it("aplica backoff exponencial com teto de 60 minutos", () => {
    assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map(retryDelayMinutes), [5, 5, 10, 20, 40, 60, 60]);
  });

  it("calcula a próxima tentativa a partir de uma data fixa", () => {
    const from = new Date("2026-01-15T12:00:00.000Z");
    assert.equal(nextRetryIso(1, from), "2026-01-15T12:05:00.000Z");
    assert.equal(nextRetryIso(3, from), "2026-01-15T12:20:00.000Z");
    assert.equal(nextRetryIso(10, from), "2026-01-15T13:00:00.000Z");
  });
});

describe("computeIdempotencyKey", () => {
  const base = {
    userId: "user-1",
    videoId: "video-1",
    accountId: "account-1",
    scheduledAt: "2026-01-15T15:00:00.000Z",
  };

  it("é determinística e usa SHA-256", () => {
    const key = computeIdempotencyKey(base);
    assert.match(key, /^[0-9a-f]{64}$/);
    assert.equal(key, computeIdempotencyKey({ ...base }));
  });

  it("muda quando qualquer parte muda", () => {
    const key = computeIdempotencyKey(base);
    assert.notEqual(key, computeIdempotencyKey({ ...base, userId: "user-2" }));
    assert.notEqual(key, computeIdempotencyKey({ ...base, videoId: "video-2" }));
    assert.notEqual(key, computeIdempotencyKey({ ...base, accountId: "account-2" }));
    assert.notEqual(key, computeIdempotencyKey({ ...base, scheduledAt: "2026-01-15T15:01:00.000Z" }));
  });
});

describe("findScheduleConflicts", () => {
  it("detecta conflitos por conta e ignora contas sem conflito", () => {
    const conflicts = findScheduleConflicts(
      [
        { accountId: "a", scheduledAt: "2026-01-15T10:20:00.000Z" },
        { accountId: "a", scheduledAt: "2026-01-15T10:00:00.000Z" },
        { accountId: "a", scheduledAt: "2026-01-15T10:05:00.000Z" },
        { accountId: "b", scheduledAt: "2026-01-15T10:00:00.000Z" },
        { accountId: "b", scheduledAt: "2026-01-15T11:00:00.000Z" },
      ],
      15,
    );
    assert.deepEqual(conflicts, [{ accountId: "a", count: 3, minGapMinutes: 5 }]);
  });

  it("considera o mesmo minuto como conflito", () => {
    const conflicts = findScheduleConflicts(
      [
        { accountId: "a", scheduledAt: "2026-01-15T10:00:00.000Z" },
        { accountId: "a", scheduledAt: "2026-01-15T10:00:00.000Z" },
      ],
      15,
    );
    assert.deepEqual(conflicts, [{ accountId: "a", count: 2, minGapMinutes: 0 }]);
  });

  it("retorna vazio para lista vazia ou uma única publicação", () => {
    assert.deepEqual(findScheduleConflicts([], 15), []);
    assert.deepEqual(findScheduleConflicts([{ accountId: "a", scheduledAt: "2026-01-15T10:00:00.000Z" }], 15), []);
  });
});

describe("distributionWarnings", () => {
  it("sinaliza vídeo repetido em 3 contas", () => {
    const warnings = distributionWarnings(
      [
        { videoId: "v1", accountId: "a" },
        { videoId: "v1", accountId: "b" },
        { videoId: "v1", accountId: "c" },
        { videoId: "v2", accountId: "a" },
      ],
      4,
    );
    assert.deepEqual(warnings, [{ videoId: "v1", accounts: 3 }]);
  });

  it("sinaliza 75% das contas quando há mais de uma conta", () => {
    const warnings = distributionWarnings(
      [
        { videoId: "v1", accountId: "a" },
        { videoId: "v1", accountId: "b" },
        { videoId: "v1", accountId: "c" },
        { videoId: "v2", accountId: "a" },
      ],
      4,
    );
    assert.equal(warnings.length, 1);

    const all = distributionWarnings(
      [
        { videoId: "v1", accountId: "a" },
        { videoId: "v1", accountId: "b" },
      ],
      2,
    );
    assert.deepEqual(all, [{ videoId: "v1", accounts: 2 }]);
  });

  it("conta cada conta uma vez e não alerta uso isolado", () => {
    assert.deepEqual(
      distributionWarnings(
        [
          { videoId: "v1", accountId: "a" },
          { videoId: "v1", accountId: "a" },
          { videoId: "v2", accountId: "a" },
        ],
        5,
      ),
      [],
    );
  });
});
