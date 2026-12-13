// Shop API entry point: open the database, connect to Kafka, start listening, start the timers, serve HTTP.
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { createKafkaBus } from "@stock-sync/bus";
import { TOPICS } from "@stock-sync/contracts";
import { createApp } from "./app";
import { openDb } from "./db";
import { startSimulator } from "./simulator";
import { listenToWarehouse } from "./sync";

// Configuration comes from environment variables, with defaults that work out of the box.
const PORT = Number(process.env.PORT ?? 3001);
const DB_PATH = process.env.DB_PATH ?? "data/shop.db";
const KAFKA_BROKERS = (process.env.KAFKA_BROKERS ?? "localhost:9092").split(",");
const ORDER_EVERY_MS = Number(process.env.ORDER_EVERY_MS ?? 5_000);
const CANCEL_EVERY_MS = Number(process.env.CANCEL_EVERY_MS ?? 60_000);

mkdirSync(dirname(DB_PATH), { recursive: true }); // make sure data/ exists
const db = openDb(DB_PATH);

const bus = await createKafkaBus({
  clientId: "shop-api",
  brokers: KAFKA_BROKERS,
  topics: [TOPICS.shopStockChanged, TOPICS.warehouseStockChanged],
});
await listenToWarehouse(bus, db);
const stopSimulator = startSimulator({
  db,
  bus,
  orderEveryMs: ORDER_EVERY_MS,
  cancelEveryMs: CANCEL_EVERY_MS,
});

const server = createApp(db).listen(PORT, () => console.log(`[shop] api on http://localhost:${PORT}`));

// Ctrl+C: stop the timers, leave the Kafka consumer group cleanly, then exit.
process.on("SIGINT", async () => {
  stopSimulator();
  server.close();
  await bus.close();
  process.exit(0);
});
