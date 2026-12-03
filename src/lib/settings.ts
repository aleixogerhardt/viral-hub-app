import { getDb, nowIso } from "./db";
import type { UserSettings } from "./types";
import { DEFAULT_MAX_POSTS_24H, DEFAULT_MIN_INTERVAL_MINUTES, APP_TIMEZONE } from "./constants";

export function getUserSettings(userId: string): UserSettings {
  const db = getDb();
  let row = db.prepare("SELECT * FROM user_settings WHERE user_id = ?").get(userId) as UserSettings | undefined;
  if (!row) {
    const now = nowIso();
    db.prepare(
      "INSERT INTO user_settings (user_id, timezone, posting_limit_24h, min_interval_minutes, default_hashtags, created_at, updated_at) VALUES (?, ?, ?, ?, '', ?, ?)",
    ).run(userId, APP_TIMEZONE, DEFAULT_MAX_POSTS_24H, DEFAULT_MIN_INTERVAL_MINUTES, now, now);
    row = db.prepare("SELECT * FROM user_settings WHERE user_id = ?").get(userId) as UserSettings;
  }
  return row;
}

export function updateUserSettings(
  userId: string,
  patch: { posting_limit_24h?: number; min_interval_minutes?: number; default_hashtags?: string; timezone?: string },
): UserSettings {
  const current = getUserSettings(userId);
  getDb()
    .prepare(
      "UPDATE user_settings SET posting_limit_24h = ?, min_interval_minutes = ?, default_hashtags = ?, timezone = ?, updated_at = ? WHERE user_id = ?",
    )
    .run(
      patch.posting_limit_24h ?? current.posting_limit_24h,
      patch.min_interval_minutes ?? current.min_interval_minutes,
      patch.default_hashtags ?? current.default_hashtags,
      patch.timezone ?? current.timezone,
      nowIso(),
      userId,
    );
  return getUserSettings(userId);
}
