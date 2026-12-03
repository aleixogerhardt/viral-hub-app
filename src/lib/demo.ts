import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import { randomUUID } from "node:crypto";
import ffmpegStatic from "ffmpeg-static";
import { getDb, newId, nowIso } from "./db";
import { dataPath, deleteQuietly, ensureDataDirs } from "./paths";
import { generateThumbnail, probeVideo } from "./media";
import { logAction, notify } from "./activity";

const execFileAsync = promisify(execFile);
const TZ_DAY_MS = 86400_000;

const DEMO_ACCOUNTS = [
  { username: "viralhub.demo", display: "Viral Hub • Demo", followers: 128400, type: "MEDIA_CREATOR", niche: "Entretenimento" },
  { username: "curiosidades.demo", display: "Curiosidades • Demo", followers: 48600, type: "BUSINESS", niche: "Curiosidades" },
  { username: "humor.demo", display: "Humor Diário • Demo", followers: 9120, type: "MEDIA_CREATOR", niche: "Humor" },
];

const DEMO_VIDEOS = [
  { title: "Demo · Transição neon", category: "Entretenimento", caption: "Uma pausa visual no meio do feed. Salve para inspirar seu próximo Reel.", hue: 20 },
  { title: "Demo · Curiosidade do dia", category: "Curiosidades", caption: "Você sabia? Alguns detalhes passam despercebidos no dia a dia.", hue: 190 },
  { title: "Demo · Reação engraçada", category: "Humor", caption: "Quando você tenta explicar algo e a pessoa entende outra coisa.", hue: 320 },
  { title: "Demo · Motivacional", category: "Motivação", caption: "Um lembrete simples para continuar: progresso também é avanço.", hue: 90 },
  { title: "Demo · Tecnologia", category: "Tecnologia", caption: "O detalhe de tecnologia que muita gente não nota no celular.", hue: 240 },
  { title: "Demo · Bastidores", category: "Outros", caption: "Bastidores: o cuidado por trás de cada publicação.", hue: 40 },
];

const CAPTIONS = [
  "Esse é o tipo de conteúdo que faz a gente parar no feed. Concorda?",
  "Salve este vídeo para rever depois e comente o que você achou.",
  "Um detalhe simples que muda o jeito de ver o dia.",
  "Compartilhe com alguém que precisa ver isso hoje.",
  "O que você faria nessa situação? Conta aqui embaixo.",
];

function demoVideoCommand(output: string, hue: number): string[] {
  return [
    "-y",
    "-f",
    "lavfi",
    "-i",
    `gradients=size=540x960:rate=30:c0=0x0d1020:c1=0x6d5cff:x0=0:y0=0:x1=540:y1=960:duration=4`,
    "-f",
    "lavfi",
    "-i",
    "anullsrc=r=44100:cl=stereo",
    "-shortest",
    "-vf",
    `hue=h='${hue}+18*t':s=1.15,format=yuv420p`,
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "30",
    "-c:a",
    "aac",
    "-b:a",
    "64k",
    "-t",
    "4",
    "-movflags",
    "+faststart",
    output,
  ];
}

async function renderDemoVideo(output: string, hue: number): Promise<void> {
  const bin = ffmpegStatic as unknown as string;
  try {
    await execFileAsync(bin, demoVideoCommand(output, hue), { timeout: 120_000, windowsHide: true });
  } catch {
    // Fallback para ambientes onde o filtro gradients não está disponível.
    await execFileAsync(
      bin,
      [
        "-y",
        "-f",
        "lavfi",
        "-i",
        "testsrc2=size=540x960:rate=30:duration=4",
        "-f",
        "lavfi",
        "-i",
        "anullsrc=r=44100:cl=stereo",
        "-shortest",
        "-vf",
        `hue=h=${hue},format=yuv420p`,
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "30",
        "-c:a",
        "aac",
        "-b:a",
        "64k",
        "-t",
        "4",
        "-movflags",
        "+faststart",
        output,
      ],
      { timeout: 120_000, windowsHide: true },
    );
  }
}

export interface DemoSeedResult {
  accounts: number;
  videos: number;
  publications: number;
  metrics: number;
  alreadyExisted: boolean;
}

