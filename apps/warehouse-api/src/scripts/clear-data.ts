// bun run clear-data - delete all movements and sync history, reset quantities to the seed values.
// Stop the apps first so events still travelling through Kafka are not applied on top of the fresh data.
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { openDb, resetToSeed } from "../db";

const path = process.env.DB_PATH ?? "data/warehouse.db";
mkdirSync(dirname(path), { recursive: true });
const db = openDb(path);
resetToSeed(db);
db.close();
console.log(`[warehouse] ${path} reset to seed data`);
