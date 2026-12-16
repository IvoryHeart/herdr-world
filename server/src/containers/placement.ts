/**
 * Where a shared container runs (openspec share-world, D11): one
 * `ContainerPlacement` interface, and the `local` placement that runs it on
 * this computer's own Docker or Podman engine. The engine is the source of
 * record for containers: World keeps no table or file of them and finds its
 * own by the `herdr-world.share` label.
 *
 * Every call is a fixed argv through the injected `EngineRun` (no shell),
 * bounded by a timeout. A container name reaches `stop` or `rm` only after it
 * is found in the engine's own list of World's labelled containers, so a
 * caller can never aim these verbs at a container World didn't start.
 */
import type { ContainerEngineId } from "../../../shared/containerEngine";
import type { ShareNetwork } from "../../../shared/containerShare";
import {
  differenceFrom,
  type KeptChoices,
  keptChoices,
  NETWORK_DIFFERENCE,
} from "./container-check";
import { asRecord, callEngine, type EngineCallOutcome } from "./engine-call";
import {
  CONTAINER_ENGINES,
  type ContainerEngine,
  type EngineRun,
} from "./engines";
import {
  buildRunCommand,
  NETWORK_LABEL,
  type RunSpecContext,
  RunSpecError,
  type ShareRunSpec,
} from "./run-spec";
import { shareHostKeyVolume } from "./share-container";

/** The image the share recipe builds (containers/pair-box). */
export const PAIR_BOX_IMAGE = "localhost/herdr-world-pair-box:dev";
const IMAGE_MISSING =
  "The shared container image isn't built yet; press Build image under Integrations, Containers.";
/**
 * @internal The `pair-box.recipe` label of the image this World can run: an
 * image built from an older recipe has another login and is refused.
 */
export const PAIR_BOX_RECIPE = "3";
const IMAGE_OLD =
  "The shared container image was built by an older World; press Build image under Integrations, Containers.";
const SHARE_LABEL = "herdr-world.share";
const ACCESS_LABEL = "herdr-world.access";

const START_TIMEOUT_MS = 120_000;
const CALL_TIMEOUT_MS = 30_000;
const PROBE_TIMEOUT_MS = 10_000;

/** A refusal or failure with one plain sentence for the person. */
export class PlacementError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PlacementError";
  }
}

/**
 * The engine answered, and has no container of World's under that name, or
 * (`STALE_CONTAINER`) not the one chosen: either way the container meant is
 * no longer there, which is all containment needs to know.
 */
export class ContainerGone extends PlacementError {
  constructor(
    message = "That container isn't one of World's shared containers.",
  ) {
    super(message);
    this.name = "ContainerGone";
  }
}

/**
 * The container is removed but the engine kept its SSH host key. The removed
 * container is named, so World still reconciles its host (`removed`).
 */
export class HostKeyKept extends PlacementError {
  constructor(
    readonly removed: ContainerRef & { shareId: string },
    engineLabel: string,
  ) {
    super(
      `${removed.name} is removed, but ${engineLabel} kept its SSH host key; remove the volume ${shareHostKeyVolume(removed.shareId)} before sharing it again.`,
    );
    this.name = "HostKeyKept";
  }
}

/**
 * A start whose result World can't know: the engine timed out after it may
 * already have created the container. The list tells which.
 */
class PlacementUncertain extends PlacementError {
  constructor(message: string) {
    super(message);
    this.name = "PlacementUncertain";
  }
}

/** What a confirmation says when the container it names is no longer the one chosen. */
const STALE_CONTAINER =
  "That container was removed and made again since you looked, so World did nothing. Look at the list and choose it again.";

/**
 * Throws when `chosen` (the engine id the person saw) isn't the container
 * the engine lists now under its name. Docker lists short ids and Podman
 * full ones, so one may be a prefix of the other.
 */
export function requireSameContainer(
  current: { id: string },
  chosen: string | undefined,
): void {
  if (chosen === undefined) return;
  if (!sameInstance(current.id, chosen))
    throw new ContainerGone(STALE_CONTAINER);
}

/** A container the engine knows, by its own id and name. */
export type ContainerRef = {
  engine: ContainerEngineId;
  /** The engine's own id for the container. */
  id: string;
  name: string;
  /** The share it belongs to, when the engine listed it. */
  shareId?: string;
};

/** Whether `a` and `b` name the same container: one id may be the other's prefix. */
export function sameInstance(a: string, b: string): boolean {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return short.length >= 12 && long.startsWith(short);
}