/**
 * Cria dados claramente marcados como DEMO para o usuário informado.
 * Nada aqui é enviado à Meta e toda métrica tem source='demo'.
 */
export async function seedDemoForUser(userId: string): Promise<DemoSeedResult> {
  const db = getDb();
  ensureDataDirs();
  const existing = db.prepare("SELECT COUNT(*) c FROM instagram_accounts WHERE user_id = ? AND is_demo = 1").get(userId) as { c: number };
  if (existing.c > 0) {
    return { accounts: existing.c, videos: 0, publications: 0, metrics: 0, alreadyExisted: true };
  }

  const categories = db.prepare("SELECT id, name FROM categories WHERE user_id = ?").all(userId) as { id: string; name: string }[];
  const categoryByName = new Map(categories.map((c) => [c.name, c.id]));
  const now = new Date();
  const nowIsoStr = now.toISOString();

  const accounts: { id: string; username: string; followers: number }[] = [];
  const insertAccount = db.prepare(
    `INSERT INTO instagram_accounts (id, user_id, ig_user_id, fb_page_id, username, display_name, account_type, profile_picture_url,
      access_token_encrypted, token_expires_at, scopes, status, last_error, last_sync_at, last_published_at, followers_count, media_count,
      is_demo, connected_at, updated_at)
     VALUES (?, ?, ?, NULL, ?, ?, ?, NULL, NULL, NULL, NULL, 'connected', NULL, ?, NULL, ?, ?, 1, ?, ?)`,
  );
  for (let i = 0; i < DEMO_ACCOUNTS.length; i++) {
    const acc = DEMO_ACCOUNTS[i];
    const id = newId();
    insertAccount.run(
      id,
      userId,
      `demo_ig_${randomUUID()}`,
      acc.username,
      acc.display,
      acc.type,
      nowIsoStr,
      acc.followers,
      48 + i * 17,
      new Date(now.getTime() - (60 - i * 7) * TZ_DAY_MS).toISOString(),
      nowIsoStr,
    );
    accounts.push({ id, username: acc.username, followers: acc.followers });
    const insertSnapshot = db.prepare(
      "INSERT OR IGNORE INTO account_snapshots (id, account_id, followers_count, media_count, captured_at, source) VALUES (?, ?, ?, ?, ?, 'demo')",
    );
    for (let d = 13; d >= 0; d--) {
      const day = new Date(now.getTime() - d * TZ_DAY_MS);
      day.setUTCHours(12, 0, 0, 0);
      const growth = Math.round(acc.followers * (0.035 * (13 - d) / 13) * (1 + i * 0.08));
      insertSnapshot.run(newId(), id, acc.followers - growth, 40 + i * 15 - Math.floor((13 - d) / 4), day.toISOString());
    }
  }

  const videos: { id: string; accountIndex: number }[] = [];
  for (let i = 0; i < DEMO_VIDEOS.length; i++) {
    const item = DEMO_VIDEOS[i];
    const id = newId();
    const relative = `uploads/${userId}/demo-${id}.mp4`;
    const thumbRelative = `thumbs/${userId}/demo-${id}.jpg`;
    const absolute = dataPath(relative);
    await fs.mkdir(dataPath("uploads", userId), { recursive: true });
    await fs.mkdir(dataPath("thumbs", userId), { recursive: true });
    await renderDemoVideo(absolute, item.hue);
    const probe = await probeVideo(absolute);
    const thumbOk = await generateThumbnail(absolute, dataPath(thumbRelative), probe.duration);
    const stat = await fs.stat(absolute);
    db.prepare(
      `INSERT INTO videos (id, user_id, category_id, title, original_name, file_key, thumb_key, mime_type, size_bytes, duration_sec,
        width, height, status, storage_synced_at, is_demo, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'video/mp4', ?, ?, ?, ?, 'ready', NULL, 1, ?, ?)`,
    ).run(
      id,
      userId,
      categoryByName.get(item.category) || null,
      item.title,
      `${item.title}.mp4`,
      relative,
      thumbOk ? thumbRelative : null,
      stat.size,
      probe.duration ?? 4,
      probe.width ?? 540,
      probe.height ?? 960,
      new Date(now.getTime() - (10 - i) * TZ_DAY_MS).toISOString(),
      nowIsoStr,
    );
    videos.push({ id, accountIndex: i % accounts.length });
  }

  const publicationIds: string[] = [];
  let metricsCreated = 0;
  const insertPub = db.prepare(
    `INSERT INTO publications (id, user_id, video_id, account_id, caption, hashtags, status, scheduled_at, timezone, attempts, max_attempts,
      priority, container_id, container_created_at, publish_attempted_at, remote_media_id, permalink, last_error, error_code, requires_review,
      next_attempt_at, locked_at, lock_owner, idempotency_key, is_demo, created_at, updated_at, published_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'America/Sao_Paulo', ?, 3, 0, NULL, NULL, NULL, ?, NULL, ?, ?, 0, NULL, NULL, NULL, ?, 1, ?, ?, ?)`,
  );
  const insertMetric = db.prepare(
    `INSERT OR IGNORE INTO metrics (id, user_id, account_id, publication_id, remote_media_id, captured_at, views, reach, likes, comments,
      shares, saved, interactions, source, raw_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'demo', NULL)`,
  );
  const insertEvent = db.prepare(
    "INSERT INTO publication_events (id, publication_id, level, message, created_at) VALUES (?, ?, 'info', ?, ?)",
  );

  for (let i = 0; i < 12; i++) {
    const video = videos[i % videos.length];
    const account = accounts[i % accounts.length];
    const publishedAt = new Date(now.getTime() - (11 - i) * TZ_DAY_MS - (i % 3) * 3600_000);
    const scheduledAt = new Date(publishedAt.getTime() - 15 * 60_000);
    const id = newId();
    const mediaId = `demo_media_${randomUUID().slice(0, 12)}`;
    const caption = `${CAPTIONS[i % CAPTIONS.length]}\n\n#demo #conteudo #reels`;
    insertPub.run(
      id,
      userId,
      video.id,
      account.id,
      caption,
      "",
      "published",
      scheduledAt.toISOString(),
      1,
      mediaId,
      null,
      null,
      `demo:${id}`,
      publishedAt.toISOString(),
      publishedAt.toISOString(),
      publishedAt.toISOString(),
    );
    publicationIds.push(id);
    insertEvent.run(newId(), id, "Publicação DEMO criada pelo gerador de dados de demonstração.", publishedAt.toISOString());
    const baseViews = 2400 + i * 1300 + account.followers / 40;
    for (let s = 0; s < 4; s++) {
      const captured = new Date(publishedAt.getTime() + s * 1.4 * TZ_DAY_MS);
      if (captured.getTime() > now.getTime()) break;
      const factor = [0.35, 0.68, 0.86, 1][s];
      const views = Math.round(baseViews * factor);
      const reach = Math.round(views * 0.72);
      const likes = Math.round(views * 0.075);
      const comments = Math.round(views * 0.006);
      const shares = Math.round(views * 0.012);
      const saved = Math.round(views * 0.021);
      insertMetric.run(
        newId(),
        userId,
        account.id,
        id,
        mediaId,
        captured.toISOString(),
        views,
        reach,
        likes,
        comments,
        shares,
        saved,
        likes + comments + shares + saved,
      );
      metricsCreated++;
    }
  }

  const upcomingSlots = [
    { days: 1, hour: 9, minute: 30 },
    { days: 1, hour: 18, minute: 0 },
    { days: 2, hour: 12, minute: 15 },
    { days: 3, hour: 20, minute: 45 },
  ];
  for (let i = 0; i < upcomingSlots.length; i++) {
    const slot = upcomingSlots[i];
    const video = videos[(i + 2) % videos.length];
    const account = accounts[(i + 1) % accounts.length];
    const at = new Date(now.getTime() + slot.days * TZ_DAY_MS);
    at.setUTCHours(slot.hour + 3, slot.minute, 0, 0);
    const id = newId();
    insertPub.run(
      id,
      userId,
      video.id,
      account.id,
      `${CAPTIONS[(i + 2) % CAPTIONS.length]}\n\n#demo #agendado`,
      "",
      "scheduled",
      at.toISOString(),
      0,
      null,
      null,
      null,
      `demo:${id}`,
      nowIsoStr,
      nowIsoStr,
      null,
    );
    insertEvent.run(newId(), id, "Publicação DEMO agendada (simulação).", nowIsoStr);
    publicationIds.push(id);
  }

  // Falha simulada claramente identificada.
  {
    const id = newId();
    const failedAt = new Date(now.getTime() - 2 * TZ_DAY_MS);
    insertPub.run(
      id,
      userId,
      videos[3].id,
      accounts[2].id,
      "Conteúdo de demonstração com falha simulada.",
      "#demo",
      "failed",
      failedAt.toISOString(),
      3,
      null,
      "Falha simulada (DEMO): a Meta retornou erro de processamento de vídeo. Nenhuma publicação real ocorreu.",
      "demo_simulated_failure",
      `demo:${id}`,
      failedAt.toISOString(),
      failedAt.toISOString(),
      null,
    );
    publicationIds.push(id);
    insertEvent.run(newId(), id, "Falha simulada para demonstrar o histórico de erros (DEMO).", failedAt.toISOString());
  }

  // Atualiza última publicação das contas.
  db.prepare(
    `UPDATE instagram_accounts SET last_published_at = (
       SELECT MAX(published_at) FROM publications WHERE account_id = instagram_accounts.id AND status = 'published'
     ) WHERE user_id = ? AND is_demo = 1`,
  ).run(userId);

  notify({
    userId,
    type: "info",
    title: "Dados de demonstração carregados",
    message: `Foram criados ${accounts.length} contas, ${videos.length} vídeos e ${publicationIds.length} publicações DEMO. Nada foi enviado ao Instagram.`,
  });
  notify({
    userId,
    type: "warning",
    title: "Falha simulada na fila DEMO",
    message: "Uma publicação falhou de propósito para demonstrar o tratamento de erros e novas tentativas.",
  });
  logAction({
    userId,
    action: "demo.seeded",
    message: "Dados de demonstração criados.",
    meta: { accounts: accounts.length, videos: videos.length, publications: publicationIds.length, metrics: metricsCreated },
  });

  return { accounts: accounts.length, videos: videos.length, publications: publicationIds.length, metrics: metricsCreated, alreadyExisted: false };
}

