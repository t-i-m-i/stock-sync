import { describe, expect, it } from "vitest";
import { StockChangedEvent } from "../src";

const valid = {
  eventId: crypto.randomUUID(),
  source: "shop",
  sku: "SKU-1001",
  delta: -2,
  reason: "sale",
  occurredAt: new Date().toISOString(),
};

describe("StockChangedEvent", () => {
  it("accepts a well-formed event", () => {
    expect(StockChangedEvent.safeParse(valid).success).toBe(true);
  });

  it("rejects a zero delta (it would be a no-op event)", () => {
    expect(StockChangedEvent.safeParse({ ...valid, delta: 0 }).success).toBe(false);
  });

  it("rejects a fractional delta and an unknown reason", () => {
    expect(StockChangedEvent.safeParse({ ...valid, delta: 1.5 }).success).toBe(false);
    expect(StockChangedEvent.safeParse({ ...valid, reason: "gift" }).success).toBe(false);
  });
});
