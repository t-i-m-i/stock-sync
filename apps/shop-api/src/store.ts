// All the shop's data operations in one place. Each function takes the database as an argument
// (instead of importing a global one) so tests can hand it a fresh in-memory database.
//
// IMPORTANT RULE for the whole integration - read this once, it explains the design:
//
//   Local actions (placeOrder, cancelOrder) CHANGE stock AND RETURN an event to publish.
//   Remote events (applyRemoteEvent)         CHANGE stock and return NOTHING to publish.
//
// Because applying an event from the warehouse never produces a new event, the two apps can't
// bounce the same change back and forth forever (an "echo loop"). Only the app where something
// actually happened announces it.

import type { Database } from "bun:sqlite";
import type { ShopOrder, ShopProduct, StockChangedEvent, SyncLogEntry } from "@stock-sync/contracts";
import { type OrderRow, type ProductRow, toOrder, toProduct, toStockEvent } from "./mapping";

// ---- reads (used by the HTTP API) ----------------------------------------------------------

export function listProducts(db: Database): ShopProduct[] {
  return db.query<ProductRow, []>("SELECT * FROM products ORDER BY id").all().map(toProduct);
}

export function listOrders(db: Database, limit = 20): ShopOrder[] {
  return db
    .query<OrderRow, [number]>("SELECT * FROM orders ORDER BY id DESC LIMIT ?")
    .all(limit)
    .map(toOrder);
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

/**
 * A customer buys `quantity` of `sku`. Returns the new order plus the event to publish,
 * or null if the product does not exist or there is not enough stock.
 */
export function placeOrder(
  db: Database,
  sku: string,
  quantity: number,
): { order: ShopOrder; event: StockChangedEvent } | null {
  // A transaction makes the stock decrement and the order insert succeed or fail together.
  return db.transaction(() => {
    // "AND stock >= ?" makes the check and the decrement ONE atomic statement, so two orders
    // can never both take the last item.
    const res = db.run("UPDATE products SET stock = stock - ? WHERE sku = ? AND stock >= ?", [
      quantity,
      sku,
      quantity,
    ]);
    if (res.changes === 0) return null;
    const row = db
      .query<OrderRow, [string, number, string]>(
        "INSERT INTO orders (sku, quantity, created_at) VALUES (?, ?, ?) RETURNING *",
      )
      .get(sku, quantity, new Date().toISOString());
    if (!row) return null;
    return { order: toOrder(row), event: toStockEvent(sku, -quantity, "sale") };
  })();
}

/** Delete an order and put its items back on the shelf. Returns the event to publish, or null if no such order. */
export function cancelOrder(db: Database, orderId: number): StockChangedEvent | null {
  return db.transaction(() => {
    const order = db.query<OrderRow, [number]>("SELECT * FROM orders WHERE id = ?").get(orderId);
    if (!order) return null;
    db.run("DELETE FROM orders WHERE id = ?", [orderId]);
    db.run("UPDATE products SET stock = stock + ? WHERE sku = ?", [order.quantity, order.sku]);
    return toStockEvent(order.sku, order.quantity, "order-cancelled");
  })();
}

// ---- remote events (these never produce events) --------------------------------------------

export type ApplyResult = "applied" | "duplicate" | "unknown-sku";

/**
 * Apply a stock change that happened in the warehouse.
 *
 * Kafka guarantees AT LEAST ONCE delivery: after a crash or a rebalance the same message can
 * arrive twice. Applying "+10" twice would corrupt the stock, so we first check eventId in
 * `processed_events`. The check, the stock update and the insert happen in one transaction.
 */
export function applyRemoteEvent(db: Database, event: StockChangedEvent): ApplyResult {
  return db.transaction((): ApplyResult => {
    const seen = db.query("SELECT 1 FROM processed_events WHERE event_id = ?").get(event.eventId);
    if (seen) return "duplicate";

    const before = db
      .query<{ stock: number }, [string]>("SELECT stock FROM products WHERE sku = ?")
      .get(event.sku);
    let applied = 0;
    if (before) {
      // MAX(0, ...) because stock can't be negative. If the warehouse says "-5" while we only
      // show 3, we go to 0. This is a deliberate simplification: the two numbers drift by 2.
      // Real systems add a periodic reconciliation job for exactly this. See docs/logs/002-delta-events.md.
      db.run("UPDATE products SET stock = MAX(0, stock + ?) WHERE sku = ?", [event.delta, event.sku]);
      const after = db
        .query<{ stock: number }, [string]>("SELECT stock FROM products WHERE sku = ?")
        .get(event.sku);
      applied = (after?.stock ?? 0) - before.stock;
    }

    // We store the event even for an unknown sku, so it is not retried and shows up in the inbox.
    db.run(
      "INSERT INTO processed_events (event_id, source, sku, delta, applied_delta, applied_at) VALUES (?, ?, ?, ?, ?, ?)",
      [event.eventId, event.source, event.sku, event.delta, applied, new Date().toISOString()],
    );
    return before ? "applied" : "unknown-sku";
  })();
}