export function removeDemoForUser(userId: string): { videos: number; accounts: number; publications: number } {
  const db = getDb();
  const demoVideos = db.prepare("SELECT id, file_key, thumb_key FROM videos WHERE user_id = ? AND is_demo = 1").all(userId) as {
    id: string;
    file_key: string;
    thumb_key: string | null;
  }[];
  const demoAccounts = db.prepare("SELECT id FROM instagram_accounts WHERE user_id = ? AND is_demo = 1").all(userId) as { id: string }[];
  const pubCount = (
    db.prepare("SELECT COUNT(*) c FROM publications WHERE user_id = ? AND is_demo = 1").get(userId) as { c: number }
  ).c;
  const tx = db.transaction(() => {
    db.prepare("DELETE FROM metrics WHERE user_id = ? AND (source = 'demo' OR account_id IN (SELECT id FROM instagram_accounts WHERE user_id = ? AND is_demo = 1))").run(userId, userId);
    db.prepare("DELETE FROM publications WHERE user_id = ? AND is_demo = 1").run(userId);
    db.prepare("DELETE FROM account_snapshots WHERE account_id IN (SELECT id FROM instagram_accounts WHERE user_id = ? AND is_demo = 1)").run(userId);
    db.prepare("DELETE FROM videos WHERE user_id = ? AND is_demo = 1").run(userId);
    db.prepare("DELETE FROM instagram_accounts WHERE user_id = ? AND is_demo = 1").run(userId);
    db.prepare("DELETE FROM notifications WHERE user_id = ? AND (title LIKE '%DEMO%' OR title LIKE '%demonstração%' OR message LIKE '%DEMO%')").run(userId);
  });
  tx();
  for (const video of demoVideos) {
    deleteQuietly(dataPath(video.file_key));
    if (video.thumb_key) deleteQuietly(dataPath(video.thumb_key));
  }
  logAction({ userId, action: "demo.removed", message: "Dados de demonstração removidos.", meta: { videos: demoVideos.length, accounts: demoAccounts.length } });
  return { videos: demoVideos.length, accounts: demoAccounts.length, publications: pubCount };
}
