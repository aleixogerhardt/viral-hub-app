const Database = require("better-sqlite3");
const db = new Database(".data/viralhub.db", { readonly: true });

const pubs = db
  .prepare(
    `SELECT p.id, p.status, p.video_id, p.account_id, p.scheduled_at, p.created_at, p.attempts, p.max_attempts,
            p.error_code, p.last_error, p.container_id, p.container_created_at, p.remote_media_id, p.permalink, p.updated_at,
            v.title, v.width, v.height, v.duration_sec, v.size_bytes, v.mime_type, v.file_key
     FROM publications p JOIN videos v ON v.id = p.video_id
     WHERE p.account_id = '9e5dcf7e-376f-4a7d-9a27-da000602999a'
     ORDER BY p.created_at DESC LIMIT 10`,
  )
  .all();

console.log("PUBLICACOES DA CONTA REAL");
for (const p of pubs) {
  console.log(
    JSON.stringify({
      id: p.id,
      status: p.status,
      video: p.title?.slice(0, 40),
      dims: `${p.width}x${p.height}`,
      duration: p.duration_sec,
      size: p.size_bytes,
      scheduled_at: p.scheduled_at,
      created_at: p.created_at,
      updated_at: p.updated_at,
      attempts: `${p.attempts}/${p.max_attempts}`,
      error_code: p.error_code,
      container_id: p.container_id,
      remote_media_id: p.remote_media_id,
      last_error: p.last_error,
    }),
  );
}

console.log("\nEVENTOS DAS 5 MAIS RECENTES");
for (const p of pubs.slice(0, 5)) {
  const events = db
    .prepare("SELECT created_at, level, message FROM publication_events WHERE publication_id = ? ORDER BY created_at ASC")
    .all(p.id);
  console.log(`\n# ${p.id} (${p.status})`);
  for (const e of events) console.log(`  ${e.created_at} [${e.level}] ${e.message}`);
}
