/**
 * The share container's `run` command (openspec share-world, D1, D8, D11,
 * D13): one validated spec in, the exact argv for Docker or Podman out, with
 * the same hardening profile for both. The spec has no field for a
 * credential: tokens reach a run through the per-run path (D5), never the
 * container's definition.
 *
 * Pure: it reads no file, no environment and no clock. The host home folder
 * and the bind-mount allow-list arrive as parameters. Every value is its own
 * argv element (never a shell string), and every value is checked first, so a
 * refused spec throws a `RunSpecError` with one plain sentence.
 */
import { posix } from "node:path";
import type { ContainerEngineId } from "../../../shared/containerEngine";
import {
  EGRESS_PROXY_PORT,
  LOGIN_KEY,
  MAX_SHARE_LOGINS,
  NO_DISK_LIMIT_NOTE,
  type ShareNetwork,
} from "../../../shared/containerShare";
import { looksLikeSecret } from "../share/secret-scan";

export class RunSpecError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RunSpecError";
  }
}

type ShareMount =
  | {
      kind: "volume";
      /** The named volume (the workspace volume, for example). */
      volume: string;
      /** Absolute path inside the container. */
      target: string;
      writable?: boolean;
    }
  | {
      kind: "bind";
      /** Absolute host path; must sit under an allow-listed folder. */
      source: string;
      target: string;
      /** Bind mounts are read-only unless marked writable. */
      writable?: boolean;
    };

/** D8: who opens the core socket. */
type ShareUsers =
  | { access: "shared-account"; user: string }
  | { access: "per-person"; people: string[] };

type ShareLimits = {
  memoryMb: number;
  cpus: number;
  pids: number;
};

export type ShareRunSpec = {
  engine: ContainerEngineId;
  name: string;
  image: string;
  hostname: string;
  /** The share id, published as the `herdr-world.share` label. */
  shareId: string;
  /** Extra labels; the `herdr-world.` prefix is reserved for World. */
  labels?: Record<string, string>;
  workdir: string;
  mounts: ShareMount[];
  users: ShareUsers;
  limits: ShareLimits;
  /** Plain settings only; names that look like credentials are refused. */
  env?: Record<string, string>;
  /**
   * Files inside the workspace volume covered by an empty read-only file
   * (a harness's saved-login file): nothing written there is kept.
   */
  maskFiles?: string[];
  /**
   * Public SSH keys a person chose to let in as well (0 to 8). World's own
   * keys are never here: each changes at every start of World and is added
   * to the running container instead (`share-keys.ts`).
   */
  logins?: string[];
  /** Non-root numeric user the container runs as. Default 10001:10001. */
  runAs?: { uid: number; gid: number };
  /** Size of the /tmp and /run in-memory folders in MB. Default 64. */
  tmpfsMb?: number;
  /** Podman only: map the caller's user into the container. */
  podmanKeepId?: boolean;
  /**
   * Outbound network (D11). The engine's network is `none` either way:
   * internet access is World's egress relay on the container's loopback,
   * which the proxy settings here name, and the label records the choice.
   */
  network?: ShareNetwork;
};

/** The label a container with internet access carries; absent means none. */
export const NETWORK_LABEL = "herdr-world.network";

/**
 * Where programs inside find World's egress relay: the variables most tools
 * read (curl and git read the lower-case ones, npm and bun either). The
 * container's own loopback stays direct.
 */
function egressProxyEnv(): string[] {
  const proxy = `http://127.0.0.1:${EGRESS_PROXY_PORT}`;
  const direct = "localhost,127.0.0.1,::1";
  return [
    `HTTPS_PROXY=${proxy}`,
    `https_proxy=${proxy}`,
    `HTTP_PROXY=${proxy}`,
    `http_proxy=${proxy}`,
    `NO_PROXY=${direct}`,
    `no_proxy=${direct}`,
  ];
}

export type RunSpecContext = {
  /** The host home folder, used only to refuse its sensitive folders. */
  homeDir: string;
  /** Host folders a bind mount may come from (and anything below them). */
  bindAllowList?: string[];
};

export type RunCommand = { argv: string[] };

const NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,62}$/;
const HOSTNAME = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;
const USER_NAME = /^[a-z_][a-z0-9_-]{0,31}$/;
const IMAGE = /^[A-Za-z0-9][A-Za-z0-9._\-/:@]*$/;
const LABEL_KEY = /^[a-z0-9]([a-z0-9._-]{0,62}[a-z0-9])?$/;
const LABEL_VALUE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const ENV_KEY = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;
const CREDENTIAL_KEY = /TOKEN|KEY|SECRET|PASSWORD|PASSWD|CREDENTIAL/i;
const SHARE_PREFIX = "herdr-world.";
/**
 * What the login server World starts for each connection needs (D11): to lock
 * its first step into an empty folder and then become the `box` account. The
 * container's user is never root, so its programs hold none of them; with
 * `no-new-privileges` they can't get one either. `entrypoint.sh` refuses to
 * run while it holds any.
 */
