import {
  type NeedsYouAsk,
  type NeedsYouConnection,
  needsYou,
} from "../../../../shared/needsYou";
import type { WorldRuntimeConnection } from "../runtimeStore";
import { publishNeedsYouForFixture } from "../useWorldNeedsYou";
import { askClosed, type WorldAsk } from "../worldAsks";
import { sha256 } from "../../../../shared/worldDigest";
import type { WorldLeafObject } from "../worldObject";
import type { WorldFinished } from "../worldFinished";
import { parseWorldNeedsYou, type WorldNeedsYou } from "../worldNeedsYou";
import { publishedNames } from "./publishedNames";

const paneOf = (leaf: WorldLeafObject) => ({
  connectionId: leaf.connectionId,
  paneId: leaf.pane.pane_id,
});

/**
 * The "needs you" set as World published it (shared/needsYou.ts), written
 * out by a test: its questions in World's order, each on the leaf World
 * placed it on or unplaced, then its blocked agents in World's order.
 * Views only read this; a test states what World published.
 */
export function publishedNeedsYou({
  asks = [],
  blocked = [],
  results = [],
}: {
  asks?: readonly (readonly [
    askId: string,
    at: number,
    on?: WorldLeafObject,
  ])[];
  blocked?: readonly WorldLeafObject[];
  results?: readonly import("../../../../shared/worldResults").WorldResult[];
}): WorldNeedsYou {
  const byConnection: Record<string, { asks: number; blocked: number }> = {};
  const counted = (id: string) =>
    (byConnection[id] ??= { asks: 0, blocked: 0 });
  const entries: WorldNeedsYou["entries"] = [
    ...results.map((result) => ({
      kind: "result" as const,
      result,
      at: result.at,
    })),
    ...asks.map(([askId, at, on]) => {
      if (on) counted(on.connectionId).asks += 1;
      return {
        kind: "ask" as const,
        askId,
        at,
        ...(on ? { pane: paneOf(on) } : {}),
      };
    }),
    ...blocked.map((leaf) => {
      counted(leaf.connectionId).blocked += 1;
      return { kind: "blocked" as const, pane: paneOf(leaf) };
    }),
  ];
  return {
    entries,
    count: entries.length,
    byConnection,
    ...(results.length ? { resultCount: results.length } : {}),
  };
}

/** The service's session fingerprint (world-cli-actor.ts), hashed in the browser. */
function fingerprint(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    return undefined;
  const session = value as Record<string, unknown>;
  const fields = [session.source, session.agent, session.kind, session.value];
  return fields.every((part) => typeof part === "string" && part.length > 0)
    ? sha256(JSON.stringify(fields))
    : undefined;
}

/**
 * What World publishes for these fixture connections and open questions, by
 * the service's own rule (shared/needsYou.ts) over rows named and given their
 * status as World publishes them.
 */
export function needsYouFor(
  connections: readonly WorldRuntimeConnection[],
  asks: readonly WorldAsk[],
): WorldNeedsYou {
  const published: NeedsYouConnection[] = publishedNames(connections).map(
    (connection) => ({
      connection_id: connection.connectionId,
      ...(connection.runtime ? { runtime: connection.runtime } : {}),
      state: connection.state,
      generation: connection.generation,
      snapshot_generation: connection.snapshotGeneration,
      stale: connection.stale,
      actionable: connection.actionable,
      snapshot: connection.snapshot
        ? {
            panes: connection.snapshot.panes as never,
            agents: connection.snapshot.agents as never,
          }
        : null,
    }),
  );
  const open = asks.filter((ask) => !askClosed(ask));
  return parseWorldNeedsYou(
    needsYou(open as unknown as NeedsYouAsk[], published, fingerprint),
  )!;
}

/**
 * Stands in for World's publication in a fixture with no service: views read
 * what World would publish for these connections and questions. Returns the
 * set it published.
 */
export function publishFixtureNeedsYou(
  connections: readonly WorldRuntimeConnection[],
  asks: readonly WorldAsk[],
): WorldNeedsYou {
  const value = needsYouFor(connections, asks);
  publishNeedsYouForFixture(value);
  return value;
}

/**
 * The finished, unreviewed agents as World published them
 * (shared/worldFinished.ts), written out by a test in World's order.
 */
export function publishedFinished(
  finished: readonly (WorldLeafObject | readonly [WorldLeafObject, number])[],
): WorldFinished {
  return {
    entries: finished.map((entry) => {
      const [leaf, at] = Array.isArray(entry)
        ? (entry as readonly [WorldLeafObject, number])
        : [entry as WorldLeafObject, undefined];
      return { pane: paneOf(leaf), ...(at === undefined ? {} : { at }) };
    }),
  };
}
