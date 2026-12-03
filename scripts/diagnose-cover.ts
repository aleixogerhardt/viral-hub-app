import { loadEnv } from "../src/lib/load-env";

loadEnv();

async function poll(label: string, containerId: string, token: string) {
  const { getContainerStatus } = await import("../src/lib/meta/publish");
  for (let i = 0; i < 24; i++) {
    await new Promise((r) => setTimeout(r, 5000));
    const status = await getContainerStatus(containerId, token);
    console.log(`${label} ${i + 1}: ${status.status_code} - ${status.status}`);
    if (status.status_code !== "IN_PROGRESS") return status.status_code;
  }
  return "TIMEOUT";
}

async function main() {
  const { getDb } = await import("../src/lib/db");
  const { getAccountToken } = await import("../src/lib/accounts");
  const { publicMediaUrl } = await import("../src/lib/media");
  const { createReelContainer } = await import("../src/lib/meta/publish");
  const account = getDb()
    .prepare("SELECT * FROM instagram_accounts WHERE is_demo = 0 AND status = 'connected' LIMIT 1")
    .get() as import("../src/lib/types").InstagramAccount;
  const token = await getAccountToken(account);

  const video = getDb()
    .prepare("SELECT id, title, file_key, thumb_key FROM videos WHERE id = ?")
    .get("4423d9ab-8ade-4cfe-bb06-d97e8e9aeb08") as {
    id: string;
    title: string;
    file_key: string;
    thumb_key: string | null;
  };
  const videoUrl = await publicMediaUrl(video, "video");
  const exactCover = await publicMediaUrl(video, "thumb");

  const gradientVideo = getDb()
    .prepare("SELECT id, title, file_key, thumb_key FROM videos WHERE id = ?")
    .get("8d609c8d-59fe-4703-88e1-ff961a671ad4") as {
    id: string;
    title: string;
    file_key: string;
    thumb_key: string | null;
  };
  const gradientCover = await publicMediaUrl(gradientVideo, "thumb");

  console.log("TESTE A: vídeo 24s + capa exata que falhou (484 KB, 1080x1920)");
  const a = await createReelContainer(account.ig_user_id, token, {
    videoUrl,
    caption: "Diagnóstico interno Viral Hub (não publicar)",
    coverUrl: exactCover,
  });
  console.log("container A:", a.id);
  console.log("resultado A:", await poll("A", a.id, token));

  console.log("\nTESTE B: mesmo vídeo + capa gradiente (37 KB, 1080x1920)");
  const b = await createReelContainer(account.ig_user_id, token, {
    videoUrl,
    caption: "Diagnóstico interno Viral Hub (não publicar)",
    coverUrl: gradientCover,
  });
  console.log("container B:", b.id);
  console.log("resultado B:", await poll("B", b.id, token));
}

main();