const LOGIN_CAPABILITIES = ["SETUID", "SETGID", "SYS_CHROOT"] as const;

/** Container folders a mount may never replace or reach into. */
const PROTECTED_TARGETS = ["/proc", "/sys", "/dev", "/tmp", "/run"];

/** Masked files live in the workspace volume, where the account's home is. */
const MASK_ROOT = "/workspace";

const DEFAULT_RUN_AS = { uid: 10001, gid: 10001 };
const DEFAULT_TMPFS_MB = 64;

/**
 * How much of the container's log each engine keeps: 20 MB. Neither caps it
 * by itself, and what runs inside decides how much is printed. Docker turns
 * over two files; Podman keeps one and has no `max-file`.
 */
const LOG_LIMIT: Record<ContainerEngineId, readonly string[]> = {
  docker: [
    "--log-driver=json-file",
    "--log-opt=max-size=10m",
    "--log-opt=max-file=2",
  ],
  podman: ["--log-driver=k8s-file", "--log-opt=max-size=20m"],
};

function refuse(message: string): never {
  throw new RunSpecError(message);
}

function checkText(
  label: string,
  value: string,
  pattern: RegExp,
  hint: string,
): void {
  if (typeof value !== "string" || !pattern.test(value))
    refuse(`${label} ${hint}.`);
}

function checkInt(
  label: string,
  value: number,
  min: number,
  max: number,
): void {
  if (!Number.isInteger(value) || value < min || value > max) {
    refuse(`${label} must be a whole number from ${min} to ${max}.`);
  }
}

/** A path with no shell/option surprises: absolute, normalised, no `..`. */
function checkAbsolutePath(label: string, value: string): string {
  if (typeof value !== "string" || value.length === 0 || value.length > 1024) {
    refuse(`${label} must be a path.`);
  }
  if (!value.startsWith("/")) refuse(`${label} must be an absolute path.`);
  if (/[\0\n\r,=]/.test(value))
    refuse(`${label} has a character a mount cannot carry.`);
  if (value.split("/").includes(".."))
    refuse(`${label} must not contain "..".`);
  return posix.normalize(value).replace(/(.)\/$/, "$1");
}

function isUnder(path: string, folder: string): boolean {
  return (
    path === folder || path.startsWith(folder === "/" ? "/" : `${folder}/`)
  );
}

/**
 * Whether a path would expose the home folder's hidden entries: it is one of
 * them or sits inside one, or it contains the home folder (and so all of
 * them). Every hidden entry in the home holds credentials or agent state
 * (keys, cloud and forge logins, agent settings). Both paths must be
 * absolute and normalised.
 */
export function exposesHomeSecrets(path: string, home: string): boolean {
  if (isUnder(home, path)) return true;
  return isUnder(path, home) && posix.relative(home, path).startsWith(".");
}

function checkImage(image: string): void {
  checkText("The image", image, IMAGE, "must be a plain image reference");
  if (image.length > 255 || image.includes("..") || image.includes("//")) {
    refuse("The image must be a plain image reference.");
  }
}

function checkBindSource(source: string, ctx: RunSpecContext): string {
  const path = checkAbsolutePath("A bind mount source", source);
  const home = checkAbsolutePath("The home folder", ctx.homeDir);
  if (exposesHomeSecrets(path, home))
    refuse("A bind mount may not expose the home folder's hidden folders.");
  const allowed = (ctx.bindAllowList ?? []).map((entry) =>
    checkAbsolutePath("An allow-listed folder", entry),
  );
  if (!allowed.some((entry) => isUnder(path, entry))) {
    refuse("A bind mount source must sit under a folder the sharer allowed.");
  }
  return path;
}

/** An empty read-only file over one file below the workspace. */
function maskArg(target: string): string {
  const path = checkAbsolutePath("A masked file", target);
  if (!isUnder(path, MASK_ROOT) || path === MASK_ROOT)
    refuse(`A masked file must be inside ${MASK_ROOT}.`);
  return `--mount=type=bind,src=/dev/null,dst=${path},readonly`;
}

