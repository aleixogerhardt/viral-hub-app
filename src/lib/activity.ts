import { getDb, newId, nowIso } from "./db";
import type { LogEntry, Notification } from "./types";

export function logAction(input: {
  userId: string;
  action: string;
  message: string;
  level?: "info" | "warn" | "error";
  entityType?: string | null;
  entityId?: string | null;
  meta?: unknown;
}): void {
  try {
    getDb()
      .prepare(
        "INSERT INTO logs (id, user_id, level, action, entity_type, entity_id, message, meta_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .run(
        newId(),
        input.userId,
        input.level || "info",
        input.action,
        input.entityType || null,
        input.entityId || null,
        input.message,
        input.meta ? JSON.stringify(input.meta) : null,
        nowIso(),
      );
  } catch (error) {
    console.error("[log] falha ao registrar log:", error);
  }
}

export function listLogs(userId: string, limit = 100): LogEntry[] {
  return getDb().prepare("SELECT * FROM logs WHERE user_id = ? ORDER BY created_at DESC LIMIT ?").all(userId, limit) as LogEntry[];
}

export function notify(input: {
  userId: string;
  type: "info" | "warning" | "error" | "success";
  title: string;
  message: string;
  dedupeMinutes?: number;
}): void {
  try {
    const db = getDb();
    if (input.dedupeMinutes) {
      const existing = db
        .prepare("SELECT 1 FROM notifications WHERE user_id = ? AND title = ? AND created_at > ? LIMIT 1")
        .get(input.userId, input.title, new Date(Date.now() - input.dedupeMinutes * 60_000).toISOString());
      if (existing) return;
    }
    db.prepare(
      "INSERT INTO notifications (id, user_id, type, title, message, read_at, created_at) VALUES (?, ?, ?, ?, ?, NULL, ?)",
    ).run(newId(), input.userId, input.type, input.title, input.message, nowIso());
    db.prepare(
      "DELETE FROM notifications WHERE user_id = ? AND id NOT IN (SELECT id FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 100)",
    ).run(input.userId, input.userId);
  } catch (error) {
    console.error("[notify] falha:", error);
  }
}

export function listNotifications(userId: string, limit = 20): Notification[] {
  return getDb()
    .prepare("SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT ?")
    .all(userId, limit) as Notification[];
}

export function unreadNotificationCount(userId: string): number {
  return (getDb().prepare("SELECT COUNT(*) c FROM notifications WHERE user_id = ? AND read_at IS NULL").get(userId) as { c: number }).c;
}

export function markNotificationsRead(userId: string, ids?: string[], all?: boolean): void {
  const db = getDb();
  if (all) {
    db.prepare("UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL").run(nowIso(), userId);
    return;
  }
  if (!ids?.length) return;
  const stmt = db.prepare("UPDATE notifications SET read_at = ? WHERE user_id = ? AND id = ?");
  for (const id of ids) stmt.run(nowIso(), userId, id);
}
