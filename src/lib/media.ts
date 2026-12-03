import { createReadStream, createWriteStream, existsSync, readFileSync, statSync } from "node:fs";
import fs from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { Transform } from "node:stream";
import path from "node:path";
import { randomUUID } from "node:crypto";
import ffmpegStatic from "ffmpeg-static";
import ffprobeStatic from "ffprobe-static";
import { getDb, nowIso } from "./db";
import { dataPath, ensureDataDirs, deleteQuietly, resolveInside } from "./paths";
import { signMediaToken } from "./crypto";
import { MAX_UPLOAD_MB } from "./constants";
import { hasPublicMediaBase } from "./meta/config";

const execFileAsync = promisify(execFile);

function ffmpegBin(): string {
  const resolved = ffmpegStatic as unknown as string | null;
  if (!resolved) throw new Error("FFmpeg não disponível.");
  return resolved;
}

function ffprobeBin(): string {
  const resolved = (ffprobeStatic as unknown as { path?: string }).path;
  if (!resolved) throw new Error("FFprobe não disponível.");
  return resolved;
}

const ALLOWED_EXT: Record<string, string> = {
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "video/x-m4v": "m4v",
};

export interface ProbeResult {
  duration: number | null;
  width: number | null;
  height: number | null;
  videoCodec: string | null;
  audioCodec: string | null;
}

