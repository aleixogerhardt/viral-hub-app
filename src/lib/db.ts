import Database from "better-sqlite3";
import fs from "node:fs";
import { ensureDataDirs, dataPath } from "./paths";
import { MIGRATIONS } from "./schema";

declare global {
  // eslint-disable-next-line no-var
  var __viralHubDb: Database.Database | undefined;
}

let initialized = false;

export function createDb(filename: string): Database.Database {
  let db: Database.Database;
  if (filename === ":memory:") {
    db = new Database(filename);
  } else {
    ensureDataDirs();
    db = new Database(filename);
  }
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 8000");
  migrate(db);
  return db;
}

function migrate(db: Database.Database): void {
  db.exec(`CREATE TABLE IF NOT EXISTS _migrations (
    version INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    applied_at TEXT NOT NULL
  )`);
  const applied = new Set(
    (db.prepare("SELECT version FROM _migrations").all() as { version: number }[]).map((r) => r.version),
  );
  for (const migration of MIGRATIONS) {
    if (applied.has(migration.version)) continue;
    const tx = db.transaction(() => {
      db.exec(migration.sql);
      db.prepare("INSERT INTO _migrations (version, name, applied_at) VALUES (?, ?, ?)").run(
        migration.version,
        migration.name,
        new Date().toISOString(),
      );
    });
    tx();
  }
}

export function getDb(): Database.Database {
  if (globalThis.__viralHubDb) return globalThis.__viralHubDb;
  const path = dataPath("viralhub.db");
  if (!initialized) {
    ensureDataDirs();
    initialized = true;
  }
  const db = createDb(path);
  if (process.env.NODE_ENV !== "production") globalThis.__viralHubDb = db;
  return db;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function newId(): string {
  return crypto.randomUUID();
}

export function parseJson<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export function dbExists(): boolean {
  try {
    return fs.existsSync(dataPath("viralhub.db"));
  } catch {
    return false;
  }
}
