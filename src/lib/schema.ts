export const MIGRATIONS: { version: number; name: string; sql: string }[] = [
  {
    version: 1,
    name: "initial",
    sql: `
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'owner',
  onboarding_completed INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_agent TEXT,
  ip TEXT,
  created_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX idx_sessions_user ON sessions(user_id);
CREATE INDEX idx_sessions_expires ON sessions(expires_at);

CREATE TABLE auth_attempts (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0,
  window_start TEXT NOT NULL,
  locked_until TEXT
);

CREATE TABLE user_settings (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  timezone TEXT NOT NULL DEFAULT 'America/Sao_Paulo',
  posting_limit_24h INTEGER NOT NULL DEFAULT 20,
  min_interval_minutes INTEGER NOT NULL DEFAULT 15,
  default_hashtags TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE categories (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#8b5cf6',
  is_system INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  UNIQUE(user_id, name)
);

CREATE TABLE videos (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  original_name TEXT NOT NULL,
  file_key TEXT NOT NULL,
  thumb_key TEXT,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  duration_sec REAL,
  width INTEGER,
  height INTEGER,
  status TEXT NOT NULL DEFAULT 'ready' CHECK (status IN ('ready','processing','error','archived')),
  storage_synced_at TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_videos_user ON videos(user_id, created_at DESC);
CREATE INDEX idx_videos_category ON videos(category_id);

CREATE TABLE instagram_accounts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ig_user_id TEXT NOT NULL,
  fb_page_id TEXT,
  username TEXT NOT NULL,
  display_name TEXT,
  account_type TEXT,
  profile_picture_url TEXT,
  access_token_encrypted TEXT,
  token_expires_at TEXT,
  scopes TEXT,
  status TEXT NOT NULL DEFAULT 'connected' CHECK (status IN ('connected','needs_reauth','error','disconnected')),
  last_error TEXT,
  last_sync_at TEXT,
  last_published_at TEXT,
  followers_count INTEGER,
  media_count INTEGER,
  is_demo INTEGER NOT NULL DEFAULT 0,
  connected_at TEXT NOT NULL,
  disconnected_at TEXT,
  updated_at TEXT NOT NULL,
  UNIQUE(user_id, ig_user_id)
);
CREATE INDEX idx_accounts_user ON instagram_accounts(user_id, status);

CREATE TABLE publications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  video_id TEXT NOT NULL REFERENCES videos(id) ON DELETE RESTRICT,
  account_id TEXT NOT NULL REFERENCES instagram_accounts(id) ON DELETE RESTRICT,
  caption TEXT NOT NULL DEFAULT '',
  hashtags TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','queued','processing','published','failed','canceled')),
  scheduled_at TEXT NOT NULL,
  timezone TEXT NOT NULL DEFAULT 'America/Sao_Paulo',
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  priority INTEGER NOT NULL DEFAULT 0,
  container_id TEXT,
  container_created_at TEXT,
  publish_attempted_at TEXT,
  remote_media_id TEXT,
  permalink TEXT,
  last_error TEXT,
  error_code TEXT,
  requires_review INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TEXT,
  locked_at TEXT,
  lock_owner TEXT,
  idempotency_key TEXT NOT NULL UNIQUE,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  published_at TEXT
);
CREATE INDEX idx_pub_user_status ON publications(user_id, status, scheduled_at);
CREATE INDEX idx_pub_account_time ON publications(account_id, scheduled_at DESC);
CREATE INDEX idx_pub_video ON publications(video_id);
CREATE INDEX idx_pub_due ON publications(status, scheduled_at);

CREATE TABLE publication_events (
  id TEXT PRIMARY KEY,
  publication_id TEXT NOT NULL REFERENCES publications(id) ON DELETE CASCADE,
  level TEXT NOT NULL DEFAULT 'info',
  message TEXT NOT NULL,
  meta_json TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_pub_events ON publication_events(publication_id, created_at);

CREATE TABLE metrics (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  account_id TEXT NOT NULL REFERENCES instagram_accounts(id) ON DELETE CASCADE,
  publication_id TEXT REFERENCES publications(id) ON DELETE SET NULL,
  remote_media_id TEXT NOT NULL,
  captured_at TEXT NOT NULL,
  views INTEGER,
  reach INTEGER,
  likes INTEGER,
  comments INTEGER,
  shares INTEGER,
  saved INTEGER,
  interactions INTEGER,
  source TEXT NOT NULL DEFAULT 'api' CHECK (source IN ('api','demo','manual')),
  raw_json TEXT,
  UNIQUE(account_id, remote_media_id, captured_at)
);
CREATE INDEX idx_metrics_user_time ON metrics(user_id, captured_at);
CREATE INDEX idx_metrics_publication ON metrics(publication_id);

CREATE TABLE account_snapshots (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES instagram_accounts(id) ON DELETE CASCADE,
  followers_count INTEGER,
  media_count INTEGER,
  captured_at TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'api',
  UNIQUE(account_id, captured_at)
);
CREATE INDEX idx_snapshots_account ON account_snapshots(account_id, captured_at);

CREATE TABLE logs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  level TEXT NOT NULL DEFAULT 'info',
  action TEXT NOT NULL,
  entity_type TEXT,
  entity_id TEXT,
  message TEXT NOT NULL,
  meta_json TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_logs_user_time ON logs(user_id, created_at DESC);

CREATE TABLE notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL DEFAULT 'info',
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  read_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_notifications_user ON notifications(user_id, read_at, created_at DESC);

CREATE TABLE auto_plans (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  account_ids_json TEXT NOT NULL,
  category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
  videos_per_day INTEGER NOT NULL,
  times_json TEXT NOT NULL,
  weekdays_json TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT,
  timezone TEXT NOT NULL DEFAULT 'America/Sao_Paulo',
  active INTEGER NOT NULL DEFAULT 1,
  include_used INTEGER NOT NULL DEFAULT 0,
  base_caption TEXT NOT NULL DEFAULT '',
  hashtags TEXT NOT NULL DEFAULT '',
  last_generated_date TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_plans_user ON auto_plans(user_id, active);

CREATE TABLE oauth_states (
  state TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE TABLE meta_user_tokens (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  access_token_encrypted TEXT NOT NULL,
  expires_at TEXT,
  scopes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE worker_heartbeats (
  worker_id TEXT PRIMARY KEY,
  host TEXT,
  started_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL
);
`,
  },
  {
    version: 2,
    name: "video_sources",
    sql: `
ALTER TABLE videos ADD COLUMN source_provider TEXT;
ALTER TABLE videos ADD COLUMN source_id TEXT;
ALTER TABLE videos ADD COLUMN source_url TEXT;
ALTER TABLE videos ADD COLUMN source_author TEXT;
ALTER TABLE videos ADD COLUMN source_metrics_json TEXT;
`,
  },
  {
    version: 3,
    name: "external_cache",
    sql: `
CREATE TABLE IF NOT EXISTS api_cache (
  cache_key TEXT PRIMARY KEY,
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_api_cache_expires ON api_cache(expires_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_videos_source_unique
  ON videos(user_id, source_provider, source_id)
  WHERE source_provider IS NOT NULL AND source_id IS NOT NULL;
`,
  },
];
