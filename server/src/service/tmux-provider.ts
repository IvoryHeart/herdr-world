import { ConnectionManager } from "../connections/manager";
import { isTmuxProfile } from "../connections/profiles";
import type { ProfileRuntimeProvider } from "../connections/profile-providers";
import { createTmuxRuntime, type TmuxRuntime } from "../tmux/runtime";
import {
  createTmuxFixture,
  tmuxFixtureProfile,
  TMUX_FIXTURE_ID,
} from "../tmux/fixture";
import type { Scheduler } from "./ports";
import type { Logger } from "../utils/logger";
import { runtimeDescriptor } from "../../../shared/runtimeAbilities";
import type { LegacyConnectionRuntime } from "../connections/runtime";
import type { CoreConnectionRuntime } from "../herdr-core/runtime";
import { findHerdrBinary } from "../herdr/bootstrap";
import { STARTUP_DEFAULT_CONNECTION_ID } from "../connections/types";

export function createTmuxProvider(args: {
  defaultId: string;
  scheduler: Scheduler;
  logger: Logger;
  catalogueChanged(): void;
  invalidate(id: string, generation: number): void;
  failed(id: string, error: unknown): void;
  now?(): number;
}) {
  const fixture = createTmuxFixture();
  const manager = new ConnectionManager<TmuxRuntime>(
    args.defaultId,
    (status) => {
      args.catalogueChanged();
      args.invalidate(status.id, status.generation);
    },
    args.logger,
  );
  const profiles: ProfileRuntimeProvider = {
    kind: "tmux",
    manager,
    optIn(profile, enabled) {
      if (!isTmuxProfile(profile)) throw new Error("tmux profile required");
      return { ...profile, enabled, auto_connect: enabled };
    },
    createRuntime: (profile) => (context) => {
      if (!isTmuxProfile(profile)) throw new Error("tmux profile required");
      return createTmuxRuntime({
        profile,
        context,
        scheduler: args.scheduler,
        now: args.now,
        changed: () => args.invalidate(profile.id, context.generation),
        failed: (error) => args.failed(profile.id, error),
        ...(fixture.matches(profile) ? { run: fixture.run } : {}),
      });
    },
  };
  return {
    manager,
    profiles,
    fixture: {
      profile: tmuxFixtureProfile,
      restart: () => {
        fixture.restart();
        if (manager.has(TMUX_FIXTURE_ID))
          args.invalidate(
            TMUX_FIXTURE_ID,
            manager.status(TMUX_FIXTURE_ID).generation,
          );
      },
    },
    async fixtureCall(
      profiles: {
        create: (
          profile: unknown,
          options: { keepLocalDefault: boolean },
        ) => Promise<unknown>;
      },
      action: string,
    ) {
      if (action === "restart") {
        fixture.restart();
        if (manager.has(TMUX_FIXTURE_ID))
          args.invalidate(
            TMUX_FIXTURE_ID,
            manager.status(TMUX_FIXTURE_ID).generation,
          );
        return { ok: true };
      }
      if (action !== "add") throw new Error("Unknown runtime fixture action");
      return profiles.create(tmuxFixtureProfile, { keepLocalDefault: true });
    },
    async screen(target: {
      connection_id: string;
      generation: number;
      pane: string;
      occupant: string;
    }) {
      if (!manager.has(target.connection_id))
        throw new Error("Screen resource is not available");
      const lease = manager.readyRuntimeLease(target.connection_id);
      if (
        !lease ||
        lease.generation !== target.generation ||
        !lease.isCurrent()
      )
        throw new Error("Runtime is stale or replaced");
      const result = await lease.runtime.readScreen(
        target.pane,
        target.occupant,
      );
      if (!lease.isCurrent())
        throw new Error("Runtime changed during screen read");
      return result;
    },
  };
}

/** The composition root supplies a list; registry and consumers have no fixed arity. */
export function observationProviders(
  tui: ConnectionManager<LegacyConnectionRuntime>,
  core: ConnectionManager<CoreConnectionRuntime>,
  tmux: ConnectionManager<TmuxRuntime>,
) {
  return [
    { descriptor: runtimeDescriptor("herdr")!, manager: tui },
    { descriptor: runtimeDescriptor("herdr-core")!, manager: core },
    { descriptor: runtimeDescriptor("tmux")!, manager: tmux },
  ];
}
export function noHerdrTui(
  manager: ConnectionManager<LegacyConnectionRuntime>,
): boolean {
  return (
    findHerdrBinary() === null &&
    !(
      manager.has(STARTUP_DEFAULT_CONNECTION_ID) &&
      manager.status(STARTUP_DEFAULT_CONNECTION_ID).state === "ready"
    )
  );
}

/** Optional identity readers belong to their provider; absence never borrows a sibling. */
export function runtimeProcessReader(
  registry: {
    readyRuntimeLease(
      id: string,
    ): { generation: number; isCurrent(): boolean; runtime: object } | null;
  },
  id: string,
  generation: number,
) {
  const lease = registry.readyRuntimeLease(id);
  if (!lease || lease.generation !== generation || !lease.isCurrent())
    return null;
  const read = (lease.runtime as Partial<TmuxRuntime>).processConversation;
  return read ? (pane: string, harness: string) => read(pane, harness) : null;
}
