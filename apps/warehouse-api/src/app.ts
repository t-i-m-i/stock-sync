// The warehouse's HTTP API: read-only lists for the UI.
import type { Database } from "bun:sqlite";
import express from "express";
import { listItems, listMovements, listSyncLog } from "./store";

export function createApp(db: Database) {
  const app = express();
  app.get("/api/health", (_req, res) => void res.json({ ok: true }));
  app.get("/api/items", (_req, res) => void res.json(listItems(db)));
  app.get("/api/movements", (_req, res) => void res.json(listMovements(db)));
  app.get("/api/sync-log", (_req, res) => void res.json(listSyncLog(db)));
  return app;
}
