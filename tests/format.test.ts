import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatBytes, formatDuration, formatNumber, percentage, truncate } from "../src/lib/format";

describe("formatNumber", () => {
  it("formata no padrão pt-BR e trata vazios", () => {
    assert.equal(formatNumber(1234.5), "1.234,5");
    assert.equal(formatNumber(0), "0");
    assert.equal(formatNumber(null), "—");
    assert.equal(formatNumber(undefined), "—");
    assert.equal(formatNumber(Number.NaN), "—");
  });
});

describe("formatDuration", () => {
  it("formata segundos, minutos e horas", () => {
    assert.equal(formatDuration(0), "0:00");
    assert.equal(formatDuration(9.6), "0:10");
    assert.equal(formatDuration(65), "1:05");
    assert.equal(formatDuration(3661), "1:01:01");
    assert.equal(formatDuration(null), "—");
    assert.equal(formatDuration(Number.NaN), "—");
    assert.equal(formatDuration(-5), "0:00");
  });
});

describe("formatBytes", () => {
  it("escolhe a unidade adequada", () => {
    assert.equal(formatBytes(0), "0 B");
    assert.equal(formatBytes(1023), "1023 B");
    assert.equal(formatBytes(1024), "1.0 KB");
    assert.equal(formatBytes(10 * 1024), "10 KB");
    assert.equal(formatBytes(5 * 1024 * 1024), "5.0 MB");
    assert.equal(formatBytes(null), "—");
  });
});

describe("percentage", () => {
  it("calcula com vírgula decimal e evita divisão por zero", () => {
    assert.equal(percentage(1, 3), "33,3%");
    assert.equal(percentage(3, 3), "100,0%");
    assert.equal(percentage(0, 5), "0,0%");
    assert.equal(percentage(1, 0), "—");
    assert.equal(percentage(null, 10), "—");
  });
});

describe("truncate", () => {
  it("corta com reticências quando necessário", () => {
    assert.equal(truncate("abc", 5), "abc");
    assert.equal(truncate("abcdef", 5), "abcd…");
    assert.equal(truncate("abc", 3), "abc");
  });
});
