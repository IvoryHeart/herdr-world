/**
 * Whether a container that already exists is still the one World would start
 * (openspec share-world, D11). World starts a stopped share container again
 * only when the engine's own record of it agrees, option for option, with
 * the `run` command World would give now: anything on this computer that can
 * reach the engine could have made or changed it meanwhile.
 *
 * Pure: the engine's `container inspect` record and an argv in, the first
 * difference in plain words out. Docker and Podman word a few fields
 * differently; each such field says so.
 */
import type { ContainerEngineId } from "../../../shared/containerEngine";
import type { ShareNetwork } from "../../../shared/containerShare";
import { asRecord } from "./engine-call";
import { NETWORK_LABEL } from "./run-spec";

type Fields = Record<string, unknown>;

const fieldsOf = (value: unknown): Fields => asRecord(value) ?? {};
const listOf = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : [];
const words = (value: unknown): string[] =>
  listOf(value).filter((item) => typeof item === "string");

/**
 * Every value an argv gives one `--name=value` option.
 * @internal exported for the fake engine in `testing/docker.ts`
 */
export const runOptions = (argv: readonly string[], name: string) =>
  argv
    .filter((arg) => arg.startsWith(`--${name}=`))
    .map((arg) => arg.slice(name.length + 3));

/** What the person chose when the container was made, as the engine keeps it. */
export type KeptChoices = {
  shareId: string;
  access: string;
  /** Its outbound network, by its label: internet, or none without one. */
  network: ShareNetwork;
  logins: string[];
  memoryMb: number;
  cpus: number;
  pids: number;
};

/** The image's own start script (containers/pair-box/Containerfile). */
const PAIR_BOX_ENTRYPOINT = "/usr/local/bin/pair-box-entrypoint";
const MB = 1024 * 1024;
const LOGINS = "HERDR_SHARE_LOGINS=";

/** The choices in an engine's record; a later comparison decides if they hold. */
export function keptChoices(record: Fields): KeptChoices {
  const config = fieldsOf(record.Config);
  const host = fieldsOf(record.HostConfig);
  const labels = fieldsOf(config.Labels);
  const keys = words(config.Env).find((line) => line.startsWith(LOGINS));
  return {
    shareId: String(labels["herdr-world.share"] ?? ""),
    access: String(labels["herdr-world.access"] ?? ""),
    network: labels[NETWORK_LABEL] === "internet" ? "internet" : "none",
    logins: keys?.slice(LOGINS.length).split("\n") ?? [],
    memoryMb: Number(host.Memory) / MB,
    cpus: Number(host.NanoCpus) / 1e9,
    pids: Number(host.PidsLimit),
  };
}

const sameSet = (left: readonly string[], right: readonly string[]) =>
  [...new Set(left)].sort().join("\n") ===
  [...new Set(right)].sort().join("\n");

/** Options an engine adds to an in-memory folder by itself; none loosens it. */
const TMPFS_EXTRAS = ["rprivate", "private", "noexec", "tmpcopyup"];

function sameTmpfs(argv: readonly string[], value: unknown): boolean {
  const has = fieldsOf(value);
  const wanted = runOptions(argv, "tmpfs").map((option) => {
    const at = option.indexOf(":");
    return { path: option.slice(0, at), options: option.slice(at + 1) };
  });
  return (
    sameSet(
      wanted.map(({ path }) => path),
      Object.keys(has),
    ) &&
    wanted.every(({ path, options }) => {
      const set = options.split(",");
      const found = String(has[path]).split(",");
      return (
        set.every((option) => found.includes(option)) &&
        found.every(
          (option) => set.includes(option) || TMPFS_EXTRAS.includes(option),
        )
      );
    })
  );
}

