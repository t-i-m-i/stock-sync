// The shop's HTTP API: read-only, three lists for the UI. All changes come from the simulator or Kafka.
import type { Database } from "bun:sqlite";
import express from "express";
import { listOrders, listProducts, listSyncLog } from "./store";

export function createApp(db: Database) {
  const app = express();
  app.get("/api/health", (_req, res) => void res.json({ ok: true }));
  app.get("/api/products", (_req, res) => void res.json(listProducts(db)));
  app.get("/api/orders", (_req, res) => void res.json(listOrders(db)));
  app.get("/api/sync-log", (_req, res) => void res.json(listSyncLog(db)));
  return app;
}
