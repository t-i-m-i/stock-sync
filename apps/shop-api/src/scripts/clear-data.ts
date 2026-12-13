// bun run clear-data - delete all orders and sync history, and reset product stock to the seed values.
// Stop the apps first: otherwise events already travelling through Kafka are applied on top of the fresh data.
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { openDb, resetToSeed } from "../db";

const path = process.env.DB_PATH ?? "data/shop.db";
mkdirSync(dirname(path), { recursive: true });
const db = openDb(path);
resetToSeed(db);
db.close();
console.log(`[shop] ${path} reset to seed data`);