export type ContainerStatus = ContainerRef & {
  shareId: string;
  access: string | null;
  /** Its outbound network, by its label (D11). */
  network: ShareNetwork;
  image: string;
  state: "running" | "stopped" | "other";
  /** The engine's own status text, for example "Up 2 hours". */
  status: string;
};

/** Whether a placement can start containers now, and if not, why. */
type PlacementAvailability = { ok: true } | { ok: false; reason: string };

export interface ContainerPlacement {
  readonly id: string;
  readonly label: string;
  available(): Promise<PlacementAvailability>;
  /** Whether this engine has the image this World runs; null when it didn't say. */
  hasImage(image: string): Promise<boolean | null>;
  /**
   * Starts a new container. When the share's own container is already there
   * and stopped, starts that one, if it is exactly what `spec` asks for.
   */
  start(spec: ShareRunSpec): Promise<ContainerRef>;
  /**
   * Starts a stopped share container again, unchanged. `specFor` says what
   * World would start now for the choices it was made with; one that differs
   * from that in any option is refused, but for its network setting alone:
   * a container whose share's network changed is made again from its own
   * record with only that changed, keeping its workspace and SSH host key,
   * so it never runs on with the old one (D11).
   */
  startAgain(
    name: string,
    specFor: (kept: KeptChoices) => ShareRunSpec,
    id?: string,
  ): Promise<ContainerRef>;
  /**
   * Stop and keep: the container and its workspace volume stay (archive).
   * `id` is the engine id the person saw; another container under that
   * name now is refused, and the engine is always called with the id.
   */
  stop(name: string, id?: string): Promise<void>;
  /**
   * Remove the container (by `id`, as `stop`) and its SSH host key; answers
   * the container removed. Its workspace volume is kept. A key the engine
   * keeps is `HostKeyKept`, which still names the removed container.
   */
  destroy(name: string, id?: string): Promise<ContainerRef>;
  /** Every container World started on this engine, running or not. */
  list(): Promise<ContainerStatus[]>;
  /** The named volumes World's shares made on this engine (workspaces and host keys). */
  volumes(): Promise<ShareVolume[]>;
}

/** One volume a share made: its workspace, or the volume of its SSH host key. */
type ShareVolume = {
  volume: string;
  shareId: string;
  kind: "workspace" | "host-key";
};

/** A share's volume names: `herdr-world-share-<id>` and `….key` (share-container.ts). */
const SHARE_VOLUME = /^herdr-world-share-([a-z0-9][a-z0-9-]{0,39})(\.key)?$/;

/** @internal Parses `volume ls --format json` for Docker (a line each) and Podman (an array). */
export function parseShareVolumes(stdout: string): ShareVolume[] | null {
  const entries = entriesOf(stdout);
  if (!entries) return null;
  const out: ShareVolume[] = [];
  for (const entry of entries) {
    const name = asRecord(entry)?.Name;
    const match = typeof name === "string" ? SHARE_VOLUME.exec(name) : null;
    if (match?.[1])
      out.push({
        volume: match[0],
        shareId: match[1],
        kind: match[2] ? "host-key" : "workspace",
      });
  }
  return out;
}

/** How an engine call ended when it didn't succeed. */
type Failure = Exclude<EngineCallOutcome, { kind: "ok" }>;

/** An engine's words for a name that is taken. */
const NAME_TAKEN = /already in use|name is already|already exists/i;

/** An engine's words for a volume that isn't there, or that a container has. */
const NO_VOLUME = /no such volume/i;
const VOLUME_IN_USE = /in use|being used/i;

/** One plain sentence for a failed call; the engine's raw text never leaves. */
function refusal(
  engine: ContainerEngine,
  outcome: Failure,
  doing: string,
): PlacementError {
  if (outcome.kind === "missing")
    return new PlacementError(
      `${engine.label} isn't installed on this computer.`,
    );
  if (outcome.kind === "timeout")
    return new PlacementError(`${engine.label} didn't answer in time.`);
  const text = outcome.output;
  if (
    /Unable to find image|No such image|image not known|manifest unknown/i.test(
      text,
    )
  )
    return new PlacementError(IMAGE_MISSING);
  if (NAME_TAKEN.test(text))
    return new PlacementError("A container for this share already exists.");
  if (
    /Cannot connect to the Docker daemon|daemon (is )?not running|unable to connect to Podman|connection refused|Is the .* running/i.test(
      text,
    )
  )
    return new PlacementError(`${engine.label} isn't running.`);
  if (/permission denied/i.test(text))
    return new PlacementError(
      `${engine.label} refused permission to ${doing}.`,
    );
  return new PlacementError(`${engine.label} couldn't ${doing}.`);
}

