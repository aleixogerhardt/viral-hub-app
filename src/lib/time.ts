import { addDays, addMonths, startOfMonth } from "date-fns";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { APP_TIMEZONE, MONTHS_SHORT, WEEKDAYS_SHORT } from "./constants";

const dateFmt = new Intl.DateTimeFormat("pt-BR", {
  timeZone: APP_TIMEZONE,
  day: "2-digit",
  month: "short",
});
const timeFmt = new Intl.DateTimeFormat("pt-BR", {
  timeZone: APP_TIMEZONE,
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});
const dateTimeFmt = new Intl.DateTimeFormat("pt-BR", {
  timeZone: APP_TIMEZONE,
  day: "2-digit",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});
const longDateFmt = new Intl.DateTimeFormat("pt-BR", {
  timeZone: APP_TIMEZONE,
  weekday: "long",
  day: "2-digit",
  month: "long",
});
const fullFmt = new Intl.DateTimeFormat("pt-BR", {
  timeZone: APP_TIMEZONE,
  dateStyle: "short",
  timeStyle: "short",
});

export function todayKey(date = new Date()): string {
  return formatInTimeZone(date, APP_TIMEZONE, "yyyy-MM-dd");
}

export function zonedDayKey(iso: string): string {
  return formatInTimeZone(new Date(iso), APP_TIMEZONE, "yyyy-MM-dd");
}

export function zonedTime(iso: string): string {
  return formatInTimeZone(new Date(iso), APP_TIMEZONE, "HH:mm");
}

export function dayStartUtc(dayKey: string): string {
  return fromZonedTime(`${dayKey}T00:00:00`, APP_TIMEZONE).toISOString();
}

export function dayEndUtc(dayKey: string): string {
  return fromZonedTime(`${dayKey}T23:59:59.999`, APP_TIMEZONE).toISOString();
}

export function addDaysKey(dayKey: string, days: number): string {
  const d = new Date(`${dayKey}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function startOfMonthKey(dayKey: string): string {
  return `${dayKey.slice(0, 7)}-01`;
}

export function addMonthsKey(dayKey: string, months: number): string {
  const d = addMonths(new Date(`${dayKey}T12:00:00Z`), months);
  return d.toISOString().slice(0, 10);
}

export function endOfMonthKey(dayKey: string): string {
  const d = new Date(Date.UTC(Number(dayKey.slice(0, 4)), Number(dayKey.slice(5, 7)), 0));
  return d.toISOString().slice(0, 10);
}

/** Grid de 6 semanas (domingo a sábado) cobrindo o mês. */
export function monthGridKeys(dayKey: string): string[] {
  const first = new Date(`${startOfMonthKey(dayKey)}T12:00:00Z`);
  const start = new Date(first);
  start.setUTCDate(1 - first.getUTCDay());
  return Array.from({ length: 42 }, (_, i) => {
    const d = new Date(start);
    d.setUTCDate(start.getUTCDate() + i);
    return d.toISOString().slice(0, 10);
  });
}

export function weekKeys(dayKey: string): string[] {
  const d = new Date(`${dayKey}T12:00:00Z`);
  const start = new Date(d);
  start.setUTCDate(d.getUTCDate() - d.getUTCDay());
  return Array.from({ length: 7 }, (_, i) => {
    const x = new Date(start);
    x.setUTCDate(start.getUTCDate() + i);
    return x.toISOString().slice(0, 10);
  });
}

export function toZonedInputValue(iso: string): string {
  return formatInTimeZone(new Date(iso), APP_TIMEZONE, "yyyy-MM-dd'T'HH:mm");
}

export function fromZonedInputValue(value: string): string {
  return fromZonedTime(value, APP_TIMEZONE).toISOString();
}

export function formatDate(iso: string | Date): string {
  return dateFmt.format(new Date(iso)).replace(".", "");
}

export function formatTime(iso: string | Date): string {
  return timeFmt.format(new Date(iso));
}

export function formatDateTime(iso: string | Date): string {
  return dateTimeFmt.format(new Date(iso)).replace(".", "");
}

export function formatLongDate(iso: string | Date): string {
  const out = longDateFmt.format(new Date(iso));
  return out.charAt(0).toUpperCase() + out.slice(1);
}

export function formatFull(iso: string | Date): string {
  return fullFmt.format(new Date(iso));
}

export function formatDayKey(dayKey: string, pattern: "short" | "long" | "weekday" = "short"): string {
  const d = new Date(`${dayKey}T12:00:00-03:00`);
  if (pattern === "long") {
    return new Intl.DateTimeFormat("pt-BR", { timeZone: APP_TIMEZONE, day: "2-digit", month: "long", year: "numeric" }).format(d);
  }
  if (pattern === "weekday") {
    const wd = new Intl.DateTimeFormat("pt-BR", { timeZone: APP_TIMEZONE, weekday: "short" }).format(d).replace(".", "");
    return `${wd.charAt(0).toUpperCase()}${wd.slice(1)}, ${dayKey.slice(8, 10)}`;
  }
  return `${dayKey.slice(8, 10)} ${MONTHS_SHORT[Number(dayKey.slice(5, 7)) - 1]}`;
}

export function dayOfWeek(dayKey: string): number {
  return new Date(`${dayKey}T12:00:00Z`).getUTCDay();
}

export function relativeDay(dayKey: string): string {
  const today = todayKey();
  if (dayKey === today) return "Hoje";
  if (dayKey === addDaysKey(today, 1)) return "Amanhã";
  if (dayKey === addDaysKey(today, -1)) return "Ontem";
  return formatDayKey(dayKey);
}

export function humanizeDay(dayKey: string): string {
  return `${WEEKDAYS_SHORT[dayOfWeek(dayKey)]}, ${formatDayKey(dayKey)}`;
}

export function lastNDayKeys(days: number, end = todayKey()): string[] {
  return Array.from({ length: days }, (_, i) => addDaysKey(end, -(days - 1 - i)));
}

export function hoursRange(startHour = 0, endHour = 24, step = 2): string[] {
  const out: string[] = [];
  for (let h = startHour; h < endHour; h += step) out.push(`${String(h).padStart(2, "0")}:00`);
  return out;
}

export function monthLabel(dayKey: string): string {
  const m = Number(dayKey.slice(5, 7)) - 1;
  const label = MONTHS_SHORT[m];
  return `${label.charAt(0).toUpperCase()}${label.slice(1)} ${dayKey.slice(0, 4)}`;
}

export { addDays, startOfMonth };
