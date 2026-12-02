/**
 * Colour, status text and look through World (openspec world-agent-identity
 * task 8.2, world-one-object task 3.2): one `world.command` for a host's,
 * room's or tab's `colour`, a tab's `status_text` and an agent's `look`, on
 * either runtime. Each is World's own fact: the command commits it to World's
 * stores and the commit settles it as `stored`. A tab's or agent's value is
 * the own fact of each agent seated there (its record), which stays with the
 * agent across native moves and a confirmed resume; the Board document's
 * colour and appearance rows keep the place's value (the place records copy
 * them, task 7.2). The resolver (shared/worldAppearance.ts) publishes the
 * result.
 *
 * A tab's or agent's row is bound to the terminals the newest admitted read
 * of the command's generation shows there, so a value never follows a seat
 * to its next occupant. Nothing here writes a runtime.
 */

import type { ObservedSnapshots } from "../rpc/context";
import type { AgentsPort } from "../storage/agent-store";
import type { AgentAppearance, AgentRecord } from "../world/agent-resolver";
import type { BoardDocument, BoardOp } from "../world/board-store";
import {
  WorldCommandRefused,
  type AppearanceField,
  type WorldCommandEntity,
  type WorldCommandInput,
} from "../world/commands";
import {
  appearanceColors,
  appearanceFor,
  type AppearanceFields,
  type AppearanceTarget,
} from "../../../shared/appearance";
import {
  hostColorKey,
  tabCardKey,
  workspaceColorKey,
  type TerminalColorName,
} from "../../../shared/terminalColor";

type Row = Record<string, unknown>;

const RECONNECTED = "The host reconnected; look again and retry.";
const NOT_SEEN =
  "The host reconnected or has not been seen yet; look again and retry.";

const text = (value: unknown) =>
  typeof value === "string" && value ? value : null;

/** The fields kept here (an agent's interest is world-interest.ts's). */
type ColourField = Exclude<AppearanceField, "interest">;

/** The agent fact a command field writes. */
const appearanceFieldOf = (field: ColourField): keyof AgentAppearance =>
  field === "colour"
    ? "colour"
    : field === "status_text"
      ? "status_text"
      : "look";

