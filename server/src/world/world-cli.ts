import { moveDesk } from "./world-cli-move";
import { runBoardElementCommand } from "./world-cli-elements";
import { planBoardPatch } from "./board-plan";
import { featureCliHandlers } from "../features/cli-catalog";
import type { FeatureApis } from "../features/cli-contract";
import { StorageOutcomeUnknown } from "../storage/world-protocol";
import { admitVerb, checkVerbResult, VerbRefusal } from "../verbs/admission";
import { commandEvidence } from "../verbs/evidence";
import { registeredVerb } from "../verbs/registry";
import type { Admission } from "../verbs/types";
import { guardCliCommand, guardCliHost } from "./world-cli-dispatch";
import { createBoardChange, authoredOps } from "./world-cli-board-change";
import { handleWorldAsk, type AskRuntimeDeps } from "./world-cli-asks";
export { answerAsk, ASK_WAIT_MAX_MS, dismissAsk } from "./world-cli-asks";
import { teamMembers } from "../../../shared/groups";
import { runGroupCommand, type GroupMoveRequest } from "./world-cli-groups";
import { CliError } from "./world-cli-errors";
import { usage, refused, notFound } from "./world-cli-errors";
import {
  WORLD_CLI_COMMANDS,
  type WorldCliCommand,
  type LegacyWorldCliCommand,
  type WorldCliRequest,
  type WorldCliResponse,
} from "./world-cli-protocol";
export {
  WORLD_CLI_COMMANDS,
  type WorldCliCommand,
  type WorldCliRequest,
  type WorldCliResponse,
} from "./world-cli-protocol";
import type { GroupWorkSources } from "../../../shared/groupViews";
export { CliError, type CliErrorCode } from "./world-cli-errors";
import { randomUUID } from "node:crypto";
import type {
  PublishedCommand,
  WorldCommandEntity,
  WorldCommandField,
  WorldCommandInput,
} from "./commands";
import type { SettingCommandRecord } from "./setting-commands";
import {
  orderThroughWorld,
  throughWorld,
  undoThroughWorld,
} from "./world-cli-appearance";
import { undoRefusal } from "./world-history";
import { stampSpawn } from "../herdr/spawn-stamp";
import {
  terminalKey,
  type RelationGroup,
  type TerminalRef,
} from "../../../shared/relations";
import { encodeOrder, orderOnto, tabOrder } from "../../../shared/worldOrder";
import {
  cardKey,
  tabCardKey,
  TERMINAL_COLOR_NAMES,
} from "../../../shared/terminalColor";
import type {
  BoardDocument,
  BoardPatch,
  BoardStorePort,
  BoardOp,
  BoardPoint,
} from "./board-store";
import type { CallerLocator } from "./caller-identity";
import { identifyWorldCaller, type CliHost } from "./world-cli-actor";
export {
  identifyCaller,
  paneActor,
  NO_PANE,
  type CliHost,
} from "./world-cli-actor";
import type { WorldSnapshotResult } from "./snapshot";
import { readWorldPublication } from "./world-cli-read";
import {
  LEDGER_LIMITS,
  RESULT_STATUSES,
  type CliActor,
  type LedgerChange,
  type LedgerProbe,
  type ResultStatus,
  type LedgerStore,
} from "./world-ledger";
/**
 * The CLI's service owner: reads the published World and records mutations
 * through World's existing commands and stores. Native moves retain their
 * captured connection and generation; unknown outcomes are never replayed.
 */
