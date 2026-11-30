import { createUiSettingsRpcHandler } from "../bridge/settings-rpc";
import type { GuiSettingsStore } from "../config/gui-settings";
import type { ConnectionManager } from "../connections/manager";
import type { LegacyConnectionRuntime } from "../connections/runtime";
import { CoreOperationRefused, renameCoreRoom } from "../herdr-core/operations";
import type { CoreRpcServices } from "../rpc/core";
import type { ObservedSnapshots } from "../rpc/context";
import {
  commandSettled,
  WorldCommandRefused,
  WorldCommands,
  type PublishedCommand,
  type WorldCommandInput,
} from "../world/commands";
import type { LedgerChange, LedgerStore } from "../world/world-ledger";
import type { AgentsPort } from "../storage/agent-store";
import { needsYou, type NeedsYouAsk } from "../../../shared/needsYou";
import { askSessionFingerprint } from "../world/world-cli-actor";
import { createWorldRenames } from "./world-rename";
import type { createAgentRecords } from "../world/agent-records";
import {
  createSettingCommands,
  settingCommandSummary,
  type SettingCommandRecord,
} from "../world/setting-commands";
import {
  publishedHostGrouping,
  RUNTIME_GROUPING_SETTING_KEY,
  type GroupingProfile,
} from "../../../shared/hostGrouping";

const RECONNECTED = "The host reconnected; look again and retry.";

/**
 * One publication for World's own values: settings and commands are read
 * after each topology revision is taken and published under it, and a change
 * to either advances that revision with one notice to every browser. The
 * runtime grouping is derived in the same reply from the setting it carries,
 * the connection catalogue and the connections' staleness; it is never
 * stored, and regrouping because the topology changed records nothing.
 */
export function composeWorldPublication(
  deps: Omit<Parameters<typeof composeWorldCommands>[0], "publish"> & {
    settings: Pick<GuiSettingsStore, "read" | "update">;
    broadcast(line: string, context: string): void;
    /** The connection catalogue: Herdr profiles, then herdr-core ones. */
    profiles?(): {
      list(): readonly GroupingProfile[];
      coreList(): readonly GroupingProfile[];
    };
    /** World's agents, attributed in each reply (world-agent-identity). */
    agents?: Pick<ReturnType<typeof createAgentRecords>, "publish">;
    /** The open questions, World's own and its siblings' (`needs_you`). */
    asks?(): readonly NeedsYouAsk[];
  },
) {
  const uiSettings = createUiSettingsRpcHandler({
    readSettings: () => deps.settings.read(),
    updateSettings: (update, shouldCommit) =>
      deps.settings.update(update, shouldCommit),
  });
  /** World's own values changed: one revision, one notice to every browser. */
  const publishWorld = () => {
    const revision = deps.snapshots.publish();
    deps.broadcast(
      JSON.stringify({ control: { type: "world_invalidated", revision } }),
      "world-invalidation",
    );
  };
  const worldCommands = composeWorldCommands({
    ...deps,
    publish: publishWorld,
  });
  // Settings and commands are published with topology, under its revision.
  const profiles = deps.profiles;
  const asks = deps.asks;
  deps.snapshots.publishWith({
    values: async () => ({
      ui_settings: await uiSettings("bridge.ui_settings.get", {}),
      commands: worldCommands.published(),
    }),
    derive:
      profiles || asks
        ? (published, connections) => ({
            ...(profiles
              ? {
                  host_grouping: publishedHostGrouping(
                    {
                      connections: profiles().list(),
                      core: profiles().coreList(),
                    },
                    (published.ui_settings as { ui?: Record<string, unknown> })
                      ?.ui?.[RUNTIME_GROUPING_SETTING_KEY],
                    connections,
                  ),
                }
              : {}),
            // Who needs you, from the questions and the connections this
            // reply carries (shared/needsYou.ts).
            ...(asks
              ? {
                  needs_you: needsYou(
                    asks(),
                    connections,
                    askSessionFingerprint,
                  ),
                }
              : {}),
          })
        : undefined,
    ...(deps.agents
      ? { attribute: (connections) => deps.agents!.publish(connections) }
      : {}),
  });
  const settingCommands = createSettingCommands({
    now: deps.now,
    async read(key) {
      const current = (await uiSettings("bridge.ui_settings.get", {})) as {
        ui?: Record<string, unknown>;
      };
      return current?.ui?.[key];
    },
    async write(key, value) {
      const result = (await uiSettings("bridge.ui_settings.update", {
        key,
        value,
      })) as { before: unknown; value: unknown };
      return { before: result.before, value: result.value };
    },
    publish: publishWorld,
    record: (record) => recordSettingCommand(deps.ledger(), record),
    unsettled: () =>
      deps
        .ledger()
        .get()
        .changes.flatMap((change) =>
          change.world_command?.entity.kind === "setting" &&
          change.world_command.state === "accepted"
            ? [change.world_command as SettingCommandRecord]
            : [],
        ),
    log: deps.log,
  });
  // Setting commands a restart left between their write and their record.
  void settingCommands
    .recover()
    .catch((error) => deps.log(`World setting history not settled: ${error}`));
  /** A name the runtime changed on its own: one history entry, its actor the runtime. */
  const runtimeRenamed = (change: RuntimeRename) =>
    void recordRuntimeRename(deps.ledger(), change, deps.now()).catch((error) =>
      deps.log(`World rename history not recorded: ${error}`),
    );
  return {
    uiSettings,
    publishWorld,
    worldCommands,
    settingCommands,
    runtimeRenamed,
  };
}

