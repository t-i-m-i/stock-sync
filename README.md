# stock-sync

A small playground for learning **how two systems stay in sync**: an online shop and a warehouse app, each with its
own database, its own field names and its own UI, kept consistent through **events on Kafka**. For learning only, nothing here is production-ready.

## What it does

```
        SHOP (app 1)                                        WAREHOUSE (app 2)
 ┌──────────────────────┐                             ┌──────────────────────────┐
 │ products  (stock)    │                             │ items      (qty_on_hand) │
 │ orders               │                             │ movements                │
 │ processed_events     │                             │ processed_events         │
 └──────┬───────────────┘                             └───────────────┬──────────┘
   timer: buy / cancel                                     timer: delivery / adjust / void
        │ local change                                                │ local change
        ▼                                                             ▼
  publish StockChangedEvent ──▶ topic shop.stock-changed ──▶ consume ──▶ apply (no re-publish)
  apply (no re-publish)     ◀── topic warehouse.stock-changed ◀── publish StockChangedEvent
```

Both apps keep the same products, but **only the stock level is synced**, in both directions. Orders stay in the shop, movements stay in the warehouse.
When the shop sells 2 espresso beans, the warehouse's `qty_on_hand` drops by 2 a moment later. When a delivery arrives
in the warehouse, the shop's `stock` goes up.

The apps use different names for the same thing, so each has a small mapping layer:

| concept          | shop             | warehouse           | event (`@stock-sync/contracts`) |
| ---------------- | ---------------- | ------------------- | ------------------------------- |
| product key      | `products.sku`   | `items.code`        | `sku`                           |
| amount available | `products.stock` | `items.qty_on_hand` | `delta` (+/- change)            |

## Run it

You need [Bun](https://bun.sh) and Docker (for Kafka).

```sh
bun install
bun run kafka:up      # one Kafka broker on localhost:9092 (give it ~10 s to start)
bun run dev           # starts all 4 apps through Turborepo
```

| app           | url                   |
| ------------- | --------------------- |
| shop UI       | http://localhost:5173 |
| warehouse UI  | http://localhost:5174 |
| shop API      | http://localhost:3001 |
| warehouse API | http://localhost:3002 |

On a first start you may see a couple of kafkajs `ERROR` lines (`Topic creation errors`, `group coordinator is not available`). The two apps race to create the topics and the broker is still electing itself; kafkajs retries and recovers by itself.

Open both UIs side by side. Every ~5 s something happens in one app, and a moment later the other app's number moves too.
Each UI has a **Sync inbox** showing the events it received and what it did with them.

Other commands:

```sh
bun run clear-data    # stop the apps first. Deletes everything the timers created, resets stock to the seed values
bun run seed          # create the databases with seed data if missing (the apps also do this on start)
bun run test          # vitest, in every workspace that has tests
bun run typecheck     # tsc in every workspace
bun run lint          # biome in every workspace
bun run kafka:down
```

Timer speeds can be changed with environment variables, for example
`ORDER_EVERY_MS=500 bun run dev` (defaults: orders every 5 s, cancellations every 60 s in the shop;
movements every 5 s, voids every 60 s in the warehouse). Database files live in `apps/*-api/data/`.

## Layout

```
apps/
  shop-api/        Express + bun:sqlite. Timers, Kafka listener, read-only HTTP API
  shop-web/        Vite + React + TanStack Query. Polls the API every 2 s
  warehouse-api/   same shape, different tables and names
  warehouse-web/
packages/
  contracts/       zod schemas: the Kafka event + every API response (shared types, no OpenAPI)
  bus/             the only code that knows about Kafka (+ an in-memory bus for tests)
  ui/              React bits both UIs share (polling hook, panels, styles)
docs/
  guides/          how it works, step by step
  logs/            why things are the way they are (decisions)
```

## The ideas worth understanding

- **Events, not API calls.** The shop never calls the warehouse. It states a fact ("SKU-1001 changed by -2") and whoever cares reads it. Either app can be down for a minute and catches up from Kafka afterwards.
- **Deltas, not totals.** Sending "-2" instead of "now 38" means two simultaneous changes add up instead of overwriting each other. ([log 002](docs/logs/002-delta-events.md))
- **No echo loops.** Applying a remote event never publishes a new event, so a change can't bounce between the apps forever.
- **At-least-once delivery means idempotent consumers.** Every event has an `eventId`, stored in `processed_events`. Seeing it a second time does nothing.
- **Ordering per product.** Messages are keyed by `sku`, so Kafka keeps all changes of one product in order.
- **Shared contracts.** One zod schema is both the TypeScript type and the runtime check for messages arriving as raw bytes.

Read [docs/guides/sync-flow.md](docs/guides/sync-flow.md) for one sale followed through every step, and
[docs/guides/workspaces-and-turborepo.md](docs/guides/workspaces-and-turborepo.md) for how the monorepo is wired.

## Known simplifications (good next steps)

- **Dual write.** A sale is saved to SQLite and _then_ published to Kafka. If the process dies in between, the warehouse never hears about it. The fix is the transactional outbox pattern: write the event into an `outbox` table in the same transaction, and have a separate loop publish from it.
- **No reconciliation.** If stock is clamped at 0 on one side, the two numbers drift apart by the clamped amount. A periodic job comparing totals would repair this.
- **No dead-letter topic.** Invalid messages are logged and skipped.
- **Polling, not push.** A Server-Sent Events endpoint that says "something changed, refetch" would replace the 2 s polling.
- **One Kafka partition key, one broker.** Fine for learning, not for load or durability.
- **A BullMQ implementation** of the `Bus` interface would make a nice side-by-side comparison.
