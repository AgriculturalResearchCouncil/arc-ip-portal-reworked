const fs = require("node:fs");
const path = require("node:path");
const Database = require("better-sqlite3");

const requestedPath = process.env.SQLITE_DB_PATH || path.join(process.cwd(), "db", "arc-ip-portal-demo.sqlite");
if (process.argv.includes("--cleanup") && requestedPath !== ":memory:" && !fs.existsSync(requestedPath)) {
  console.error(`SQLite database not found: ${requestedPath}`);
  process.exitCode = 1;
} else {
  const databasePath = requestedPath === ":memory:" ? requestedPath : path.resolve(requestedPath);
  const db = new Database(databasePath);
  try {
    db.pragma("foreign_keys = ON");
    const cleanup = process.argv.includes("--cleanup");
    if (!cleanup) {
      const schema = fs.readFileSync(path.join(process.cwd(), "db", "sqlite-schema.sql"), "utf8");
      db.exec(schema);
      if (!db.pragma("table_info(documents)").some((column) => column.name === "description")) {
        db.exec("ALTER TABLE documents ADD COLUMN description TEXT CHECK(description IS NULL OR length(description) <= 2000)");
      }
    }
    const sqlFile = cleanup ? "sqlite-demo-cleanup.sql" : "sqlite-demo-seed.sql";
    db.exec(fs.readFileSync(path.join(process.cwd(), "db", sqlFile), "utf8"));
    const violations = db.pragma("foreign_key_check");
    if (violations.length) throw new Error(`SQLite foreign key check failed: ${JSON.stringify(violations)}`);
    console.log(`Applied db/${sqlFile} to ${databasePath}`);
  } catch (error) {
    console.error("SQLite demo data operation failed.");
    console.error(error instanceof Error ? error.message : "Unknown demo data error");
    process.exitCode = 1;
  } finally {
    db.close();
  }
}