/** One mount as both sides can be compared: kind, source, place, mode. */
function wantedMount(option: string): string {
  const parts = option.split(",");
  const value = (name: string) =>
    parts.find((part) => part.startsWith(`${name}=`))?.slice(name.length + 1);
  const mode = parts.includes("readonly") ? "ro" : "rw";
  return [value("type"), value("src"), value("dst"), mode].join(" ");
}
function foundMount(value: unknown): string {
  const { Type, Name, Source, Destination, RW } = fieldsOf(value);
  const source = Type === "volume" ? Name : Source;
  return [Type, source, Destination, RW === false ? "ro" : "rw"].join(" ");
}

/**
 * Capabilities: Docker keeps the options as given. Podman writes out every
 * dropped one, so its bounding set, what is left, is compared instead.
 */
function sameCapabilities(
  argv: readonly string[],
  record: Fields,
  host: Fields,
): boolean {
  const bare = (caps: unknown) =>
    words(caps).map((cap) => cap.replace(/^CAP_/, ""));
  const added = runOptions(argv, "cap-add");
  return "BoundingCaps" in record
    ? sameSet(bare(record.BoundingCaps), added)
    : sameSet(bare(host.CapDrop), runOptions(argv, "cap-drop")) &&
        sameSet(bare(host.CapAdd), added);
}

const SIZE_UNITS: Record<string, number> = {
  "": 1,
  b: 1,
  k: 1e3,
  kb: 1e3,
  kib: 1024,
  m: 1e6,
  mb: 1e6,
  mib: 1024 ** 2,
  g: 1e9,
  gb: 1e9,
  gib: 1024 ** 3,
};

/**
 * @internal A size as Podman prints it in `inspect` ("20MB", "19.07MiB",
 * "20m") or as World passes it ("20m"), in bytes; null when it isn't one.
 * Podman's own parser reads "m" and "MB" as decimal units.
 */
export function sizeInBytes(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const match = /^\s*(\d+(?:\.\d+)?)\s*([kmg]i?b?|b)?\s*$/i.exec(value);
  const unit = SIZE_UNITS[(match?.[2] ?? "").toLowerCase()];
  if (!match?.[1] || unit === undefined) return null;
  const bytes = Number(match[1]) * unit;
  return Number.isFinite(bytes) ? bytes : null;
}

/**
 * Whether Podman's reported log size is World's limit: the same number of
 * bytes, within the rounding of its printed size. Missing, unlimited (0 or
 * -1), malformed and larger sizes all differ (R3-14).
 */
function samePodmanLogSize(argv: readonly string[], size: unknown): boolean {
  const wanted = sizeInBytes(
    runOptions(argv, "log-opt")
      .find((option) => option.startsWith("max-size="))
      ?.slice("max-size=".length),
  );
  const reported = sizeInBytes(size);
  if (wanted === null || reported === null || reported <= 0) return false;
  return Math.abs(reported - wanted) <= wanted * 0.01;
}

/** Docker keeps the log options; Podman only the driver and the size in words. */
function sameLog(
  engine: ContainerEngineId,
  argv: readonly string[],
  value: unknown,
): boolean {
  const { Type, Config, Size } = fieldsOf(value);
  if (Type !== runOptions(argv, "log-driver")[0]) return false;
  if (engine === "podman") return samePodmanLogSize(argv, Size);
  return sameSet(
    runOptions(argv, "log-opt"),
    Object.entries(fieldsOf(Config)).map(([key, set]) => `${key}=${set}`),
  );
}

/** A namespace of its own: Docker says nothing, Podman "private". */
const ownNamespace = (mode: unknown) => mode === "" || mode === "private";

/** Settings World never gives; each must be empty. */
const NEVER = {
  "its devices": ["Devices", "DeviceRequests", "DeviceCgroupRules"],
  "its groups": ["GroupAdd"],
  "its host names": ["ExtraHosts"],
} as const;

const isEmpty = (value: unknown) =>
  value === undefined ||
  value === null ||
  (Array.isArray(value)
    ? value.length === 0
    : Object.keys(fieldsOf(value)).length === 0);

/** Docker lists the system paths it hides; an empty list means it hides none. */
const hidden = (host: Fields, field: string) =>
  !Array.isArray(host[field]) || host[field].length > 0;

/** What `differenceFrom` says when only the outbound network setting differs. */
export const NETWORK_DIFFERENCE = "its network setting";

