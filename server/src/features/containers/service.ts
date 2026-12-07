import { homedir } from "node:os";
import {
  type ContainerStatus,
  localPlacement,
  PAIR_BOX_IMAGE,
  PlacementError,
} from "../../containers/placement";
import type { ContainerEngineId } from "../../../../shared/containerEngine";
import type { EngineRun } from "../../containers/engines";
import {
  describeHardening,
  type ShareRunSpec,
} from "../../containers/run-spec";
import { listSharedRunHarnesses } from "../../share/harness/registry";
import { runProcessWithCodeTimeout } from "../../utils/process-utils";
import type { FeatureRpcHandler } from "../contract";
import { CONTAINER_LIMIT_BOUNDS, SHARE_ID } from "./verbs";

const ENGINES: readonly ContainerEngineId[] = ["docker", "podman"];
/**
 * The one account every person uses in a shared-account share: the pair-box
 * image's `box` (containers/pair-box/Containerfile).
 */
const SHARED_ACCOUNT = "box";

type Ports = { run?: EngineRun; homeDir?: string };

const field = (params: unknown, key: string): unknown =>
  (params as Record<string, unknown> | undefined)?.[key];

function engineOf(params: unknown): ContainerEngineId {
  const value = field(params, "engine");
  const found = ENGINES.find((engine) => engine === value);
  if (!found) throw new PlacementError("The engine must be Docker or Podman.");
  return found;
}

function limit(
  params: unknown,
  key: "memoryMb" | "cpus" | "pids",
  name: string,
) {
  const bounds = CONTAINER_LIMIT_BOUNDS[key];
  const value = field(params, name) ?? bounds.default;
  if (typeof value !== "number" || value < bounds.min || value > bounds.max)
    throw new PlacementError(
      `That limit must be from ${bounds.min} to ${bounds.max}.`,
    );
  return value;
}

/** Who opens the core socket: one shared account, or each named person. */
function usersFor(access: unknown, people: unknown): ShareRunSpec["users"] {
  if (access === "shared-account") return { access, user: SHARED_ACCOUNT };
  if (access === "per-person")
    return { access, people: Array.isArray(people) ? people.map(String) : [] };
  throw new PlacementError("The access must be shared-account or per-person.");
}

/** @internal The share container's spec: only what the person chose; the rest is fixed. */
export function shareSpec(
  params: unknown,
  engine: ContainerEngineId,
): ShareRunSpec {
  const shareId = field(params, "share_id");
  if (typeof shareId !== "string" || !SHARE_ID.test(shareId))
    throw new PlacementError(
      "The share id must be lowercase letters, digits and dashes.",
    );
  const users = usersFor(field(params, "access"), field(params, "people"));
  const volume = `herdr-world-share-${shareId}`;
  return {
    engine,
    name: volume,
    image: PAIR_BOX_IMAGE,
    hostname: "pair-box",
    shareId,
    workdir: "/workspace",
    mounts: [{ kind: "volume", volume, target: "/workspace", writable: true }],
    network: { mode: "none" },
    users,
    limits: {
      memoryMb: limit(params, "memoryMb", "memory_mb"),
      cpus: limit(params, "cpus", "cpus"),
      pids: limit(params, "pids", "pids"),
    },
  };
}

/** The service behind the containers verbs: shared containers on this computer's engine (placement `local`). */
export function createContainers(ports: Ports = {}) {
  const run: EngineRun =
    ports.run ??
    ((argv, timeoutMs) => runProcessWithCodeTimeout(argv, timeoutMs));
  const context = { homeDir: ports.homeDir ?? homedir() };
  const placement = (engine: ContainerEngineId) =>
    localPlacement({ engine, run, context });

  async function listAll(engine?: ContainerEngineId) {
    const containers: ContainerStatus[] = [];
    const unavailable: { engine: ContainerEngineId; reason: string }[] = [];
    for (const id of engine ? [engine] : ENGINES) {
      const local = placement(id);
      const ready = await local.available();
      if (!ready.ok) {
        unavailable.push({ engine: id, reason: ready.reason });
        continue;
      }
      try {
        containers.push(...(await local.list()));
      } catch (error) {
        unavailable.push({ engine: id, reason: plain(error) });
      }
    }
    // What the share dialog shows beside the containers: the protections
    // every shared container gets, and which harnesses can run in one.
    return {
      containers,
      unavailable,
      hardening: describeHardening(),
      harnesses: listSharedRunHarnesses().map(({ id, support }) => ({
        id,
        support,
      })),
    };
  }

  async function handle(method: string, params: unknown): Promise<unknown> {
    if (method === "containers.list")
      return listAll(
        field(params, "engine") === undefined ? undefined : engineOf(params),
      );
    const engine = engineOf(params);
    const local = placement(engine);
    if (method === "containers.start") {
      const ready = await local.available();
      if (!ready.ok) throw new PlacementError(ready.reason);
      return { container: await local.start(shareSpec(params, engine)) };
    }
    const name = field(params, "name");
    if (typeof name !== "string")
      throw new PlacementError("Name the container.");
    if (method === "containers.stop") await local.stop(name);
    else if (method === "containers.destroy") await local.destroy(name);
    else throw new PlacementError(`unknown containers method: ${method}`);
    return { ok: true };
  }

  return {
    handle,
    rpc: (async ({ id, method, params, sendError, sendReply }) => {
      try {
        sendReply({ id, result: await handle(method, params) }, method);
      } catch (error) {
        sendError(`${method}-error`, new Error(plain(error)));
      }
    }) satisfies FeatureRpcHandler,
  };
}

/** Only plain sentences reach a person; anything else is a general failure. */
function plain(error: unknown): string {
  return error instanceof PlacementError
    ? error.message
    : "World couldn't reach the container engine.";
}
