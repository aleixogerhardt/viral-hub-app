import { loadEnv } from "../src/lib/load-env";

loadEnv();

async function main() {
  const { seedDemoForUser, removeDemoForUser } = await import("../src/lib/demo");
  const { createUser } = await import("../src/lib/users");
  const { getDb } = await import("../src/lib/db");

  const email = process.env.DEMO_EMAIL?.trim();
  const password = process.env.DEMO_PASSWORD;

  if (!email || !password || password.length < 8) {
    console.error("[seed-demo] Defina DEMO_EMAIL e DEMO_PASSWORD (mínimo 8 caracteres) no .env.local antes de rodar o seed.");
    process.exit(1);
  }
  const db = getDb();
  let user = db.prepare("SELECT id, name FROM users WHERE email = ?").get(email) as { id: string; name: string } | undefined;
  if (!user) {
    const created = await createUser({ name: "Conta Demo", email, password });
    user = { id: created.id, name: created.name };
    console.log(`Usuário demo criado: ${email}`);
  } else {
    console.log(`Usuário demo existente: ${email}`);
  }
  removeDemoForUser(user.id);
  const result = await seedDemoForUser(user.id);
  console.log("\n◆ Dados de demonstração prontos");
  console.log(`  contas DEMO: ${result.accounts}`);
  console.log(`  vídeos DEMO: ${result.videos}`);
  console.log(`  publicações DEMO: ${result.publications}`);
  console.log(`  métricas DEMO: ${result.metrics}`);
  console.log("\nLogin:");
  console.log(`  e-mail: ${email}`);
  console.log(`  senha:  ${password}`);
  console.log("\nTudo é marcado como DEMO. Nada é enviado ao Instagram.\n");
}

main().catch((error) => {
  console.error("[seed-demo] falha:", error);
  process.exit(1);
});
