import { createMemoryBus } from "@stock-sync/bus";
import { TOPICS } from "@stock-sync/contracts";
import { describe, expect, it } from "vitest";
import { openDb } from "../src/db";
import { listProducts, placeOrder } from "../src/store";
import { announce, listenToWarehouse } from "../src/sync";

describe("shop <-> bus", () => {
  it("applies warehouse events and does NOT publish anything in response (no echo)", async () => {
    const db = openDb();
    const bus = createMemoryBus();
    await listenToWarehouse(bus, db);
    const before = listProducts(db)[0];

    // Pretend the warehouse published a delivery.
    await bus.publish(TOPICS.warehouseStockChanged, {
      eventId: crypto.randomUUID(),
      source: "warehouse",
      sku: before?.sku ?? "",
      delta: 7,
      reason: "delivery",
      occurredAt: new Date().toISOString(),
    });

    expect(listProducts(db)[0]?.stock).toBe((before?.stock ?? 0) + 7);
    // The only thing on the bus is the warehouse's own message: the shop added nothing.
    expect(bus.published).toHaveLength(1);
  });

  it("announces a local sale on the shop topic", async () => {
    const db = openDb();
    const bus = createMemoryBus();
    const sale = placeOrder(db, "SKU-1001", 1);
    if (sale) await announce(bus, sale.event);
    expect(bus.published.map((p) => p.topic)).toEqual([TOPICS.shopStockChanged]);
  });
});