/** Docker prints "k=v,k2=v2"; Podman prints an object. */
function labelsOf(value: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  const object = asRecord(value);
  if (object) {
    for (const [key, entry] of Object.entries(object))
      if (typeof entry === "string") out[key] = entry;
  } else if (typeof value === "string") {
    for (const pair of value.split(",")) {
      const at = pair.indexOf("=");
      if (at > 0) out[pair.slice(0, at)] = pair.slice(at + 1);
    }
  }
  return out;
}

const NAME_OUT = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,62}$/;
const ID_OUT = /^[0-9a-f]{12,64}$/;

/** Parses a list an engine prints as one JSON array or a line each. */
function entriesOf(stdout: string): unknown[] | null {
  const text = stdout.trim();
  if (!text) return [];
  try {
    if (text.startsWith("[")) {
      const parsed: unknown = JSON.parse(text);
      return Array.isArray(parsed) ? parsed : null;
    }
    return text
      .split(/\r?\n/)
      .filter((line) => line.trim())
      .map((line) => JSON.parse(line) as unknown);
  } catch {
    return null;
  }
}

/** @internal Parses `ps -a --format json` for Docker (a line each) and Podman (an array). */
export function parseContainerList(
  engine: ContainerEngineId,
  stdout: string,
): ContainerStatus[] | null {
  const entries = entriesOf(stdout);
  if (!entries) return null;
  const out: ContainerStatus[] = [];
  for (const entry of entries) {
    const row = asRecord(entry);
    if (!row) continue;
    const labels = labelsOf(row.Labels);
    const shareId = labels[SHARE_LABEL];
    const names = Array.isArray(row.Names)
      ? row.Names
      : typeof row.Names === "string"
        ? row.Names.split(",")
        : [];
    const name = names.find(
      (candidate): candidate is string =>
        typeof candidate === "string" && NAME_OUT.test(candidate),
    );
    const idRaw = row.ID ?? row.Id;
    const id = typeof idRaw === "string" ? idRaw.toLowerCase() : "";
    if (!shareId || !name || !ID_OUT.test(id)) continue;
    const state = typeof row.State === "string" ? row.State.toLowerCase() : "";
    out.push({
      engine,
      id,
      name,
      shareId,
      access: labels[ACCESS_LABEL] ?? null,
      network: labels[NETWORK_LABEL] === "internet" ? "internet" : "none",
      image: typeof row.Image === "string" ? row.Image : "",
      state:
        state === "running"
          ? "running"
          : state === "exited" || state === "created" || state === "stopped"
            ? "stopped"
            : "other",
      status: typeof row.Status === "string" ? row.Status : state,
    });
  }
  return out;
}

/** Whether `image inspect` printed an image of the recipe this World runs. */
function currentRecipe(stdout: string): boolean {
  const config = asRecord(asRecord(entriesOf(stdout)?.[0])?.Config);
  return asRecord(config?.Labels)?.["pair-box.recipe"] === PAIR_BOX_RECIPE;
}

export type LocalPlacementPorts = {
  engine: ContainerEngineId;
  run: EngineRun;
  /** Host context the run command validates against (home folder, allow-list). */
  context: RunSpecContext;
};

