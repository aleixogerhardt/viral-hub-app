import { loadEnv } from "../src/lib/load-env";

loadEnv();

async function main() {
  const { getDb } = await import("../src/lib/db");
  const { publicMediaUrl } = await import("../src/lib/media");
  const ids = [
    "4423d9ab-8ade-4cfe-bb06-d97e8e9aeb08",
    "77a44173-3096-4673-ac2e-9e5997c4ab9b",
    "8d609c8d-59fe-4703-88e1-ff961a671ad4",
  ];
  for (const id of ids) {
    const video = getDb()
      .prepare("SELECT id, title, file_key, thumb_key FROM videos WHERE id = ?")
      .get(id) as { id: string; title: string; file_key: string; thumb_key: string | null };
    const videoUrl = await publicMediaUrl(video, "video");
    const thumbUrl = video.thumb_key ? await publicMediaUrl(video, "thumb") : null;
    console.log(JSON.stringify({ id, fileKey: video.file_key, thumbKey: video.thumb_key, videoUrl, thumbUrl }));
  }
}

main();
