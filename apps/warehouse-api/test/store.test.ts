import { describe, expect, it } from "vitest";
import { openDb } from "../src/db";
import {
  adjustDown,
  applyRemoteEvent,
  listItems,
  listSyncLog,
  receiveDelivery,
  voidMovement,
} from "../src/store";

const qtyOf = (db: ReturnType<typeof openDb>, code: string) =>
  listItems(db).find((i) => i.code === code)?.qtyOnHand;

const remote = (sku: string, delta: number) => ({
  eventId: crypto.randomUUID(),
  source: "shop" as const,
  sku,
  delta,
  reason: delta < 0 ? ("sale" as const) : ("order-cancelled" as const),
  occurredAt: new Date().toISOString(),
});

describe("local actions", () => {
  it("receiveDelivery raises quantity and emits +qty", () => {
    const db = openDb();
    const before = qtyOf(db, "SKU-1001") ?? 0;
    const result = receiveDelivery(db, "SKU-1001", 12);
    expect(qtyOf(db, "SKU-1001")).toBe(before + 12);
    expect(result?.event).toMatchObject({
      source: "warehouse",
      sku: "SKU-1001",
      delta: 12,
      reason: "delivery",
    });
  });

  it("adjustDown refuses to go below zero", () => {
    const db = openDb();
    const before = qtyOf(db, "SKU-1005") ?? 0;
    expect(adjustDown(db, "SKU-1005", before + 1)).toBeNull();
    expect(qtyOf(db, "SKU-1005")).toBe(before);
  });

  it("voidMovement undoes a delivery and emits the opposite delta", () => {
    const db = openDb();
    const before = qtyOf(db, "SKU-1002") ?? 0;
    const delivery = receiveDelivery(db, "SKU-1002", 9);
    const event = voidMovement(db, delivery?.movement.id ?? -1);
    expect(qtyOf(db, "SKU-1002")).toBe(before);
    expect(event).toMatchObject({ delta: -9, reason: "movement-voided" });
  });
});

describe("applyRemoteEvent", () => {
  it("maps the event's sku onto items.code and applies the delta", () => {
    const db = openDb();
    const before = qtyOf(db, "SKU-1003") ?? 0;
    expect(applyRemoteEvent(db, remote("SKU-1003", -4))).toBe("applied");
    expect(qtyOf(db, "SKU-1003")).toBe(before - 4);
  });

  it("applies a redelivered event only once", () => {
    const db = openDb();
    const before = qtyOf(db, "SKU-1003") ?? 0;
    const event = remote("SKU-1003", -4);
    applyRemoteEvent(db, event);
    expect(applyRemoteEvent(db, event)).toBe("duplicate");
    expect(qtyOf(db, "SKU-1003")).toBe(before - 4);
  });

  it("clamps at zero and logs the real change", () => {
    const db = openDb();
    const before = qtyOf(db, "SKU-1004") ?? 0;
    applyRemoteEvent(db, remote("SKU-1004", -(before + 30)));
    expect(qtyOf(db, "SKU-1004")).toBe(0);
    expect(listSyncLog(db)[0]?.appliedDelta).toBe(-before);
  });
});
