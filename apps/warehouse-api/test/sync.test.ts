import { createMemoryBus } from "@stock-sync/bus";
import { TOPICS } from "@stock-sync/contracts";
import { describe, expect, it } from "vitest";
import { openDb } from "../src/db";
import { listItems } from "../src/store";
import { listenToShop } from "../src/sync";

describe("warehouse <-> bus", () => {
  it("applies shop events and does NOT publish anything in response (no echo)", async () => {
    const db = openDb();
    const bus = createMemoryBus();
    await listenToShop(bus, db);
    const before = listItems(db)[0];

    await bus.publish(TOPICS.shopStockChanged, {
      eventId: crypto.randomUUID(),
      source: "shop",
      sku: before?.code ?? "",
      delta: -3,
      reason: "sale",
      occurredAt: new Date().toISOString(),
    });

    expect(listItems(db)[0]?.qtyOnHand).toBe((before?.qtyOnHand ?? 0) - 3);
    expect(bus.published).toHaveLength(1); // only the shop's message; the warehouse added nothing
  });
});
