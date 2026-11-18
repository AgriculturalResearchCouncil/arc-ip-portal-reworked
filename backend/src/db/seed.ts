import fs from "node:fs/promises";
import path from "node:path";
import { getPool, closePool } from "./pool";

async function seed(): Promise<void> {
  const pool = await getPool();
  const source = await fs.readFile(path.join(process.cwd(), "db", "seed.sql"), "utf8");
  const batches = source.split(/^\s*GO\s*$/gim).map((batch) => batch.trim()).filter(Boolean);
  for (const batch of batches) await pool.request().batch(batch);
  console.log("Applied db/seed.sql");
}

seed().catch((error: unknown) => {
  console.error("Database seeding failed.");
  console.error(error instanceof Error ? error.message : "Unknown deployment error");
  process.exitCode = 1;
}).finally(closePool);
