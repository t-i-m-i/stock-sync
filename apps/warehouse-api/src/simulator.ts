// The warehouse's "outside world":
//   every MOVEMENT_EVERY_MS - 75%: a delivery of 5-15 units arrives, 25%: 1-2 units are written off
//   every VOID_EVERY_MS     - a random recent movement is deleted and its effect on stock undone

import type { Database } from "bun:sqlite";
import type { Bus } from "@stock-sync/bus";
import { adjustDown, listItems, listMovements, receiveDelivery, voidMovement } from "./store";
import { announce } from "./sync";

export interface SimulatorOptions {
  db: Database;
  bus: Bus;
  movementEveryMs: number;
  voidEveryMs: number;
}

const randomInt = (min: number, max: number) => min + Math.floor(Math.random() * (max - min + 1));
const pick = <T>(items: T[]): T | undefined => items[randomInt(0, items.length - 1)];

export function startSimulator({ db, bus, movementEveryMs, voidEveryMs }: SimulatorOptions): () => void {
  const movementTimer = setInterval(async () => {
    const item = pick(listItems(db));
    if (!item) return;
    const result =
      Math.random() < 0.75
        ? receiveDelivery(db, item.code, randomInt(5, 15))
        : adjustDown(db, item.code, randomInt(1, 2));
    if (result) await announce(bus, result.event);
  }, movementEveryMs);

  const voidTimer = setInterval(async () => {
    const movement = pick(listMovements(db, 10));
    if (!movement) return;
    const event = voidMovement(db, movement.id);
    if (event) await announce(bus, event);
  }, voidEveryMs);

  return () => {
    clearInterval(movementTimer);
    clearInterval(voidTimer);
  };
}
