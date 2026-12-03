import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  loginSchema,
  planSchema,
  publicationItemSchema,
  registerSchema,
  settingsSchema,
} from "../src/lib/validation";

describe("registerSchema", () => {
  it("normaliza e-mail e aceita senha forte", () => {
    const parsed = registerSchema.parse({
      name: "  Ana  ",
      email: "  ANA@Exemplo.COM ",
      password: "senhaSegura123",
    });
    assert.equal(parsed.name, "Ana");
    assert.equal(parsed.email, "ana@exemplo.com");
  });

  it("rejeita senha curta ou sem número", () => {
    assert.equal(registerSchema.safeParse({ name: "Ana", email: "a@b.com", password: "curta1" }).success, false);
    assert.equal(registerSchema.safeParse({ name: "Ana", email: "a@b.com", password: "semNumeroAqui" }).success, false);
  });

  it("rejeita e-mail inválido e nome curto", () => {
    assert.equal(registerSchema.safeParse({ name: "A", email: "a@b.com", password: "senhaSegura123" }).success, false);
    assert.equal(registerSchema.safeParse({ name: "Ana", email: "invalido", password: "senhaSegura123" }).success, false);
  });
});

describe("loginSchema", () => {
  it("normaliza e-mail", () => {
    assert.deepEqual(loginSchema.parse({ email: " USER@X.COM ", password: "x" }), {
      email: "user@x.com",
      password: "x",
    });
  });
});

describe("publicationItemSchema", () => {
  const base = {
    videoId: "3f2504e0-4f89-41d3-9a0c-0305e82c3301",
    accountId: "3f2504e0-4f89-41d3-9a0c-0305e82c3302",
    caption: "Legenda",
    hashtags: "#teste",
  };

  it("exige data ISO com fuso", () => {
    assert.equal(publicationItemSchema.safeParse({ ...base, scheduledAt: "2026-01-15T12:00:00-03:00" }).success, true);
    assert.equal(publicationItemSchema.safeParse({ ...base, scheduledAt: "2026-01-15T12:00:00Z" }).success, true);
    assert.equal(publicationItemSchema.safeParse({ ...base, scheduledAt: "2026-01-15T12:00" }).success, false);
  });

  it("exige UUIDs e limita legenda", () => {
    assert.equal(publicationItemSchema.safeParse({ ...base, videoId: "x", scheduledAt: "2026-01-15T12:00:00Z" }).success, false);
    assert.equal(
      publicationItemSchema.safeParse({ ...base, caption: "a".repeat(2201), scheduledAt: "2026-01-15T12:00:00Z" }).success,
      false,
    );
  });
});

describe("settingsSchema", () => {
  it("limita intervalo e cota", () => {
    assert.equal(settingsSchema.safeParse({ posting_limit_24h: 20, min_interval_minutes: 15 }).success, true);
    assert.equal(settingsSchema.safeParse({ posting_limit_24h: 0 }).success, false);
    assert.equal(settingsSchema.safeParse({ posting_limit_24h: 51 }).success, false);
    assert.equal(settingsSchema.safeParse({ min_interval_minutes: 4 }).success, false);
    assert.equal(settingsSchema.safeParse({ timezone: "UTC" }).success, false);
  });
});

describe("planSchema", () => {
  const base = {
    name: "Plano diário",
    accountIds: ["3f2504e0-4f89-41d3-9a0c-0305e82c3301"],
    videosPerDay: 2,
    times: ["09:00", "18:30"],
    weekdays: [1, 2, 3, 4, 5],
    startDate: "2026-01-15",
  };

  it("aplica defaults e aceita plano válido", () => {
    const parsed = planSchema.parse(base);
    assert.equal(parsed.includeUsed, false);
    assert.equal(parsed.active, true);
    assert.equal(parsed.baseCaption, "");
    assert.equal(parsed.categoryId, undefined);
  });

  it("rejeita horário e dia inválidos", () => {
    assert.equal(planSchema.safeParse({ ...base, times: ["24:00"] }).success, false);
    assert.equal(planSchema.safeParse({ ...base, weekdays: [7] }).success, false);
    assert.equal(planSchema.safeParse({ ...base, startDate: "15/01/2026" }).success, false);
    assert.equal(planSchema.safeParse({ ...base, videosPerDay: 0 }).success, false);
  });
});
