// @stock-sync/ui - the few React pieces both frontends share.
//
// Live updates: we use plain POLLING. TanStack Query re-fetches each list every POLL_MS and
// re-renders only if the data changed. It is the simplest thing that works, survives server
// restarts without any reconnect logic, and 2 seconds feels live for events that arrive every 5.
// (The upgrade path is Server-Sent Events or a WebSocket that tells the page "something changed";
// see the README.)
import { type SyncLogEntry, SyncLogEntry as SyncLogEntrySchema } from "@stock-sync/contracts";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { z } from "zod";

export const POLL_MS = 2_000;

/** Fetch `path`, validate the JSON with `schema`, and refetch every POLL_MS. */
export function useLiveList<T extends z.ZodType>(path: string, schema: T) {
  return useQuery({
    queryKey: [path],
    queryFn: async (): Promise<z.infer<T>[]> => {
      const res = await fetch(path);
      if (!res.ok) throw new Error(`${path} -> HTTP ${res.status}`);
      return schema.array().parse(await res.json()) as z.infer<T>[];
    },
    refetchInterval: POLL_MS,
  });
}

/** A titled card around a table. Shows a pulsing dot while the data is fresh, a red one on error. */
export function Panel(props: { title: string; hint?: string; isError?: boolean; children: ReactNode }) {
  return (
    <section className="panel">
      <h2>
        <span
          className={props.isError ? "dot dot-error" : "dot"}
          title={props.isError ? "API unreachable" : "live"}
        />
        {props.title}
      </h2>
      {props.hint && <p className="hint">{props.hint}</p>}
      {props.children}
    </section>
  );
}

/** Page shell: header with the app name and a colour, then the panels. */
export function Shell(props: { title: string; subtitle: string; accent: string; children: ReactNode }) {
  return (
    <main style={{ "--accent": props.accent } as React.CSSProperties}>
      <header>
        <h1>{props.title}</h1>
        <p>{props.subtitle}</p>
      </header>
      <div className="grid">{props.children}</div>
    </main>
  );
}

/** "Sync inbox": every event received from the OTHER app, and what this app did with it. */
export function SyncInbox() {
  const { data, isError } = useLiveList("/api/sync-log", SyncLogEntrySchema);
  return (
    <Panel
      title="Sync inbox"
      hint="Events received from the other app. 'applied' can be smaller than 'asked' when stock is clamped at 0."
      isError={isError}
    >
      <table>
        <thead>
          <tr>
            <th>time</th>
            <th>from</th>
            <th>sku</th>
            <th className="num">asked</th>
            <th className="num">applied</th>
          </tr>
        </thead>
        <tbody>
          {(data ?? []).map((e: SyncLogEntry) => (
            <tr key={e.eventId}>
              <td>{time(e.appliedAt)}</td>
              <td>{e.source}</td>
              <td>{e.sku}</td>
              <td className="num">{signed(e.delta)}</td>
              <td className="num">{signed(e.appliedDelta)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}

export const time = (iso: string) => new Date(iso).toLocaleTimeString();
export const signed = (n: number) => (n > 0 ? `+${n}` : String(n));
