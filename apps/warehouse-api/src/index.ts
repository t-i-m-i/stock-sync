// Warehouse API entry point (same shape as the shop's): database, Kafka, listener, timers, HTTP.
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { createKafkaBus } from "@stock-sync/bus";
import { TOPICS } from "@stock-sync/contracts";
import { createApp } from "./app";
import { openDb } from "./db";
import { startSimulator } from "./simulator";
import { listenToShop } from "./sync";

const PORT = Number(process.env.PORT ?? 3002);
const DB_PATH = process.env.DB_PATH ?? "data/warehouse.db";
const KAFKA_BROKERS = (process.env.KAFKA_BROKERS ?? "localhost:9092").split(",");
const MOVEMENT_EVERY_MS = Number(process.env.MOVEMENT_EVERY_MS ?? 5_000);
const VOID_EVERY_MS = Number(process.env.VOID_EVERY_MS ?? 60_000);

mkdirSync(dirname(DB_PATH), { recursive: true }); // make sure data/ exists
const db = openDb(DB_PATH);

const bus = await createKafkaBus({
  clientId: "warehouse-api",
  brokers: KAFKA_BROKERS,
  topics: [TOPICS.shopStockChanged, TOPICS.warehouseStockChanged],
});
await listenToShop(bus, db);
const stopSimulator = startSimulator({
  db,
  bus,
  movementEveryMs: MOVEMENT_EVERY_MS,
  voidEveryMs: VOID_EVERY_MS,
});

const server = createApp(db).listen(PORT, () => console.log(`[warehouse] api on http://localhost:${PORT}`));

process.on("SIGINT", async () => {
  stopSimulator();
  server.close();
  await bus.close();
  process.exit(0);
});
