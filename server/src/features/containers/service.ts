import { randomUUID } from "node:crypto";
import { homedir, tmpdir } from "node:os";
import { posix } from "node:path";
import {
  CONTAINER_ENGINE_IDS,
  CONTAINER_ENGINE_LABELS,
  type ContainerEngineId,
  parseContainerEngine,
} from "../../../../shared/containerEngine";
import {
  CONTAINER_LIMIT_BOUNDS,
  parseShareNetwork,
  type ShareNetwork,
} from "../../../../shared/containerShare";
import type { ShareAccess } from "../../../../shared/hostShare";
import type { WorldShareContainers } from "../../../../shared/shareContainers";
import type { KeptChoices } from "../../containers/container-check";
import type { EngineRun } from "../../containers/engines";
import {
  type BuildProcess,
  createImageBuild,
  spawnBuildProcess,
} from "../../containers/image-build";
import { describeImageBuild } from "../../containers/image-recipe";
import {
  type ContainerInventory,
  createContainerInventory,
} from "../../containers/inventory";
import {
  type ContainerPlacement,
  type ContainerStatus,
  localPlacement,
  PAIR_BOX_IMAGE,
  PlacementError,
} from "../../containers/placement";
import {
  describeHardening,
  type ShareRunSpec,
} from "../../containers/run-spec";
import {
  isShareId,
  PAIR_BOX,
  shareContainerName,
  shareHostKeyVolume,
} from "../../containers/share-container";
import { type Scheduler, systemClock } from "../../service/clock";
import { type CopyProcess, spawnCopyProcess } from "../../share/copy-process";
import { listSharedRunHarnesses } from "../../share/harness/registry";
import { runProcessWithCodeTimeout } from "../../utils/process-utils";
import type { FeatureRpcHandler } from "../contract";
import { handleBuildImage, type ImageBuildHistory } from "./build-image";
import { type CopyInHistory, chosenId, handleCopyIn } from "./copy-in";
import {
  addShareHost,
  removeShareHost,
  type ShareHostCatalogue,
} from "./share-host";
import {
  handleShareUpdate,
  SHARE_UPDATE_METHODS,
  type ShareUpdateHistory,
} from "./share-update";

type Ports = {
  /** The image shared containers run; only the live tests name another. */
  image?: string;
  run?: EngineRun;
  homeDir?: string;
  /** The engine chosen in World's settings (`ui.containerEngine`), or null. */
  chosenEngine?: () => Promise<ContainerEngineId | null>;
  /**
   * World's connection catalogue: a started container's core is added as a
   * host and a destroyed one's removed. Absent only where no catalogue runs.
   */
  hosts?: ShareHostCatalogue;
  /** The person an active share of this container names; it can't be removed then. */
  sharedWith?(engine: ContainerEngineId, name: string): string | null;
  /** Copy-in's process runner (git here, `<engine> exec` there). */
  copyProcess?: CopyProcess;
  /** Where copy-in makes its temporary folders; the system's by default. */
  tempRoot?: string;
  /** World's history, where each copied, refused or failed item is recorded. */
  copyHistory?: CopyInHistory;
  /** Runs an image build; the engine's own command by default. */
  buildProcess?: BuildProcess;
  /** World's history, where each image build's end is recorded. */
  buildHistory?: ImageBuildHistory;
  /** World's history, where each applied push or pull is recorded. */
  updateHistory?: ShareUpdateHistory;
  /** Runs the inventory's bounded watch; without it the watch never runs. */
  scheduler?: Scheduler;
  now?: () => number;
  /** The inventory changed: World publishes a new snapshot revision. */
  publish?: () => void;
  /** Whether this World has an active shared container of its own, a reason to keep looking. */
  hasShares?: () => boolean;
  /**
   * The network the active share of a container records, or null when none
   * names it: what a start again gives it (D11).
   */
  networkFor?(engine: ContainerEngineId, shareId: string): ShareNetwork | null;
  /** Keeps World's egress relay open for each running container with internet access. */
  egress?: {
    reconcile(containers: readonly ContainerStatus[]): void;
    stop(): Promise<void>;
  };
};

