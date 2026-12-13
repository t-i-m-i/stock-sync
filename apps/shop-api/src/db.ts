// The shop's database: SQLite, via Bun's built-in driver (no native module to install).
//
// Three tables, deliberately simple (no foreign keys, no joins):
//   products         - what the shop sells, with the stock it believes it has
//   orders           - one row per purchase (denormalised: stores the sku directly)
//   processed_events - every stock event received from the warehouse. It does two jobs:
//                      (1) idempotency: "have I seen this eventId already?"
//                      (2) it is the "sync inbox" the UI shows.
import { Database } from "bun:sqlite";

/** The products every fresh database starts with. `clear-data` returns the shop to exactly this. */
export const SEED_PRODUCTS = [
  { sku: "SKU-1001", title: "Espresso Beans 1kg", priceCents: 2499, stock: 40 },
  { sku: "SKU-1002", title: "Ceramic Mug", priceCents: 1299, stock: 60 },
  { sku: "SKU-1003", title: "French Press", priceCents: 3499, stock: 25 },
  { sku: "SKU-1004", title: "Paper Filters (100)", priceCents: 699, stock: 80 },
  { sku: "SKU-1005", title: "Hand Grinder", priceCents: 5900, stock: 15 },
  { sku: "SKU-1006", title: "Milk Frother", priceCents: 1999, stock: 30 },
] as const;

export function openDb(path = ":memory:"): Database {
  const db = new Database(path, { create: true });
  // WAL mode lets the running server and the seed / clear-data scripts use the file at the same time.
  db.run("PRAGMA journal_mode = WAL");
  db.run(`
    CREATE TABLE IF NOT EXISTS products (
      id          INTEGER PRIMARY KEY,
      sku         TEXT NOT NULL UNIQUE,
      title       TEXT NOT NULL,
      price_cents INTEGER NOT NULL,
      stock       INTEGER NOT NULL CHECK (stock >= 0)   -- the database itself refuses negative stock
    )`);
  db.run(`
    CREATE TABLE IF NOT EXISTS orders (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      sku        TEXT NOT NULL,
      quantity   INTEGER NOT NULL,
      created_at TEXT NOT NULL
    )`);
  db.run(`
    CREATE TABLE IF NOT EXISTS processed_events (
      event_id      TEXT PRIMARY KEY,   -- PRIMARY KEY = the same event can be stored only once
      source        TEXT NOT NULL,
      sku           TEXT NOT NULL,
      delta         INTEGER NOT NULL,   -- what the event asked for
      applied_delta INTEGER NOT NULL,   -- what we actually did (0 for unknown sku, smaller if clamped at 0)
      applied_at    TEXT NOT NULL
    )`);
  seedIfEmpty(db);
  return db;
}

/** Insert the seed products, but only into a database that has none yet. */
export function seedIfEmpty(db: Database): void {
  const { n } = db.query<{ n: number }, []>("SELECT COUNT(*) AS n FROM products").get() ?? { n: 0 };
  if (n > 0) return;
  const insert = db.query("INSERT INTO products (sku, title, price_cents, stock) VALUES (?, ?, ?, ?)");
  for (const p of SEED_PRODUCTS) insert.run(p.sku, p.title, p.priceCents, p.stock);
}

/** Delete everything the simulator created and put products back to their seeded state. */
export function resetToSeed(db: Database): void {
  db.transaction(() => {
    db.run("DELETE FROM orders");
    db.run("DELETE FROM processed_events");
    db.run("DELETE FROM products");
    db.run("DELETE FROM sqlite_sequence WHERE name = 'orders'"); // order ids start from 1 again
    seedIfEmpty(db);
  })();
}
