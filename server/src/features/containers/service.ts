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
import {
  boundShareContainers,
  type WorldShareContainers,
} from "../../../../shared/shareContainers";
import { boundedEngineRun } from "../../containers/bounded-run";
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
  type ContainerRef,
  type ContainerStatus,
  HostKeyKept,
  localPlacement,
  PAIR_BOX_IMAGE,
  PlacementError,
  sameInstance,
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
import { SHARING_OFF } from "../../../../shared/sharingSetting";

type Ports = {
  /** The image shared containers run; only the live tests name another. */
  image?: string;
  run?: EngineRun;
  homeDir?: string;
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

  /**
   * Whether the owner turned sharing on (settings.json `ui.sharing`); absent
   * where a test composes the service on its own.
   */
  enabled?: () => Promise<boolean>;
};

/**
 * What still works while sharing is off: stopping or removing what was
 * shared, and cancelling a build. Everything else, a look at the engines
 * included, is refused before any engine is called.
 */
const WHILE_OFF = new Set([
  "world.containers.stop",
  "world.containers.destroy",
  "world.containers.build_cancel",
]);

/** The verbs after which the engines are read again, whatever the outcome. */
const ACTIONS = new Set([
  "world.containers.start",
  "world.containers.start_again",
  "world.containers.stop",
  "world.containers.destroy",
  "world.containers.build_image",
  "world.containers.build_cancel",
]);

/**
 * The verbs that act on one container a person saw: each names its engine
 * and the engine's full id of that container, so an old dialog never acts
 * on a container made again under the name since (R2-B3).
 */
const ON_ONE = new Set([
  "world.containers.start_again",
  "world.containers.stop",
  "world.containers.destroy",
  "world.containers.copy_in",
  ...SHARE_UPDATE_METHODS,
]);
const FULL_ID = /^[0-9a-f]{64}$/;

/**
 * Refuses a browser call that doesn't name exactly what the person saw: the
 * engine for every verb that changes something (never World's current
 * default, which another window may have changed: R3-12), and the full id
 * for one that acts on a container.
 */