export type WorldCliDeps = {
  features?: FeatureApis;
  board: Pick<BoardStorePort, "get" | "patch" | "patchIf">;
  ledger: LedgerStore;
  /** Only a durable committed store may issue this receipt. */
  ledgerReceipt?(recordId: string): string | undefined;
  recordAnswer?(
    id: string,
    text: string,
    actor: CliActor,
    recheck?: () => void,
  ): Promise<number>;
  captureRecipient?(
    actor: CliActor,
  ): Promise<import("./ask-delivery-types").AnswerRecipient | undefined>;
  acknowledgeAnswer?(
    id: string,
    occurrence: string,
    attempt: number,
    actor: CliActor,
    recheck?: () => void,
  ): Promise<unknown>;
  identifyCore?(
    terminal: string,
    locate: CallerLocator | null,
  ): Promise<{ actor: CliActor; distance: number } | undefined>;
  incarnation?: string;
  hosts(): CliHost[];
  /** herdr-core connections, for callers inside core terminals (P4). */
  core?(): import("./world-cli-actor").CoreCallerSource | null;
  defaultConnectionId(): string | null;
  /** Herdr connection alerting for a core/unplaced asker; absent: default. */
  ownerAlertConnectionId?(): string | null;
  snapshot(): Promise<WorldSnapshotResult>;
  waitForRevision?(
    after: number,
    ms: number,
    signal?: AbortSignal,
  ): Promise<boolean>;
  sources?(): Promise<GroupWorkSources>;
  elements?: import("./board-element-service").BoardElementService;
  groupMove?(request: GroupMoveRequest, recheck?: () => void): Promise<unknown>;
  publishBoard(revision: number): void;
  /**
   * A colour, status, look or desk order, or an undo's inverse, through
   * World's commands, recorded under the caller
   * (service/world-command-history.ts); absent: unavailable.
   */
  appearance?(
    request: {
      entity: WorldCommandEntity;
      field: WorldCommandField;
      value: string;
      expected?: string;
      options?: WorldCommandInput["options"];
    },
    actor: CliActor,
  ): Promise<{ command: PublishedCommand; change: LedgerChange | undefined }>;
  /**
   * Undo a stored setting change through World's setting commands, refused
   * when the setting changed since (world-one-object 13.1).
   */
  undoSetting?(
    record: SettingCommandRecord,
    actor: CliActor,
  ): Promise<{
    record: SettingCommandRecord;
    change: LedgerChange | undefined;
  }>;
  /** Tell World's pages; `asks` when a question was asked or answered. */
  publishLedger(revision: number, asks?: boolean): void;
  now?: () => number;
  /** Aborted when the service stops: calls that wait return early. */
  signal?: AbortSignal;
} & AskRuntimeDeps;

/* ---------- Identity ---------- */
/* ---------- Targets ---------- */
type Topology = {
  host: Pick<CliHost, "connection_id" | "generation">;
  workspaces: Record<string, unknown>[];
  tabs: Record<string, unknown>[];
  panes: Record<string, unknown>[];
};
type Target =
  | { kind: "workspace"; id: string }
  | { kind: "tab"; id: string; workspace_id: string }
  | {
      kind: "pane";
      id: string;
      tab_id: string;
      workspace_id: string;
      terminal_id: string;
    };
const str = (value: unknown) => (typeof value === "string" ? value : "");
function resolveTarget(
  spec: unknown,
  topology: Topology,
  actor: CliActor,
): Target {
  if (typeof spec !== "string" || !spec) usage("name a target");
  const target = spec as string;
  if (target === "me") {
    if (!actor.verified || !actor.pane_id)
      refused("`me` needs a verified pane; run this inside a Herdr pane");
    // Pane IDs repeat across hosts: `me` is only ever the caller's own host.
    if (topology.host.connection_id !== actor.connection_id)
      refused("`me` is on your own host; drop --connection or name a pane");
    return resolveTarget(`pane:${actor.pane_id}`, topology, actor);
  }
  const at = target.indexOf(":");
  const kind = target.slice(0, at);
  const id = target.slice(at + 1);
  if (at < 0 || !id)
    usage(`target ${target}: use me, pane:ID, tab:ID or workspace:ID`);
  if (kind === "workspace") {
    if (!topology.workspaces.some((entry) => entry.workspace_id === id))
      notFound(`no workspace ${id}`);
    return { kind, id };
  }
  if (kind === "tab") {
    const tab = topology.tabs.find((entry) => entry.tab_id === id);
    if (!tab) notFound(`no tab ${id}`);
    return { kind, id, workspace_id: str(tab!.workspace_id) };
  }
  if (kind === "pane") {
    const pane = topology.panes.find((entry) => entry.pane_id === id);
    if (!pane) notFound(`no pane ${id}`);
    return {
      kind,
      id,
      tab_id: str(pane!.tab_id),
      workspace_id: str(pane!.workspace_id),
      terminal_id: str(pane!.terminal_id),
    };
  }
  return usage(`target ${target}: use me, pane:ID, tab:ID or workspace:ID`);
}

