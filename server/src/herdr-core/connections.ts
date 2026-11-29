import { migrateCoreAppLayout } from "./app-layout-migration";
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
import { coreTransportForProfile } from "./transport";

export type CoreConnections = {
  manager: ConnectionManager<CoreConnectionRuntime>;
  /** Pages watching this service's core terminals (observe streams). */
  watches: CoreTerminalWatches<CorePage>;
  observations: CoreObservationStore;
  support: CoreConnectionSupport<CoreConnectionRuntime>;
  fixture: CoreFixture;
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
  /** Sends a watched terminal's push line to its page; false if it cannot. */
  sendToPage?(page: CorePage, line: string): boolean;
}): CoreConnections {
  const migrating = new Set<object>();
  const migratedInputs = new WeakMap<object, string>();
  const observed = (connectionId: string) => {
    if (manager.has(connectionId))
      args.observed?.(connectionId, manager.status(connectionId).generation);
    const lease = manager.has(connectionId)
      ? manager.readyRuntimeLease(connectionId)
      : null;
    const topology = args.topology?.();
    if (
      lease &&
      lease.runtime.core.actionable &&
      topology &&
      fixture?.allowsMigration(connectionId) !== false &&
      !migrating.has(lease.runtime)
    ) {
      const input = JSON.stringify(
        lease.runtime.core.mirror
          .terminals()
          .map((t) => [
            t.address,
            t.state,
            t.labels?.["herdr.space"],
            t.labels?.["herdr.tab"],
          ]),
      );
      if (migratedInputs.get(lease.runtime) === input) return;
      migratedInputs.set(lease.runtime, input);
      migrating.add(lease.runtime);
      void Promise.resolve()
        .then(() =>
          migrateCoreAppLayout(
            lease,
            topology,
            (mappings) =>
              args.remapLayout?.(
                lease.connectionId,
                lease.generation,
                mappings,
              ) ?? Promise.resolve(),
          ),
        )
        .catch((error) => {
          args.logger.warn("Shared app migration could not finish", {
            message: String(error),
          });
        })
        .finally(() => {
          migrating.delete(lease.runtime);
          observed(connectionId);
        });
    }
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
      }));
  // World's own seen baseline and push decisions per connection, kept
  // across its reconnects.
  const firstSights = new Map<string, CoreFirstSight>();
  const attentions = new Map<string, CoreAttention>();
  const support: CoreConnectionSupport<CoreConnectionRuntime> = {
    manager,
    createRuntime: (profile) => (context) => {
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
  const fixture = createCoreFixture(args.profiles, {
    topology: args.topology,
    migrate: async () => {
      const lease = manager.readyRuntimeLease("core-fixture");
      const topology = args.topology?.();
      if (!lease || !topology)
        throw new Error("The fixture core is not ready.");
      await migrateCoreAppLayout(
        lease,
        topology,
        (mappings) =>
          args.remapLayout?.(lease.connectionId, lease.generation, mappings) ??
          Promise.resolve(),
      );
    },
  });
  // Pages watch core terminals as observers: core's grid, never World's.
  const watches = new CoreTerminalWatches<CorePage>({
    lease: (id) => (manager.has(id) ? manager.readyRuntimeLease(id) : null),
    send: (page, push) =>
      args.sendToPage?.(page, JSON.stringify({ core_terminal: push })) ?? false,
    buffered: (page) => page.getBufferedAmount(),
  });
  const floats = new FloatShellService({
    lease: (connectionId) => manager.readyRuntimeLease(connectionId),
  });
  return {
    manager,
    watches,
    observations,
    support,
    fixture,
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
