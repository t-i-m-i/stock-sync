# How one sale reaches the warehouse

A customer buys 2 espresso beans in the shop. Follow that single change from the shop's database to the warehouse's.

## The words you need

- **Event:** a record that something already happened ("stock of SKU-1001 changed by -2"). It is a fact, not a request.
- **Topic:** a named, append-only log in Kafka. Producers add to the end; consumers read from where they left off.
- **Partition:** a topic is split into partitions. Order is guaranteed only _inside_ one partition.
- **Key:** the message key decides the partition. Same key, same partition, so the same order.
- **Consumer group:** consumers sharing a `groupId`. Kafka stores, per group, how far it has read (the _offset_).
- **Idempotent:** doing it twice has the same result as doing it once.

## The flow, step by step

### 1. The timer fires (`apps/shop-api/src/simulator.ts`)

Every 5 s the simulator picks a random product that has stock and calls `placeOrder(db, "SKU-1001", 2)`.

### 2. The local change (`store.ts` → `placeOrder`)

In one SQLite transaction:

```sql
UPDATE products SET stock = stock - 2 WHERE sku = 'SKU-1001' AND stock >= 2   -- 0 rows changed? then refuse
INSERT INTO orders (sku, quantity, created_at) VALUES ('SKU-1001', 2, '...')
```

`stock >= 2` inside the same statement means two orders can't both take the last item.
The function returns the new order **and** an event built by `mapping.ts`:

```json
{
  "eventId": "5b0c…",
  "source": "shop",
  "sku": "SKU-1001",
  "delta": -2,
  "reason": "sale",
  "occurredAt": "2026-12-13T10:03:41.120Z"
}
```

### 3. Publish (`sync.ts` → `announce` → `packages/bus` → `publish`)

The event goes to the topic `shop.stock-changed` with the key `SKU-1001`. The call waits until Kafka confirms it stored the message.

### 4. Kafka stores it

The message sits in the log. Even if the warehouse is switched off right now, nothing is lost.
The warehouse's consumer group `warehouse-api` has its own offset, so it will get the message whenever it is back.

### 5. The warehouse receives it (`packages/bus` → `subscribe`)

The bus validates the bytes with the zod schema from `@stock-sync/contracts`. A message that fails validation is logged and skipped, since retrying it would never help. A valid one is passed to `listenToShop` in the warehouse's `sync.ts`.

### 6. Mapping and applying (`apps/warehouse-api/src/store.ts` → `applyRemoteEvent`)

In one transaction:

1. Is `eventId` already in `processed_events`? If yes, stop (a duplicate delivery).
2. Does an item with `code = event.sku` exist? Here the shop's `sku` becomes the warehouse's `code`.
3. `UPDATE items SET qty_on_hand = MAX(0, qty_on_hand + -2) WHERE code = 'SKU-1001'`
4. Insert the event into `processed_events` with what was really applied.

### 7. No echo

`applyRemoteEvent` returns without publishing anything. That's the whole loop prevention: only the app where a change **originated** publishes it. The test `sync.test.ts` in each API checks that the in-memory bus contains no extra message after an event is applied.

### 8. Commit the offset

When the handler returns, Kafka's consumer library marks the message as processed for group `warehouse-api`.
If the process crashed between step 6 and 8, the message would arrive **again** after the restart, and step 6.1 makes that harmless.

### 9. The UI

The warehouse UI polls `/api/items` every 2 s (TanStack Query `refetchInterval`) and shows the new number. The same event is listed in the **Sync inbox** (`/api/sync-log`).

## The other direction

The warehouse does exactly the same in mirror image: `receiveDelivery` → event on `warehouse.stock-changed` → the shop's `listenToWarehouse` → `applyRemoteEvent`.

## Try breaking it

- Run `docker compose stop kafka`: both apps keep working locally, publishing fails and is logged ("change kept locally, … not told"). This is the dual-write problem from the README.
- Stop only the warehouse (`Ctrl+C` its process in the turbo UI), let the shop sell for a minute, start it again: watch the backlog being applied in the Sync inbox.
- Set `ORDER_EVERY_MS=200` and watch stock reach 0 and the clamping behaviour (`asked` vs `applied`).
