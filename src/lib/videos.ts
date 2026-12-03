import { getDb, newId, nowIso } from "./db";
import { HttpError } from "./http";
import type { Category, Video, VideoWithMeta } from "./types";
import { removeVideoFiles } from "./media";

export interface VideoFilters {
  query?: string;
  categoryId?: string;
  status?: string;
  includeArchived?: boolean;
  sort?: "recent" | "title" | "duration";
  limit?: number;
  offset?: number;
}

export function listVideos(userId: string, filters: VideoFilters = {}): { items: VideoWithMeta[]; total: number } {
  const db = getDb();
  const where: string[] = ["v.user_id = ?"];
  const params: unknown[] = [userId];
  if (filters.query) {
    where.push("(v.title LIKE ? OR v.original_name LIKE ?)");
    params.push(`%${filters.query}%`, `%${filters.query}%`);
  }
  if (filters.categoryId) {
    where.push("v.category_id = ?");
    params.push(filters.categoryId);
  }
  if (filters.status && filters.status !== "all") {
    where.push("v.status = ?");
    params.push(filters.status);
  } else if (!filters.includeArchived) {
    where.push("v.status <> 'archived'");
  }
  const whereSql = where.join(" AND ");
  const order =
    filters.sort === "title" ? "v.title ASC" : filters.sort === "duration" ? "v.duration_sec DESC NULLS LAST" : "v.created_at DESC";
  const limit = Math.min(filters.limit ?? 200, 500);
  const offset = filters.offset ?? 0;
  const total = (db.prepare(`SELECT COUNT(*) c FROM videos v WHERE ${whereSql}`).get(...params) as { c: number }).c;
  const items = db
    .prepare(
      `SELECT v.*, c.name AS category_name, c.color AS category_color,
        (SELECT COUNT(*) FROM publications p WHERE p.video_id = v.id) AS publication_count,
        (SELECT MAX(p.published_at) FROM publications p WHERE p.video_id = v.id AND p.status = 'published') AS last_published_at
       FROM videos v LEFT JOIN categories c ON c.id = v.category_id
       WHERE ${whereSql} ORDER BY ${order} LIMIT ? OFFSET ?`,
    )
    .all(...params, limit, offset) as VideoWithMeta[];
  return { items, total };
}

export function getVideo(userId: string, videoId: string): Video | null {
  return (getDb().prepare("SELECT * FROM videos WHERE id = ? AND user_id = ?").get(videoId, userId) as Video) || null;
}

export function requireVideo(userId: string, videoId: string): Video {
  const video = getVideo(userId, videoId);
  if (!video) throw new HttpError(404, "Vídeo não encontrado.", { code: "video_not_found" });
  return video;
}

export interface VideoSourceInput {
  provider: string;
  id: string;
  url: string | null;
  author: string | null;
  metrics?: unknown;
}

