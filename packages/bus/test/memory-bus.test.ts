import type { StockChangedEvent } from "@stock-sync/contracts";
import { describe, expect, it } from "vitest";
import { createMemoryBus } from "../src";

const event: StockChangedEvent = {
  eventId: crypto.randomUUID(),
  source: "shop",
  sku: "SKU-1001",
  delta: -1,
  reason: "sale",
  occurredAt: new Date().toISOString(),
};

describe("memory bus", () => {
  it("delivers a published event to subscribers of that topic only", async () => {
    const bus = createMemoryBus();
    const got: StockChangedEvent[] = [];
    await bus.subscribe("a", "g", (e) => void got.push(e));
    await bus.publish("a", event);
    await bus.publish("b", event);
    expect(got).toEqual([event]);
    expect(bus.published).toHaveLength(2);
  });
});