export function createWorldColours(deps: {
  snapshots: Pick<ObservedSnapshots, "topology">;
  board(): {
    get(): BoardDocument;
    patch(ops: BoardOp[]): BoardDocument | Promise<BoardDocument>;
  };
  publishBoard(revision: number): void;
  agents: () => AgentsPort | undefined;
}) {
  const read = (entity: WorldCommandEntity) =>
    deps.snapshots.topology(entity.connection_id, entity.generation);
  type Topology = NonNullable<ReturnType<typeof read>>;

  /** The tab's row target, bound to the terminals it shows now. */
  const tabTarget = (
    connectionId: string,
    tabId: string,
    topology: Topology,
  ): AppearanceTarget | undefined => {
    if (!topology.tabs.some((row) => row.tab_id === tabId)) return undefined;
    const witness = topology.panes.flatMap((pane) =>
      pane.tab_id === tabId ? (text(pane.terminal_id) ?? []) : [],
    );
    if (!witness.length) return undefined;
    const rooms = new Set(
      topology.rooms.flatMap((row) => text(row.workspace_id) ?? []),
    );
    return {
      connection_id: connectionId,
      kind: "tab",
      native_id: tabId,
      witness: [...new Set(witness)].sort(),
      color_key: tabCardKey(connectionId, tabId, rooms),
    };
  };

  /** The agent's seat, as the newest read shows it. */
  const agentTarget = (
    connectionId: string,
    agentId: string,
    topology: Topology,
  ): AppearanceTarget | undefined => {
    const agent = deps
      .agents()
      ?.list()
      .find((each) => each.id === agentId);
    if (!agent?.seat || agent.seat.connection_id !== connectionId) return;
    const pane: Row | undefined = topology.panes.find(
      (row) => row.terminal_id === agent.seat!.terminal_id,
    );
    const paneId = text(pane?.pane_id);
    return paneId
      ? {
          connection_id: connectionId,
          kind: "pane",
          native_id: paneId,
          witness: [agent.seat.terminal_id],
        }
      : undefined;
  };

  /** The colour key of a host or room, undefined when the room is gone. */
  const placeKey = (entity: WorldCommandEntity, topology: Topology) => {
    if (entity.kind === "host") return hostColorKey(entity.connection_id);
    if (entity.kind !== "room") return undefined;
    return topology.rooms.some((row) => row.workspace_id === entity.room_id)
      ? workspaceColorKey(entity.connection_id, entity.room_id)
      : undefined;
  };

  /** Where the value is kept, or undefined when the entity is gone. */
  function locate(
    entity: WorldCommandEntity,
    topology: Topology,
  ): { target: AppearanceTarget } | { key: string } | undefined {
    if (entity.kind === "tab") {
      const target = tabTarget(entity.connection_id, entity.tab_id, topology);
      return target ? { target } : undefined;
    }
    if (entity.kind === "agent") {
      const target = agentTarget(
        entity.connection_id,
        entity.agent_id,
        topology,
      );
      return target ? { target } : undefined;
    }
    const key = placeKey(entity, topology);
    return key ? { key } : undefined;
  }

  /** The live agents seated in the terminals a row is bound to. */
  const seatedIn = (target: AppearanceTarget) =>
    (deps.agents()?.list() ?? []).filter(
      (agent) =>
        agent.seat?.connection_id === target.connection_id &&
        target.witness.includes(agent.seat.terminal_id),
    );

  /**
   * The value the seated agents own alike, as the resolver shows it
   * (shared/worldAppearance.ts): undefined when one holds none or they differ.
   */
  const agentsOwn = (
    agents: readonly AgentRecord[],
    field: keyof AgentAppearance,
  ) => {
    const values = new Set(agents.map((agent) => agent.appearance?.[field]));
    const [value] = values;
    return agents.length && values.size === 1 ? value : undefined;
  };

  /** World's own value now (commands.ts `own`); interest is not kept here. */
  function own(entity: WorldCommandEntity, field: AppearanceField) {
    if (field === "interest") return undefined;
    const topology = read(entity);
    if (!topology) return new WorldCommandRefused(NOT_SEEN);
    const place = locate(entity, topology);
    if (!place) return undefined;
    // The agent's own value goes with it (world-agent-identity 8.2).
    if ("target" in place) {
      const agents = seatedIn(place.target);
      const owned = agentsOwn(agents, appearanceFieldOf(field));
      if (owned !== undefined && (field !== "colour" || owned !== null))
        return owned ?? "";
    }
    const document = deps.board().get();
    if ("key" in place) return document.layout.colors[place.key] ?? "";
    const record = appearanceFor(document.appearance, place.target);
    // A tab's colour counts only while its row still holds the tab's agents.
    if (field === "colour")
      return (
        appearanceColors(document, [place.target])[place.target.color_key!] ??
        ""
      );
    if (field === "status_text") return record?.status ?? "";
    return record?.avatar ?? "";
  }

  /** Commit the value to World's store (commands.ts `send`). */
  async function send(command: WorldCommandInput): Promise<"stored"> {
    const topology = read(command.entity);
    if (!topology) throw new WorldCommandRefused(RECONNECTED);
    const place = locate(command.entity, topology);
    if (!place)
      throw new WorldCommandRefused(`That ${command.entity.kind} is gone.`);
    const value = command.value || null;
    const field: keyof AppearanceFields =
      command.field === "colour"
        ? "color"
        : command.field === "status_text"
          ? "status"
          : "avatar";
    const op: BoardOp =
      "key" in place
        ? {
            op: "card.color",
            key: place.key,
            color: value as TerminalColorName | null,
          }
        : {
            op: "appearance.set",
            target: place.target,
            fields: { [field]: value },
          };
    // Each agent seated there owns the value from now on, so it stays with
    // the agent when Herdr moves its pane or World confirms a resume.
    const agents = deps.agents();
    if ("target" in place && agents)
      for (const agent of seatedIn(place.target))
        await agents.appearance(
          agent.id,
          appearanceFieldOf(command.field as ColourField),
          value,
        );
    const document = await deps.board().patch([op]);
    deps.publishBoard(document.revision);
    return "stored";
  }

  return { own, send };
}
