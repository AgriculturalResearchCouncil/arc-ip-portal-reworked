"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const promises_1 = __importDefault(require("node:fs/promises"));
const node_path_1 = __importDefault(require("node:path"));
const pool_1 = require("./pool");
async function seedUserDemo() {
    const email = process.argv[2]?.trim();
    if (!email || email.length > 320 || !email.includes("@")) {
        throw new Error("Provide the email of an existing active user: npm run db:seed:demo:user -- user@example.com");
    }
    const source = await promises_1.default.readFile(node_path_1.default.join(process.cwd(), "db", "demo-user-seed.sql"), "utf8");
    const pool = await (0, pool_1.getPool)();
    const result = await pool.request().input("email", pool_1.sql.NVarChar(320), email).batch(source);
    console.log(`Demo workflow ready. Disclosure ID: ${result.recordset[0].disclosureId}`);
}
seedUserDemo().catch((error) => {
    console.error("User demo data operation failed.");
    console.error(error instanceof Error ? error.message : "Unknown demo data error");
    process.exitCode = 1;
}).finally(pool_1.closePool);