/** The Board card (and colour) key of a target: a pane means its tab. */
function cardKeyOf(target: Target, topology: Topology) {
  const connection = topology.host.connection_id;
  if (target.kind === "workspace") return cardKey(connection, target.id);
  const workspaceIds = new Set(
    topology.workspaces.map((entry) => str(entry.workspace_id)),
  );
  return tabCardKey(
    connection,
    target.kind === "tab" ? target.id : target.tab_id,
    workspaceIds,
  );
}

/** The terminal a target groups by: a pane's, or a tab's agent first. */
function terminalOf(target: Target, topology: Topology): TerminalRef {
  const connection_id = topology.host.connection_id;
  if (target.kind === "pane")
    return { connection_id, terminal_id: target.terminal_id };
  if (target.kind === "workspace")
    return refused("group panes or tabs, not workspaces");
  const panes = topology.panes
    .filter((pane) => pane.tab_id === target.id)
    .sort((a, b) => Number(Boolean(b.agent)) - Number(Boolean(a.agent)));
  if (!panes[0]?.terminal_id) notFound(`tab ${target.id} has no terminal`);
  return { connection_id, terminal_id: str(panes[0]!.terminal_id) };
}

/* ---------- Board changes and their undo ---------- */

function point(params: Record<string, unknown>, name = "point"): BoardPoint {
  const { x, y } = params;
  if (
    typeof x !== "number" ||
    typeof y !== "number" ||
    !Number.isFinite(x) ||
    !Number.isFinite(y)
  )
    usage(`${name} needs numbers x and y`);
  return { x: x as number, y: y as number };
}

function groupOf(groups: readonly RelationGroup[], ref: TerminalRef) {
  return groups.find((group) =>
    teamMembers(group).some(
      (member) => terminalKey(member) === terminalKey(ref),
    ),
  );
}

/** The current value of what a change touched, to compare before an undo. */
export function probeValue(document: BoardDocument, probe: LedgerProbe) {
  switch (probe.aspect) {
    case "pinned":
      return JSON.stringify(document.layout.pinned[probe.key] ?? null);
    case "offset":
      return JSON.stringify(document.layout.offsets[probe.key] ?? null);
    case "colour": {
      const binding = Object.values(document.appearance ?? {}).find(
        (record) => record.kind === "tab" && record.color_key === probe.key,
      );
      const color = document.layout.colors[probe.key] ?? null;
      return JSON.stringify(
        binding
          ? {
              color,
              owner: [
                binding.connection_id,
                binding.native_id,
                [...binding.witness].sort(),
              ],
            }
          : color,
      );
    }
    case "group": {
      const group = probe.ref
        ? groupOf(document.relations.groups, probe.ref)
        : undefined;
      return JSON.stringify(
        group
          ? teamMembers(group)
              .map((member) => terminalKey(member))
              .sort()
          : null,
      );
    }
  }
}

/** Undo a group change: leave, then rejoin whoever is left of the old group. */
function regroupOps(
  document: BoardDocument,
  regroup: NonNullable<LedgerChange["regroup"]>,
): BoardOp[] {
  const ops: BoardOp[] = [{ op: "group.leave", members: [regroup.ref] }];
  const others = (regroup.members ?? []).filter(
    (member) => terminalKey(member) !== terminalKey(regroup.ref),
  );
  // Prefer a former teammate still in a group, so the old group is rejoined.
  const mate =
    others.find((member) => groupOf(document.relations.groups, member)) ??
    others[0];
  if (mate)
    ops.push({
      op: "group.join",
      id: `g-${randomUUID()}`,
      members: [regroup.ref],
      target: [mate],
    });
  return ops;
}

