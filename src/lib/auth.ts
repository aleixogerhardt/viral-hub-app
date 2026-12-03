import { scrypt, randomBytes, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb, newId, nowIso } from "./db";
import { HttpError } from "./http";
import { randomToken, sha256 } from "./crypto";
import { SESSION_COOKIE, SESSION_TTL_DAYS } from "./constants";
import type { SessionUser } from "./types";

const scryptAsync = promisify(scrypt) as (
  password: string | Buffer,
  salt: string | Buffer,
  keylen: number,
  options: { N: number; r: number; p: number; maxmem: number },
) => Promise<Buffer>;

const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const derived = await scryptAsync(password.normalize("NFKC"), salt, 64, SCRYPT);
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString("base64")}$${derived.toString("base64")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  try {
    const [scheme, n, r, p, saltB64, hashB64] = stored.split("$");
    if (scheme !== "scrypt") return false;
    const expected = Buffer.from(hashB64, "base64");
    const derived = await scryptAsync(password.normalize("NFKC"), Buffer.from(saltB64, "base64"), expected.length, {
      N: Number(n),
      r: Number(r),
      p: Number(p),
      maxmem: SCRYPT.maxmem,
    });
    return derived.length === expected.length && timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

const SESSION_QUERY = `
  SELECT u.id, u.email, u.name, u.role, u.onboarding_completed, u.created_at
  FROM sessions s JOIN users u ON u.id = s.user_id
  WHERE s.token_hash = ? AND s.expires_at > ?
`;

export async function createSession(userId: string, meta: { ip: string; userAgent: string }): Promise<string> {
  const db = getDb();
  const token = randomToken(32);
  const expires = new Date(Date.now() + SESSION_TTL_DAYS * 86400_000).toISOString();
  db.prepare(
    `INSERT INTO sessions (id, token_hash, user_id, user_agent, ip, created_at, last_seen_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(newId(), sha256(token), userId, meta.userAgent, meta.ip, nowIso(), nowIso(), expires);
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_DAYS * 86400,
  });
  return token;
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const db = getDb();
  const user = db.prepare(SESSION_QUERY).get(sha256(token), nowIso()) as SessionUser | undefined;
  if (!user) return null;
  db.prepare("UPDATE sessions SET last_seen_at = ? WHERE token_hash = ? AND last_seen_at < ?").run(
    nowIso(),
    sha256(token),
    new Date(Date.now() - 15 * 60_000).toISOString(),
  );
  return user;
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) throw new HttpError(401, "Sessão expirada. Entre novamente.", { code: "unauthorized" });
  return user;
}

export async function requirePageUser(nextPath = "/dashboard"): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  return user;
}

export async function destroySession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) getDb().prepare("DELETE FROM sessions WHERE token_hash = ?").run(sha256(token));
  jar.delete(SESSION_COOKIE);
}

export async function revokeAllSessions(userId: string, exceptToken?: string): Promise<void> {
  const db = getDb();
  if (exceptToken) {
    db.prepare("DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?").run(userId, sha256(exceptToken));
  } else {
    db.prepare("DELETE FROM sessions WHERE user_id = ?").run(userId);
  }
}

const WINDOW_MS = 15 * 60_000;
const MAX_ATTEMPTS = 10;

export function checkLoginRateLimit(key: string): { allowed: boolean; retryMinutes?: number } {
  const db = getDb();
  const row = db.prepare("SELECT * FROM auth_attempts WHERE key = ?").get(key) as
    | { key: string; count: number; window_start: string; locked_until: string | null }
    | undefined;
  if (!row) return { allowed: true };
  if (row.locked_until && new Date(row.locked_until).getTime() > Date.now()) {
    return { allowed: false, retryMinutes: Math.max(1, Math.ceil((new Date(row.locked_until).getTime() - Date.now()) / 60000)) };
  }
  if (Date.now() - new Date(row.window_start).getTime() > WINDOW_MS) {
    db.prepare("DELETE FROM auth_attempts WHERE key = ?").run(key);
    return { allowed: true };
  }
  return { allowed: row.count < MAX_ATTEMPTS };
}

export function recordLoginFailure(key: string): void {
  const db = getDb();
  const now = nowIso();
  const row = db.prepare("SELECT * FROM auth_attempts WHERE key = ?").get(key) as
    | { count: number; window_start: string; locked_until: string | null }
    | undefined;
  if (!row || Date.now() - new Date(row.window_start).getTime() > WINDOW_MS) {
    db.prepare(
      "INSERT INTO auth_attempts (key, count, window_start, locked_until) VALUES (?, 1, ?, NULL) ON CONFLICT(key) DO UPDATE SET count = 1, window_start = excluded.window_start, locked_until = NULL",
    ).run(key, now);
    return;
  }
  const count = row.count + 1;
  const locked = count >= MAX_ATTEMPTS ? new Date(Date.now() + WINDOW_MS).toISOString() : null;
  db.prepare("UPDATE auth_attempts SET count = ?, locked_until = ? WHERE key = ?").run(count, locked, key);
}

export function clearLoginFailures(key: string): void {
  getDb().prepare("DELETE FROM auth_attempts WHERE key = ?").run(key);
}
