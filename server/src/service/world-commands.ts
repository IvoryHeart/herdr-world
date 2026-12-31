import { systemScheduler, type Scheduler } from "./clock";
import { DESK_IDLE_WINDOW_MS } from "../../../shared/deskState";
import { publishDeskColumns } from "../../../shared/deskPublication";
import type { WorldShare } from "../../../shared/worldShares";
import {
  NETWORK_ACCESS_SETTING_KEY,
  type PublishedNetworkAccess,
} from "../../../shared/networkAccess";
import type { WorldApartmentCounts } from "../../../shared/apartmentBlocks";
import { hostNames } from "../connections/hosts";
import { HostReachPublication } from "../host-access/reach";
import type { PublishedHostReach } from "../../../shared/hostGrouping";
import type { PullRequestWatch } from "../world/pull-request-watch";
import type { HarnessWatch } from "../world/harness-watch";
import type { MemoryWatch } from "../world/memory-watch";
import type { VaultWatch } from "../vault/vault-watch";
import {
  observatoryCountsKey,
  observatorySectionCounts,
} from "../world/observatory-sections";
import type { UsageLimit } from "../../../shared/usage";
import type { UsagePriceStatus } from "../../../shared/usagePrices";
import {
  USAGE_PING_SETTING_KEY,
  type UsagePingStatus,
} from "../../../shared/usagePing";
import { createWorldAgentCommands } from "./world-agent-commands";
import { createUiSettingsRpcHandler } from "../terminal/settings-rpc";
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
  type AppearanceField,
  type WorldCommandEntity,
  type WorldCommandInput,
} from "../world/commands";
import type {
  CliActor,
  LedgerChange,
  LedgerStore,
} from "../world/world-ledger";
import type { AgentsPort } from "../storage/agent-store";
import { needsYou, type NeedsYouAsk } from "../../../shared/needsYou";
import {
  waitingSinceOf,
  withFinishedStatuses,
  worldFinished,
  type FinishSeen,
} from "../../../shared/worldFinished";
import type { DeskRecord } from "../../../shared/deskState";
import { askSessionFingerprint } from "../world/world-cli-actor";
import { createWorldRenames } from "./world-rename";
import { createWorldInterest } from "./world-interest";
import { createWorldPins } from "./world-pins";
import { createWorldColours } from "./world-colours";
import { createWorldMoves, type WorldMovePorts } from "./world-moves";
import { createWorldOrder } from "./world-order";
import { createCommandHistory, recordOf } from "./world-command-history";
import { randomUUID } from "node:crypto";
import type { BoardStorePort } from "../world/board-store";
import { observationWrites } from "../world/observation-writes";
import type { createAgentRecords } from "../world/agent-records";
import {
  createSettingCommands,
  settingCommandSummary,
  settingValue,
  type SettingCommandInput,
  type SettingCommandRecord,
} from "../world/setting-commands";
import {
  endpointAnchors,
  publishedHostGrouping,
  RUNTIME_GROUPING_SETTING_KEY,
  type GroupingProfile,
} from "../../../shared/hostGrouping";
import {
  publishedPins,
  type PinsConnection,
  type SavedPins,
  type WorldPins,
} from "../../../shared/worldPins";
import { tabCardKey, hostColorKey } from "../../../shared/terminalColor";
import {
  placeSectionsOf,
  type TownSectionCounts,
  universitySections,
} from "../../../shared/townSections";
import { resolveWorldAppearance } from "../../../shared/worldAppearance";
import {
  publishedProfiles,
  type ProfileInputs,
} from "../../../shared/worldProfiles";
import type { ProfilesDocument } from "../agent/profile-store";
import {
  appearanceInputs,
  boardAppearanceOf,
  boardRelationsOf,
} from "./world-appearance";
import { publishedRelations } from "../world/relations";
import { publishedInterest } from "../../../shared/worldInterest";
import { publishedGroups } from "../../../shared/worldGroups";
import { groupSnapshotObservations } from "../world/group-observations";

const RECONNECTED = "The host reconnected; look again and retry.";
/** How World's history names a rename Herdr's agent auto-rename asked for. */
const AUTO_RENAME_ACTOR = "Agent tab auto-rename";

