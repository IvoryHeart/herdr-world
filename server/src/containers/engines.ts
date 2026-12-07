/**
 * Container engines for shared containers (openspec share-world, D13): one
 * `ContainerEngine` interface with a Docker and a Podman adapter, so the
 * user chooses which engine runs a share's container and the rest of the
 * feature never names one. This step only finds each engine on the
 * service's computer: whether it is installed, whether it answers, its
 * version and whether it runs rootless. Starting, stopping and removing
 * containers join the interface with the placement that needs them.
 *
 * Every probe runs a fixed argv through the injected `run` (no shell, no
 * value from a caller), bounded by its timeout. A failed read is reported
 * as what it is, never as "not installed".
 */

import {
  CONTAINER_ENGINE_IDS,
  CONTAINER_ENGINE_LABELS,
  type ContainerEngineId,
} from "../../../shared/containerEngine";
import {
  asRecord,
  callEngine,
  type EngineCallOutcome,
  parseJsonObject,
} from "./engine-call";

/**
 * - `ready`: installed and answering.
 * - `stopped`: installed, but its daemon or machine doesn't answer.
 * - `missing`: not found on this computer.
 * - `unknown`: World couldn't tell (a timeout, an unreadable answer).
 */
type ContainerEngineState = "ready" | "stopped" | "missing" | "unknown";

export type ContainerEngineProbe = {
  id: ContainerEngineId;
  label: string;
  state: ContainerEngineState;
  /** The engine's own version (server side when it answers), else null. */
  version: string | null;
  /** Whether containers run without root; null when World couldn't tell. */
  rootless: boolean | null;
  /** One plain sentence for the state; never a raw error. */
  detail: string;
};

export type EngineRun = (
  argv: string[],
  timeoutMs: number,
) => Promise<{ code: number; stdout: string; stderr: string }>;

export interface ContainerEngine {
  readonly id: ContainerEngineId;
  readonly label: string;
  probe(run: EngineRun): Promise<ContainerEngineProbe>;
}

const PROBE_TIMEOUT_MS = 5_000;
const VERSION = /\b(\d+\.\d+(?:\.\d+)?(?:[-+.][0-9A-Za-z.-]+)?)\b/;

const ask = (run: EngineRun, argv: string[]) =>
  callEngine(run, argv, PROBE_TIMEOUT_MS);

const versionIn = (text: string): string | null =>
  VERSION.exec(text)?.[1] ?? null;

/**
 * The probe once the engine's own info command failed: its client's
 * `--version` tells installed-but-stopped from missing.
 */
async function notAnswering(
  run: EngineRun,
  engine: ContainerEngine,
  info: Exclude<EngineCallOutcome, { kind: "ok" }>,
  stoppedDetail: string,
): Promise<ContainerEngineProbe> {
  const base = { id: engine.id, label: engine.label, rootless: null };
  if (info.kind === "missing")
    return {
      ...base,
      state: "missing",
      version: null,
      detail: `${engine.label} isn't installed on this computer.`,
    };
  const client = await ask(run, [engine.id, "--version"]);
  if (client.kind === "missing")
    return {
      ...base,
      state: "missing",
      version: null,
      detail: `${engine.label} isn't installed on this computer.`,
    };
  if (client.kind === "ok" && info.kind === "failed")
    return {
      ...base,
      state: "stopped",
      version: versionIn(client.stdout),
      detail: stoppedDetail,
    };
  return {
    ...base,
    state: "unknown",
    version: client.kind === "ok" ? versionIn(client.stdout) : null,
    detail:
      info.kind === "timeout" || client.kind === "timeout"
        ? `${engine.label} didn't answer in time.`
        : `World couldn't read ${engine.label}'s status.`,
  };
}

function readyProbe(
  engine: ContainerEngine,
  version: string | null,
  rootless: boolean | null,
): ContainerEngineProbe {
  return {
    id: engine.id,
    label: engine.label,
    state: "ready",
    version,
    rootless,
    detail:
      rootless === true
        ? "Running rootless."
        : rootless === false
          ? "Running with root."
          : "Running.",
  };
}

/** @internal Docker: `docker info` answers only while its daemon runs. */
export const dockerEngine: ContainerEngine = {
  id: "docker",
  label: CONTAINER_ENGINE_LABELS.docker,
  async probe(run) {
    const info = await ask(run, ["docker", "info", "--format", "{{json .}}"]);
    if (info.kind !== "ok")
      return notAnswering(
        run,
        this,
        info,
        "Installed, but its daemon isn't running.",
      );
    const parsed = parseJsonObject(info.stdout);
    if (!parsed)
      return {
        id: this.id,
        label: this.label,
        state: "unknown",
        version: null,
        rootless: null,
        detail: "World couldn't read Docker's status.",
      };
    const version =
      typeof parsed.ServerVersion === "string" ? parsed.ServerVersion : null;
    const options = Array.isArray(parsed.SecurityOptions)
      ? parsed.SecurityOptions.filter(
          (option): option is string => typeof option === "string",
        )
      : null;
    const rootless = options
      ? options.some((option) => /(^|,)name=rootless(,|$)/.test(option))
      : null;
    return readyProbe(this, version, rootless);
  },
};

/** @internal Podman: `podman info` answers once its machine (macOS, Windows) runs. */
export const podmanEngine: ContainerEngine = {
  id: "podman",
  label: CONTAINER_ENGINE_LABELS.podman,
  async probe(run) {
    const info = await ask(run, ["podman", "info", "--format", "json"]);
    if (info.kind !== "ok")
      return notAnswering(
        run,
        this,
        info,
        "Installed, but its machine isn't running.",
      );
    const parsed = parseJsonObject(info.stdout);
    if (!parsed)
      return {
        id: this.id,
        label: this.label,
        state: "unknown",
        version: null,
        rootless: null,
        detail: "World couldn't read Podman's status.",
      };
    const versionField = asRecord(parsed.version)?.Version;
    const rootlessField = asRecord(asRecord(parsed.host)?.security)?.rootless;
    return readyProbe(
      this,
      typeof versionField === "string" ? versionField : null,
      typeof rootlessField === "boolean" ? rootlessField : null,
    );
  },
};

/** Every engine World has an adapter for, by id. */
export const CONTAINER_ENGINES: Record<ContainerEngineId, ContainerEngine> = {
  docker: dockerEngine,
  podman: podmanEngine,
};

/** Every engine's probe, in `CONTAINER_ENGINE_IDS` order, run together. */
export function probeContainerEngines(
  run: EngineRun,
  engines: readonly ContainerEngine[] = CONTAINER_ENGINE_IDS.map(
    (id) => CONTAINER_ENGINES[id],
  ),
): Promise<ContainerEngineProbe[]> {
  return Promise.all(engines.map((engine) => engine.probe(run)));
}
