// bun run seed - create the database and insert the seed products (does nothing if they exist).
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { openDb } from "../db";

const path = process.env.DB_PATH ?? "data/shop.db";
mkdirSync(dirname(path), { recursive: true });
openDb(path).close();
console.log(`[shop] database ready at ${path}`);