/** The verbs after which the engines are read again, whatever the outcome. */
const ACTIONS = new Set([
  "world.containers.start",
  "world.containers.start_again",
  "world.containers.stop",
  "world.containers.destroy",
  "world.containers.build_image",
  "world.containers.build_cancel",
]);

type Listing = {
  containers: ContainerStatus[];
  unavailable: { engine: ContainerEngineId; reason: string }[];
  images: { engine: ContainerEngineId; built: boolean | null }[];
  building: ContainerEngineId | null;
};

/** What a read of the engines says that every view shows (shared/shareContainers.ts). */
function publishedOf(listing: Listing): WorldShareContainers {
  return {
    containers: listing.containers.map(({ shareId, ...container }) => ({
      ...container,
      share_id: shareId,
    })),
    unavailable: listing.unavailable,
    images: listing.images,
    building: listing.building,
  };
}

/** Verb parameters, already checked against the verb's schema at admission. */
type Params = Readonly<Record<string, unknown>>;

const asParams = (params: unknown): Params =>
  params && typeof params === "object" ? (params as Params) : {};

const LIMIT_NAMES = {
  memoryMb: { field: "memory_mb", noun: "Memory (MB)" },
  cpus: { field: "cpus", noun: "Processors" },
  pids: { field: "pids", noun: "The process limit" },
} as const;

function limit(params: Params, key: keyof typeof CONTAINER_LIMIT_BOUNDS) {
  const bounds = CONTAINER_LIMIT_BOUNDS[key];
  const { field, noun } = LIMIT_NAMES[key];
  const value = params[field] ?? bounds.default;
  if (typeof value !== "number" || value < bounds.min || value > bounds.max)
    throw new PlacementError(
      `${noun} must be from ${bounds.min} to ${bounds.max}.`,
    );
  return value;
}

/**
 * Who opens the core socket. Only the shared account runs today: the
 * per-person broker is a later task, and the image refuses that mode.
 */
function usersFor(access: unknown): ShareRunSpec["users"] {
  if (access === "shared-account") return { access, user: PAIR_BOX.account };
  if (access === "per-person")
    throw new PlacementError(
      "Per-person access isn't available yet; use the shared account.",
    );
  throw new PlacementError("The access must be shared-account or per-person.");
}

function loginsOf(value: unknown): string[] {
  if (
    !Array.isArray(value) ||
    value.length === 0 ||
    !value.every((key) => typeof key === "string")
  )
    throw new PlacementError("List the SSH public keys that may log in.");
  return value;
}

/**
 * Every supported harness's saved-login file in the account's home, covered
 * read-only so a login saved by hand isn't reused by later runs (D5).
 */
function savedLoginMasks(): string[] {
  return listSharedRunHarnesses().flatMap(({ adapter, support }) =>
    adapter && support.state === "supported"
      ? adapter.savedLoginFiles.map((file) => posix.join(PAIR_BOX.home, file))
      : [],
  );
}

/** @internal The share container's spec: only what the person chose; the rest is fixed. */
export function shareSpec(
  input: unknown,
  engine: ContainerEngineId,
  image: string = PAIR_BOX_IMAGE,
): ShareRunSpec {
  const params = asParams(input);
  const shareId = params.share_id;
  if (!isShareId(shareId))
    throw new PlacementError(
      "The share id must be lowercase letters, digits and dashes.",
    );
  const users = usersFor(params.access);
  const network =
    params.network === undefined ? "none" : parseShareNetwork(params.network);
  if (!network)
    throw new PlacementError("The network must be none or internet.");
  const volume = shareContainerName(shareId);
  return {
    network,
    engine,
    name: volume,
    image,
    hostname: "pair-box",
    shareId,
    workdir: "/workspace",
    mounts: [
      { kind: "volume", volume, target: "/workspace", writable: true },
      {
        kind: "volume",
        volume: shareHostKeyVolume(shareId),
        target: PAIR_BOX.hostKeyDir,
        writable: true,
      },
    ],
    maskFiles: savedLoginMasks(),
    logins: loginsOf(params.logins),
    users,
    limits: {
      memoryMb: limit(params, "memoryMb"),
      cpus: limit(params, "cpus"),
      pids: limit(params, "pids"),
    },
  };
}

