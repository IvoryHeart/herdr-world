/**
 * How `world.core.launch` opens a shared run's way to its model (openspec
 * share-world, D5): after the run is admitted and its task claimed, before
 * anything starts. Without a broker the run is refused and its claim given
 * back; the person's token is never handed to the container instead.
 */
import type { PublishedShare } from "../../../../shared/shareGrants";
import type { ConnectionManager } from "../../connections/manager";
import type { CoreHost } from "../../herdr-core/host";
import type { CoreConnectionRuntime } from "../../herdr-core/runtime";
import type { SharedRunToken } from "../harness/types";
import { type SharedRunPlan, SharedRunRefused } from "../run-env";
import type { ShareTarget } from "../target";
import type { ShareTaskRunClaim } from "../tasks/runs";
import type { OpenRun, RunBrokers, RunTerminalState } from "./runs";

/** A run's terminal as the core of its connection generation shows it. */
export function runTerminalState(
  manager: ConnectionManager<CoreConnectionRuntime>,
): RunTerminalState {
  return ({ connection_id: id, generation }, terminal) => {
    const lease = manager.has(id) ? manager.readyRuntimeLease(id) : null;
    if (!lease?.isCurrent() || lease.generation !== generation) return null;
    return lease.runtime.core.mirror.terminal(terminal)?.state === "live"
      ? "live"
      : "over";
  };
}

/**
 * Whether the share a container was in when a run started still stands. A
 * container shared with nobody has none to lose.
 * @internal exported for its test
 */
export function shareStanding(
  published: () => readonly PublishedShare[],
  connectionId: string,
): () => boolean {
  const active = () => published().filter(({ state }) => state === "active");
  const share = active().find((each) => each.connection_id === connectionId);
  return () => !share || active().some(({ uid }) => uid === share.uid);
}

export async function openSharedRun(
  plan: SharedRunPlan,
  ports: {
    brokers: RunBrokers | undefined;
    at: ShareTarget;
    host: CoreHost | null;
    token(harness: string): SharedRunToken | undefined;
    published: () => readonly PublishedShare[];
    /** Whether somebody shut out may still have programs running there. */
    uncontained(connectionId: string): boolean;
    claim: ShareTaskRunClaim | null;
  },
): Promise<OpenRun> {
  const { at, brokers, host } = ports;
  try {
    if (!brokers || !host?.runArgv)
      throw new SharedRunRefused("World cannot reach the shared container.");
    const standing = shareStanding(ports.published, at.connection_id);
    const contained = () => !ports.uncontained(at.connection_id);
    if (!contained())
      throw new SharedRunRefused(
        "Someone who no longer has access may still have programs running in this container; stop the container first.",
      );
    return await brokers.open({
      at,
      adapter: plan.adapter,
      name: plan.name,
      token: () => ports.token(plan.adapter.id),
      allowed: () => standing() && contained(),
      runArgv: (argv) => host.runArgv!(argv),
      program: plan.program,
    });
  } catch (error) {
    const refused =
      error instanceof SharedRunRefused
        ? error
        : new SharedRunRefused("The run didn't start.");
    await ports.claim?.failed(refused.message);
    throw refused;
  }
}
