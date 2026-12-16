import { migrateCoreAppLayout } from "./app-layout-migration";
import { maintainCoreAppLayout } from "./app-layout-maintain";
import type { ForegroundGroupReader } from "./process-group";
import { type CorePage, CoreTerminalWatches } from "./watches";
import { ConnectionManager } from "../connections/manager";
import type { CoreConnectionSupport } from "../connections/core-support";
import { connectionIdentityForProfile } from "../connections/profile-service";
import type { CoreConnectionProfile } from "../connections/profiles";
import type { Logger } from "../utils/logger";
import { CORE_PROTOCOL_GENERATION, CoreClient } from "./client";
import { type CoreFixture, createCoreFixture } from "./fixture";
import { FloatShellService } from "./float-shell";
import { CoreObservationStore } from "./observations";
import { coreInputRefusal } from "./shared-input";
import type { SharedInputCheck } from "../share/drivers/gate";
import { CoreFirstSight } from "./topology";
import type { CoreTopologyPort } from "./layout";
import { CoreAttention } from "./shared-state";
import { coreTaskEvents } from "./push";
import type { PushTask } from "../notifications/web-push";
import { connectionTaskPush } from "../notifications/task-push";
import {
  type CoreConnectionRuntime,
  type CoreTransport,
  createCoreConnectionRuntime,
} from "./runtime";
import { connectUnixStream, type CoreStreamConnector } from "./stream";
import type { WorldKeys } from "../share/keys/world-keys";
import type { SharedRoutes } from "./share-route";
import { coreTransportForProfile } from "./transport";

export type CoreConnections = {
  manager: ConnectionManager<CoreConnectionRuntime>;
  /** Pages watching this service's core terminals (observe streams). */
  watches: CoreTerminalWatches<CorePage>;
  observations: CoreObservationStore;
  support: CoreConnectionSupport<CoreConnectionRuntime>;
  fixture: CoreFixture;
  /**
   * Publishes World's missing legacy rooms and desks into this core's shared
   * layout: only on the owner's explicit request, one core at a time.
   */
  importLayout(connectionId: string): Promise<void>;
  /** World's float shells on these connections (`world.float.*`). */
  floats: FloatShellService;
  /** What a page's socket holds here: its watches and float shell views. */
  pages: {
    release(page: CorePage): void;
    drained(page: CorePage): void;
  };
  stop(): Promise<void>;
};

type CoreSupervisor = {
  willRetry(connectionId: string, error: unknown): boolean;
  runtimeFailed(connectionId: string, error: unknown): void;
  coreList(): Array<{
    id: string;
    label: string;
    state: string;
    type: string;
    core_state_dir: string;
  }>;
  /** Herdr (TUI) connections: a push names its host when there are several. */
  list?(): Array<{ id: string; label: string }>;
  create(value: unknown): Promise<unknown>;
  connect(connectionId: unknown): Promise<unknown>;
  remove(connectionId: unknown): Promise<unknown>;
};

/**
 * herdr-core connections beside the Herdr (TUI) ones: their own manager, so
 * a core and a TUI on the same host keep separate generations and identity,
 * and no Herdr consumer receives a core runtime.
 */
