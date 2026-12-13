# 001 - Kafka instead of BullMQ

**Decision:** use Kafka (single broker, KRaft mode) to carry the events.

**Why not BullMQ?** BullMQ is a _job queue_: a job is put in a queue and exactly one worker processes it. Here the shape is different: an app announces a fact and _each_ interested system reads it independently, at its own pace, and could replay it. That is a log, which is Kafka's model: topics, consumer groups, offsets, ordering by key.

**Why Kafka is more than needed:** two apps and a message every few seconds fit on a single Redis easily. Kafka runs here for learning: partitions and keys, at-least-once delivery, consumer offsets and idempotent consumers are the parts interviewers ask about.

**How it stays swappable:** the apps only know the `Bus` interface from `packages/bus`. A BullMQ implementation could be added next to `createKafkaBus` and compared.

**Details worth knowing**

- `kafkajs` is the client. It is widely used, though not actively developed.
- Topic per producer (`shop.stock-changed`, `warehouse.stock-changed`) so an app never reads its own events.
- Message key = `sku`, 3 partitions: ordering per product, parallelism across products.
- `fromBeginning: false`: a new consumer group starts at "now", so clearing the database doesn't replay old history.