function mountArg(mount: ShareMount, ctx: RunSpecContext): string {
  if (mount.kind !== "volume" && mount.kind !== "bind") {
    return refuse("A mount must be a named volume or an allowed bind mount.");
  }
  const target = checkAbsolutePath("A mount target", mount.target);
  if (
    target === "/" ||
    PROTECTED_TARGETS.some((folder) => isUnder(target, folder))
  )
    refuse(`A mount may not replace or reach into ${target}.`);
  if (mount.kind === "volume") {
    checkText(
      "A volume name",
      mount.volume,
      NAME,
      "must be a plain volume name",
    );
    const mode = mount.writable === false ? ",readonly" : "";
    return `--mount=type=volume,src=${mount.volume},dst=${target}${mode}`;
  }
  const source = checkBindSource(mount.source, ctx);
  const mode = mount.writable === true ? "" : ",readonly";
  return `--mount=type=bind,src=${source},dst=${target}${mode}`;
}

function checkEnv(env: Record<string, string>): string[] {
  const out: string[] = [];
  for (const [key, value] of Object.entries(env)) {
    checkText(
      "An environment name",
      key,
      ENV_KEY,
      "must be a plain variable name",
    );
    if (CREDENTIAL_KEY.test(key)) {
      refuse(
        `${key} looks like a credential; credentials never go in the container's definition.`,
      );
    }
    if (
      typeof value !== "string" ||
      /[\0\n\r]/.test(value) ||
      value.length > 1024
    ) {
      refuse(`The value of ${key} must be one short line.`);
    }
    if (looksLikeSecret(value)) {
      refuse(`The value of ${key} looks like a credential.`);
    }
    out.push(`--env=${key}=${value}`);
  }
  return out;
}

/** The login keys as one variable `pair-box-login` writes to its key file. */
function loginsEnv(logins: string[] | undefined): string[] {
  if (logins === undefined || logins.length === 0) return [];
  if (logins.length > MAX_SHARE_LOGINS)
    refuse(`A share takes at most ${MAX_SHARE_LOGINS} extra login keys.`);
  for (const key of logins)
    if (typeof key !== "string" || !LOGIN_KEY.test(key))
      refuse(
        "A login key must be one OpenSSH public key line (ed25519 or ECDSA).",
      );
  return [`--env=HERDR_SHARE_LOGINS=${logins.join("\n")}`];
}

function accessLabelsAndEnv(users: ShareUsers): {
  labels: string[];
  env: string[];
} {
  if (users.access === "shared-account") {
    checkText(
      "The account name",
      users.user,
      USER_NAME,
      "must be a plain user name",
    );
    return {
      labels: ["herdr-world.access=shared-account"],
      env: [
        `--env=HERDR_SHARE_ACCESS=shared-account`,
        `--env=HERDR_SHARE_USERS=${users.user}`,
      ],
    };
  }
  if (users.access === "per-person") {
    if (
      !Array.isArray(users.people) ||
      users.people.length < 1 ||
      users.people.length > 8
    ) {
      refuse("A per-person share needs from 1 to 8 people.");
    }
    for (const person of users.people) {
      checkText(
        "A person's user name",
        person,
        USER_NAME,
        "must be a plain user name",
      );
    }
    if (new Set(users.people).size !== users.people.length) {
      refuse("A per-person share lists each person once.");
    }
    return {
      labels: ["herdr-world.access=per-person"],
      env: [
        `--env=HERDR_SHARE_ACCESS=per-person`,
        `--env=HERDR_SHARE_USERS=${users.people.join(",")}`,
      ],
    };
  }
  return refuse("The access mode must be shared-account or per-person.");
}