export async function probeVideo(filePath: string): Promise<ProbeResult> {
  const { stdout } = await execFileAsync(
    ffprobeBin(),
    [
      "-v",
      "error",
      "-show_entries",
      "format=duration:stream=codec_type,codec_name,width,height,duration",
      "-of",
      "json",
      filePath,
    ],
    { timeout: 60_000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
  );
  const parsed = JSON.parse(stdout) as {
    streams?: { codec_type?: string; codec_name?: string; width?: number; height?: number; duration?: string }[];
    format?: { duration?: string };
  };
  const video = parsed.streams?.find((s) => s.codec_type === "video");
  const audio = parsed.streams?.find((s) => s.codec_type === "audio");
  const durationRaw = parsed.format?.duration || video?.duration;
  const duration = durationRaw && Number.isFinite(Number(durationRaw)) ? Number(durationRaw) : null;
  return {
    duration,
    width: video?.width ?? null,
    height: video?.height ?? null,
    videoCodec: video?.codec_name ?? null,
    audioCodec: audio?.codec_name ?? null,
  };
}

export async function generateThumbnail(inputPath: string, outputPath: string, duration: number | null): Promise<boolean> {
  const seek = duration && duration > 2 ? Math.min(1.5, duration / 3) : 0;
  try {
    await execFileAsync(
      ffmpegBin(),
      [
        "-y",
        "-ss",
        String(seek),
        "-i",
        inputPath,
        "-frames:v",
        "1",
        "-vf",
        "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920",
        "-q:v",
        "3",
        outputPath,
      ],
      { timeout: 90_000, windowsHide: true, maxBuffer: 8 * 1024 * 1024 },
    );
    return existsSync(outputPath);
  } catch (error) {
    console.warn("[media] Falha ao gerar miniatura:", error instanceof Error ? error.message : error);
    return false;
  }
}

const MAX_THUMB_BYTES = 15 * 1024 * 1024;

/**
 * Recebe uma imagem enviada pelo usuário e gera uma capa 1080×1920 (9:16)
 * em JPEG, pronta para ser usada como cover_url de um Reel.
 */
export async function saveVideoThumbnail(
  body: ReadableStream<Uint8Array> | null,
  opts: { userId: string; videoId: string; mimeType: string },
): Promise<string> {
  if (!body) throw new Error("Corpo da requisição vazio.");
  const mime = opts.mimeType.split(";")[0].trim().toLowerCase();
  const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : mime === "image/jpeg" ? "jpg" : null;
  if (!ext) throw new Error("Formato de imagem não aceito. Envie JPEG, PNG ou WebP.");
  ensureDataDirs();
  const tempKey = path.posix.join("thumbs", opts.userId, `${opts.videoId}-upload-${randomUUID()}.${ext}`);
  const tempPath = dataPath(tempKey);
  await fs.mkdir(path.dirname(tempPath), { recursive: true });

  let size = 0;
  const limitStream = new Transform({
    transform(chunk, _enc, callback) {
      size += chunk.length;
      if (size > MAX_THUMB_BYTES) {
        callback(new Error("A imagem excede 15 MB."));
        return;
      }
      callback(null, chunk);
    },
  });
  try {
    await pipeline(Readable.fromWeb(body as import("node:stream/web").ReadableStream), limitStream, createWriteStream(tempPath));
  } catch (error) {
    deleteQuietly(tempPath);
    throw error;
  }
  if (size === 0) {
    deleteQuietly(tempPath);
    throw new Error("Imagem vazia.");
  }

  const finalKey = path.posix.join("thumbs", opts.userId, `${opts.videoId}-custom.jpg`);
  const finalPath = dataPath(finalKey);
  try {
    await execFileAsync(
      ffmpegBin(),
      [
        "-y",
        "-i",
        tempPath,
        "-vf",
        "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920",
        "-frames:v",
        "1",
        "-q:v",
        "2",
        finalPath,
      ],
      { timeout: 60_000, windowsHide: true, maxBuffer: 8 * 1024 * 1024 },
    );
  } catch (error) {
    deleteQuietly(tempPath);
    deleteQuietly(finalPath);
    throw new Error(`Não foi possível processar a imagem: ${error instanceof Error ? error.message : String(error)}`);
  }
  deleteQuietly(tempPath);
  return finalKey;
}

export interface SavedUpload {
  id: string;
  fileKey: string;
  thumbKey: string | null;
  relativePath: string;
  probe: ProbeResult;
  size: number;
  mimeType: string;
  originalName: string;
}

export async function saveVideoUpload(
  body: ReadableStream<Uint8Array> | null,
  opts: { userId: string; fileName: string; mimeType: string },
): Promise<SavedUpload> {
  if (!body) throw new Error("Corpo da requisição vazio.");
  const mime = opts.mimeType.split(";")[0].trim().toLowerCase();
  const ext = ALLOWED_EXT[mime] || (opts.fileName.toLowerCase().endsWith(".mov") ? "mov" : opts.fileName.toLowerCase().endsWith(".mp4") ? "mp4" : null);
  if (!ext) throw new Error("Formato não aceito. Envie MP4, MOV ou M4V.");
  ensureDataDirs();
  const id = randomUUID();
  const folder = path.join("uploads", opts.userId);
  await fs.mkdir(dataPath(folder), { recursive: true });
  const fileKey = path.posix.join("uploads", opts.userId, `${id}.${ext}`);
  const absolute = dataPath(fileKey);
  const maxBytes = MAX_UPLOAD_MB * 1024 * 1024;

  let size = 0;
  const limitStream = new Transform({
    transform(chunk, _enc, callback) {
      size += chunk.length;
      if (size > maxBytes) {
        callback(new Error(`O arquivo excede o limite de ${MAX_UPLOAD_MB} MB.`));
        return;
      }
      callback(null, chunk);
    },
  });
  try {
    await pipeline(Readable.fromWeb(body as import("node:stream/web").ReadableStream), limitStream, createWriteStream(absolute));
  } catch (error) {
    deleteQuietly(absolute);
    throw error;
  }
  if (size === 0) {
    deleteQuietly(absolute);
    throw new Error("Arquivo vazio.");
  }

  let probe: ProbeResult = { duration: null, width: null, height: null, videoCodec: null, audioCodec: null };
  try {
    probe = await probeVideo(absolute);
  } catch (error) {
    console.warn("[media] ffprobe falhou:", error instanceof Error ? error.message : error);
  }
  if (probe.videoCodec && !["h264", "hevc"].includes(probe.videoCodec)) {
    deleteQuietly(absolute);
    throw new Error(`Codec de vídeo "${probe.videoCodec}" não é aceito pelo Instagram. Converta para H.264 (MP4).`);
  }

  const thumbRelative = path.posix.join("thumbs", opts.userId, `${id}.jpg`);
  await fs.mkdir(dataPath("thumbs", opts.userId), { recursive: true });
  const thumbOk = await generateThumbnail(absolute, dataPath(thumbRelative), probe.duration);

  return {
    id,
    fileKey,
    thumbKey: thumbOk ? thumbRelative : null,
    relativePath: fileKey,
    probe,
    size,
    mimeType: mime,
    originalName: opts.fileName,
  };
}

export function videoAbsolutePath(fileKey: string): string {
  return resolveInside(dataPath(), fileKey);
}

export function thumbAbsolutePath(thumbKey: string): string {
  return resolveInside(dataPath(), thumbKey);
}

export function removeVideoFiles(fileKey: string | null, thumbKey: string | null): void {
  if (fileKey) deleteQuietly(videoAbsolutePath(fileKey));
  if (thumbKey) deleteQuietly(thumbAbsolutePath(thumbKey));
}

export function readThumb(thumbKey: string | null): Buffer | null {
  if (!thumbKey) return null;
  try {
    return readFileSync(thumbAbsolutePath(thumbKey));
  } catch {
    return null;
  }
}

/* ─── URLs públicas para a Meta ─────────────────────────────────────────── */

export class PublicMediaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PublicMediaError";
  }
}