/** Relations, groups and effective interest for one publication's connections. */
function relationsAndGroups(
  rows: ReturnType<typeof boardRelationsOf>,
  connections: Parameters<typeof publishedRelations>[1],
) {
  const relations = publishedRelations(rows.relations, connections);
  const groups = publishedGroups(
    rows.relations.groups,
    groupSnapshotObservations(connections),
    relations,
  );
  return {
    relations,
    groups,
    interest: publishedInterest(rows, () => groups.views, connections),
  };
}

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
      /** The host catalogue: a host the user named is called by that name. */
      hosts?: { list(): Parameters<typeof hostNames>[0] };
    };
    /** World's agents, attributed in each reply (world-agent-identity). */
    agents?: Pick<ReturnType<typeof createAgentRecords>, "publish">;
    /** The open questions, World's own and its siblings' (`needs_you`). */
    asks?(): readonly NeedsYouAsk[];
    /**
     * Desk's records and what the service's reads saw (server/src/world/
     * world-finishes.ts): the finished, unreviewed agents (`finished`,
     * shared/worldFinished.ts) and when each blocked agent began waiting.
     */
    finishes?: {
      records(): readonly DeskRecord[];
      seen: FinishSeen;
      waiting(key: string): number | null;
    };
    /** The Board rows colours and looks resolve from (`savedBoardRows`). */
    boardAppearance?(): ReturnType<typeof boardAppearanceOf>;
    /** The Board rows relations and interest derive from (`savedBoardRows`). */
    boardRelations?(): ReturnType<typeof boardRelationsOf>;
    /** World's agent profiles and their assignments. */
    agentProfiles?(): Pick<ProfilesDocument, "profiles" | "assignments">;
    /**
     * Each terminal's launch profile and the Town master, as the terminal
     * settings hold them (world-one-object 12.1).
     */
    terminalProfiles?(): ProfileInputs;
    /** Each room's pull request, as World last looked it up (10.2). */
    pullRequests?: Pick<PullRequestWatch, "published">;
    /** Each host's harnesses, as World last read them (agent-university D5). */
    harnesses?: Pick<HarnessWatch, "published">;
    /** Apartments' counts; null without World storage. */
    apartments?(): {
      /** Resident counts by harness (town-apartments-blocks D8). */
      counts(): WorldApartmentCounts | null;
      /**
       * Each host's counts, found through its connections, and when they
       * were counted (towns-per-host D1).
       */
      hostCounts(
        hosts: readonly { key: string; connections: readonly string[] }[],
      ): {
        at: number;
        counts: Record<string, WorldApartmentCounts>;
        names?: Record<string, string[]>;
      } | null;
    } | null;
    /** Files agents shared with the owner, newest first (shared/worldShares.ts). */
    shares?(): readonly WorldShare[];
    /**
     * "Let devices on my network connect" (shared/networkAccess.ts): its
     * published value, the stored switch, and the write a setting command
     * makes; absent without sign-in.
     */
    networkAccess?: {
      published(): PublishedNetworkAccess;
      read(): boolean;
      write(on: boolean): { before: boolean; value: boolean };
    };
    /** Each host's Library shelves, as World last listed them (2.7, 3.1). */
    library?: Pick<MemoryWatch, "published">;
    /** World's vault: where its key is and the secrets' names (world-vault). */
    vault?: Pick<VaultWatch, "published">;
    /**
     * The account limits World last read, for the Observatory's sections
     * (3.2); null without usage.
     */
    usage?(): {
      lastLimits(): { at: number; limits: readonly UsageLimit[] } | null;
      onLimits(listener: () => void): () => void;
      /** The prices estimates use (server/src/usage/price-book.ts). */
      prices?: {
        status(): Promise<UsagePriceStatus>;
        onChange(listener: () => void): () => void;
      };
    } | null;
    /**
     * The opt-in usage ping (server/src/service/usage-ping.ts): its status
     * is published, and a stored choice tells it to look again.
     */
    usagePing?(): {
      status(): Promise<UsagePingStatus>;
      chosen(): Promise<void>;
      onChange(listener: () => void): () => void;
    } | null;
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
  /** Each endpoint view's anchor in the newest publication (pins follow it). */
  let anchors: ReadonlyMap<string, string> = new Map();
  /** The newest publication's pins and the connections they were read from. */
  let newest: {
    pins: WorldPins;
    connections: readonly PinsConnection[];
  } | null = null;
  const {
    commands: worldCommands,
    appearance,
    automaticExpected,
  } = composeWorldCommands({
    ...deps,
    anchors: () => anchors,
    publish: publishWorld,
  });
  // Settings and commands are published with topology, under its revision.
  const profiles = deps.profiles;
  const asks = deps.asks;
  const finishes = deps.finishes;
  const boardAppearance =
    deps.boardAppearance ?? (() => boardAppearanceOf(deps.board().get()));
  const boardRelations =
    deps.boardRelations ?? (() => boardRelationsOf(deps.board().get()));
  const reach = new HostReachPublication(() => publishWorld());
  /** The Observatory's counts as last published; a read that changes them republishes. */
  let observatoryKey = "";
  let limitsHeard = false;
  const observatoryCounts = () => {
    const usage = deps.usage?.() ?? null;
    if (usage && !limitsHeard) {
      limitsHeard = true;
      usage.onLimits(() => {
        const key = observatoryCountsKey(
          observatorySectionCounts(usage.lastLimits(), deps.now()),
        );
        if (key !== observatoryKey) publishWorld();
      });
    }
    const counts = observatorySectionCounts(
      usage?.lastLimits() ?? null,
      deps.now(),
    );
    observatoryKey = observatoryCountsKey(counts);
    return counts;
  };
  /** The price status, published so every view shows the same (#1890). */
  let pricesHeard = false;
  const usagePrices = async () => {
    const prices = deps.usage?.()?.prices;
    if (!prices) return null;
    if (!pricesHeard) {
      pricesHeard = true;
      // A finished download changes the status; publish it at once.
      prices.onChange(publishWorld);
    }
    return prices.status().catch(() => null);
  };
  /** The usage-ping status, published so every view asks the same (#1936). */
  let pingHeard = false;
  const usagePing = async () => {
    const ping = deps.usagePing?.();
    if (!ping) return null;
    if (!pingHeard) {
      pingHeard = true;
      // An attempt changes the last attempt time; publish it at once.
      ping.onChange(publishWorld);
    }
    return ping.status().catch(() => null);
  };
  let deskExpiry:
    | { at: number; timer: ReturnType<Scheduler["schedule"]> }
    | undefined;
  const expireDeskAt = (at: number | undefined) => {
    if (deskExpiry?.at === at) return;
    deskExpiry?.timer.cancel();
    deskExpiry = undefined;
    if (at === undefined) return;
    const timer = (deps.scheduler ?? systemScheduler).schedule(
      () => {
        deskExpiry = undefined;
        publishWorld();
      },
      Math.max(0, at - deps.now()),
    );
    timer.unref?.();
    deskExpiry = { at, timer };
  };
  deps.snapshots.publishWith({
    values: async () => {
      const usage_prices = await usagePrices();
      const usage_ping = await usagePing();
      const apartments = deps.apartments?.()?.counts() ?? null;
      const file_reach: PublishedHostReach[] = [];
      const core = deps.core?.();
      reach.retain(
        new Set(
          [
            ...(deps.connectionManager.list?.() ?? []),
            ...(core?.manager.list?.() ?? []),
          ].map((one) => one.id),
        ),
      );
      for (const [manager, isCore] of [
        [deps.connectionManager, false],
        [core?.manager, true],
      ] as const) {
        if (!manager) continue;
        for (const status of manager.list?.() ?? []) {
          const route = isCore ? ("core" as const) : ("command" as const);
          const lease = manager.readyRuntimeLease(status.id);
          if (!lease || !lease.isCurrent()) {
            file_reach.push({
              connection_id: status.id,
              generation: status.generation,
              route,
              state: "offline",
            });
            continue;
          }
          const runtime = isCore
            ? core!.hostRuntime(lease as never)
            : (lease.runtime as LegacyConnectionRuntime);
          if (typeof runtime.fileReach !== "function") continue;
          file_reach.push(
            reach.read({
              runtime,
              id: status.id,
              generation: lease.generation,
              route,
              isCurrent: lease.isCurrent,
              probe: () => runtime.fileReach(),
            }),
          );
        }
      }
      return {
        file_reach,
        board: (() => {
          const document = deps.board().get();
          return {
            revision: document.revision,
            layout: document.layout,
            notes: document.notes,
            strings: document.strings,
            shapes: document.shapes ?? [],
            elements: document.elements ?? [],
          };
        })(),
        ui_settings: await uiSettings("bridge.ui_settings.get", {}),
        commands: worldCommands.published(),
        // Files agents shared (#1837): Chat, Desk and Board read only these.
        shares: deps.shares?.() ?? [],
        // One switch every browser shows (world-easy-sign-in).
        ...(deps.networkAccess
          ? { network_access: deps.networkAccess.published() }
          : {}),
        // One vault status every browser shows (world-vault); never values.
        ...(deps.vault ? { vault: deps.vault.published() } : {}),
        // Apartments' counts by harness, so the sign, Board's hub and the
        // blocks show one count (shared/apartmentBlocks.ts).
        ...(apartments ? { apartments } : {}),
        ...(usage_prices ? { usage_prices } : {}),
        ...(usage_ping ? { usage_ping } : {}),
      };
    },
    derive: (published, connections) => {
      const grouping = profiles
        ? publishedHostGrouping(
            {
              connections: profiles().list(),
              core: profiles().coreList(),
              hostNames: hostNames(profiles().hosts?.list() ?? []),
            },
            (published.ui_settings as { ui?: Record<string, unknown> })?.ui?.[
              RUNTIME_GROUPING_SETTING_KEY
            ],
            connections,
          )
        : undefined;
      anchors = endpointAnchors(grouping);
      if (grouping) {
        const reaches = published.file_reach as PublishedHostReach[];
        const colours = boardAppearance().layout.colors ?? {};
        grouping.hosts = grouping.hosts.map((host) => {
          const owner =
            host.members.find((member) => member.runtime === "herdr-core") ??
            host.members[0]!;
          const access = reaches?.find(
            (one) => one.connection_id === owner.connection_id,
          );
          return {
            ...host,
            colour:
              colours[hostColorKey(host.members[0]!.connection_id)] ?? null,
            ...(access ? { reach: access } : {}),
          };
        });
      }
      // Every colour and look, by the one resolver
      // (shared/worldAppearance.ts).
      const appearance = resolveWorldAppearance(
        appearanceInputs(
          boardAppearance(),
          deps.agentProfiles?.() ?? null,
          deps.agentStore?.()?.list() ?? [],
        ),
        connections,
      );
      const harnesses = deps.harnesses?.published(connections);
      const apartments = published.apartments as
        | WorldApartmentCounts
        | undefined;
      const perHost =
        grouping && apartments
          ? (deps.apartments?.()?.hostCounts(
              grouping.hosts.map((host) => ({
                key: host.key,
                connections: host.members.map((member) => member.connection_id),
              })),
            ) ?? null)
          : null;
      const at = deps.now();
      const expiries = [
        ...(finishes?.records() ?? []).flatMap((r) =>
          r.stopped_at === null ? [] : [r.stopped_at + DESK_IDLE_WINDOW_MS + 1],
        ),
        ...connections.flatMap((c) =>
          (c.snapshot?.panes ?? []).flatMap((p) => {
            const end = Date.parse(
              (p.desk_receipt as { ended_at?: string } | undefined)?.ended_at ??
                "",
            );
            return Number.isFinite(end) ? [end + DESK_IDLE_WINDOW_MS + 1] : [];
          }),
        ),
      ].filter((expiry) => expiry > at);
      expireDeskAt(expiries.length ? Math.min(...expiries) : undefined);
      // The finished agents not yet reviewed, from Desk's records and the
      // turn ends the service saw (shared/worldFinished.ts).
      const finished = finishes
        ? worldFinished(
            connections,
            finishes.records(),
            finishes.seen,
            deps.now(),
          )
        : undefined;
      // Desk routes a finished agent by the status the reply gives its row.
      const desk_columns = publishDeskColumns(
        withFinishedStatuses(connections, finished),
        finishes?.records() ?? [],
        asks ? needsYou(asks(), connections, askSessionFingerprint) : undefined,
        publishedPins(connections, deps.deskPins(), anchors),
        deps.now(),
      );
      return {
        desk_columns,
        ...(grouping ? { host_grouping: grouping } : {}),
        // Who needs you, from the questions and the connections this
        // reply carries (shared/needsYou.ts).
        ...(asks
          ? {
              needs_you: needsYou(
                asks(),
                connections,
                askSessionFingerprint,
                finishes ? waitingSinceOf(finishes.waiting) : undefined,
              ),
            }
          : {}),
        ...(finished ? { finished } : {}),
        // One pin per tab and room (shared/worldPins.ts).
        pins: (newest = {
          pins: publishedPins(connections, deps.deskPins(), anchors),
          connections,
        }).pins,
        appearance,
        // Each agent's launch profile and the one Town master
        // (shared/worldProfiles.ts).
        profiles: publishedProfiles(
          deps.terminalProfiles?.() ?? null,
          connections,
        ),
        // Each room's pull request (shared/worldPullRequests.ts).
        ...(deps.pullRequests
          ? { pull_requests: deps.pullRequests.published(connections) }
          : {}),
        // Each host's harnesses (shared/hostHarnesses.ts).
        ...(harnesses ? { harnesses } : {}),
        // Each host's Apartments counts, beside the whole town's.
        ...(apartments && perHost && grouping!.hosts.length > 1
          ? { apartments: { ...apartments, hosts: perHost.counts } }
          : {}),
        // Each per-host building's section per host (shared/townSections.ts).
        ...(grouping
          ? {
              sections: [
                ...(harnesses
                  ? universitySections(
                      grouping,
                      harnesses,
                      connections,
                      appearance.colours,
                    )
                  : []),
                ...placeSectionsOf(
                  "library",
                  grouping,
                  connections,
                  appearance.colours,
                  deps.library?.published(connections) ?? NO_COUNTS,
                ),
                ...placeSectionsOf(
                  "observatory",
                  grouping,
                  connections,
                  appearance.colours,
                  observatoryCounts(),
                ),
                ...placeSectionsOf(
                  "apartments",
                  grouping,
                  connections,
                  appearance.colours,
                  apartmentSectionCounts(grouping, connections, perHost),
                ),
              ],
            }
          : {}),
        // Which agents know each other, World's groups and teams, and each
        // agent's effective interest (shared/worldGroups.ts,
        // shared/worldInterest.ts); no view derives them.
        ...relationsAndGroups(boardRelations(), connections),
      };
    },
    ...(deps.agents
      ? { attribute: (connections) => deps.agents!.publish(connections) }
      : {}),
  });
  const settingActors = new Map<string, CliActor>();
  const settingCommands = createSettingCommands({
    now: deps.now,
    async read(key) {
      if (key === NETWORK_ACCESS_SETTING_KEY)
        return deps.networkAccess?.read() ?? null;
      const current = (await uiSettings("bridge.ui_settings.get", {})) as {
        ui?: Record<string, unknown>;
      };
      return current?.ui?.[key];
    },
    async write(key, value) {
      if (key === NETWORK_ACCESS_SETTING_KEY) {
        if (!deps.networkAccess)
          throw new Error("This World has no network switch.");
        return deps.networkAccess.write(value as boolean);
      }
      const result = (await uiSettings("bridge.ui_settings.update", {
        key,
        value,
      })) as { before: unknown; value: unknown };
      // The usage ping looks again before World publishes the choice.
      if (key === USAGE_PING_SETTING_KEY)
        await deps
          .usagePing?.()
          ?.chosen()
          .catch((error) => deps.log(`World usage ping: ${error}`));
      return { before: result.before, value: result.value };
    },
    publish: publishWorld,
    record: (record) =>
      recordSettingCommand(deps.ledger(), record, settingActors.get(record.id)),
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
  /**
   * Undo a stored setting change for a CLI caller (world-one-object 13.1):
   * the value before it, recorded under the caller, refused unrecorded
   * unless the setting still holds the value the change set.
   */
  async function undoSetting(done: SettingCommandRecord, actor: CliActor) {
    // Opening World to the network is a security choice: it is made only in
    // a signed-in browser's Settings, never by an undo.
    if (done.entity.key === NETWORK_ACCESS_SETTING_KEY)
      throw new WorldCommandRefused(
        "Network access changes only in Settings, in a signed-in browser.",
      );
    const value = settingValue(done.entity.key, done.before);
    if (done.state !== "stored" || value === null)
      throw new WorldCommandRefused("There is no earlier value to go back to.");
    const id = `cli-${randomUUID()}`;
    settingActors.set(id, actor);
    try {
      const record = await settingCommands.submit(
        {
          id,
          entity: done.entity,
          field: "value",
          expected: done.observed ?? null,
          value,
        } as SettingCommandInput,
        true,
      );
      return { record, change: recordOf(deps.ledger().get().changes, id) };
    } finally {
      settingActors.delete(id);
    }
  }
  // Setting commands a restart left between their write and their record.
  void settingCommands
    .recover()
    .catch((error) => deps.log(`World setting history not settled: ${error}`));
  /** A name the runtime changed on its own: one history entry, its actor the runtime. */
  const runtimeRenamed = (change: RuntimeRename) =>
    void recordRuntimeRename(deps.ledger(), change, deps.now()).catch((error) =>
      deps.log(`World rename history not recorded: ${error}`),
    );
  /**
   * Whether World's newest publication shows the tab pinned (the Bin's keep
   * rule); undefined while World has not published that tab.
   */
  const tabPinned = (connectionId: string, tabId: string) => {
    const snapshot = newest?.connections.find(
      (each) => each.connection_id === connectionId,
    )?.snapshot;
    if (!snapshot?.tabs.some((tab) => tab.tab_id === tabId)) return undefined;
    const workspaceIds = new Set(
      snapshot.workspaces.flatMap((room) =>
        typeof room.workspace_id === "string" ? [room.workspace_id] : [],
      ),
    );
    return Boolean(
      newest!.pins.tabs[tabCardKey(connectionId, tabId, workspaceIds)],
    );
  };
  return {
    uiSettings,
    publishWorld,
    stop() {
      deskExpiry?.timer.cancel();
      deskExpiry = undefined;
    },
    /**
     * Desk's records changed (a review mark, a stop): World republishes when
     * the finished set it published changes with them.
     */
    deskChanged() {
      publishWorld();
    },
    worldCommands,
    /** A CLI caller's colour, status or look, through World's commands. */
    appearance,
    /**
     * Rename a tab for Herdr's agent auto-rename: one World rename command
     * under its own actor, from the name World shows (world-rename.ts).
     */
    async autoRenameTab(
      entity: Extract<WorldCommandEntity, { kind: "tab" }>,
      seen: string,
      value: string,
    ) {
      const { command } = await appearance(
        {
          entity,
          field: "name",
          expected: automaticExpected(entity, seen),
          value,
        },
        { label: AUTO_RENAME_ACTOR, verified: false },
      );
      if (command.state === "refused" || command.state === "failed")
        throw new Error(command.detail ?? `Tab rename ${command.state}`);
    },
    settingCommands,
    undoSetting,
    runtimeRenamed,
    tabPinned,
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
  actor?: CliActor,
) {
  const existing = recordOf(ledger.get().changes, record.id);
  const id = existing?.id ?? (await ledger.nextId("c"));
  await ledger.update((document) => {
    const change: LedgerChange = {
      id,
      at: existing?.at ?? record.at,
      actor: existing?.actor ?? actor ?? { label: "World", verified: false },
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
  scheduler?: Scheduler;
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
  /** World's Board document: Herdr tab and room pins (world-pins.ts). */
  board(): Pick<BoardStorePort, "get" | "patch" | "patchIf">;
  publishBoard(revision: number): void;
  /** Each endpoint view's anchor in the newest publication. */
  anchors?(): ReadonlyMap<string, string>;
  /** World's saved pins (world-pins.ts `savedDeskPins`). */
  deskPins(): SavedPins;
  /** The move queues and Board a desk or pane move follows (world-moves.ts). */
  moves?: WorldMovePorts;
}) {
  const herdr = (id: string) => deps.connectionManager.has(id);
  const core = (id: string) => deps.core()?.manager.has(id) === true;
  const renames = createWorldRenames({
    connectionManager: deps.connectionManager,
    core: deps.core,
    snapshots: deps.snapshots,
    agents: deps.agentStore ?? (() => undefined),
    log: deps.log,
  });
  const pins = createWorldPins({
    core: deps.core,
    snapshots: deps.snapshots,
    board: deps.board,
    publishBoard: deps.publishBoard,
    anchors: () => deps.anchors?.() ?? new Map(),
    isCore: (id) => !herdr(id) && core(id),
  });
  const colours = createWorldColours({
    snapshots: deps.snapshots,
    board: deps.board,
    publishBoard: deps.publishBoard,
    agents: deps.agentStore ?? (() => undefined),
  });
  const interest = createWorldInterest({
    snapshots: deps.snapshots,
    board: deps.board,
    publishBoard: deps.publishBoard,
    agents: deps.agentStore ?? (() => undefined),
  });
  // An agent's interest is World's own (task 8.1); the rest is appearance.
  const own = (entity: WorldCommandEntity, field: AppearanceField) =>
    field === "interest" ? interest.own(entity) : colours.own(entity, field);
  const moves = createWorldMoves({
    core: deps.core,
    connectionManager: deps.connectionManager,
    snapshots: deps.snapshots,
    ...(deps.moves ? { moves: deps.moves } : {}),
    publishBoard: deps.publishBoard,
    log: deps.log,
  });
  const identity = createWorldAgentCommands({
    snapshots: deps.snapshots,
    agents: deps.agentStore ?? (() => undefined),
  });
  const order = createWorldOrder({
    connectionManager: deps.connectionManager,
    snapshots: deps.snapshots,
    board: deps.board,
    publishBoard: deps.publishBoard,
  });
  const history = createCommandHistory({
    ledger: deps.ledger,
    log: deps.log,
    own,
    newId: () => `cli-${randomUUID()}`,
  });
  const commands = new WorldCommands({
    now: deps.now,
    runtime: (id) => (herdr(id) ? "herdr" : core(id) ? "herdr-core" : null),
    rooms: (id, generation) => deps.snapshots.rooms(id, generation),
    named: (entity) => renames.named(entity),
    pinned: (entity) => pins.pinned(entity),
    own,
    observedPin: (entity, read) => pins.observedPin(entity, read),
    placed: (entity) => moves.placed(entity),
    ordered: (entity) => order.ordered(entity),
    agent: (entity, field) => identity.current(entity, field),
    async send(command: WorldCommandInput) {
      if (command.field === "same_as" || command.field === "ended")
        return identity.send(command);
      if (command.field === "placement") return moves.send(command);
      if (command.field === "order") return order.send(command);
      if (command.field === "pinned") return pins.send(command);
      if (command.field === "interest") return interest.send(command);
      if (command.field !== "name") return colours.send(command);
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
    record: history.record,
    after(ms, run) {
      const timer = setTimeout(run, ms);
      return () => clearTimeout(timer);
    },
  });
  history.bind(commands);
  // The observation stage: what a read witnesses is recorded here, never by
  // a view reading the snapshot (world-one-object 11.1).
  const observed = observationWrites({
    board: deps.board,
    publishBoard: deps.publishBoard,
    services: () => ({
      connectionManager: deps.connectionManager,
      coreControl: deps.core(),
    }),
    now: deps.now,
    log: deps.log,
  });
  deps.snapshots.onAdmittedRead((read) => {
    void observed(read);
    return commands.admittedRead(read);
  });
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
  return {
    commands,
    appearance: history.change,
    automaticExpected: renames.automaticExpected,
  };
}

const RENAMED = new Set(["host", "room", "tab", "agent", "pane"]);
const isRenameCommand = (
  command: LedgerChange["world_command"],
): command is PublishedCommand => !!command && RENAMED.has(command.entity.kind);

const NO_COUNTS: TownSectionCounts = new Map();

/**
 * The Apartments' count per host for its section, under the connection the
 * host's residents are read through.
 */
function apartmentSectionCounts(
  grouping: {
    hosts: readonly {
      key: string;
      members: readonly { connection_id: string }[];
    }[];
  },
  connections: readonly {
    connection_id: string;
    stale?: boolean;
    generation?: number;
  }[],
  perHost: {
    at: number;
    counts: Record<string, WorldApartmentCounts>;
    names?: Record<string, string[]>;
  } | null,
): TownSectionCounts {
  const counts = new Map<
    string,
    {
      generation: number | null;
      as_of: number | null;
      count: number;
      names?: string[];
    }
  >();
  if (!perHost) return counts;
  const current = new Map(
    connections.map((each) => [each.connection_id, each]),
  );
  for (const host of grouping.hosts) {
    const counted = perHost.counts[host.key];
    if (!counted) continue;
    const ids = host.members.map((member) => member.connection_id);
    const id =
      ids.find((each) => current.has(each) && !current.get(each)?.stale) ??
      ids[0];
    if (id === undefined) continue;
    counts.set(id, {
      generation: current.get(id)?.generation ?? null,
      // Read while the first census still reads a long history.
      as_of: counted.reading ? null : perHost.at,
      count: counted.total,
      ...(perHost.names?.[host.key] ? { names: perHost.names[host.key] } : {}),
    });
  }
  return counts;
}
