// The "outside world": timers that make things happen so you can watch the sync work.
//   every ORDER_EVERY_MS  - a customer buys 1-3 of a random product
//   every CANCEL_EVERY_MS - a random recent order is cancelled (deleted), and stock goes back
//
// Everything the simulator does goes through the same store functions a real HTTP handler would use.

import type { Database } from "bun:sqlite";
import type { Bus } from "@stock-sync/bus";
import { cancelOrder, listOrders, listProducts, placeOrder } from "./store";
import { announce } from "./sync";

export interface SimulatorOptions {
  db: Database;
  bus: Bus;
  orderEveryMs: number;
  cancelEveryMs: number;
}

const randomInt = (min: number, max: number) => min + Math.floor(Math.random() * (max - min + 1));
const pick = <T>(items: T[]): T | undefined => items[randomInt(0, items.length - 1)];

export function startSimulator({ db, bus, orderEveryMs, cancelEveryMs }: SimulatorOptions): () => void {
  const orderTimer = setInterval(async () => {
    const product = pick(listProducts(db).filter((p) => p.stock > 0));
    if (!product) return; // everything is sold out - wait for a delivery from the warehouse
    const result = placeOrder(db, product.sku, randomInt(1, Math.min(3, product.stock)));
    if (result) await announce(bus, result.event);
  }, orderEveryMs);

  const cancelTimer = setInterval(async () => {
    const order = pick(listOrders(db, 10));
    if (!order) return;
    const event = cancelOrder(db, order.id);
    if (event) await announce(bus, event);
  }, cancelEveryMs);

  return () => {
    clearInterval(orderTimer);
    clearInterval(cancelTimer);
  };
}