type RuntimeRename = {
  agent: string;
  from: string;
  to: string;
  connectionId: string;
  runtime: string;
};

async function recordRuntimeRename(
  ledger: LedgerStore,
  change: RuntimeRename,
  at: number,
) {
  const id = await ledger.nextId("c");
  await ledger.update((document) => {
    document.changes.push({
      id,
      at,
      actor: {
        label: change.runtime === "herdr-core" ? "herdr-core" : "Herdr",
        verified: false,
        connection_id: change.connectionId,
      },
      command: "agent rename",
      summary: `Renamed agent “${change.from}” to “${change.to}” in ${change.runtime === "herdr-core" ? "herdr-core" : "Herdr"}`,
      undo: null,
    });
  });
}

/**
 * A setting command's one record in the ledger's change history, created
 * when it is accepted and replaced in place by its outcome.
 */
async function recordSettingCommand(
  ledger: LedgerStore,
  record: SettingCommandRecord,
) {
  const existing = recordOf(ledger.get().changes, record.id);
  const id = existing?.id ?? (await ledger.nextId("c"));
  await ledger.update((document) => {
    const change: LedgerChange = {
      id,
      at: existing?.at ?? record.at,
      actor: { label: "World", verified: false },
      command: "setting change",
      summary: settingCommandSummary(record),
      undo: null,
      world_command: record,
    };
    const index = document.changes.findIndex((each) => each.id === id);
    if (index >= 0) document.changes[index] = change;
    else document.changes.push(change);
  });
}

/**
 * World commands composed over the service: the entity's own connection and
 * generation for sending, the snapshot service's epoch fence for settling,
 * and the World ledger's change history as the durable record of each
 * accepted command and its outcome (no new table or file).
 */
