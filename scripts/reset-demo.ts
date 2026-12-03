import { loadEnv } from "../src/lib/load-env";

loadEnv();

async function main() {
  const { removeDemoForUser } = await import("../src/lib/demo");
  const { getDb } = await import("../src/lib/db");
  const email = process.env.DEMO_EMAIL?.trim();
  if (!email) {
    console.log("Defina DEMO_EMAIL no .env.local para remover os dados demo do usuário correto.");
    return;
  }
  const user = getDb().prepare("SELECT id FROM users WHERE email = ?").get(email) as { id: string } | undefined;
  if (!user) {
    console.log("Nenhum usuário demo encontrado.");
    return;
  }
  const result = removeDemoForUser(user.id);
  console.log(`Dados demo removidos: ${result.accounts} contas, ${result.videos} vídeos, ${result.publications} publicações.`);
}

main().catch((error) => {
  console.error("[reset-demo] falha:", error);
  process.exit(1);
});
