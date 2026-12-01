/**
 * Tab and agent renames through World (openspec world-one-object 5.2,
 * world-agent-identity 8.2): one `world.command` for both runtimes.
 *
 * - A tab that seats exactly one live agent, and an agent itself, is renamed
 *   on the agent record first (World's own store; the commit settles the
 *   command as `stored`), then on the runtime's own name for the seat: the
 *   Herdr tab label when that tab seats no other agent, the core terminal's
 *   `where` caption ("<room> / <name>"). The record keeps the runtime's old
 *   name as its mirror until a read shows the new one, so a read from before
 *   the write never reverts it; a later change of that runtime name is a
 *   rename made in the runtime, which the record follows (agent-records.ts).
 * - Any other Herdr tab is renamed on Herdr (`tab.rename`) and settled by the
 *   first read after the acknowledgement, as rooms are.
 * - Any other core tab is named by Herdr's shared layout: refused.
 *
 * Nothing here runs except on an accepted rename command; connecting,
 * reading, previews and migrations never write a runtime name.
 */

import type { ConnectionManager } from "../connections/manager";
import type { LegacyConnectionRuntime } from "../connections/runtime";
import { CoreOperationFence } from "../herdr-core/fence";
import type { CoreRpcServices } from "../rpc/core";
import type { ObservedSnapshots } from "../rpc/context";
import type { AgentsPort } from "../storage/agent-store";
import { runtimeNames } from "../world/agent-records";
import { storedAgentName, type AgentRecord } from "../world/agent-resolver";
import {
  WorldCommandRefused,
  type WorldCommandEntity,
  type WorldCommandInput,
} from "../world/commands";

type Row = Record<string, unknown>;
type NamedEntity = Extract<WorldCommandEntity, { kind: "tab" | "agent" }>;

const RECONNECTED = "The host reconnected; look again and retry.";
const CORE_TAB_REFUSAL =
  "Herdr's shared layout names this core tab, and World can't edit it yet. Rename the agent in it instead.";

const text = (value: unknown) =>
  typeof value === "string" && value ? value : null;
const isAgent = (pane: Row) => !!text(pane.agent);

