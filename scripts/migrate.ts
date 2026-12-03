import { loadEnv } from "../src/lib/load-env";

loadEnv();

async function main() {
  const { getDb } = await import("../src/lib/db");
  const db = getDb();
  const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
    .all() as { name: string }[];
  console.log(`Banco migrado em .data/viralhub.db (${tables.length} tabelas):`);
  console.log(tables.map((t) => ` - ${t.name}`).join("\n"));
}

main().catch((error) => {
  console.error("[migrate] falha:", error);
  process.exit(1);
});
