// @stock-sync/contracts - the ONE place where the shape of everything shared between the apps is defined.
//
// Two kinds of contract live here:
//   1. EVENTS that travel over Kafka between the shop and the warehouse (the integration contract).
//   2. API RESPONSES that each backend sends to its own frontend (so API and UI can't drift apart).
//
// Every shape is a zod schema. A schema gives us the TypeScript type (z.infer) AND a runtime check.
// The runtime check matters most for Kafka: a message is just bytes, so the consumer must validate it.
// This is what we use instead of OpenAPI: everything is TypeScript in one repo, so sharing the
// schemas is simpler than generating a spec and then generating types back out of it.
import { z } from "zod";

// ---------------------------------------------------------------------------------------------
// 1. Integration contract: the stock-changed event
// ---------------------------------------------------------------------------------------------

/** Names of the two apps. Used as the event `source` so a consumer can tell where a change came from. */
export const AppName = z.enum(["shop", "warehouse"]);
export type AppName = z.infer<typeof AppName>;

/**
 * Kafka topics. Each app PUBLISHES to its own topic and CONSUMES the other app's topic.
 * One topic per producer keeps ownership clear and means an app never reads its own events back.
 */
export const TOPICS = {
  shopStockChanged: "shop.stock-changed",
  warehouseStockChanged: "warehouse.stock-changed",
} as const;

/** Why the stock moved. Informational: the receiver applies `delta` the same way for every reason. */
export const StockChangeReason = z.enum([
  "sale", //             shop: a customer bought something        (delta < 0)
  "order-cancelled", //  shop: an order was deleted, stock back   (delta > 0)
  "delivery", //         warehouse: goods arrived                 (delta > 0)
  "adjustment", //       warehouse: damaged / counted differently (delta < 0)
  "movement-voided", //  warehouse: a movement was deleted        (delta of either sign)
]);
export type StockChangeReason = z.infer<typeof StockChangeReason>;

/**
 * "The stock of product `sku` changed by `delta`."
 *
 * Note the canonical field names (`sku`, `delta`). Neither app uses them as its own column names:
 * the shop calls the product key `sku` but the warehouse calls it `code`, and the shop's `stock`
 * is the warehouse's `qty_on_hand`. Each app maps its own names to and from this shape (see
 * each app's `mapping.ts`). That mapping layer is the heart of an integration.
 *
 * We send a DELTA ("-2") rather than the absolute number ("now 18"). If both apps change the
 * same product at the same moment, absolute numbers would overwrite each other and one change
 * would be lost. Deltas simply add up. See docs/logs/002-delta-events.md.
 */
export const StockChangedEvent = z.object({
  /** Unique per event. The receiver remembers it, so a redelivered event is applied only once. */
  eventId: z.uuid(),
  source: AppName,
  sku: z.string().min(1),
  delta: z
    .number()
    .int()
    .refine((n) => n !== 0, "delta must not be 0"),
  reason: StockChangeReason,
  occurredAt: z.iso.datetime(),
});
export type StockChangedEvent = z.infer<typeof StockChangedEvent>;

// ---------------------------------------------------------------------------------------------
// 2. API contracts: what each backend returns to its own frontend
// ---------------------------------------------------------------------------------------------
// Different field names on purpose: this is what two independent systems look like.

/** Shop: a product. `stock` is what the shop thinks is available to sell. */
export const ShopProduct = z.object({
  id: z.number().int(),
  sku: z.string(),
  title: z.string(),
  priceCents: z.number().int(),
  stock: z.number().int(),
});
export type ShopProduct = z.infer<typeof ShopProduct>;

/** Shop: an order. Deliberately denormalised (stores the sku, not a foreign key). */
export const ShopOrder = z.object({
  id: z.number().int(),
  sku: z.string(),
  quantity: z.number().int(),
  createdAt: z.string(),
});
export type ShopOrder = z.infer<typeof ShopOrder>;

/** Warehouse: an inventory item. `qtyOnHand` is what is physically on the shelf. */
export const WarehouseItem = z.object({
  id: z.number().int(),
  code: z.string(),
  name: z.string(),
  qtyOnHand: z.number().int(),
});
export type WarehouseItem = z.infer<typeof WarehouseItem>;

/** Warehouse: one stock movement (a delivery in, or an adjustment out). `qty` is signed. */
export const WarehouseMovement = z.object({
  id: z.number().int(),
  code: z.string(),
  kind: z.enum(["delivery", "adjustment"]),
  qty: z.number().int(),
  createdAt: z.string(),
});
export type WarehouseMovement = z.infer<typeof WarehouseMovement>;

/**
 * One row of the "sync inbox": an event this app received from the other one and what it did with it.
 * `appliedDelta` can differ from `delta` (stock never goes below 0) or be 0 (unknown sku / duplicate).
 */
export const SyncLogEntry = z.object({
  eventId: z.string(),
  source: AppName,
  sku: z.string(),
  delta: z.number().int(),
  appliedDelta: z.number().int(),
  appliedAt: z.string(),
});
export type SyncLogEntry = z.infer<typeof SyncLogEntry>;

/** Helper for the frontends: parse a JSON array response with a schema. */
export const listOf = <T extends z.ZodType>(item: T) => z.array(item);
