import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  addDaysKey,
  addMonthsKey,
  dayEndUtc,
  dayOfWeek,
  dayStartUtc,
  endOfMonthKey,
  fromZonedInputValue,
  hoursRange,
  humanizeDay,
  lastNDayKeys,
  monthGridKeys,
  monthLabel,
  startOfMonthKey,
  toZonedInputValue,
  todayKey,
  weekKeys,
  zonedDayKey,
  zonedTime,
} from "../src/lib/time";

describe("dia no fuso America/Sao_Paulo", () => {
  it("converte início e fim do dia para UTC (UTC-3)", () => {
    assert.equal(dayStartUtc("2026-01-15"), "2026-01-15T03:00:00.000Z");
    assert.equal(dayEndUtc("2026-01-15"), "2026-01-16T02:59:59.999Z");
  });

  it("atribui corretamente publicações perto da meia-noite", () => {
    assert.equal(zonedDayKey("2026-01-15T02:59:00.000Z"), "2026-01-14");
    assert.equal(zonedDayKey("2026-01-15T03:00:00.000Z"), "2026-01-15");
    assert.equal(zonedTime("2026-01-15T15:30:00.000Z"), "12:30");
  });

  it("converte input datetime-local de/para UTC", () => {
    assert.equal(toZonedInputValue("2026-01-15T03:00:00.000Z"), "2026-01-15T00:00");
    assert.equal(toZonedInputValue("2026-01-15T23:00:00.000Z"), "2026-01-15T20:00");
    assert.equal(fromZonedInputValue("2026-01-15T00:00"), "2026-01-15T03:00:00.000Z");
    assert.equal(fromZonedInputValue("2026-01-15T20:00"), "2026-01-15T23:00:00.000Z");
  });

  it("deriva a chave do dia a partir de uma data", () => {
    assert.equal(todayKey(new Date("2026-01-15T02:00:00.000Z")), "2026-01-14");
    assert.equal(todayKey(new Date("2026-01-15T03:00:00.000Z")), "2026-01-15");
  });
});

describe("aritmética de dias e meses", () => {
  it("avança e recua dias atravessando mês e ano", () => {
    assert.equal(addDaysKey("2026-01-31", 1), "2026-02-01");
    assert.equal(addDaysKey("2026-12-31", 1), "2027-01-01");
    assert.equal(addDaysKey("2026-03-01", -1), "2026-02-28");
    assert.equal(addDaysKey("2024-03-01", -1), "2024-02-29");
  });

  it("calcula início e fim do mês, incluindo bissexto", () => {
    assert.equal(startOfMonthKey("2026-01-15"), "2026-01-01");
    assert.equal(endOfMonthKey("2026-01-15"), "2026-01-31");
    assert.equal(endOfMonthKey("2024-02-10"), "2024-02-29");
    assert.equal(endOfMonthKey("2026-02-10"), "2026-02-28");
  });

  it("avança meses com clamp do date-fns", () => {
    assert.equal(addMonthsKey("2026-01-31", 1), "2026-02-28");
    assert.equal(addMonthsKey("2026-01-15", 12), "2027-01-15");
  });

  it("gera os últimos N dias em ordem", () => {
    assert.deepEqual(lastNDayKeys(3, "2026-01-02"), ["2025-12-31", "2026-01-01", "2026-01-02"]);
  });
});

describe("grade de calendário", () => {
  it("monta 6 semanas de domingo a sábado", () => {
    const grid = monthGridKeys("2026-01-15");
    assert.equal(grid.length, 42);
    assert.equal(grid[0], "2025-12-28");
    assert.equal(grid[41], "2026-02-07");
    assert.equal(dayOfWeek(grid[0]), 0);
    assert.equal(dayOfWeek(grid[41]), 6);
  });

  it("monta a semana de domingo a sábado", () => {
    assert.deepEqual(weekKeys("2026-01-15"), [
      "2026-01-11",
      "2026-01-12",
      "2026-01-13",
      "2026-01-14",
      "2026-01-15",
      "2026-01-16",
      "2026-01-17",
    ]);
  });
});

describe("rótulos e utilitários", () => {
  it("formata rótulos determinísticos em pt-BR", () => {
    assert.equal(monthLabel("2026-01-15"), "Jan 2026");
    assert.equal(humanizeDay("2026-01-15"), "Qui, 15 jan");
  });

  it("gera faixas de horário", () => {
    assert.deepEqual(hoursRange(0, 6, 2), ["00:00", "02:00", "04:00"]);
    assert.deepEqual(hoursRange(22, 24, 1), ["22:00", "23:00"]);
  });
});