export function buildRunCommand(
  spec: ShareRunSpec,
  ctx: RunSpecContext,
): RunCommand {
  if (spec.engine !== "docker" && spec.engine !== "podman")
    refuse("The engine must be Docker or Podman.");
  checkText(
    "The container name",
    spec.name,
    NAME,
    "must be 1 to 63 letters, digits, dots, dashes or underscores",
  );
  checkImage(spec.image);
  checkText(
    "The hostname",
    spec.hostname,
    HOSTNAME,
    "must be a lowercase DNS label",
  );
  checkText("The share id", spec.shareId, LABEL_VALUE, "must be a plain id");
  const workdir = checkAbsolutePath("The working folder", spec.workdir);

  const runAs = spec.runAs ?? DEFAULT_RUN_AS;
  checkInt("The user id", runAs.uid, 1, 2_000_000_000);
  checkInt("The group id", runAs.gid, 1, 2_000_000_000);

  checkInt("Memory", spec.limits.memoryMb, 64, 262_144);
  checkInt("Processes", spec.limits.pids, 16, 65_536);
  if (
    !Number.isFinite(spec.limits.cpus) ||
    spec.limits.cpus < 0.25 ||
    spec.limits.cpus > 64
  ) {
    refuse("CPUs must be from 0.25 to 64.");
  }
  const tmpfsMb = spec.tmpfsMb ?? DEFAULT_TMPFS_MB;
  checkInt("The temporary folder size", tmpfsMb, 8, 4096);

  if (spec.podmanKeepId && spec.engine !== "podman")
    refuse("keep-id belongs to Podman only.");

  const labels: string[] = [`herdr-world.share=${spec.shareId}`];
  for (const [key, value] of Object.entries(spec.labels ?? {})) {
    checkText("A label name", key, LABEL_KEY, "must be a plain label name");
    if (key.startsWith(SHARE_PREFIX))
      refuse(`The ${SHARE_PREFIX} label names belong to World.`);
    checkText(
      `The label ${key}`,
      value,
      LABEL_VALUE,
      "must have a plain value",
    );
    labels.push(`${key}=${value}`);
  }
  const access = accessLabelsAndEnv(spec.users);
  labels.push(...access.labels);
  const network = spec.network ?? "none";
  if (network !== "none" && network !== "internet")
    refuse("The network must be none or internet.");
  if (network === "internet") labels.push(`${NETWORK_LABEL}=internet`);

  const mounts = [
    ...spec.mounts.map((mount) => mountArg(mount, ctx)),
    ...(spec.maskFiles ?? []).map(maskArg),
  ];
  const env = checkEnv(spec.env ?? {});

  const argv: string[] = [
    spec.engine,
    "run",
    "--detach",
    "--init",
    `--name=${spec.name}`,
    `--hostname=${spec.hostname}`,
    `--workdir=${workdir}`,
    `--user=${runAs.uid}:${runAs.gid}`,
    "--cap-drop=ALL",
    ...LOGIN_CAPABILITIES.map((cap) => `--cap-add=${cap}`),
    "--security-opt=no-new-privileges",
    "--read-only",
    `--tmpfs=/tmp:rw,nosuid,nodev,size=${tmpfsMb}m,mode=1777`,
    // Root's alone: the login keys sshd reads are here (`share-keys.ts`).
    `--tmpfs=/run:rw,nosuid,nodev,size=${tmpfsMb}m,uid=0,gid=0,mode=0755`,
    `--pids-limit=${spec.limits.pids}`,
    `--memory=${spec.limits.memoryMb}m`,
    `--memory-swap=${spec.limits.memoryMb}m`,
    `--cpus=${spec.limits.cpus}`,
    "--ipc=private",
    // World reaches it only through the engine; nothing else needs a
    // network. Internet access, when chosen, is World's relay (D11).
    "--network=none",
    ...LOG_LIMIT[spec.engine],
  ];
  if (spec.engine === "podman" && spec.podmanKeepId)
    argv.push("--userns=keep-id");
  for (const label of labels) argv.push(`--label=${label}`);
  argv.push(
    ...access.env,
    ...loginsEnv(spec.logins),
    ...(network === "internet"
      ? egressProxyEnv().map((line) => `--env=${line}`)
      : []),
    ...env,
    ...mounts,
    spec.image,
  );
  return { argv };
}

/** The protections every share container gets, as plain sentences for the share dialog. */
export function describeHardening(): string[] {
  return [
    "Everything people and agents run in the container runs as an ordinary user without any Linux privilege.",
    "A paid run goes on under the account of the person who started it, so the other person's programs can't use its model access.",
    "Only the login server World starts for each connection runs as the container's own root, with three privileges, to become that ordinary user and to keep the container's SSH host key from everyone who logs in.",
    "Programs inside cannot gain new privileges.",
    "The container's own files are read-only; only the workspace volume and small temporary folders can be written.",
    "It is not privileged, and shares no process or inter-process memory with your computer.",
    "Memory, processor time, the number of processes and the container's log are capped.",
    NO_DISK_LIMIT_NOTE,
    "Only the volumes and folders you allow are visible; your home folder's keys and agent settings never are.",
    "It has no network of its own. With Internet access chosen, World alone carries its programs' web connections to public addresses, and refuses this computer, its local network, its tailnet and every other private address.",
    "It opens no network port: World reaches its login through the container engine, with World's own key and any you added.",
    "The token a run uses never enters it: World makes that run's model calls from the computer of the person who started it.",
    "No password, key or token is written into the container's definition.",
    "The container is archived when the share ends, never removed automatically.",
  ];
}