function supabaseConfig(): { url: string; key: string; bucket: string } | null {
  const url = process.env.SUPABASE_URL?.trim().replace(/\/$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const bucket = process.env.SUPABASE_MEDIA_BUCKET?.trim() || "viralhub-media";
  return url && key ? { url, key, bucket } : null;
}

async function uploadToSupabase(absolutePath: string, objectKey: string): Promise<void> {
  const cfg = supabaseConfig();
  if (!cfg) throw new PublicMediaError("Supabase Storage não configurado.");
  const data = await fs.readFile(absolutePath);
  const res = await fetch(`${cfg.url}/storage/v1/object/${cfg.bucket}/${objectKey}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.key}`,
      apikey: cfg.key,
      "Content-Type": "application/octet-stream",
      "x-upsert": "true",
      "cache-control": "3600",
    },
    body: new Uint8Array(data),
    signal: AbortSignal.timeout(120_000),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new PublicMediaError(`Falha ao enviar mídia ao Supabase Storage (HTTP ${res.status}). ${text.slice(0, 200)}`);
  }
}

async function supabaseSignedUrl(objectKey: string): Promise<string> {
  const cfg = supabaseConfig();
  if (!cfg) throw new PublicMediaError("Supabase Storage não configurado.");
  const res = await fetch(`${cfg.url}/storage/v1/object/sign/${cfg.bucket}/${objectKey}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.key}`,
      apikey: cfg.key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ expiresIn: 7200 }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new PublicMediaError(`Falha ao assinar URL no Supabase Storage (HTTP ${res.status}). ${text.slice(0, 200)}`);
  }
  const json = (await res.json()) as { signedURL?: string; signedUrl?: string };
  const signed = json.signedURL || json.signedUrl;
  if (!signed) throw new PublicMediaError("Supabase não retornou a URL assinada.");
  const full = signed.startsWith("http") ? signed : `${cfg.url}/storage/v1${signed.startsWith("/") ? "" : "/"}${signed}`;
  return full;
}

async function dbMarkSynced(videoId: string): Promise<void> {
  getDb().prepare("UPDATE videos SET storage_synced_at = ? WHERE id = ?").run(nowIso(), videoId);
}

/**
 * Resolve uma URL pública para a Meta. Prioriza Supabase Storage (recomendado em
 * produção); caso contrário usa PUBLIC_MEDIA_BASE_URL com URL assinada do app.
 * Nunca simula silenciosamente: se nada estiver configurado, falha com instrução.
 */
export async function publicMediaUrl(
  video: { id: string; file_key: string; thumb_key: string | null },
  kind: "video" | "thumb",
): Promise<string> {
  const supabase = supabaseConfig();
  if (supabase) {
    const source = kind === "video" ? video.file_key : video.thumb_key;
    if (!source) throw new PublicMediaError("Miniatura não disponível para esta publicação.");
    const objectKey = `${kind === "video" ? "videos" : "covers"}/${path.posix.basename(source)}`;
    const absolute = kind === "video" ? videoAbsolutePath(video.file_key) : thumbAbsolutePath(source);
    await uploadToSupabase(absolute, objectKey);
    if (kind === "video") await dbMarkSynced(video.id);
    return supabaseSignedUrl(objectKey);
  }
  const base = process.env.PUBLIC_MEDIA_BASE_URL?.trim().replace(/\/$/, "");
  if (!base) {
    throw new PublicMediaError(
      "PUBLIC_MEDIA_BASE_URL não configurada. A Meta precisa baixar o vídeo por HTTPS. Configure PUBLIC_MEDIA_BASE_URL (ou Supabase Storage) antes de publicar.",
    );
  }
  const token = await signMediaToken(video.id, kind, 7200);
  return `${base}/api/media/public/${kind}/${video.id}?token=${encodeURIComponent(token)}`;
}

const reelsJobs = new Map<string, Promise<{ changed: boolean }>>();

/**
 * Garante que o arquivo atenda aos requisitos de Reels da Meta:
 * 9:16, no mínimo 540×960, H.264 + AAC e faststart. Se necessário,
 * converte para 1080×1920 com padding e atualiza os metadados no banco.
 */
