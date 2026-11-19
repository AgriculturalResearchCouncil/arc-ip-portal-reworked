import fs from "node:fs/promises";
import path from "node:path";
import { getPool, closePool } from "./pool";

async function seedDemo(): Promise<void> {
  const file = process.argv.includes("--cleanup") ? "demo-cleanup.sql" : "demo-seed.sql";
  const source = await fs.readFile(path.join(process.cwd(), "db", file), "utf8");
  const pool = await getPool();
  await pool.request().batch(source);
  console.log(`Applied db/${file}`);
}

seedDemo().catch((error: unknown) => {
  console.error("Demo data operation failed.");
  console.error(error instanceof Error ? error.message : "Unknown demo data error");
  process.exitCode = 1;
}).finally(closePool);
