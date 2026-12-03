import type { PublicationStatus } from "./constants";

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: string;
  onboarding_completed: number;
  created_at: string;
}

export interface InstagramAccount {
  id: string;
  user_id: string;
  ig_user_id: string;
  fb_page_id: string | null;
  username: string;
  display_name: string | null;
  account_type: string | null;
  profile_picture_url: string | null;
  access_token_encrypted?: string | null;
  token_expires_at: string | null;
  scopes: string | null;
  status: "connected" | "needs_reauth" | "error" | "disconnected";
  last_error: string | null;
  last_sync_at: string | null;
  last_published_at: string | null;
  followers_count: number | null;
  media_count: number | null;
  connected_at: string;
  updated_at: string;
  is_demo: number;
}

export interface AccountWithStats extends InstagramAccount {
  publication_count: number;
  published_count: number;
  scheduled_count: number;
  failed_count: number;
  total_views: number | null;
}

export interface Category {
  id: string;
  user_id: string;
  name: string;
  color: string;
  is_system: number;
  created_at: string;
}

export interface Video {
  id: string;
  user_id: string;
  category_id: string | null;
  title: string;
  original_name: string;
  file_key: string;
  thumb_key: string | null;
  mime_type: string;
  size_bytes: number;
  duration_sec: number | null;
  width: number | null;
  height: number | null;
  status: "ready" | "processing" | "error" | "archived";
  created_at: string;
  updated_at: string;
  is_demo: number;
  source_provider: string | null;
  source_id: string | null;
  source_url: string | null;
  source_author: string | null;
  source_metrics_json: string | null;
}

export interface VideoWithMeta extends Video {
  category_name: string | null;
  category_color: string | null;
  publication_count: number;
  last_published_at: string | null;
}

export interface Publication {
  id: string;
  user_id: string;
  video_id: string;
  account_id: string;
  caption: string;
  hashtags: string;
  status: PublicationStatus;
  scheduled_at: string;
  timezone: string;
  attempts: number;
  max_attempts: number;
  priority: number;
  container_id: string | null;
  container_created_at: string | null;
  publish_attempted_at: string | null;
  remote_media_id: string | null;
  permalink: string | null;
  last_error: string | null;
  error_code: string | null;
  requires_review: number;
  next_attempt_at: string | null;
  locked_at: string | null;
  lock_owner: string | null;
  idempotency_key: string;
  is_demo: number;
  created_at: string;
  updated_at: string;
  published_at: string | null;
}

export interface PublicationDetail extends Publication {
  video_title: string;
  video_thumb_key: string | null;
  video_duration_sec: number | null;
  video_is_demo: number;
  account_username: string;
  account_avatar: string | null;
  account_is_demo: number;
  account_status: string;
}

export interface Metric {
  id: string;
  user_id: string;
  account_id: string;
  publication_id: string | null;
  remote_media_id: string;
  captured_at: string;
  views: number | null;
  reach: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saved: number | null;
  interactions: number | null;
  source: "api" | "demo" | "manual";
}

export interface UserSettings {
  user_id: string;
  timezone: string;
  posting_limit_24h: number;
  min_interval_minutes: number;
  default_hashtags: string;
  onboarding_completed: number;
  created_at: string;
  updated_at: string;
}

export interface AutoPlan {
  id: string;
  user_id: string;
  name: string;
  account_ids_json: string;
  category_id: string | null;
  videos_per_day: number;
  times_json: string;
  weekdays_json: string;
  start_date: string;
  end_date: string | null;
  timezone: string;
  active: number;
  include_used: number;
  base_caption: string;
  hashtags: string;
  last_generated_date: string | null;
  created_at: string;
  updated_at: string;
}

export interface LogEntry {
  id: string;
  user_id: string;
  level: "info" | "warn" | "error";
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  message: string;
  meta_json: string | null;
  created_at: string;
}

export interface Notification {
  id: string;
  user_id: string;
  type: "info" | "warning" | "error" | "success";
  title: string;
  message: string;
  read_at: string | null;
  created_at: string;
}

export interface AccountSnapshot {
  id: string;
  account_id: string;
  followers_count: number | null;
  media_count: number | null;
  captured_at: string;
  source: "api" | "demo" | "manual";
}

export interface DashboardData {
  kpis: {
    accounts: number;
    videos: number;
    published: number;
    scheduled: number;
    pending: number;
    failed: number;
    views: number | null;
    viewsSource: "api" | "demo" | "manual" | "mixed" | "none";
  };
  charts: {
    viewsSeries: { date: string; views: number }[];
    publicationsSeries: { date: string; published: number; failed: number }[];
    accountsPerformance: { id: string; username: string; views: number; published: number; avatar: string | null; is_demo: number }[];
    growthSeries: { date: string; followers: number }[];
  };
  upcoming: PublicationDetail[];
  recent: PublicationDetail[];
  notifications: Notification[];
  accountHealth: { connected: number; needs_attention: number; disconnected: number };
  demo: { active: boolean };
  onboarding: { accounts: boolean; videos: boolean; publications: boolean; meta: boolean; dismissed: boolean };
}
