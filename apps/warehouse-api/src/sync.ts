// The warehouse's connection to the event bus (mirror image of the shop's sync.ts).

import type { Database } from "bun:sqlite";
import type { Bus } from "@stock-sync/bus";
import { type StockChangedEvent, TOPICS } from "@stock-sync/contracts";
import { applyRemoteEvent } from "./store";

/** Consumer group id: Kafka remembers per topic how far `warehouse-api` has read. */
export const GROUP_ID = "warehouse-api";

/** Publish a local change (see the shop's sync.ts for the note about the dual-write problem). */
export async function announce(bus: Bus, event: StockChangedEvent): Promise<void> {
  try {
    await bus.publish(TOPICS.warehouseStockChanged, event);
    console.log(`[warehouse] -> ${event.reason} ${event.sku} ${fmt(event.delta)}`);
  } catch (err) {
    console.error("[warehouse] publish failed (change kept locally, shop not told):", err);
  }
}

/** Start listening to the shop's topic and apply each event to the local database. */
export async function listenToShop(bus: Bus, db: Database): Promise<void> {
  await bus.subscribe(TOPICS.shopStockChanged, GROUP_ID, (event) => {
    if (event.source === "warehouse") return; // never apply our own events
    const result = applyRemoteEvent(db, event);
    console.log(`[warehouse] <- ${event.reason} ${event.sku} ${fmt(event.delta)} (${result})`);
  });
}

const fmt = (n: number) => (n > 0 ? `+${n}` : String(n));