/** The sharer's own engine: Docker or Podman on this computer. */
export function localPlacement(ports: LocalPlacementPorts): ContainerPlacement {
  const engine = CONTAINER_ENGINES[ports.engine];
  if (!engine) throw new PlacementError("The engine must be Docker or Podman.");
  const { run } = ports;

  async function list(): Promise<ContainerStatus[]> {
    const outcome = await callEngine(
      run,
      [
        engine.id,
        "ps",
        "-a",
        // Full ids: the one a person saw is the one an action names.
        "--no-trunc",
        "--filter",
        `label=${SHARE_LABEL}`,
        "--format",
        "json",
      ],
      CALL_TIMEOUT_MS,
    );
    if (outcome.kind !== "ok")
      throw refusal(engine, outcome, "list its containers");
    const parsed = parseContainerList(engine.id, outcome.stdout);
    if (!parsed)
      throw new PlacementError(
        `World couldn't read ${engine.label}'s container list.`,
      );
    return parsed;
  }

  /** The engine's own record of a World container, or a refusal. */
  async function own(name: string, id?: string): Promise<ContainerStatus> {
    const found = (await list()).find((entry) => entry.name === name);
    if (!found) throw new ContainerGone();
    requireSameContainer(found, id);
    return found;
  }

  async function act(
    verb: "stop" | "rm",
    name: string,
    doing: string,
    id?: string,
  ) {
    const target = await own(name, id);
    // By the engine's id: a container re-made under this name between the
    // list and the call is not the one acted on.
    const argv =
      verb === "stop"
        ? [engine.id, "stop", target.id]
        : [engine.id, "rm", "--force", target.id];
    const outcome = await callEngine(run, argv, CALL_TIMEOUT_MS);
    if (outcome.kind !== "ok") throw refusal(engine, outcome, doing);
    return target;
  }

  /** The `run` command for a spec; a refused spec is one plain sentence. */
  function commandFor(spec: ShareRunSpec): string[] {
    if (spec.engine !== engine.id)
      throw new PlacementError(`This placement runs on ${engine.label} only.`);
    try {
      return buildRunCommand(spec, ports.context).argv;
    } catch (error) {
      if (error instanceof RunSpecError)
        throw new PlacementError(error.message);
      throw error;
    }
  }

  /** The engine's whole record of one container World listed. */
  async function recordOf(target: ContainerStatus) {
    const found = await callEngine(
      run,
      [engine.id, "container", "inspect", target.id],
      PROBE_TIMEOUT_MS,
    );
    if (found.kind !== "ok")
      throw refusal(engine, found, "look at the container");
    const record = asRecord(entriesOf(found.stdout)?.[0]);
    const id = typeof record?.Id === "string" ? record.Id.toLowerCase() : "";
    if (!record || !ID_OUT.test(id) || !id.startsWith(target.id))
      throw new PlacementError(
        `World couldn't read ${engine.label}'s record of ${target.name}.`,
      );
    return { id, record };
  }

  /**
   * Makes a stopped container again with another network setting: removed
   * by its id, then run anew. Both volumes stay, the host key's too: this is
   * the same share's container, and its key never left root's own volume.
   */
  async function remake(id: string, spec: ShareRunSpec): Promise<ContainerRef> {
    const argv = commandFor(spec);
    const removed = await callEngine(
      run,
      [engine.id, "rm", id],
      CALL_TIMEOUT_MS,
    );
    if (removed.kind !== "ok")
      throw refusal(engine, removed, "remove the stopped container");
    const outcome = await callEngine(run, argv, START_TIMEOUT_MS);
    const made =
      outcome.kind === "ok"
        ? (outcome.stdout.trim().split(/\s+/).pop()?.toLowerCase() ?? "")
        : "";
    if (!ID_OUT.test(made))
      throw new PlacementError(
        `World removed the stopped ${spec.name} to start it with its new network setting, but ${engine.label} didn't start the new one. Share it again; its workspace is kept.`,
      );
    return { engine: engine.id, id: made, name: spec.name };
  }

  /** Starts a stopped container if its record is what `specFor` asks for. */
  async function startKept(
    target: ContainerStatus,
    specFor: (kept: KeptChoices) => ShareRunSpec,
    advice: string,
    renewNetwork = false,
  ): Promise<ContainerRef> {
    const { id, record } = await recordOf(target);
    const kept = keptChoices(record);
    const difference = (spec: () => ShareRunSpec) => {
      try {
        return differenceFrom(engine.id, commandFor(spec()), record);
      } catch (error) {
        // Choices no share could have been started with.
        if (error instanceof PlacementError) return "its setup";
        throw error;
      }
    };
    const what = difference(() => specFor(kept));
    if (
      what === NETWORK_DIFFERENCE &&
      renewNetwork &&
      difference(() => ({ ...specFor(kept), network: kept.network })) === null
    )
      return remake(id, specFor(kept));
    if (what)
      throw new PlacementError(
        `${target.name} is stopped, and ${what} differs from what World would start now, so World doesn't start it. ${advice}`,
      );
    const outcome = await callEngine(
      run,
      [engine.id, "start", id],
      START_TIMEOUT_MS,
    );
    if (outcome.kind !== "ok")
      throw refusal(engine, outcome, "start the container");
    return { engine: engine.id, id, name: target.name };
  }

  /**
   * Removes a share's SSH host key, so the next container of that name has a
   * new one. Returns the engine's words when the key is still there.
   */
  async function dropHostKey(shareId: string): Promise<Failure | null> {
    const gone = await callEngine(
      run,
      [engine.id, "volume", "rm", shareHostKeyVolume(shareId)],
      CALL_TIMEOUT_MS,
    );
    return gone.kind === "ok" ||
      (gone.kind === "failed" && NO_VOLUME.test(gone.output))
      ? null
      : gone;
  }

  return {
    id: "local",
    label: "This computer",
    async available() {
      const probe = await engine.probe(run);
      return probe.state === "ready"
        ? { ok: true }
        : { ok: false, reason: probe.detail };
    },
    async hasImage(image) {
      const found = await callEngine(
        run,
        [engine.id, "image", "inspect", image],
        PROBE_TIMEOUT_MS,
      );
      if (found.kind === "ok") return currentRecipe(found.stdout);
      return found.kind === "failed" ? false : null;
    },
    async start(spec) {
      const argv = commandFor(spec);
      const image = await callEngine(
        run,
        [engine.id, "image", "inspect", spec.image],
        PROBE_TIMEOUT_MS,
      );
      if (image.kind !== "ok") {
        const reason = refusal(engine, image, "start the container");
        // `image inspect` fails plainly for a missing image; a stopped
        // engine or a timeout keeps its own sentence.
        throw image.kind === "failed" &&
          reason.message === `${engine.label} couldn't start the container.`
          ? new PlacementError(IMAGE_MISSING)
          : reason;
      }
      if (!currentRecipe(image.stdout)) throw new PlacementError(IMAGE_OLD);
      // A new container never keeps an earlier one's host key. A volume in
      // use belongs to a container that is still there: `run` says so below.
      const kept = await dropHostKey(spec.shareId);
      if (kept && !(kept.kind === "failed" && VOLUME_IN_USE.test(kept.output)))
        throw refusal(engine, kept, "make the container a new SSH host key");
      const outcome = await callEngine(run, argv, START_TIMEOUT_MS);
      if (outcome.kind === "timeout")
        throw new PlacementUncertain(
          `${engine.label} didn't answer in time; the container may have started. Refresh the list before trying again.`,
        );
      if (outcome.kind === "failed" && NAME_TAKEN.test(outcome.output)) {
        const held = (await list()).find(({ name }) => name === spec.name);
        if (held?.state === "stopped")
          return startKept(
            held,
            () => spec,
            "Press Start on it to keep its own settings, or remove it and share again; its workspace is kept.",
          );
      }
      if (outcome.kind !== "ok")
        throw refusal(engine, outcome, "start the container");
      const id = outcome.stdout.trim().split(/\s+/).pop()?.toLowerCase() ?? "";
      if (!ID_OUT.test(id))
        throw new PlacementError(
          `World couldn't read ${engine.label}'s answer.`,
        );
      return { engine: engine.id, id, name: spec.name };
    },
    async startAgain(name, specFor, id) {
      const target = await own(name, id);
      if (target.state !== "stopped")
        throw new PlacementError(`${name} isn't stopped.`);
      return startKept(
        target,
        specFor,
        "Remove it and share again; its workspace is kept.",
        true,
      );
    },
    async stop(name, id) {
      await act("stop", name, "stop the container", id);
    },
    async volumes() {
      const outcome = await callEngine(
        run,
        [
          engine.id,
          "volume",
          "ls",
          "--filter",
          "name=herdr-world-share-",
          "--format",
          "json",
        ],
        CALL_TIMEOUT_MS,
      );
      if (outcome.kind !== "ok")
        throw refusal(engine, outcome, "list its volumes");
      const parsed = parseShareVolumes(outcome.stdout);
      if (!parsed)
        throw new PlacementError(
          `World couldn't read ${engine.label}'s volume list.`,
        );
      return parsed;
    },
    async destroy(name, id) {
      const target = await act("rm", name, "remove the container", id);
      const removed = {
        engine: engine.id,
        id: target.id,
        name: target.name,
        shareId: target.shareId,
      };
      // Its host key goes with it, so one that may have leaked is never used
      // again. The workspace volume is kept.
      if (await dropHostKey(target.shareId))
        throw new HostKeyKept(removed, engine.label);
      return removed;
    },
    list,
  };
}
