import { getDb, newId, nowIso } from "./db";
import { hashPassword } from "./auth";
import { SYSTEM_CATEGORIES } from "./constants";
import type { SessionUser } from "./types";
import { HttpError } from "./http";

export async function createUser(input: { name: string; email: string; password: string }): Promise<SessionUser> {
  const db = getDb();
  const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(input.email) as { id: string } | undefined;
  if (existing) throw new HttpError(409, "Já existe uma conta com este e-mail.", { code: "email_taken" });
  const passwordHash = await hashPassword(input.password);
  const id = newId();
  const now = nowIso();
  const tx = db.transaction(() => {
    db.prepare(
      "INSERT INTO users (id, email, name, password_hash, role, onboarding_completed, created_at, updated_at) VALUES (?, ?, ?, ?, 'owner', 0, ?, ?)",
    ).run(id, input.email, input.name, passwordHash, now, now);
    db.prepare(
      "INSERT INTO user_settings (user_id, timezone, posting_limit_24h, min_interval_minutes, default_hashtags, created_at, updated_at) VALUES (?, 'America/Sao_Paulo', 20, 15, '', ?, ?)",
    ).run(id, now, now);
    const insertCategory = db.prepare("INSERT INTO categories (id, user_id, name, color, is_system, created_at) VALUES (?, ?, ?, ?, 1, ?)");
    for (const cat of SYSTEM_CATEGORIES) insertCategory.run(newId(), id, cat.name, cat.color, now);
  });
  tx();
  return {
    id,
    email: input.email,
    name: input.name,
    role: "owner",
    onboarding_completed: 0,
    created_at: now,
  };
}

export function countUsers(): number {
  return (getDb().prepare("SELECT COUNT(*) c FROM users").get() as { c: number }).c;
}

export function userExists(email: string): boolean {
  return !!getDb().prepare("SELECT 1 FROM users WHERE email = ?").get(email);
}

export function updateProfile(userId: string, patch: { name?: string; onboarding_completed?: boolean }): void {
  const db = getDb();
  const now = nowIso();
  if (patch.name !== undefined) {
    db.prepare("UPDATE users SET name = ?, updated_at = ? WHERE id = ?").run(patch.name, now, userId);
  }
  if (patch.onboarding_completed !== undefined) {
    db.prepare("UPDATE users SET onboarding_completed = ?, updated_at = ? WHERE id = ?").run(patch.onboarding_completed ? 1 : 0, now, userId);
  }
}

export async function changePassword(userId: string, currentPassword: string, newPassword: string): Promise<void> {
  const db = getDb();
  const row = db.prepare("SELECT password_hash FROM users WHERE id = ?").get(userId) as { password_hash: string } | undefined;
  if (!row) throw new HttpError(404, "Usuário não encontrado.");
  const { verifyPassword } = await import("./auth");
  if (!(await verifyPassword(currentPassword, row.password_hash))) {
    throw new HttpError(400, "Senha atual incorreta.", { code: "invalid_password" });
  }
  const hash = await hashPassword(newPassword);
  db.prepare("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?").run(hash, nowIso(), userId);
  db.prepare("DELETE FROM sessions WHERE user_id = ?").run(userId);
}
