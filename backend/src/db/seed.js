"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const promises_1 = __importDefault(require("node:fs/promises"));
const node_path_1 = __importDefault(require("node:path"));
const pool_1 = require("./pool");
async function seed() {
    const pool = await (0, pool_1.getPool)();
    const source = await promises_1.default.readFile(node_path_1.default.join(process.cwd(), "db", "seed.sql"), "utf8");
    const batches = source.split(/^\s*GO\s*$/gim).map((batch) => batch.trim()).filter(Boolean);
    for (const batch of batches)
        await pool.request().batch(batch);
    console.log("Applied db/seed.sql");
}
seed().catch((error) => {
    console.error("Database seeding failed.");
    console.error(error instanceof Error ? error.message : "Unknown deployment error");
    process.exitCode = 1;
}).finally(pool_1.closePool);
