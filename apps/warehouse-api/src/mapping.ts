// The mapping layer: the warehouse's vocabulary <-> the shared event contract.
//
// Warehouse vocabulary        Event contract (@stock-sync/contracts)
//   items.code          <->     sku
//   items.qty_on_hand   <->     sum of deltas
//
// (The shop has its own mapping.ts: `sku` <-> `sku`, `stock` <-> deltas. The two apps never
// see each other's column names - only the contract.)
import type {
  StockChangedEvent,
  StockChangeReason,
  WarehouseItem,
  WarehouseMovement,
} from "@stock-sync/contracts";

export interface ItemRow {
  id: number;
  code: string;
  name: string;
  qty_on_hand: number;
}
export interface MovementRow {
  id: number;
  code: string;
  kind: "delivery" | "adjustment";
  qty: number;
  created_at: string;
}

export const toItem = (r: ItemRow): WarehouseItem => ({
  id: r.id,
  code: r.code,
  name: r.name,
  qtyOnHand: r.qty_on_hand,
});
export const toMovement = (r: MovementRow): WarehouseMovement => ({
  id: r.id,
  code: r.code,
  kind: r.kind,
  qty: r.qty,
  createdAt: r.created_at,
});

/** A local stock change -> the event we publish for the shop. Note `code` becomes `sku` here. */
export function toStockEvent(code: string, delta: number, reason: StockChangeReason): StockChangedEvent {
  return {
    eventId: crypto.randomUUID(),
    source: "warehouse",
    sku: code,
    delta,
    reason,
    occurredAt: new Date().toISOString(),
  };
}
