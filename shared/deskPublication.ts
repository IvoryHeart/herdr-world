import { compareWorldOrder } from "./hostGrouping";
import { deskKey, type DeskRecord } from "./deskState";
import {
  partitionDesk,
  receiptIdentity,
  type DeskLeaf,
  type DeskReceipt,
} from "./deskColumns";
import type { WorldNeedsYou } from "./needsYou";
import type { WorldPins } from "./worldPins";
import { tabCardKey } from "./terminalColor";
import type { WorldLeafFacts } from "./worldFacts";

export type PublishedDeskColumn = {
  connection_id: string;
  connection_generation: number;
  terminal_id: string;
  pane_id: string;
  column: "needs" | "review" | "working" | "quiet";
  reviewed: boolean;
  order: number;
  since: number | null;
  handoff_id: string;
};
type Row = Record<string, unknown>;
type Connection = {
  connection_id: string;
  label: string;
  is_default: boolean;
  generation: number;
  stale: boolean;
  state: string;
  snapshot_generation: number | null;
  snapshot: { workspaces: Row[]; panes: Row[] } | null;
};

/** All routing inputs are source metadata; no request, report or screen text. */
export function publishDeskColumns(
  connections: readonly Connection[],
  records: readonly DeskRecord[],
  needs: WorldNeedsYou | undefined,
  pins: WorldPins | undefined,
  now: number,
): PublishedDeskColumn[] {
  type Leaf = DeskLeaf & {
    pane: Row;
    pinned: boolean;
    metadata: DeskReceipt | null;
  };
  const agents: Leaf[] = [],
    shells: Leaf[] = [];
  const stops = new Map<string, number>(),
    stopIds = new Map<string, string>();
  const handled = new Set<string>();
  const asks = new Map<string, { at: number }>();
  const recordsByKey = new Map(records.map((r) => [deskKey(r), r]));
  for (const c of [...connections].sort((a, b) =>
    compareWorldOrder(
      { id: a.connection_id, label: a.label, isDefault: a.is_default },
      { id: b.connection_id, label: b.label, isDefault: b.is_default },
    ),
  )) {
    if (
      c.stale ||
      c.state !== "ready" ||
      c.snapshot_generation !== c.generation
    )
      continue;
    for (const pane of c.snapshot?.panes ?? []) {
      const questions =
        needs?.entries.filter(
          (entry) =>
            entry.kind === "ask" &&
            entry.connection_id === c.connection_id &&
            entry.pane_id === pane.pane_id,
        ) ?? [];
      const facts = pane.facts as WorldLeafFacts | undefined;
      if (!pane.agent && facts?.kind !== "agent" && !questions.length) continue;
      const leaf: Leaf = {
        id: JSON.stringify([c.connection_id, "terminal", pane.terminal_id]),
        connectionId: c.connection_id,
        generation: c.generation,
        agentSessionFingerprint: facts?.session_fingerprint,
        status: String(pane.status ?? "unknown"),
        lastActivityAt: facts?.last_activity_at,
        pane,
        metadata: (pane.desk_receipt as DeskReceipt | null) ?? null,
        pinned: Boolean(
          pins?.tabs[
            tabCardKey(
              c.connection_id,
              String(pane.tab_id),
              new Set(
                (c.snapshot?.workspaces ?? []).map((w) =>
                  String(w.workspace_id),
                ),
              ),
            )
          ],
        ),
      };
      const record = recordsByKey.get(
        deskKey({
          connection_id: c.connection_id,
          connection_generation: c.generation,
          terminal_id: String(pane.terminal_id),
          agent_session_fingerprint: facts?.session_fingerprint ?? null,
        }),
      );
      const key = receiptIdentity(leaf);
      if (record?.stopped_at != null) stops.set(key, record.stopped_at);
      if (record?.observed_stop_id) stopIds.set(key, record.observed_stop_id);
      if (record?.reviewed_stop)
        handled.add(JSON.stringify([key, record.reviewed_stop]));
      if (questions.length) asks.set(leaf.id, { at: questions[0]!.at! });
      (pane.agent || facts?.kind === "agent" ? agents : shells).push(leaf);
    }
  }
  const lanes = partitionDesk(
    [...agents, ...shells],
    (leaf) => ({ receipt: leaf.metadata, current: true }),
    handled,
    now,
    stops,
    stopIds,
    asks,
    (leaf) => leaf.pinned,
  );
  const result: PublishedDeskColumn[] = [];
  for (const column of ["needs", "review", "working", "quiet"] as const) {
    for (const [order, item] of lanes[column].entries()) {
      const leaf = "leaf" in item ? item.leaf : item;
      result.push({
        connection_id: leaf.connectionId,
        connection_generation: leaf.generation,
        pane_id: String(leaf.pane.pane_id),
        terminal_id: String(leaf.pane.terminal_id),
        column,
        order,
        reviewed: "handled" in item ? item.handled : false,
        since: "since" in item ? item.since : null,
        handoff_id: "handoffId" in item ? item.handoffId : "",
      });
    }
  }
  return result;
}
