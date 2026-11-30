/**
 * Pins through World (openspec world-one-object, tasks 6.1 and 6.2): one
 * `world.command` (field `pinned`) for a tab or room of either runtime.
 *
 * - A herdr-core tab's pin is the runtime's own `herdr.pinned` label: pinning
 *   writes it on the tab's agents (its terminals, when it has no agent),
 *   unpinning clears every terminal's, each under the runtime fence of the
 *   command's connection and generation. The first read after the writes
 *   settles the command. Unpinned, its rank among pinned desks goes too.
 * - A Herdr TUI tab's pin and every room's pin are World's own (Board
 *   document `desk_pins`, under the endpoint anchor's card key): the commit
 *   settles the command as `stored`.
 *
 * Nothing here runs except on an accepted pin command; connecting, reading,
 * previews and migrations never write a runtime pin.
 */

import { CoreOperationFence } from "../herdr-core/fence";
import { favouriteToShare } from "../herdr-core/shared-state";
import type { CoreRpcServices } from "../rpc/core";
import type { ObservedSnapshots } from "../rpc/context";
import type { BoardDocument, BoardOp } from "../world/board-store";
import {
  WorldCommandRefused,
  type WorldCommandEntity,
  type WorldCommandInput,
} from "../world/commands";
import type { AdmittedRead } from "../world/snapshot";
import { cardKey, tabCardKey } from "../../../shared/terminalColor";
import {
  anchoredKey,
  coreTabPinned,
  type SavedPins,
} from "../../../shared/worldPins";

type Row = Record<string, unknown>;
type PinEntity = Exclude<WorldCommandEntity, { kind: "agent" }>;

const RECONNECTED = "The host reconnected; look again and retry.";
const NOT_SEEN =
  "The host reconnected or has not been seen yet; look again and retry.";

const text = (value: unknown) =>
  typeof value === "string" && value ? value : null;

export function createWorldPins(deps: {
  core: () => CoreRpcServices | undefined;
  snapshots: Pick<ObservedSnapshots, "topology">;
  board(): {
    get(): BoardDocument;
    patch(ops: BoardOp[]): BoardDocument | Promise<BoardDocument>;
  };
  publishBoard(revision: number): void;
  /** Each endpoint view's anchor, as World published it (`host_grouping`). */
  anchors(): ReadonlyMap<string, string>;
  isCore(connectionId: string): boolean;
}) {
  const read = (entity: PinEntity) =>
    deps.snapshots.topology(entity.connection_id, entity.generation);

  /** The entity's own card key, or undefined when the read lacks it. */
  const keyOf = (
    entity: PinEntity,
    topology: NonNullable<ReturnType<typeof read>>,
  ) => {
    const workspaceIds = new Set(
      topology.rooms.flatMap((row) => text(row.workspace_id) ?? []),
    );
    if (entity.kind === "room")
      return workspaceIds.has(entity.room_id)
        ? cardKey(entity.connection_id, entity.room_id)
        : undefined;
    return topology.tabs.some((row) => row.tab_id === entity.tab_id)
      ? tabCardKey(entity.connection_id, entity.tab_id, workspaceIds)
      : undefined;
  };

  /** Whether World publishes it pinned now (commands.ts `pinned`). */
  function pinned(entity: PinEntity) {
    const topology = read(entity);
    if (!topology) return new WorldCommandRefused(NOT_SEEN);
    const key = keyOf(entity, topology);
    if (!key) return undefined;
    if (entity.kind === "tab" && deps.isCore(entity.connection_id))
      return coreTabPinned(topology.panes, entity.tab_id) ? "true" : "false";
    const saved = deps.board().get().layout.desk_pins;
    const anchored = anchoredKey(key, entity.connection_id, deps.anchors());
    return saved[anchored] || saved[key] ? "true" : "false";
  }

  /** A core tab's pin as an admitted read shows it (commands.ts). */
  function observedPin(entity: PinEntity, admitted: AdmittedRead) {
    if (entity.kind !== "tab") return null;
    if (!admitted.tabs.some((row) => row.tab_id === entity.tab_id)) return null;
    return coreTabPinned(admitted.panes, entity.tab_id) ? "true" : "false";
  }

  async function saveBoard(ops: BoardOp[]) {
    if (!ops.length) return;
    const document = await deps.board().patch(ops);
    deps.publishBoard(document.revision);
  }

  /** Write the core tab's label on its terminals (the mixed-desk rule). */
  async function pinCoreTab(
    entity: Extract<PinEntity, { kind: "tab" }>,
    panes: readonly Row[],
    want: boolean,
  ) {
    const services = deps.core();
    const lease = services?.manager.readyRuntimeLease(entity.connection_id);
    if (!lease || lease.generation !== entity.generation || !lease.isCurrent())
      throw new WorldCommandRefused(RECONNECTED);
    const members = panes.filter((pane) => pane.tab_id === entity.tab_id);
    const agents = members.filter((pane) => text(pane.agent));
    const targets = (want && agents.length ? agents : members).filter(
      (pane) => (pane.favourite === true) !== want,
    );
    for (const pane of targets) {
      const terminal = text(pane.terminal_id) ?? text(pane.pane_id);
      if (!terminal) continue;
      await lease.runtime.shareLabel(
        CoreOperationFence.admit(lease, terminal),
        (record) => favouriteToShare(record, want),
      );
    }
  }

  /** Send a pin (commands.ts `send`). */
  async function send(command: WorldCommandInput): Promise<void | "stored"> {
    const entity = command.entity as PinEntity;
    const topology = read(entity);
    if (!topology) throw new WorldCommandRefused(RECONNECTED);
    const key = keyOf(entity, topology);
    if (!key) throw new WorldCommandRefused(`That ${entity.kind} is gone.`);
    const want = command.value === "true";
    const saved = deps.board().get().layout.desk_pins;
    if (entity.kind === "tab" && deps.isCore(entity.connection_id)) {
      await pinCoreTab(entity, topology.panes, want);
      // Unpinned, its place among pinned desks goes too: pinned again, it
      // joins the end, as a Herdr desk does.
      if (!want && saved[key])
        await saveBoard([{ op: "desk.unpin", key }]).catch(() => undefined);
      return;
    }
    const anchored = anchoredKey(key, entity.connection_id, deps.anchors());
    await saveBoard(
      want
        ? saved[anchored]
          ? []
          : [{ op: "desk.pin", key: anchored, cell: null }]
        : // Unpinning also clears a pin saved under this view itself.
          [...new Set([anchored, key])]
            .filter((each) => saved[each])
            .map((each) => ({ op: "desk.unpin" as const, key: each })),
    );
    return "stored";
  }

  return { pinned, observedPin, send };
}

/**
 * World's saved pins for each publication without reading the whole Board
 * document every time: `refresh` after a Board commit reports whether they
 * changed, so World republishes only then.
 */
export function savedDeskPins(board: () => { get(): BoardDocument }) {
  let current: { pins: SavedPins; fingerprint: string } | null = null;
  const load = () => {
    const pins = board().get().layout.desk_pins;
    return { pins, fingerprint: JSON.stringify(pins) };
  };
  return {
    saved: () => (current ??= load()).pins,
    refresh() {
      const before = current?.fingerprint;
      current = load();
      return current.fingerprint !== before;
    },
  };
}
