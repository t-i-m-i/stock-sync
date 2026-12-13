// The warehouse's database. Same idea as the shop's, but different names for the same concepts:
//   shop.products.sku    = warehouse.items.code
//   shop.products.stock  = warehouse.items.qty_on_hand
//
// Tables:
//   items            - inventory: how many of each thing are physically on the shelf
//   movements        - a log of local stock movements (deliveries in, adjustments out)
//   processed_events - events received from the shop (idempotency + the "sync inbox" in the UI)
import { Database } from "bun:sqlite";

/** Same products as the shop sells, under the warehouse's own names and numbers. */
export const SEED_ITEMS = [
  { code: "SKU-1001", name: "Espresso Beans 1kg", qtyOnHand: 40 },
  { code: "SKU-1002", name: "Ceramic Mug", qtyOnHand: 60 },
  { code: "SKU-1003", name: "French Press", qtyOnHand: 25 },
  { code: "SKU-1004", name: "Paper Filters (100)", qtyOnHand: 80 },
  { code: "SKU-1005", name: "Hand Grinder", qtyOnHand: 15 },
  { code: "SKU-1006", name: "Milk Frother", qtyOnHand: 30 },
] as const;

export function openDb(path = ":memory:"): Database {
  const db = new Database(path, { create: true });
  db.run("PRAGMA journal_mode = WAL"); // the server and the scripts can share the file
  db.run(`
    CREATE TABLE IF NOT EXISTS items (
      id          INTEGER PRIMARY KEY,
      code        TEXT NOT NULL UNIQUE,
      name        TEXT NOT NULL,
      qty_on_hand INTEGER NOT NULL CHECK (qty_on_hand >= 0)
    )`);
  db.run(`
    CREATE TABLE IF NOT EXISTS movements (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      code       TEXT NOT NULL,
      kind       TEXT NOT NULL CHECK (kind IN ('delivery', 'adjustment')),
      qty        INTEGER NOT NULL,   -- signed: + for deliveries, - for adjustments
      created_at TEXT NOT NULL
    )`);
  db.run(`
    CREATE TABLE IF NOT EXISTS processed_events (
      event_id      TEXT PRIMARY KEY,
      source        TEXT NOT NULL,
      sku           TEXT NOT NULL,
      delta         INTEGER NOT NULL,
      applied_delta INTEGER NOT NULL,
      applied_at    TEXT NOT NULL
    )`);
  seedIfEmpty(db);
  return db;
}

export function seedIfEmpty(db: Database): void {
  const { n } = db.query<{ n: number }, []>("SELECT COUNT(*) AS n FROM items").get() ?? { n: 0 };
  if (n > 0) return;
  const insert = db.query("INSERT INTO items (code, name, qty_on_hand) VALUES (?, ?, ?)");
  for (const i of SEED_ITEMS) insert.run(i.code, i.name, i.qtyOnHand);
}

/** Delete everything the simulator created and put the items back to their seeded quantities. */
export function resetToSeed(db: Database): void {
  db.transaction(() => {
    db.run("DELETE FROM movements");
    db.run("DELETE FROM processed_events");
    db.run("DELETE FROM items");
    db.run("DELETE FROM sqlite_sequence WHERE name = 'movements'");
    seedIfEmpty(db);
  })();
}