export function insertVideo(input: {
  userId: string;
  categoryId: string | null;
  title: string;
  originalName: string;
  fileKey: string;
  thumbKey: string | null;
  mimeType: string;
  size: number;
  duration: number | null;
  width: number | null;
  height: number | null;
  source?: VideoSourceInput | null;
}): Video {
  const db = getDb();
  const id = newId();
  const now = nowIso();
  const source = input.source || null;
  db.prepare(
    `INSERT INTO videos (id, user_id, category_id, title, original_name, file_key, thumb_key, mime_type, size_bytes,
      duration_sec, width, height, status, is_demo, source_provider, source_id, source_url, source_author,
      source_metrics_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ready', 0, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    input.userId,
    input.categoryId,
    input.title,
    input.originalName,
    input.fileKey,
    input.thumbKey,
    input.mimeType,
    input.size,
    input.duration,
    input.width,
    input.height,
    source?.provider ?? null,
    source?.id ?? null,
    source?.url ?? null,
    source?.author ?? null,
    source?.metrics === undefined ? null : JSON.stringify(source.metrics),
    now,
    now,
  );
  return db.prepare("SELECT * FROM videos WHERE id = ?").get(id) as Video;
}

export function findVideoBySource(userId: string, provider: string, sourceId: string): Video | null {
  const row = getDb()
    .prepare("SELECT * FROM videos WHERE user_id = ? AND source_provider = ? AND source_id = ? LIMIT 1")
    .get(userId, provider, sourceId) as Video | undefined;
  return row || null;
}

export function updateVideo(userId: string, videoId: string, patch: { title?: string; category_id?: string | null }): Video {
  const video = requireVideo(userId, videoId);
  const db = getDb();
  if (patch.category_id) {
    const owns = db.prepare("SELECT 1 FROM categories WHERE id = ? AND user_id = ?").get(patch.category_id, userId);
    if (!owns) throw new HttpError(400, "Categoria inválida.");
  }
  db.prepare("UPDATE videos SET title = ?, category_id = ?, updated_at = ? WHERE id = ?").run(
    patch.title ?? video.title,
    patch.category_id === undefined ? video.category_id : patch.category_id,
    nowIso(),
    video.id,
  );
  return db.prepare("SELECT * FROM videos WHERE id = ?").get(video.id) as Video;
}

export function updateVideoThumb(userId: string, videoId: string, thumbKey: string): Video {
  const video = requireVideo(userId, videoId);
  getDb().prepare("UPDATE videos SET thumb_key = ?, updated_at = ? WHERE id = ?").run(thumbKey, nowIso(), video.id);
  return getDb().prepare("SELECT * FROM videos WHERE id = ?").get(video.id) as Video;
}

export function deleteVideo(userId: string, videoId: string): void {
  const video = requireVideo(userId, videoId);
  const db = getDb();
  const pubs = db.prepare("SELECT COUNT(*) c FROM publications WHERE video_id = ? AND status IN ('scheduled','queued','processing')").get(video.id) as { c: number };
  if (pubs.c > 0) throw new HttpError(409, "Existem publicações ativas usando este vídeo. Cancele-as ou arquive o vídeo.");
  const history = db.prepare("SELECT COUNT(*) c FROM publications WHERE video_id = ?").get(video.id) as { c: number };
  if (history.c > 0) {
    db.prepare("UPDATE videos SET status = 'archived', updated_at = ? WHERE id = ?").run(nowIso(), video.id);
    return;
  }
  db.prepare("DELETE FROM videos WHERE id = ?").run(video.id);
  removeVideoFiles(video.file_key, video.thumb_key);
}

export function bulkVideos(
  userId: string,
  ids: string[],
  action: "delete" | "archive" | "restore" | "categorize",
  categoryId?: string | null,
): { affected: number; skipped: number } {
  const db = getDb();
  let affected = 0;
  let skipped = 0;
  if (action === "categorize" && categoryId) {
    const owns = db.prepare("SELECT 1 FROM categories WHERE id = ? AND user_id = ?").get(categoryId, userId);
    if (!owns) throw new HttpError(400, "Categoria inválida.");
  }
  for (const id of ids) {
    const video = getVideo(userId, id);
    if (!video) {
      skipped++;
      continue;
    }
    try {
      if (action === "delete") deleteVideo(userId, id);
      else if (action === "archive") db.prepare("UPDATE videos SET status = 'archived', updated_at = ? WHERE id = ?").run(nowIso(), id);
      else if (action === "restore") db.prepare("UPDATE videos SET status = 'ready', updated_at = ? WHERE id = ?").run(nowIso(), id);
      else db.prepare("UPDATE videos SET category_id = ?, updated_at = ? WHERE id = ?").run(categoryId ?? null, nowIso(), id);
      affected++;
    } catch {
      skipped++;
    }
  }
  return { affected, skipped };
}

export function listCategories(userId: string): (Category & { video_count: number })[] {
  return getDb()
    .prepare(
      `SELECT c.*, (SELECT COUNT(*) FROM videos v WHERE v.category_id = c.id AND v.status <> 'archived') AS video_count
       FROM categories c WHERE c.user_id = ? ORDER BY c.is_system DESC, c.name ASC`,
    )
    .all(userId) as (Category & { video_count: number })[];
}

export function createCategory(userId: string, name: string, color?: string): Category {
  const db = getDb();
  const existing = db.prepare("SELECT 1 FROM categories WHERE user_id = ? AND name = ? COLLATE NOCASE").get(userId, name);
  if (existing) throw new HttpError(409, "Já existe uma categoria com este nome.");
  const id = newId();
  db.prepare("INSERT INTO categories (id, user_id, name, color, is_system, created_at) VALUES (?, ?, ?, ?, 0, ?)").run(
    id,
    userId,
    name,
    color || "#8b5cf6",
    nowIso(),
  );
  return db.prepare("SELECT * FROM categories WHERE id = ?").get(id) as Category;
}

export function updateCategory(userId: string, categoryId: string, patch: { name?: string; color?: string }): Category {
  const db = getDb();
  const row = db.prepare("SELECT * FROM categories WHERE id = ? AND user_id = ?").get(categoryId, userId) as Category | undefined;
  if (!row) throw new HttpError(404, "Categoria não encontrada.");
  if (row.is_system && patch.name && patch.name !== row.name) throw new HttpError(400, "Categorias padrão não podem ser renomeadas.");
  db.prepare("UPDATE categories SET name = ?, color = ? WHERE id = ?").run(patch.name ?? row.name, patch.color ?? row.color, categoryId);
  return db.prepare("SELECT * FROM categories WHERE id = ?").get(categoryId) as Category;
}

export function deleteCategory(userId: string, categoryId: string): void {
  const db = getDb();
  const row = db.prepare("SELECT * FROM categories WHERE id = ? AND user_id = ?").get(categoryId, userId) as Category | undefined;
  if (!row) throw new HttpError(404, "Categoria não encontrada.");
  if (row.is_system) throw new HttpError(400, "Categorias padrão não podem ser excluídas.");
  db.prepare("DELETE FROM categories WHERE id = ?").run(categoryId);
}