export function createWorldRenames(deps: {
  connectionManager: ConnectionManager<LegacyConnectionRuntime>;
  core: () => CoreRpcServices | undefined;
  snapshots: Pick<ObservedSnapshots, "topology">;
  agents: () => AgentsPort | undefined;
  log(message: string): void;
}) {
  const herdr = (id: string) => deps.connectionManager.has(id);

  /** The live record seated in this pane, if any. */
  const seatedIn = (connectionId: string, pane: Row | undefined) =>
    pane
      ? deps
          .agents()
          ?.list()
          .find(
            (agent) =>
              agent.seat?.connection_id === connectionId &&
              agent.seat.terminal_id === pane.terminal_id,
          )
      : undefined;

  /** The tab's agent panes, and the record of its one agent if it has one. */
  const tabSeat = (connectionId: string, tabId: string, panes: Row[]) => {
    const seated = panes.filter(
      (pane) => pane.tab_id === tabId && isAgent(pane),
    );
    const pane = seated.length === 1 ? seated[0] : undefined;
    const agent = seatedIn(connectionId, pane);
    return agent && pane ? { agent, pane } : null;
  };

  const read = (entity: NamedEntity) =>
    deps.snapshots.topology(entity.connection_id, entity.generation);

  /** The name World publishes now for a tab or agent (commands.ts `named`). */
  function named(entity: NamedEntity) {
    const topology = read(entity);
    if (!topology)
      return new WorldCommandRefused(
        "The host reconnected or has not been seen yet; look again and retry.",
      );
    if (entity.kind === "tab") {
      const tab = topology.tabs.find((row) => row.tab_id === entity.tab_id);
      if (!tab) return undefined;
      const seat = tabSeat(entity.connection_id, entity.tab_id, topology.panes);
      return (seat && storedAgentName(seat.agent)) ?? text(tab.name);
    }
    const agent = deps
      .agents()
      ?.list()
      .find((each) => each.id === entity.agent_id);
    const pane =
      agent?.seat?.connection_id === entity.connection_id
        ? topology.panes.find(
            (row) => row.terminal_id === agent.seat!.terminal_id,
          )
        : undefined;
    if (!agent || !pane) return undefined;
    return storedAgentName(agent) ?? text(pane.name);
  }

  /**
   * The name an automatic tab rename (Herdr's agent auto-rename) replaces:
   * World's name for the tab, only while it is the label the renamer saw,
   * or still the runtime's own name over the label it saw. A name a person
   * gave since, in World or as the tab's label, is refused.
   */
  function automaticExpected(
    entity: Extract<NamedEntity, { kind: "tab" }>,
    seen: string,
  ) {
    const current = named(entity);
    if (current instanceof WorldCommandRefused) throw current;
    if (current === undefined)
      throw new WorldCommandRefused("That tab no longer exists.");
    const tab = read(entity)?.tabs.find((row) => row.tab_id === entity.tab_id);
    const value = current ?? "";
    const runtimeOwn =
      value === (text(tab?.name) ?? "") && (text(tab?.label) ?? "") === seen;
    if (value !== seen && !runtimeOwn)
      throw new WorldCommandRefused("A person named this tab in World.");
    return value;
  }

  /** Record first, then the runtime's own name for the seat. */
  async function renameAgent(
    command: WorldCommandInput,
    agent: AgentRecord,
    pane: Row,
    topology: NonNullable<ReturnType<typeof read>>,
  ): Promise<"stored"> {
    const port = deps.agents();
    if (!port) throw new WorldCommandRefused("World's agent store is closed.");
    const { connection_id: id, generation } = command.entity;
    const mirror =
      agent.name?.mirror ?? runtimeNames(topology.panes, topology.tabs)(pane);
    await port.rename(agent.id, { name: command.value, mirror });
    try {
      await mirrorRuntimeName(id, generation, pane, topology, command.value);
    } catch (error) {
      // The record holds the name; the snapshot shows the runtime's as out
      // of date until it agrees (agent-records.ts runtime_name).
      deps.log(`World rename did not reach the runtime: ${String(error)}`);
    }
    return "stored";
  }

  async function mirrorRuntimeName(
    id: string,
    generation: number,
    pane: Row,
    topology: NonNullable<ReturnType<typeof read>>,
    value: string,
  ) {
    if (herdr(id)) {
      const seated = topology.panes.filter(
        (row) => row.tab_id === pane.tab_id && isAgent(row),
      );
      const tabId = text(pane.tab_id);
      // A tab that seats other agents is not this agent's name.
      if (!tabId || seated.length !== 1) return;
      await renameHerdrTab(id, generation, tabId, value);
      return;
    }
    const services = deps.core();
    const lease = services?.manager.readyRuntimeLease(id);
    const terminal = text(pane.terminal_id);
    if (!lease || lease.generation !== generation || !lease.isCurrent())
      throw new Error(RECONNECTED);
    if (!terminal) return;
    const room = topology.rooms.find(
      (row) => row.workspace_id === pane.workspace_id,
    );
    const where = `${text(room?.label) ?? "World"} / ${value}`.slice(0, 203);
    await lease.runtime.label(CoreOperationFence.admit(lease, terminal), {
      where,
    });
  }

  async function renameHerdrTab(
    id: string,
    generation: number,
    tabId: string,
    value: string,
  ) {
    const lease = deps.connectionManager.readyRuntimeLease(id);
    if (!lease || lease.generation !== generation || !lease.isCurrent())
      throw new WorldCommandRefused(RECONNECTED);
    // A person's name: Herdr's agent auto-rename leaves it alone.
    lease.runtime.tabAutoRenamer.markManualRename(tabId, value);
    await lease.runtime.tui.call(
      "tab.rename",
      { tab_id: tabId, label: value },
      10_000,
    );
  }

  /** Send a tab or agent rename (commands.ts `send`). */
  async function send(command: WorldCommandInput): Promise<void | "stored"> {
    const entity = command.entity as NamedEntity;
    const topology = read(entity);
    if (!topology) throw new WorldCommandRefused(RECONNECTED);
    if (entity.kind === "agent") {
      const agent = deps
        .agents()
        ?.list()
        .find((each) => each.id === entity.agent_id);
      const pane = agent?.seat
        ? topology.panes.find(
            (row) => row.terminal_id === agent.seat!.terminal_id,
          )
        : undefined;
      if (!agent || !pane)
        throw new WorldCommandRefused("That agent is not running now.");
      return renameAgent(command, agent, pane, topology);
    }
    const seat = tabSeat(entity.connection_id, entity.tab_id, topology.panes);
    if (seat) return renameAgent(command, seat.agent, seat.pane, topology);
    if (!herdr(entity.connection_id))
      throw new WorldCommandRefused(CORE_TAB_REFUSAL);
    await renameHerdrTab(
      entity.connection_id,
      entity.generation,
      entity.tab_id,
      command.value,
    );
  }

  return { named, send, automaticExpected };
}
