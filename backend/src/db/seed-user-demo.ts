import fs from "node:fs/promises";
import path from "node:path";
import { getPool, closePool, sql } from "./pool";

async function seedUserDemo(): Promise<void> {
  const email = process.argv[2]?.trim();
  if (!email || email.length > 320 || !email.includes("@")) {
    throw new Error("Provide the email of an existing active user: npm run db:seed:demo:user -- user@example.com");
  }
  const source = await fs.readFile(path.join(process.cwd(), "db", "demo-user-seed.sql"), "utf8");
  const pool = await getPool();
  const result = await pool.request().input("email", sql.NVarChar(320), email).batch(source);
  console.log(`Demo workflow ready. Disclosure ID: ${result.recordset[0].disclosureId}`);
}

seedUserDemo().catch((error: unknown) => {
  console.error("User demo data operation failed.");
  console.error(error instanceof Error ? error.message : "Unknown demo data error");
  process.exitCode = 1;
}).finally(closePool);
