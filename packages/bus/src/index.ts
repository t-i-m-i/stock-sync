// @stock-sync/bus - a tiny publish/subscribe layer between the apps and Kafka.
//
// The apps never import kafkajs. They only know the `Bus` interface below. That gives us:
//   - tests that run without Kafka (see `createMemoryBus`)
//   - one place that holds all the Kafka details (topics, keys, consumer groups, retries)
//   - the option to add another implementation later (e.g. BullMQ) without touching app code
import { type StockChangedEvent, StockChangedEvent as StockChangedEventSchema } from "@stock-sync/contracts";
import { Kafka, logLevel } from "kafkajs";

export type Handler = (event: StockChangedEvent) => void | Promise<void>;

export interface Bus {
  /** Send one event to a topic. Resolves when the broker has acknowledged it. */
  publish(topic: string, event: StockChangedEvent): Promise<void>;
  /**
   * Start receiving events from a topic. `groupId` names the consumer group: all consumers
   * with the same group id share the work and Kafka remembers how far the group has read.
   * If `handler` throws, the message is NOT marked as done and will be delivered again.
   */
  subscribe(topic: string, groupId: string, handler: Handler): Promise<void>;
  close(): Promise<void>;
}

// ---------------------------------------------------------------------------------------------
// Kafka implementation
// ---------------------------------------------------------------------------------------------

export interface KafkaBusOptions {
  /** Shows up in broker logs, e.g. "shop-api". */
  clientId: string;
  /** e.g. ["localhost:9092"] */
  brokers: string[];
  /** Every topic this app publishes or consumes. They are created on startup if missing. */
  topics: string[];
}

export async function createKafkaBus(opts: KafkaBusOptions): Promise<Bus> {
  const kafka = new Kafka({
    clientId: opts.clientId,
    brokers: opts.brokers,
    logLevel: logLevel.WARN,
    // If the broker is still starting, keep trying for a while instead of crashing immediately.
    retry: { retries: 10, initialRetryTime: 300 },
  });

  // Create the topics up front. Without this, a consumer that starts before any producer has
  // written anything would fail with "topic does not exist". createTopics is a no-op for
  // topics that already exist.
  const admin = kafka.admin();
  await admin.connect();
  await admin.createTopics({
    topics: opts.topics.map((topic) => ({ topic, numPartitions: 3 })),
  });
  await admin.disconnect();

  const producer = kafka.producer();
  await producer.connect();
  const consumers: ReturnType<typeof kafka.consumer>[] = [];

  return {
    async publish(topic, event) {
      await producer.send({
        topic,
        // The KEY decides the partition. The same sku always hashes to the same partition, and
        // Kafka guarantees order only inside one partition. So all changes to one product are
        // read in the order they were written - which is the only ordering we care about.
        messages: [{ key: event.sku, value: JSON.stringify(event) }],
      });
    },

    async subscribe(topic, groupId, handler) {
      const consumer = kafka.consumer({ groupId });
      consumers.push(consumer);
      await consumer.connect();
      // fromBeginning only matters the FIRST time a group id is seen. After that Kafka resumes
      // from the group's saved offset. `false` = a brand new group starts at "now", so wiping the
      // local database does not make the app replay the whole history of the topic on top of fresh seed data.
      await consumer.subscribe({ topic, fromBeginning: false });
      await consumer.run({
        // eachMessage: the offset is committed after this function returns. If it throws,
        // kafkajs retries the same message (at-least-once delivery).
        eachMessage: async ({ message }) => {
          const event = parse(message.value?.toString());
          if (event) await handler(event);
        },
      });
    },

    async close() {
      await Promise.all(consumers.map((c) => c.disconnect()));
      await producer.disconnect();
    },
  };
}

/**
 * Turn raw bytes into a validated event, or return null for garbage.
 * A message that can never be valid should be skipped: throwing would make Kafka redeliver
 * the same bad message forever and block everything behind it ("poison message").
 * A production system would copy it to a dead-letter topic; we just log it.
 */
function parse(raw: string | undefined): StockChangedEvent | null {
  try {
    return StockChangedEventSchema.parse(JSON.parse(raw ?? ""));
  } catch (err) {
    console.warn("[bus] skipping invalid message:", raw, err instanceof Error ? err.message : err);
    return null;
  }
}

// ---------------------------------------------------------------------------------------------
// In-memory implementation (for tests)
// ---------------------------------------------------------------------------------------------

/**
 * Delivers events straight to subscribers in the same process. No Kafka, no network.
 * `published` records everything that was sent, so tests can assert "nothing was published".
 */
export function createMemoryBus(): Bus & { published: { topic: string; event: StockChangedEvent }[] } {
  const handlers = new Map<string, Handler[]>();
  const published: { topic: string; event: StockChangedEvent }[] = [];
  return {
    published,
    async publish(topic, event) {
      published.push({ topic, event });
      for (const handler of handlers.get(topic) ?? []) await handler(event);
    },
    async subscribe(topic, _groupId, handler) {
      handlers.set(topic, [...(handlers.get(topic) ?? []), handler]);
    },
    async close() {},
  };
}