export function createCoreConnections(args: {
  logger: Logger;
  remapLayout?(
    connectionId: string,
    generation: number,
    mappings: import("./layout").CoreLayoutRemap[],
  ): Promise<void>;
  changed(): void;
  /** World's read model of this connection changed: re-read it. */
  observed?(connectionId: string, generation: number): void;
  /**
   * A core agent finished or needs you, from core's status events (Herdr's
   * attention rule), qualified by connection and generation like a Herdr
   * push. `isCurrent` turns false once its generation retires.
   */
  push?(task: PushTask, isCurrent: () => boolean): void;
  /** The profile service: failure supervision and the preview fixture. */
  profiles: () => CoreSupervisor;
  transportFor?: (
    profile: CoreConnectionProfile,
    onTunnelExit: (error: Error) => void,
  ) => CoreTransport;
  connect?: CoreStreamConnector;
  /** @internal Host process reader override for isolated runtimes. */
  foregroundGroups?: ForegroundGroupReader;
  /** Legacy import, migration/provenance and checkout metadata from SQLite. */
  topology?: () => CoreTopologyPort | null;
  /** Whether World may type into a shared container (share-world D9). */
  sharedInput?: SharedInputCheck;
  /** The ways into containers other people share (share-world D14). */
  sharedRoutes?: SharedRoutes;
  /** World's own SSH key and agent, for its own share containers (D11). */
  worldKeys?: WorldKeys;
  /** Sends a watched terminal's push line to its page; false if it cannot. */
  sendToPage?(page: CorePage, line: string): boolean;
}): CoreConnections {
  // Per runtime (one connection generation): the local terminals seen at
  // the last read-model change. The first sight is a baseline: connecting
  // or reading alone never writes to core. Only core reporting a terminal
  // added or removed afterwards asks for layout upkeep.
  const upkeep = new WeakMap<
    object,
    { known: Set<string>; added: Set<string>; removed: boolean; busy: boolean }
  >();
  const observed = (connectionId: string) => {
    if (manager.has(connectionId))
      args.observed?.(connectionId, manager.status(connectionId).generation);
    const lease = manager.has(connectionId)
      ? manager.readyRuntimeLease(connectionId)
      : null;
    if (!lease || !lease.runtime.core.actionable) return;
    const mirror = lease.runtime.core.mirror;
    const now = new Set(
      mirror
        .terminals()
        .filter((t) => !t.remote)
        .map((t) => t.address),
    );
    const seen = upkeep.get(lease.runtime);
    if (!seen) {
      upkeep.set(lease.runtime, {
        known: now,
        added: new Set(),
        removed: false,
        busy: false,
      });
      return;
    }
    for (const address of now)
      if (!seen.known.has(address)) seen.added.add(address);
    for (const address of seen.known)
      if (!now.has(address)) {
        seen.removed = true;
        seen.added.delete(address);
      }
    seen.known = now;
    const layout = lease.runtime.appLayout.layout;
    const placed = (address: string) =>
      !!layout?.spaces.some((s) =>
        s.tabs.some((t) => t.terminals.includes(address)),
      );
    for (const address of seen.added)
      if (placed(address)) seen.added.delete(address);
    const adopt = [...seen.added].filter((address) => {
      const t = mirror.terminal(address);
      return t?.state === "live" && !!t.labels?.["herdr.space"];
    });
    if (seen.busy || (!seen.removed && !adopt.length)) return;
    seen.busy = true;
    seen.removed = false;
    // One attempt per observed add: a refused adoption does not repeat.
    for (const address of adopt) seen.added.delete(address);
    void Promise.resolve()
      .then(() => maintainCoreAppLayout(lease, adopt))
      .catch((error) => {
        args.logger.warn("Shared app layout upkeep could not finish", {
          message: String(error),
        });
      })
      .finally(() => {
        seen.busy = false;
        observed(connectionId);
      });
  };
  const observations = new CoreObservationStore((connectionId) => {
    args.changed();
    observed(connectionId);
  });
  const manager = new ConnectionManager<CoreConnectionRuntime>(
    "",
    (status) => {
      if (status.state === "disconnected" || status.state === "error")
        observations.markStale(status.id, "disconnected");
      args.changed();
      args.observed?.(status.id, status.generation);
      if (status.state === "ready") observed(status.id);
    },
    args.logger.child("herdr-core"),
  );
  const transportFor =
    args.transportFor ??
    ((profile: CoreConnectionProfile, onTunnelExit: (error: Error) => void) =>
      coreTransportForProfile(profile, {
        connectionId: profile.id,
        onTunnelExit,
        ...(args.sharedRoutes ? { routes: args.sharedRoutes } : {}),
        ...(args.worldKeys ? { keys: args.worldKeys } : {}),
      }));
  /** The connections that are shared containers: their input is checked. */
  const containers = new Set<string>();
  const inputRefusal = coreInputRefusal({
    shared: (connectionId) => containers.has(connectionId),
    terminal: (connectionId, address) =>
      manager.has(connectionId)
        ? manager
            .readyRuntimeLease(connectionId)
            ?.runtime.core.terminal(address)
        : undefined,
    ...(args.sharedInput ? { check: args.sharedInput } : {}),
  });
  // World's own seen baseline and push decisions per connection, kept
  // across its reconnects.
  const firstSights = new Map<string, CoreFirstSight>();
  const attentions = new Map<string, CoreAttention>();
  const support: CoreConnectionSupport<CoreConnectionRuntime> = {
    manager,
    createRuntime: (profile) => (context) => {
      if (profile.type === "container") containers.add(profile.id);
      else containers.delete(profile.id);
      const report = (error: Error) => {
        if (!context.isCurrent()) return;
        const service = args.profiles();
        context.reportError(error, {
          reconnecting: service.willRetry(profile.id, error),
        });
        service.runtimeFailed(profile.id, error);
      };
      let firstSight = firstSights.get(profile.id);
      if (!firstSight)
        firstSights.set(profile.id, (firstSight = new CoreFirstSight()));
      let attention = attentions.get(profile.id);
      if (!attention)
        attentions.set(profile.id, (attention = new CoreAttention()));
      return createCoreConnectionRuntime({
        local: profile.type === "local",
        foregroundGroups: args.foregroundGroups,
        firstSight,
        attention,
        onAlerts: (alerts, terminals, coreName, app) => {
          const service = args.profiles();
          const connections = [
            ...(service.list?.() ?? []),
            ...service.coreList(),
          ];
          for (const event of coreTaskEvents(alerts, terminals, coreName, app))
            args.push?.(
              connectionTaskPush(
                event,
                profile.id,
                context.generation,
                connections,
                profile.label,
              ),
              context.isCurrent,
            );
        },
        onReadModel: () => observed(profile.id),
        inputRefusal: (address, kind) =>
          inputRefusal(profile.id, context.generation, address, kind),
        layout: (coreId) => args.topology?.()?.get(coreId) ?? null,
        identity: connectionIdentityForProfile(profile),
        context,
        transport: transportFor(profile, report),
        observations,
        onFailure: report,
        connect: args.connect,
      });
    },
    test: async (profile) => {
      const transport = transportFor(profile, () => {});
      const abort = new AbortController();
      try {
        const endpoint = await transport.open(abort.signal);
        const client = await CoreClient.open(
          typeof endpoint === "string"
            ? await (args.connect ?? connectUnixStream)(endpoint, abort.signal)
            : endpoint,
        );
        try {
          await client.status();
          return {
            ok: true,
            runtime: "herdr-core",
            version: client.hello.version,
            protocol: CORE_PROTOCOL_GENERATION,
          };
        } finally {
          client.close();
        }
      } finally {
        abort.abort();
        await transport.close();
      }
    },
    observation: (connectionId) => observations.get(connectionId),
  };
  /** The owner's explicit import of World's legacy layout into one core. */
  const importLayout = async (connectionId: string) => {
    const lease = manager.has(connectionId)
      ? manager.readyRuntimeLease(connectionId)
      : null;
    const topology = args.topology?.();
    if (!lease || !lease.runtime.core.actionable || !topology)
      throw new Error("Connect this core before publishing its layout.");
    await migrateCoreAppLayout(
      lease,
      topology,
      (mappings) =>
        args.remapLayout?.(lease.connectionId, lease.generation, mappings) ??
        Promise.resolve(),
    );
  };
  const fixture = createCoreFixture(args.profiles, {
    topology: args.topology,
    migrate: () => importLayout("core-fixture"),
  });
  // Pages watch core terminals as observers: core's grid, never World's.
  const watches = new CoreTerminalWatches<CorePage>({
    lease: (id) => (manager.has(id) ? manager.readyRuntimeLease(id) : null),
    send: (page, push) =>
      args.sendToPage?.(page, JSON.stringify({ core_terminal: push })) ?? false,
    buffered: (page) => page.getBufferedAmount(),
    inputRefusal,
  });
  const floats = new FloatShellService({
    lease: (connectionId) => manager.readyRuntimeLease(connectionId),
    inputRefusal,
  });
  return {
    manager,
    watches,
    observations,
    support,
    fixture,
    importLayout,
    floats,
    pages: {
      release: (page) => {
        watches.release(page);
        floats.releaseFor(page);
      },
      drained: (page) => watches.drained(page),
    },
    stop: async () => {
      watches.stop();
      await manager.stopAll();
      fixture.dispose();
    },
  };
}