export async function ensureReelsCompatible(
  videoId: string,
  fileKey: string,
  options: { force?: boolean } = {},
): Promise<{ changed: boolean }> {
  const running = reelsJobs.get(fileKey);
  if (running) return running;
  const job = normalizeReels(videoId, fileKey, options.force === true).finally(() => reelsJobs.delete(fileKey));
  reelsJobs.set(fileKey, job);
  return job;
}

async function normalizeReels(videoId: string, fileKey: string, force = false): Promise<{ changed: boolean }> {
  const absolute = videoAbsolutePath(fileKey);
  let probe = await probeVideo(absolute);
  if (probe.duration !== null && (probe.duration < 3 || probe.duration > 900)) {
    throw new Error(
      `O Reel tem ${probe.duration.toFixed(1)}s. A Meta aceita vídeos entre 3 segundos e 15 minutos.`,
    );
  }
  const ratio = probe.width && probe.height ? probe.width / probe.height : 0;
  const compliant =
    probe.videoCodec === "h264" &&
    probe.audioCodec === "aac" &&
    ratio >= 0.5 &&
    ratio <= 0.65 &&
    (probe.width ?? 0) >= 540 &&
    (probe.height ?? 0) >= 960;
  if (compliant && !force) return { changed: false };

  const tempPath = `${absolute}.reels-${Date.now()}.mp4`;
  const hasAudio = !!probe.audioCodec;
  const args = [
    "-y",
    "-i",
    absolute,
    ...(hasAudio ? [] : ["-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=44100"]),
    "-map",
    "0:v:0",
    "-map",
    hasAudio ? "0:a:0?" : "1:a:0",
    "-vf",
    "scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2:color=black",
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "23",
    "-profile:v",
    "high",
    "-level",
    "4.0",
    "-pix_fmt",
    "yuv420p",
    "-r",
    "30",
    "-c:a",
    "aac",
    "-b:a",
    "128k",
    "-ar",
    "44100",
    "-ac",
    "2",
    "-movflags",
    "+faststart",
    ...(hasAudio ? [] : ["-shortest"]),
    tempPath,
  ];

  try {
    await execFileAsync(ffmpegBin(), args, { timeout: 10 * 60_000, windowsHide: true, maxBuffer: 16 * 1024 * 1024 });
    await fs.copyFile(tempPath, absolute);
  } catch (error) {
    deleteQuietly(tempPath);
    throw new Error(
      `Falha ao converter o vídeo para o formato de Reels: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  deleteQuietly(tempPath);

  probe = await probeVideo(absolute);
  const stat = statSync(absolute);
  getDb()
    .prepare(
      "UPDATE videos SET width = ?, height = ?, duration_sec = ?, size_bytes = ?, mime_type = 'video/mp4', updated_at = ? WHERE id = ?",
    )
    .run(probe.width, probe.height, probe.duration, stat.size, nowIso(), videoId);
  return { changed: true };
}

export function publicMediaReady(): boolean {
  return !!supabaseConfig() || hasPublicMediaBase();
}

export function publicMediaProvider(): "supabase" | "url" | "none" {
  if (supabaseConfig()) return "supabase";
  if (process.env.PUBLIC_MEDIA_BASE_URL?.trim()) return "url";
  return "none";
}

export function streamFile(
  request: Request,
  absolutePath: string,
  contentType: string,
  cacheControl = "private, max-age=3600",
): Response {
  let stat: import("node:fs").Stats;
  try {
    stat = statSync(absolutePath);
  } catch {
    return new Response("Arquivo não encontrado.", { status: 404 });
  }
  const range = request.headers.get("range");
  if (range) {
    const match = /bytes=(\d*)-(\d*)/.exec(range);
    if (match) {
      const start = match[1] ? Number(match[1]) : 0;
      const end = match[2] ? Math.min(Number(match[2]), stat.size - 1) : stat.size - 1;
      if (start > end || start >= stat.size) {
        return new Response("Range inválido.", { status: 416, headers: { "Content-Range": `bytes */${stat.size}` } });
      }
      const stream = createReadStream(absolutePath, { start, end });
      return new Response(Readable.toWeb(stream) as unknown as ReadableStream, {
        status: 206,
        headers: {
          "Content-Type": contentType,
          "Content-Length": String(end - start + 1),
          "Content-Range": `bytes ${start}-${end}/${stat.size}`,
          "Accept-Ranges": "bytes",
          "Cache-Control": cacheControl,
        },
      });
    }
  }
  const stream = createReadStream(absolutePath);
  return new Response(Readable.toWeb(stream) as unknown as ReadableStream, {
    headers: {
      "Content-Type": contentType,
      "Content-Length": String(stat.size),
      "Accept-Ranges": "bytes",
      "Cache-Control": cacheControl,
    },
  });
}
