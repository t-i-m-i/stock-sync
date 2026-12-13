// The mapping layer: translating between the shop's own vocabulary and the shared event contract.
//
// Shop vocabulary          Event contract (@stock-sync/contracts)
//   products.sku      <->    sku
//   products.stock    <->    sum of deltas
//
// (The warehouse has its own mapping.ts: `code` <-> `sku`, `qty_on_hand` <-> deltas.)
// Keeping the translation in one small file means a change in the other system's naming
// never leaks into the rest of the shop code.
import type { ShopOrder, ShopProduct, StockChangedEvent, StockChangeReason } from "@stock-sync/contracts";

// Row shapes exactly as SQLite returns them (snake_case columns).
export interface ProductRow {
  id: number;
  sku: string;
  title: string;
  price_cents: number;
  stock: number;
}
export interface OrderRow {
  id: number;
  sku: string;
  quantity: number;
  created_at: string;
}

// Database row -> API response (camelCase).
export const toProduct = (r: ProductRow): ShopProduct => ({
  id: r.id,
  sku: r.sku,
  title: r.title,
  priceCents: r.price_cents,
  stock: r.stock,
});
export const toOrder = (r: OrderRow): ShopOrder => ({
  id: r.id,
  sku: r.sku,
  quantity: r.quantity,
  createdAt: r.created_at,
});

/** A local stock change -> the event we publish for the warehouse. */
export function toStockEvent(sku: string, delta: number, reason: StockChangeReason): StockChangedEvent {
  return {
    eventId: crypto.randomUUID(),
    source: "shop",
    sku,
    delta,
    reason,
    occurredAt: new Date().toISOString(),
  };
}