/** The service behind the containers verbs: shared containers on this computer's engine (placement `local`). */
export function createContainers(ports: Ports = {}) {
  const run: EngineRun =
    ports.run ??
    ((argv, timeoutMs) => runProcessWithCodeTimeout(argv, timeoutMs));
  const image = ports.image ?? PAIR_BOX_IMAGE;
  const context = { homeDir: ports.homeDir ?? homedir() };
  const placement = (engine: ContainerEngineId) =>
    localPlacement({ engine, run, context });

  const tempRoot = ports.tempRoot ?? tmpdir();
  const inventory: ContainerInventory = createContainerInventory({
    read: async () => {
      const listing = await listAll();
      ports.egress?.reconcile(listing.containers);
      return publishedOf(listing);
    },
    publish: () => ports.publish?.(),
    now: ports.now ?? (() => systemClock.now()),
    scheduler: ports.scheduler,
    hasShares: ports.hasShares,
  });
  const build = createImageBuild({
    process: ports.buildProcess ?? spawnBuildProcess,
    tempRoot,
    tag: image,
  });

  /** The engine a call names, else the one chosen in World's settings. */
  async function engineFor(params: Params): Promise<ContainerEngineId> {
    const named = params.engine;
    if (named !== undefined) {
      const engine = parseContainerEngine(named);
      if (!engine)
        throw new PlacementError("The engine must be Docker or Podman.");
      return engine;
    }
    const chosen = (await ports.chosenEngine?.()) ?? null;
    if (!chosen)
      throw new PlacementError(
        "Choose Docker or Podman in Settings before starting a shared container.",
      );
    return chosen;
  }

  async function listAll(engine?: ContainerEngineId) {
    const containers: ContainerStatus[] = [];
    const images: { engine: ContainerEngineId; built: boolean | null }[] = [];
    const unavailable: { engine: ContainerEngineId; reason: string }[] = [];
    for (const id of engine ? [engine] : CONTAINER_ENGINE_IDS) {
      const local = placement(id);
      const ready = await local.available();
      if (!ready.ok) {
        unavailable.push({ engine: id, reason: ready.reason });
        continue;
      }
      try {
        containers.push(...(await local.list()));
        images.push({
          engine: id,
          built: await local.hasImage(image),
        });
      } catch (error) {
        unavailable.push({ engine: id, reason: plain(error) });
      }
    }
    // What the share dialog shows beside the containers: the protections
    // every shared container gets, which harnesses can run in one, and
    // whether the image is there or what building it downloads.
    return {
      containers,
      unavailable,
      images,
      building: build.running(),
      build_note: describeImageBuild(),
      hardening: describeHardening(),
      harnesses: listSharedRunHarnesses().map(({ id, support }) => ({
        id,
        support,
      })),
    };
  }

  async function start(params: Params, engine: ContainerEngineId) {
    const local = placement(engine);
    const ready = await local.available();
    if (!ready.ok) throw new PlacementError(ready.reason);
    const spec = shareSpec(params, engine, image);
    const started = await local.start(spec);
    return joined(local, started.name, engine, spec.users.access);
  }

  /** Starts a stopped share container again with the choices it was made with. */
  async function startAgain(
    name: string,
    engine: ContainerEngineId,
    id?: string,
  ) {
    const local = placement(engine);
    const ready = await local.available();
    if (!ready.ok) throw new PlacementError(ready.reason);
    const specFor = (kept: KeptChoices) =>
      shareSpec(
        {
          share_id: kept.shareId,
          access: kept.access,
          logins: kept.logins,
          memory_mb: kept.memoryMb,
          cpus: kept.cpus,
          pids: kept.pids,
          // The share's network wins: a container started with another is
          // made again with it, never reused (D11).
          network: ports.networkFor?.(engine, kept.shareId) ?? kept.network,
        },
        engine,
        image,
      );
    const started = await local.startAgain(name, specFor, id);
    // Only the shared account can run (`usersFor`), so that is its access.
    return joined(local, started.name, engine, "shared-account");
  }

  /** A container just started: running by the engine's own list, and a host of World. */
  async function joined(
    local: ContainerPlacement,
    startedName: string,
    engine: ContainerEngineId,
    access: ShareAccess,
  ) {
    // `run --detach` answers with an id even when the container exits at
    // once; only the engine's own list says it is running.
    // Docker lists short ids, so the container is found by its name.
    const status = (await local.list()).find(
      ({ name }) => name === startedName,
    );
    if (status?.state !== "running")
      throw new PlacementError(
        `The container stopped right after it started; ${CONTAINER_ENGINE_LABELS[engine]}'s log for ${startedName} says why.`,
      );
    if (!ports.hosts) return { container: status };
    try {
      const connectionId = await addShareHost(
        ports.hosts,
        engine,
        status.shareId,
        access,
      );
      return { container: status, connection_id: connectionId };
    } catch {
      throw new PlacementError(
        `${startedName} is running, but World couldn't add it as a host; remove the container and start it again (its workspace is kept).`,
      );
    }
  }

  async function handle(method: string, input: unknown): Promise<unknown> {
    try {
      return await dispatch(method, input);
    } finally {
      // The engine is the source of record: what an action did, or failed to
      // do, is read back and published for every view.
      if (ACTIONS.has(method)) await inventory.refresh();
    }
  }

  async function dispatch(method: string, input: unknown): Promise<unknown> {
    const params = asParams(input);
    if (method === "world.containers.list") {
      const all = params.engine === undefined;
      const listing = await listAll(all ? undefined : await engineFor(params));
      // A look at every engine is also World's own read of them.
      if (all) {
        ports.egress?.reconcile(listing.containers);
        inventory.seen(publishedOf(listing));
      }
      return listing;
    }
    if (method === "world.containers.build_cancel") {
      if (!(await build.cancel()))
        throw new PlacementError("No image build is running.");
      return { ok: true };
    }
    const engine = await engineFor(params);
    if (method === "world.containers.build_image")
      return handleBuildImage({
        engine,
        placement: placement(engine),
        build,
        history: ports.buildHistory,
        started: () => void inventory.refresh(),
      });
    if (method === "world.containers.start") return start(params, engine);
    const copyPorts = {
      process: ports.copyProcess ?? spawnCopyProcess,
      homeDir: context.homeDir,
      tempRoot,
      newId: randomUUID,
    };
    if (method === "world.containers.copy_in")
      return handleCopyIn(params, {
        engine,
        placement: placement(engine),
        ports: copyPorts,
        history: ports.copyHistory,
      });
    if (SHARE_UPDATE_METHODS.has(method))
      return handleShareUpdate(method, params, {
        engine,
        placement: placement(engine),
        ports: copyPorts,
        history: ports.updateHistory,
      });
    const name = params.name;
    if (typeof name !== "string")
      throw new PlacementError("Name the container.");
    if (method === "world.containers.start_again")
      return startAgain(name, engine, chosenId(params));
    const local = placement(engine);
    const id = chosenId(params);
    if (method === "world.containers.stop") await local.stop(name, id);
    else if (method === "world.containers.destroy") {
      const person = ports.sharedWith?.(engine, name) ?? null;
      if (person)
        throw new PlacementError(
          `This container is shared with ${person}; revoke the share first.`,
        );
      await local.destroy(name, id);
      if (ports.hosts) await removeShareHost(ports.hosts, engine, name);
    } else throw new PlacementError(`World has no containers verb ${method}.`);
    return { ok: true };
  }

  return {
    handle,
    /** The engines' containers and the image build, as World publishes them. */
    inventory,
    /** Ends a running image build and the watch; no other call outlives its own timeout. */
    stop: async () => {
      inventory.stop();
      await Promise.all([build.cancel(), ports.egress?.stop()]);
    },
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