/**
 * The first thing that differs between a container and the `run` command
 * World would give, in words that finish "… differs", or null when every
 * option agrees.
 */
export function differenceFrom(
  engine: ContainerEngineId,
  argv: readonly string[],
  record: Fields,
): string | null {
  const config = fieldsOf(record.Config);
  const host = fieldsOf(record.HostConfig);
  const labels = fieldsOf(config.Labels);
  const one = (name: string) => runOptions(argv, name)[0] ?? "";
  const worldLabels = Object.entries(labels)
    .filter(([key]) => key.startsWith("herdr-world."))
    .map(([key, value]) => `${key}=${value}`);
  const megabytes = (name: string) => Number.parseInt(one(name), 10) * MB;
  const env = words(config.Env);
  const keys = (line: string) => line.startsWith(LOGINS);
  const wantedEnv = runOptions(argv, "env");
  const entrypoint = [config.Entrypoint].flat();
  const restart = fieldsOf(host.RestartPolicy).Name;
  const checks: [what: string, same: boolean][] = [
    // First: a container from an older World still has an open network.
    ["its network", host.NetworkMode === one("network")],
    // Before the other labels: internet access is never reused as none, or
    // the reverse (D11).
    [
      NETWORK_DIFFERENCE,
      (labels[NETWORK_LABEL] ?? "") ===
        (runOptions(argv, "label")
          .find((label) => label.startsWith(`${NETWORK_LABEL}=`))
          ?.slice(NETWORK_LABEL.length + 1) ?? ""),
    ],
    ["its name", String(record.Name).replace(/^\//, "") === one("name")],
    ["its labels", sameSet(worldLabels, runOptions(argv, "label"))],
    ["its image", config.Image === argv.at(-1)],
    [
      "its start program",
      entrypoint.length === 1 && entrypoint[0] === PAIR_BOX_ENTRYPOINT,
    ],
    ["its user", config.User === one("user")],
    ["its working folder", config.WorkingDir === one("workdir")],
    ["its host name", config.Hostname === one("hostname")],
    ["its privileges", host.Privileged === false],
    ["its capabilities", sameCapabilities(argv, record, host)],
    [
      "its security options",
      sameSet(words(host.SecurityOpt), runOptions(argv, "security-opt")) &&
        hidden(host, "MaskedPaths") &&
        hidden(host, "ReadonlyPaths"),
    ],
    [
      "its read-only root",
      host.ReadonlyRootfs === argv.includes("--read-only"),
    ],
    ["its temporary folders", sameTmpfs(argv, host.Tmpfs)],
    [
      "its folders",
      sameSet(
        listOf(record.Mounts).map(foundMount),
        runOptions(argv, "mount").map(wantedMount),
      ),
    ],
    ["its ports", isEmpty(host.PortBindings) && host.PublishAllPorts !== true],
    [
      "what it shares with this computer",
      host.IpcMode === one("ipc") &&
        ownNamespace(host.PidMode) &&
        ownNamespace(host.UTSMode) &&
        (host.UsernsMode ?? "") === one("userns"),
    ],
    [
      "its restart policy",
      restart === undefined || restart === "" || restart === "no",
    ],
    ["its log limit", sameLog(engine, argv, host.LogConfig)],
    ["its process limit", host.PidsLimit === Number(one("pids-limit"))],
    [
      "its memory limit",
      host.Memory === megabytes("memory") &&
        host.MemorySwap === megabytes("memory-swap"),
    ],
    ["its processor limit", host.NanoCpus === Number(one("cpus")) * 1e9],
    [
      "its login keys",
      env.filter(keys).join() === wantedEnv.filter(keys).join(),
    ],
    ["its settings", wantedEnv.every((line) => env.includes(line))],
    ...Object.entries(NEVER).map(([what, names]): [string, boolean] => [
      what,
      names.every((name) => isEmpty(host[name])),
    ]),
  ];
  return checks.find(([, same]) => !same)?.[0] ?? null;
}
