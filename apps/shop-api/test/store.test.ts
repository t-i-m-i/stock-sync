import { describe, expect, it } from "vitest";
import { openDb } from "../src/db";
import { applyRemoteEvent, cancelOrder, listProducts, listSyncLog, placeOrder } from "../src/store";

const stockOf = (db: ReturnType<typeof openDb>, sku: string) =>
  listProducts(db).find((p) => p.sku === sku)?.stock;

const remote = (sku: string, delta: number) => ({
  eventId: crypto.randomUUID(),
  source: "warehouse" as const,
  sku,
  delta,
  reason: "delivery" as const,
  occurredAt: new Date().toISOString(),
});

describe("local actions", () => {
  it("placeOrder lowers stock and returns a negative-delta event", () => {
    const db = openDb();
    const before = stockOf(db, "SKU-1001") ?? 0;
    const result = placeOrder(db, "SKU-1001", 2);
    expect(stockOf(db, "SKU-1001")).toBe(before - 2);
    expect(result?.event).toMatchObject({ source: "shop", sku: "SKU-1001", delta: -2, reason: "sale" });
  });

  it("placeOrder refuses to oversell and changes nothing", () => {
    const db = openDb();
    const before = stockOf(db, "SKU-1005") ?? 0;
    expect(placeOrder(db, "SKU-1005", before + 1)).toBeNull();
    expect(stockOf(db, "SKU-1005")).toBe(before);
  });

  it("cancelOrder puts the stock back and returns a positive-delta event", () => {
    const db = openDb();
    const before = stockOf(db, "SKU-1002") ?? 0;
    const order = placeOrder(db, "SKU-1002", 3)?.order;
    const event = cancelOrder(db, order?.id ?? -1);
    expect(stockOf(db, "SKU-1002")).toBe(before);
    expect(event).toMatchObject({ delta: 3, reason: "order-cancelled" });
  });
});

describe("applyRemoteEvent", () => {
  it("applies a delta from the warehouse", () => {
    const db = openDb();
    const before = stockOf(db, "SKU-1003") ?? 0;
    expect(applyRemoteEvent(db, remote("SKU-1003", 10))).toBe("applied");
    expect(stockOf(db, "SKU-1003")).toBe(before + 10);
  });

  it("applies a redelivered event only once (idempotency)", () => {
    const db = openDb();
    const before = stockOf(db, "SKU-1003") ?? 0;
    const event = remote("SKU-1003", 10);
    applyRemoteEvent(db, event);
    expect(applyRemoteEvent(db, event)).toBe("duplicate");
    expect(stockOf(db, "SKU-1003")).toBe(before + 10);
  });

  it("clamps at zero and records what was really applied", () => {
    const db = openDb();
    const before = stockOf(db, "SKU-1004") ?? 0;
    applyRemoteEvent(db, remote("SKU-1004", -(before + 50)));
    expect(stockOf(db, "SKU-1004")).toBe(0);
    expect(listSyncLog(db)[0]?.appliedDelta).toBe(-before);
  });

  it("records an unknown sku without crashing", () => {
    const db = openDb();
    expect(applyRemoteEvent(db, remote("NOPE", 1))).toBe("unknown-sku");
    expect(listSyncLog(db)).toHaveLength(1);
  });
});
