// All the warehouse's data operations. Same rule as in the shop:
//   local actions   (receiveDelivery, adjust, voidMovement) change stock AND return an event to publish
//   remote events   (applyRemoteEvent) change stock and return NOTHING to publish -> no echo loop

import type { Database } from "bun:sqlite";
import type {
  StockChangedEvent,
  SyncLogEntry,
  WarehouseItem,
  WarehouseMovement,
} from "@stock-sync/contracts";
import { type ItemRow, type MovementRow, toItem, toMovement, toStockEvent } from "./mapping";

// ---- reads ---------------------------------------------------------------------------------

export function listItems(db: Database): WarehouseItem[] {
  return db.query<ItemRow, []>("SELECT * FROM items ORDER BY id").all().map(toItem);
}

export function listMovements(db: Database, limit = 20): WarehouseMovement[] {
  return db
    .query<MovementRow, [number]>("SELECT * FROM movements ORDER BY id DESC LIMIT ?")
    .all(limit)
    .map(toMovement);
}

export function listSyncLog(db: Database, limit = 20): SyncLogEntry[] {
  return db
    .query<
      {
        event_id: string;
        source: "shop" | "warehouse";
        sku: string;
        delta: number;
        applied_delta: number;
        applied_at: string;
      },
      [number]
    >("SELECT * FROM processed_events ORDER BY applied_at DESC, rowid DESC LIMIT ?")
    .all(limit)
    .map((r) => ({
      eventId: r.event_id,
      source: r.source,
      sku: r.sku,
      delta: r.delta,
      appliedDelta: r.applied_delta,
      appliedAt: r.applied_at,
    }));
}

// ---- local actions (these produce events) --------------------------------------------------

/** Goods arrive: quantity goes up. Returns null for an unknown code. */
export function receiveDelivery(
  db: Database,
  code: string,
  qty: number,
): { movement: WarehouseMovement; event: StockChangedEvent } | null {
  return db.transaction(() => {
    const res = db.run("UPDATE items SET qty_on_hand = qty_on_hand + ? WHERE code = ?", [qty, code]);
    if (res.changes === 0) return null;
    const row = insertMovement(db, code, "delivery", qty);
    return { movement: toMovement(row), event: toStockEvent(code, qty, "delivery") };
  })();
}

/** Stock is lost or recounted lower (damaged, expired...). Returns null if there is not enough on hand. */
export function adjustDown(
  db: Database,
  code: string,
  qty: number,
): { movement: WarehouseMovement; event: StockChangedEvent } | null {
  return db.transaction(() => {
    const res = db.run("UPDATE items SET qty_on_hand = qty_on_hand - ? WHERE code = ? AND qty_on_hand >= ?", [
      qty,
      code,
      qty,
    ]);
    if (res.changes === 0) return null;
    const row = insertMovement(db, code, "adjustment", -qty);
    return { movement: toMovement(row), event: toStockEvent(code, -qty, "adjustment") };
  })();
}

/**
 * Delete a movement and undo its effect on stock (a cancelled delivery loses its goods again).
 * Returns the event describing the REAL change, or null if nothing changed.
 */
export function voidMovement(db: Database, movementId: number): StockChangedEvent | null {
  return db.transaction(() => {
    const movement = db.query<MovementRow, [number]>("SELECT * FROM movements WHERE id = ?").get(movementId);
    if (!movement) return null;
    db.run("DELETE FROM movements WHERE id = ?", [movementId]);
    const change = changeQty(db, movement.code, -movement.qty);
    return change === 0 ? null : toStockEvent(movement.code, change, "movement-voided");
  })();
}

// ---- remote events (these never produce events) --------------------------------------------

export type ApplyResult = "applied" | "duplicate" | "unknown-sku";

/** Apply a stock change that happened in the shop (a sale or a cancelled order). Idempotent by eventId. */
export function applyRemoteEvent(db: Database, event: StockChangedEvent): ApplyResult {
  return db.transaction((): ApplyResult => {
    const seen = db.query("SELECT 1 FROM processed_events WHERE event_id = ?").get(event.eventId);
    if (seen) return "duplicate";

    // The event says `sku`; in this database that column is called `code`. This line IS the mapping.
    const known = db.query("SELECT 1 FROM items WHERE code = ?").get(event.sku);
    const applied = known ? changeQty(db, event.sku, event.delta) : 0;

    db.run(
      "INSERT INTO processed_events (event_id, source, sku, delta, applied_delta, applied_at) VALUES (?, ?, ?, ?, ?, ?)",
      [event.eventId, event.source, event.sku, event.delta, applied, new Date().toISOString()],
    );
    return known ? "applied" : "unknown-sku";
  })();
}

// ---- helpers -------------------------------------------------------------------------------

function insertMovement(
  db: Database,
  code: string,
  kind: "delivery" | "adjustment",
  qty: number,
): MovementRow {
  const row = db
    .query<MovementRow, [string, string, number, string]>(
      "INSERT INTO movements (code, kind, qty, created_at) VALUES (?, ?, ?, ?) RETURNING *",
    )
    .get(code, kind, qty, new Date().toISOString());
  if (!row) throw new Error("insert returned no row");
  return row;
}

/** Add `delta` to qty_on_hand, never going below 0. Returns the change that really happened. */
function changeQty(db: Database, code: string, delta: number): number {
  const before =
    db.query<{ q: number }, [string]>("SELECT qty_on_hand AS q FROM items WHERE code = ?").get(code)?.q ?? 0;
  db.run("UPDATE items SET qty_on_hand = MAX(0, qty_on_hand + ?) WHERE code = ?", [delta, code]);
  const after =
    db.query<{ q: number }, [string]>("SELECT qty_on_hand AS q FROM items WHERE code = ?").get(code)?.q ?? 0;
  return after - before;
}
