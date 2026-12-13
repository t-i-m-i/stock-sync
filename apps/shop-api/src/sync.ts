// The shop's connection to the event bus: one function to announce local changes,
// one to listen for the warehouse's changes.

import type { Database } from "bun:sqlite";
import type { Bus } from "@stock-sync/bus";
import { type StockChangedEvent, TOPICS } from "@stock-sync/contracts";
import { applyRemoteEvent } from "./store";

/** Consumer group id. Kafka remembers "how far has group `shop-api` read" per topic. */
export const GROUP_ID = "shop-api";

/**
 * Publish a local change. The database change is already committed at this point, so if the
 * publish fails the warehouse never hears about it. That is the "dual write" problem: we write to two
 * places (database + Kafka) with no shared transaction. The standard fix is the transactional
 * outbox pattern; we skip it here and mention it in the README as a next step.
 */
export async function announce(bus: Bus, event: StockChangedEvent): Promise<void> {
  try {
    await bus.publish(TOPICS.shopStockChanged, event);
    console.log(`[shop] -> ${event.reason} ${event.sku} ${fmt(event.delta)}`);
  } catch (err) {
    console.error("[shop] publish failed (change kept locally, warehouse not told):", err);
  }
}

/** Start listening to the warehouse's topic and apply each event to the local database. */
export async function listenToWarehouse(bus: Bus, db: Database): Promise<void> {
  await bus.subscribe(TOPICS.warehouseStockChanged, GROUP_ID, (event) => {
    // Belt and braces: we only subscribe to the warehouse topic, but never apply our own events.
    if (event.source === "shop") return;
    const result = applyRemoteEvent(db, event);
    console.log(`[shop] <- ${event.reason} ${event.sku} ${fmt(event.delta)} (${result})`);
  });
}

const fmt = (n: number) => (n > 0 ? `+${n}` : String(n));