type Planned = {
  ops: BoardOp[];
  undo: BoardOp[];
  summary: string;
  probe: LedgerProbe;
  regroup?: LedgerChange["regroup"];
};

function planBoard(
  command: WorldCliCommand,
  params: Record<string, unknown>,
  document: BoardDocument,
  topology: Topology,
  actor: CliActor,
): Planned {
  const target = resolveTarget(params.target, topology, actor);
  const key = cardKeyOf(target, topology);
  const pinned = document.layout.pinned[key];
  switch (command) {
    case "board card pin": {
      const at = point(params);
      return {
        ops: [{ op: "layout.set", pinned: { [key]: at } }],
        undo: pinned
          ? [{ op: "layout.set", pinned: { [key]: pinned } }]
          : [{ op: "layout.set", unpinned: [key] }],
        summary: `pinned ${key} at ${at.x},${at.y}`,
        probe: { aspect: "pinned", key },
      };
    }
    case "board card unpin":
      if (!pinned) refused(`${key} is not pinned`);
      return {
        ops: [{ op: "layout.set", unpinned: [key] }],
        undo: [{ op: "layout.set", pinned: { [key]: pinned! } }],
        summary: `unpinned ${key}`,
        probe: { aspect: "pinned", key },
      };
    case "board card move": {
      const by = point(params, "move --by");
      if (pinned) {
        const at = { x: pinned.x + by.x, y: pinned.y + by.y };
        return {
          ops: [{ op: "layout.set", pinned: { [key]: at } }],
          undo: [{ op: "layout.set", pinned: { [key]: pinned } }],
          summary: `moved pinned ${key} to ${at.x},${at.y}`,
          probe: { aspect: "pinned", key },
        };
      }
      const offset = document.layout.offsets[key] ?? { x: 0, y: 0 };
      return {
        ops: [
          {
            op: "layout.set",
            offsets: { [key]: { x: offset.x + by.x, y: offset.y + by.y } },
          },
        ],
        undo: [{ op: "layout.set", offsets: { [key]: offset } }],
        summary: `moved ${key} by ${by.x},${by.y}`,
        probe: { aspect: "offset", key },
      };
    }
    case "board card group":
    case "board card ungroup": {
      const ref = terminalOf(target, topology);
      const previous = groupOf(document.relations.groups, ref);
      const regroup = { ref, members: previous ? teamMembers(previous) : null };
      const probe: LedgerProbe = { aspect: "group", key, ref };
      if (command === "board card ungroup") {
        if (!previous) refused(`${key} is in no group`);
        return {
          ops: [{ op: "group.leave", members: [ref] }],
          undo: [],
          summary: `ungrouped ${key}`,
          probe,
          regroup,
        };
      }
      const mate = terminalOf(
        resolveTarget(params.with, topology, actor),
        topology,
      );
      if (terminalKey(ref) === terminalKey(mate))
        refused("a card cannot group with itself");
      return {
        ops: [
          {
            op: "group.join",
            id: `g-${randomUUID()}`,
            members: [ref],
            target: [mate],
          },
        ],
        undo: [],
        summary: `grouped ${key} with ${String(params.with)}`,
        probe,
        regroup,
      };
    }
    default:
      return usage(`unknown command ${command}`);
  }
}

/* ---------- The endpoint ---------- */

const BOARD_COMMANDS: ReadonlySet<string> = new Set<LegacyWorldCliCommand>([
  "board card move",
  "board card pin",
  "board card unpin",
  "board card group",
  "board card ungroup",
]);

/** How history shows a change made in World's own page. */
const PAGE_ACTOR: CliActor = { label: "World", verified: false };