function requireTarget(method: string, params: Params): void {
  if (
    method === "world.containers.list" ||
    method === "world.containers.build_cancel"
  )
    return;
  if (!parseContainerEngine(params.engine))
    throw new PlacementError("Name the engine: Docker or Podman.");
  if (
    ON_ONE.has(method) &&
    (typeof params.id !== "string" || !FULL_ID.test(params.id))
  )
    throw new PlacementError(
      "Name the container by the engine's full id; look at the list again.",
    );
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

/** The keys a person chose to let in as well; World's own goes in by itself. */
function loginsOf(value: unknown): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || !value.every((key) => typeof key === "string"))
    throw new PlacementError("List SSH public keys one per line.");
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
  // Engine output is read with a byte cap: an engine (or a container's
  // labels) printing without end ends the call, not World's memory (R2-C12).
  const run: EngineRun = ports.run ?? boundedEngineRun();
  const image = ports.image ?? PAIR_BOX_IMAGE;
  const context = { homeDir: ports.homeDir ?? homedir() };
  const placement = (engine: ContainerEngineId) =>
    localPlacement({ engine, run, context });

  const tempRoot = ports.tempRoot ?? tmpdir();
  const inventory: ContainerInventory = createContainerInventory({
    read: readEngines,
    publish: () => ports.publish?.(),
    now: ports.now ?? (() => systemClock.now()),
    scheduler: ports.scheduler,
    hasShares: ports.hasShares,
    enabled: ports.enabled,
  });
  const build = createImageBuild({
    process: ports.buildProcess ?? spawnBuildProcess,
    tempRoot,
    tag: image,
    ...(ports.scheduler ? { scheduler: ports.scheduler } : {}),
  });

  /**
   * One lifecycle operation at a time for each engine and container name,
   * host reconciliation included: an old Start or Remove never interleaves
   * with the next one of that share (R2-C2).
   */
  const lanes = new Map<string, Promise<unknown>>();
  function serial<T>(key: string, work: () => Promise<T>): Promise<T> {
    const before = lanes.get(key) ?? Promise.resolve();
    const done = before.then(work, work);
    const settled = done.then(
      () => {},
      () => {},
    );
    lanes.set(key, settled);
    void settled.then(() => {
      if (lanes.get(key) === settled) lanes.delete(key);
    });
    return done;
  }

  /** The engine a call names; every change names it (R3-12). */
  function engineFor(params: Params): ContainerEngineId {
    const engine = parseContainerEngine(params.engine);
    if (!engine) throw new PlacementError("Name the engine: Docker or Podman.");
    return engine;
  }

  /** World's one read of every engine: what `share_containers` publishes. */
  async function readEngines(): Promise<WorldShareContainers> {
    const containers: ContainerStatus[] = [];
    const volumes: WorldShareContainers["retained"] = [];
    const images: { engine: ContainerEngineId; built: boolean | null }[] = [];
    const unavailable: { engine: ContainerEngineId; reason: string }[] = [];
    for (const id of CONTAINER_ENGINE_IDS) {
      const local = placement(id);
      const ready = await local.available();
      if (!ready.ok) {
        unavailable.push({ engine: id, reason: ready.reason });
        continue;
      }
      try {
        const listed = await local.list();
        containers.push(...listed);
        // A volume a container of World's mounts is in use; the rest are
        // what removing a container kept.
        const used = new Set(listed.map(({ shareId }) => shareId));
        for (const volume of await local.volumes())
          if (!used.has(volume.shareId))
            volumes.push({
              engine: id,
              share_id: volume.shareId,
              volume: volume.volume,
              kind: volume.kind,
            });
        images.push({ engine: id, built: await local.hasImage(image) });
      } catch (error) {
        unavailable.push({ engine: id, reason: plain(error) });
      }
    }
    // Every running container with internet access keeps World's relay;
    // the whole list, not only the published rows (D11).
    ports.egress?.reconcile(containers);
    return boundShareContainers({
      containers: containers.map(({ shareId, ...container }) => ({
        ...container,
        share_id: shareId,
      })),
      retained: volumes,
      unavailable,
      images,
      building: build.running(),
    });
  }

  /**
   * What the Containers screens show beside the published inventory: the
   * protections every shared container gets, which harnesses can run in
   * one, and what building the image downloads. The rows themselves are
   * World's published read, the same one every view and the CLI show.
   */
  function described() {
    const published = inventory.published();
    return {
      containers: [],
      unavailable: [],
      images: [],
      ...(published ? publishedRows(published) : {}),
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
    return serial(`${engine} ${spec.name}`, async () => {
      const started = await local.start(spec);
      return joined(local, started, engine, spec.users.access);
    });
  }

  /** Starts a stopped share container again with the choices it was made with. */
  async function startAgain(
    name: string,
    engine: ContainerEngineId,
    id: string,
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
    return serial(`${engine} ${name}`, async () => {
      const started = await local.startAgain(name, specFor, id);
      // Only the shared account can run (`usersFor`), so that is its access.
      return joined(local, started, engine, "shared-account");
    });
  }

  /**
   * A container just started: running by the engine's own list, and a host
   * of World. It is found by the id the engine answered with, never by its
   * name, which a container made since could hold (R2-B3).
   */
  async function joined(
    local: ContainerPlacement,
    started: ContainerRef,
    engine: ContainerEngineId,
    access: ShareAccess,
  ) {
    const running = async () =>
      (await local.list()).find(
        ({ id, name, state }) =>
          name === started.name &&
          sameInstance(id, started.id) &&
          state === "running",
      );
    // `run --detach` answers with an id even when the container exits at
    // once; only the engine's own list says it is running.
    const status = await running();
    if (!status)
      throw new PlacementError(
        `The container stopped right after it started; ${CONTAINER_ENGINE_LABELS[engine]}'s log for ${started.name} says why.`,
      );
    if (!ports.hosts) return { container: status };
    try {
      const connectionId = await addShareHost(
        ports.hosts,
        engine,
        status.shareId,
        access,
        { id: status.id, current: async () => Boolean(await running()) },
      );
      return { container: status, connection_id: connectionId };
    } catch (error) {
      if (error instanceof PlacementError) throw error;
      throw new PlacementError(
        `${started.name} is running, but World couldn't add it as a host; remove the container and start it again (its workspace is kept).`,
      );
    }
  }

  /** Removes the container the person saw, then its host; never another's (R2-B3, R2-C2). */
  async function destroy(engine: ContainerEngineId, name: string, id?: string) {
    const person = ports.sharedWith?.(engine, name) ?? null;
    if (person)
      throw new PlacementError(
        `This container is shared with ${person}; revoke the share first.`,
      );
    const local = placement(engine);
    await serial(`${engine} ${name}`, async () => {
      let removed: ContainerRef;
      try {
        removed = await local.destroy(name, id);
      } catch (error) {
        // The container is gone even though its key stayed: its host goes
        // too, and the key is said.
        if (error instanceof HostKeyKept && ports.hosts)
          await removeShareHost(ports.hosts, engine, name, error.removed.id);
        throw error;
      }
      if (ports.hosts)
        await removeShareHost(ports.hosts, engine, name, removed.id);
    });
  }

  async function handle(method: string, input: unknown): Promise<unknown> {
    if (!WHILE_OFF.has(method) && ports.enabled && !(await ports.enabled()))
      throw new PlacementError(SHARING_OFF);
    try {
      return await dispatch(method, input);
    } finally {
      // The engine is the source of record: what an action did, or failed to
      // do, is read back and published for every view. The reply doesn't
      // wait for it: a slow engine elsewhere never holds an action's answer
      // (R2-C12), and the read starts after the action, in line with every
      // other read, so it never publishes an older one (R2-B2).
      if (ACTIONS.has(method)) void inventory.refresh();
    }
  }

  async function dispatch(method: string, input: unknown): Promise<unknown> {
    const params = asParams(input);
    if (method === "world.containers.list") {
      // A view asked to look: World reads the engines, in line with every
      // other read, and answers once that read is published.
      await inventory.look();
      return described();
    }
    if (method === "world.containers.build_cancel") {
      if (!(await build.cancel()))
        throw new PlacementError("No image build is running.");
      return { ok: true };
    }
    const engine = engineFor(params);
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
    const id = chosenId(params);
    if (method === "world.containers.start_again") {
      if (!id) throw new PlacementError("Name the container by its id.");
      return startAgain(name, engine, id);
    }
    if (method === "world.containers.stop")
      await serial(`${engine} ${name}`, () => placement(engine).stop(name, id));
    else if (method === "world.containers.destroy")
      await destroy(engine, name, id);
    else throw new PlacementError(`World has no containers verb ${method}.`);
    return { ok: true };
  }

  return {
    /** World's own calls (sharing's containment); a browser's go through `rpc`. */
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
        requireTarget(method, asParams(params));
        sendReply({ id, result: await handle(method, params) }, method);
      } catch (error) {
        sendError(`${method}-error`, new Error(plain(error)));
      }
    }) satisfies FeatureRpcHandler,
  };
}

/** The published rows in the shape the list reply has always had. */
function publishedRows(published: WorldShareContainers) {
  return {
    containers: published.containers,
    unavailable: published.unavailable,
    images: published.images,
  };
}

/** Only plain sentences reach a person; anything else is a general failure. */
function plain(error: unknown): string {
  return error instanceof PlacementError
    ? error.message
    : "World couldn't reach the container engine.";
}