export function composeWorldCommands(deps: {
  now(): number;
  connectionManager: ConnectionManager<LegacyConnectionRuntime>;
  core: () => CoreRpcServices | undefined;
  snapshots: ObservedSnapshots;
  ledger: () => LedgerStore;
  /** Advance the host's epoch and tell every browser (world_invalidated). */
  invalidate(connectionId: string, generation: number): void;
  /** Publish World's own values under a new revision to every browser. */
  publish(): void;
  log(message: string): void;
  /** World's agent records, for agent and single-agent tab renames. */
  agentStore?: () => AgentsPort | undefined;
}) {
  let records: Promise<void> = Promise.resolve();
  const herdr = (id: string) => deps.connectionManager.has(id);
  const core = (id: string) => deps.core()?.manager.has(id) === true;
  const renames = createWorldRenames({
    connectionManager: deps.connectionManager,
    core: deps.core,
    snapshots: deps.snapshots,
    agents: deps.agentStore ?? (() => undefined),
    log: deps.log,
  });
  const commands = new WorldCommands({
    now: deps.now,
    runtime: (id) => (herdr(id) ? "herdr" : core(id) ? "herdr-core" : null),
    rooms: (id, generation) => deps.snapshots.rooms(id, generation),
    named: (entity) => renames.named(entity),
    async send(command: WorldCommandInput) {
      if (command.entity.kind !== "room") return renames.send(command);
      const { connection_id: id, generation, room_id } = command.entity;
      if (herdr(id)) {
        const lease = deps.connectionManager.readyRuntimeLease(id);
        if (!lease || lease.generation !== generation || !lease.isCurrent())
          throw new WorldCommandRefused(RECONNECTED);
        await lease.runtime.tui.call(
          "workspace.rename",
          { workspace_id: room_id, label: command.value },
          10_000,
        );
        return;
      }
      const services = deps.core();
      if (!services || !core(id)) throw new WorldCommandRefused(RECONNECTED);
      const lease = services.manager.readyRuntimeLease(id);
      if (!lease || lease.generation !== generation || !lease.isCurrent())
        throw new WorldCommandRefused(RECONNECTED);
      try {
        // World's own store: the commit is the change; the read that follows
        // publishes it with the outcome.
        await renameCoreRoom(lease, services.topology, room_id, command.value);
      } catch (error) {
        if (error instanceof CoreOperationRefused)
          throw new WorldCommandRefused(error.message);
        throw error;
      }
    },
    acknowledged(id, generation) {
      deps.invalidate(id, generation);
      const epoch = deps.snapshots.epoch(id);
      // Read again now, so the outcome does not wait for a browser to ask.
      void deps.snapshots
        .snapshot({ priority_connection_ids: [id] })
        .catch((error) => deps.log(`World command read failed: ${error}`));
      return epoch;
    },
    publish: deps.publish,
    record(command: PublishedCommand) {
      // One record per command, written in order: acceptance, then outcome.
      const write = records.then(() => recordRename(deps.ledger(), command));
      records = write.catch(() => undefined);
      return write.catch((error) => {
        deps.log(`World command history not recorded: ${error}`);
        throw error;
      });
    },
    after(ms, run) {
      const timer = setTimeout(run, ms);
      return () => clearTimeout(timer);
    },
  });
  deps.snapshots.onAdmittedRead((read) => commands.admittedRead(read));
  try {
    // Commands accepted before a restart that never settled.
    commands.recover(
      deps
        .ledger()
        .get()
        .changes.flatMap((change) =>
          isRenameCommand(change.world_command) &&
          !commandSettled(change.world_command)
            ? [change.world_command as PublishedCommand]
            : [],
        ),
    );
  } catch (error) {
    deps.log(`World commands not recovered: ${error}`);
  }
  return commands;
}

const recordOf = (changes: readonly LedgerChange[], commandId: string) =>
  changes.findLast((change) => change.world_command?.id === commandId);

const RENAMED = new Set(["room", "tab", "agent"]);
const isRenameCommand = (
  command: LedgerChange["world_command"],
): command is PublishedCommand => !!command && RENAMED.has(command.entity.kind);

function summary(command: PublishedCommand) {
  const { expected, value, observed, detail } = command;
  const noun = command.entity.kind;
  const Noun = noun[0]!.toUpperCase() + noun.slice(1);
  const reason = detail ? `: ${detail}` : "";
  switch (command.state) {
    case "accepted":
    case "sent":
      return `Renaming ${noun} “${expected}” to “${value}”`;
    case "observed":
    case "stored":
      return observed === value
        ? `Renamed ${noun} “${expected}” to “${value}”`
        : `${Noun} rename to “${value}” did not hold${reason}`;
    case "refused":
      return `${Noun} rename to “${value}” refused${reason}`;
    case "failed":
      return `${Noun} rename to “${value}” failed${reason}`;
    case "uncertain":
      return `${Noun} rename to “${value}” uncertain${reason}`;
  }
}

/**
 * The command's record in the ledger's existing change history, created at
 * acceptance and replaced in place as its state changes.
 */
async function recordRename(ledger: LedgerStore, command: PublishedCommand) {
  const existing = recordOf(ledger.get().changes, command.id);
  const id = existing?.id ?? (await ledger.nextId("c"));
  await ledger.update((document) => {
    const record: LedgerChange = {
      id,
      at: existing?.at ?? command.at,
      actor: { label: "World", verified: false },
      command: `${command.entity.kind} rename`,
      summary: summary(command),
      undo: null,
      world_command: command,
    };
    const index = document.changes.findIndex((change) => change.id === id);
    if (index >= 0) document.changes[index] = record;
    else document.changes.push(record);
  });
}