export function createWorldCli(
  deps: WorldCliDeps,
  handlers = featureCliHandlers,
) {
  const now = deps.now ?? Date.now;
  // Outcome bookkeeping may finish an admitted effect; it grants no new effect.
  const completion: Pick<WorldCliDeps, "ledger" | "publishLedger"> = {
    get ledger() {
      return deps.ledger;
    },
    publishLedger: deps.publishLedger,
  };

  const recordWithDeps = async (
    deps: Pick<WorldCliDeps, "ledger" | "publishLedger">,
    actor: CliActor,
    command: string,
    summary: string,
    undo: BoardOp[] | null,
    extra: Partial<LedgerChange> = {},
  ) => {
    const id = await deps.ledger.nextId("c");
    const change: LedgerChange = {
      id,
      at: now(),
      actor,
      command,
      summary,
      undo,
      ...extra,
    };
    deps.publishLedger(
      await deps.ledger.update((document) => document.changes.push(change)),
    );
    return change;
  };

  const patchBoardWithDeps = async (
    deps: WorldCliDeps,
    ops: BoardPatch,
    actor: CliActor,
  ) => {
    const document = await deps.board.patch(authoredOps(ops, actor));
    deps.publishBoard(document.revision);
    return document;
  };
  const patchBoardIfWithDeps = async (
    deps: WorldCliDeps,
    revision: number,
    ops: BoardPatch,
    actor: CliActor,
  ) => {
    const document = await deps.board.patchIf(
      revision,
      authoredOps(ops, actor),
    );
    if (document) deps.publishBoard(document.revision);
    return document;
  };
  const changeBoardWithDeps = createBoardChange(
    deps,
    patchBoardWithDeps,
    patchBoardIfWithDeps,
  );

  /** The host a command acts on, with its live topology. */
  const topologyWithDeps = async (
    deps: WorldCliDeps,
    host: CliHost | undefined,
    params: Record<string, unknown>,
  ): Promise<Topology> => {
    // Herdr hosts and current herdr-core hosts: World commands write both.
    const live = (): Topology["host"][] => [
      ...deps.hosts(),
      ...(deps.core?.()?.hosts() ?? []).filter((core) => core.isCurrent()),
    ];
    const wanted =
      typeof params.connection === "string" && params.connection
        ? params.connection
        : (host?.connection_id ?? deps.defaultConnectionId());
    const chosen = live().find((entry) => entry.connection_id === wanted);
    if (!chosen)
      throw new CliError(
        "unavailable",
        `host ${wanted ?? "(none)"} is not connected`,
      );
    const snapshot = (await deps.snapshot()).connections.find(
      (entry) => entry.connection_id === chosen.connection_id,
    );
    if (
      !snapshot?.snapshot ||
      snapshot.stale ||
      !snapshot.actionable ||
      snapshot.snapshot_generation !== chosen.generation ||
      !live().some(
        (host) =>
          host.connection_id === chosen.connection_id &&
          host.generation === chosen.generation,
      )
    )
      throw new CliError(
        "unavailable",
        `host ${chosen.connection_id} has no current topology`,
      );
    return {
      host: chosen,
      workspaces: snapshot.snapshot.workspaces,
      tabs: snapshot.snapshot.tabs,
      panes: snapshot.snapshot.panes,
    };
  };

  let boardTail = Promise.resolve();
  let boardOutcomeUnknown: StorageOutcomeUnknown | undefined;
  const queueBoard = <T>(work: () => Promise<T>): Promise<T> => {
    const result = boardTail.then(async () => {
      if (boardOutcomeUnknown) throw boardOutcomeUnknown;
      try {
        return await work();
      } catch (error) {
        if (error instanceof StorageOutcomeUnknown) boardOutcomeUnknown = error;
        throw error;
      }
    });
    boardTail = result.then(
      () => {},
      () => {},
    );
    return result;
  };

  async function run(
    deps: WorldCliDeps,
    command: WorldCliCommand,
    params: Record<string, unknown>,
    actor: CliActor,
    host: CliHost | undefined,
    recheck: () => void,
  ): Promise<unknown> {
    const handler = handlers.get(command);
    if (handler) {
      if (!deps.features)
        throw new CliError("unavailable", "Feature APIs are unavailable");
      return handler({
        params,
        actor,
        recheck,
        get: (key) => {
          recheck();
          return deps.features!(key);
        },
      });
    }
    if (command === "ask" || command.startsWith("ask "))
      return handleWorldAsk(deps, command, params, actor, now);
    const record = recordWithDeps.bind(null, completion);
    const patchBoard = patchBoardWithDeps.bind(null, deps);
    const changeBoard = changeBoardWithDeps.bind(null, deps);
    const topologyFor = topologyWithDeps.bind(null, deps);
    if (command.startsWith("board element "))
      return runBoardElementCommand(deps.elements, command, params, recheck);
    if (command.startsWith("group "))
      return runGroupCommand(command, params, {
        deps,
        actor,
        host,
        patch: (ops) => patchBoard(ops, actor),
      });
    if (BOARD_COMMANDS.has(command))
      return queueBoard(async () => {
        const topology = await topologyFor(host, params);
        let plan: ReturnType<typeof planBoard>;
        let revert: BoardOp[] = [];
        return changeBoard(
          actor,
          planBoardPatch([params, topology, actor], (current) => {
            plan = planBoard(command, params, current, topology, actor);
            revert = plan.regroup
              ? regroupOps(current, plan.regroup)
              : plan.undo;
            return plan.ops;
          }),
          () => revert,
          (document) =>
            record(actor, command, plan.summary, plan.undo, {
              expect: {
                probe: plan.probe,
                value: probeValue(document, plan.probe),
              },
              redo: plan.ops,
              ...(plan.regroup ? { regroup: plan.regroup } : {}),
            }),
        );
      });
    switch (command) {
      case "colour set":
      case "colour reset": {
        const colour = command === "colour set" ? params.colour : null;
        if (colour !== null && !TERMINAL_COLOR_NAMES.includes(colour as never))
          usage(`colour: one of ${TERMINAL_COLOR_NAMES.join(", ")}`);
        const topology = await topologyFor(host, params);
        const target = resolveTarget(params.target, topology, actor);
        const { connection_id, generation } = topology.host;
        const entity: WorldCommandEntity =
          target.kind === "workspace"
            ? { kind: "room", connection_id, generation, room_id: target.id }
            : {
                kind: "tab",
                connection_id,
                generation,
                tab_id: target.kind === "tab" ? target.id : target.tab_id,
              };
        return throughWorld(
          deps,
          { entity, field: "colour", value: (colour as string | null) ?? "" },
          actor,
        );
      }
      case "agent move":
      case "pane move":
        return moveDesk(
          deps,
          command === "agent move" ? "agent" : "pane",
          params,
          actor,
        );
      case "whoami":
        return actor;
      case "ls":
      case "board show":
        return readWorldPublication(deps, command, params);
      case "harnesses": {
        // Each host's harnesses as World published them (agent-university D5).
        const wanted =
          typeof params.connection === "string" ? params.connection : null;
        const published = (await deps.snapshot()).harnesses ?? [];
        return {
          hosts: published.filter(
            (host) => !wanted || host.connection_id === wanted,
          ),
        };
      }
      case "history": {
        const by = typeof params.actor === "string" ? params.actor : "";
        const limit = Math.min(500, Math.max(1, Number(params.limit) || 50));
        return deps.ledger
          .get()
          .changes.filter(
            (change) =>
              !by ||
              change.actor.label === by ||
              change.actor.pane_id === by ||
              change.actor.agent === by,
          )
          .slice(-limit);
      }
      case "undo":
        return queueBoard(async () => {
          const id =
            typeof params.id === "string" ? params.id : usage("undo ID");
          const change = deps.ledger.change(id);
          if (!change) notFound(`no change ${id}`);
          const refusal = undoRefusal(change!);
          if (refusal) refused(refusal);
          // A World command is undone by its inverse, through World.
          const world = change!.world_command;
          if (world) return undoThroughWorld(deps, id, world, actor);
          return changeBoard(
            actor,
            planBoardPatch([change, params], (current) => {
              if (
                change!.expect &&
                probeValue(current, change!.expect.probe) !==
                  change!.expect.value
              )
                refused(
                  `${change!.expect.probe.key} changed after ${id}; undo the later change first, or set it again`,
                );
              return change!.regroup
                ? regroupOps(current, change!.regroup)
                : change!.undo!;
            }),
            () => change!.redo ?? [],
            async () => {
              const undone: LedgerChange = {
                id: await completion.ledger.nextId("c"),
                at: now(),
                actor,
                command: "undo",
                summary: `undid ${id}`,
                undo: null,
              };
              // One write records the undo and marks what it undid.
              completion.publishLedger(
                await completion.ledger.update((document) => {
                  document.changes.push(undone);
                  const entry = document.changes.find((c) => c.id === id);
                  if (entry) entry.undone_by = undone.id;
                }),
              );
              return undone;
            },
          );
        });
      case "town desk move": {
        if (params.herdr !== true)
          refused("moving a desk changes Herdr's tab order; add --herdr");
        const topology = await topologyFor(host, params);
        const target = resolveTarget(params.target, topology, actor);
        if (target.kind === "workspace")
          return usage("move a tab or a pane's tab");
        const tabId = target.kind === "tab" ? target.id : target.tab_id;
        const onto =
          params.onto === undefined || params.onto === null
            ? null
            : resolveTarget(params.onto, topology, actor);
        const ontoTab =
          onto === null
            ? null
            : onto.kind === "tab"
              ? onto.id
              : onto.kind === "pane"
                ? onto.tab_id
                : usage("--onto a tab or pane");
        // The order World publishes, changed through World (world-one-object
        // 9.2): World checks it is still the order, records the change under
        // the caller and moves the tab on its own host and generation.
        const room = target.workspace_id;
        const order = tabOrder(topology.tabs, room);
        if (ontoTab !== null && !order.includes(ontoTab))
          refused("desks reorder only within one room");
        const next = orderOnto(order, tabId, ontoTab);
        if (!next) notFound(`tab ${tabId} changed; try again`);
        const expected = encodeOrder(order);
        const value = encodeOrder(next!);
        recheck();
        if (value === expected)
          return record(actor, command, `left ${tabId} in place`, null);
        return orderThroughWorld(
          deps,
          {
            entity: {
              kind: "room",
              connection_id: topology.host.connection_id,
              generation: topology.host.generation,
              room_id: room,
            },
            field: "order",
            expected,
            value,
          },
          actor,
        );
      }
      case "result": {
        const status = (params.status ?? "done") as ResultStatus;
        if (!RESULT_STATUSES.includes(status))
          usage(`status: one of ${RESULT_STATUSES.join(", ")}`);
        const pr =
          params.pr === undefined
            ? undefined
            : Number.isInteger(params.pr) && (params.pr as number) > 0
              ? (params.pr as number)
              : usage("--pr takes a pull request number");
        const id = await deps.ledger.nextId("r");
        const entry = {
          id,
          at: now(),
          actor,
          task: text(params.task, "--task", LEDGER_LIMITS.task),
          summary: text(params.summary, "the summary"),
          status,
          ...(pr ? { pr } : {}),
        };
        deps.publishLedger(
          await deps.ledger.update((document) => document.results.push(entry)),
        );
        return entry;
      }
      case "result ls": {
        const task = typeof params.task === "string" ? params.task : "";
        return deps.ledger
          .get()
          .results.filter((entry) => !task || entry.task === task);
      }
      case "spawned-by": {
        if (!actor.verified || !host || !actor.pane_id)
          refused(
            "a spawn claim needs a verified pane; run it inside the child's Herdr pane",
          );
        const parent = text(params.parent, "the parent pane");
        try {
          await stampSpawn(
            (method, p) => host!.call(method, p),
            actor.pane_id!,
            parent,
          );
        } catch (error) {
          refused((error as Error).message);
        }
        return record(
          actor,
          command,
          `${actor.pane_id} spawned by ${parent} (Herdr metadata)`,
          null,
        );
      }
      default:
        return usage(`unknown command ${command}`);
    }
  }

  return {
    /**
     * The History panel's Undo (world.history.undo): the same undo as
     * `herdr-world undo`, recorded as World's own page.
     */
    async undoFromPage(id: unknown) {
      try {
        return await run(deps, "undo", { id }, PAGE_ACTOR, undefined, () => {});
      } catch (error) {
        throw error instanceof CliError ? new Error(error.message) : error;
      }
    },
    /** Handle one CLI request; `locate` finds the caller among a pane's processes (null off Linux). */
    async handle(
      request: WorldCliRequest,
      locate: CallerLocator | null,
      signal?: AbortSignal,
    ): Promise<WorldCliResponse> {
      const requestDeps = Object.create(deps, {
        signal: {
          value: signal
            ? AbortSignal.any([signal, ...(deps.signal ? [deps.signal] : [])])
            : deps.signal,
        },
      });
      let actor: CliActor | undefined;
      try {
        const command = request?.command;
        if (!WORLD_CLI_COMMANDS.includes(command as WorldCliCommand))
          usage(`unknown command ${String(command)}`);
        const params =
          request.params && typeof request.params === "object"
            ? request.params
            : {};
        const verb = registeredVerb("cli", command);
        const admission: Admission = {
          // Actor verification itself reads Herdr. Both CLI actors must pass
          // the common policy/flags first; verified-only commands are checked
          // after identity resolution, before running their effects.
          actor: "cli_verified",
          authorized: () => !requestDeps.signal?.aborted,
          capabilities: () => new Set(["world"]),
          preconditions: () => true,
        };
        const recheck = () => {
          try {
            admitVerb(verb, params, admission);
            return verb;
          } catch (error) {
            if (error instanceof VerbRefusal) {
              if (error.message.startsWith("invalid parameters"))
                usage(error.message);
              refused(error.message);
            }
            throw error;
          }
        };
        const declaration = recheck();
        const identity = await identifyWorldCaller(
          deps.hosts(),
          request.caller,
          locate,
          deps.identifyCore,
          deps.core?.(),
        );
        actor = identity.actor;
        admission.actor = actor.verified ? "cli_verified" : "cli_unverified";
        recheck();
        const evidence = commandEvidence(declaration);
        const result = await run(
          guardCliCommand(requestDeps, recheck),
          command as WorldCliCommand,
          params,
          actor,
          identity.host && guardCliHost(identity.host, recheck),
          recheck,
        );
        checkVerbResult(declaration, result);
        const recordId =
          result && typeof result === "object" && "id" in result
            ? result.id
            : undefined;
        if (declaration.recovery !== "read" && typeof recordId === "string") {
          const receipt = deps.ledgerReceipt?.(recordId);
          if (receipt) evidence.record({ stage: "stored", receipt });
        }
        return { ok: true, actor, result, command_evidence: evidence.get() };
      } catch (error) {
        if (error instanceof CliError)
          return {
            ok: false,
            code: error.code,
            error: error.message,
            actor,
            command_evidence: {
              stage: error.code === "unavailable" ? "failed" : "refused",
            },
            ...(error.result !== undefined ? { result: error.result } : {}),
          };
        const message = error instanceof Error ? error.message : String(error);
        // Board validation is the caller's to fix; anything else is Herdr or
        // the service failing.
        return message.startsWith("invalid board")
          ? {
              ok: false,
              code: "refused",
              error: message,
              actor,
              command_evidence: { stage: "refused" },
            }
          : {
              ok: false,
              code: "unavailable",
              error: "Herdr or the World service could not do that; try again",
              actor,
              command_evidence: { stage: "failed" },
            };
      }
    },
  };
}

function text(value: unknown, what: string, max = LEDGER_LIMITS.text): string {
  if (typeof value !== "string" || !value.trim() || value.length > max)
    usage(`${what} must be text of at most ${max} characters`);
  return (value as string).trim();
}
