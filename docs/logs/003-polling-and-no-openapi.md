# 003 - Polling for live UI, shared zod schemas instead of OpenAPI

## Polling

The UIs refetch every 2 s with TanStack Query's `refetchInterval`. Events arrive every ~5 s, so this feels live, needs no connection management, and recovers by itself after a server restart. SSE or a WebSocket would be a "something changed" push that triggers `queryClient.invalidateQueries`; worth adding once the polling version is understood.

## No OpenAPI

The frontends and backends are all TypeScript in one repo, so `packages/contracts` shares zod schemas directly. They give the types (`z.infer`) and the runtime validation, which the UIs use on every response and the bus uses on every Kafka message. OpenAPI pays off when clients are in other languages or owned by other teams. It would not help for Kafka messages, which need their own schema anyway.
