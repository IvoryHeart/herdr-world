/**
 * herdr-core in a share container on this computer's engine (openspec
 * share-world, D1 and D11). World reaches it as it reaches a core on any SSH
 * host (`ssh-forward.ts`), with a route it derives entirely itself from the
 * profile's engine and share id:
 *
 * - the login runs through the engine, `<engine> exec -i … sshd -i`, so the
 *   container needs no network port;
 * - the host key is read through the engine on every connect and pinned in a
 *   known-hosts file inside the connection's own private runtime directory,
 *   so checking stays strict and the person's `~/.ssh/known_hosts` is never
 *   read or written;
 * - the login is the image's `box` account with the person's own SSH agent
 *   (`SSH_AUTH_SOCK`) or OpenSSH's default key files; World stores no key
 *   and no SSH option;
 * - the person's own SSH config is never read (`-F /dev/null`) and every
 *   forward the container could ask for is off on the client, because the
 *   container may rewrite its own sshd config (design D11): agent and X11
 *   forwarding are pinned off, a command clears every forward, and the
 *   socket forward is the one World asks for.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { CONTAINER_ENGINE_LABELS } from "../../../shared/containerEngine";
import {
  type ContainerCoreConnectionProfile,
  coreSessionPlace,
  refuseRecipientContainer,
} from "../connections/container-profile";
import { callEngine } from "../containers/engine-call";
import type { EngineRun } from "../containers/engines";
import {
  PAIR_BOX,
  shareContainerName,
  shareHostKeyArgv,
  shareLoginArgv,
} from "../containers/share-container";
import type { SshTunnelConfig, SshTunnelError } from "../terminal/ssh-tunnel";
import { boundedEngineRun, runBounded } from "../containers/bounded-run";
import { CoreUnavailableError } from "./errors";
import type { CoreTransport } from "./runtime";
import {
  type ForwardedCoreDependencies,
  forwardedCoreTransport,
  sshRouteConfig,
} from "./ssh-forward";

const HOST_KEY_TIMEOUT_MS = 10_000;
const LOCK_READ_TIMEOUT_MS = 20_000;
/** A core lock names one socket path; anything longer is not one. */
const LOCK_READ_LIMIT_BYTES = 64 * 1024;
/** One OpenSSH ed25519 public key line, as the image's entrypoint writes it. */
const HOST_KEY = /^(ssh-ed25519 [A-Za-z0-9+/]+={0,3})(?: [^\r\n]*)?\r?\n?$/;
/** What may stand in an option World builds: no space, quote, `%` or `~`. */
const PLAIN_WORD = /^[A-Za-z0-9._/-]+$/;
const KNOWN_HOSTS_FILE = "known_hosts";

/** @internal */
export type ContainerCoreTransportDependencies = ForwardedCoreDependencies & {
  createConfig?: (
    destination: string,
    profile: ContainerCoreConnectionProfile,
  ) => SshTunnelConfig;
  run?: EngineRun;
  writeKnownHosts?: (path: string, text: string) => void;
};

/** The login every share container takes: its `box` account at its own name. */
export function containerSshDestination(
  profile: ContainerCoreConnectionProfile,
): string {
  return `${PAIR_BOX.account}@${shareContainerName(profile.share_id)}`;
}

function plainWord(value: string): string {
  if (!PLAIN_WORD.test(value))
    throw new Error("a share container route holds only plain words");
  return value;
}

/**
 * The client-side pins that keep a share container's route to what World
 * asks for, whatever the container's sshd allows: no config file of the
 * person's (no `Host *` forwarding, `RemoteForward`, `ProxyJump` or
 * `SendEnv` from it), and no agent or X11 forwarding.
 * `PermitLocalCommand=no` comes with the non-interactive policy.
 * `PermitRemoteOpen` is not set: it needs OpenSSH 8.2 or later, and with no
 * config read there is no remote forward for it to restrict.
 */
const ISOLATED_ROUTE = [
  "-F",
  "/dev/null",
  "-o",
  "ForwardAgent=no",
  "-o",
  "ForwardX11=no",
] as const;

/**
 * Added to a share container command that needs no forward at all (the
 * core lock read). Never on the socket forward: `ClearAllForwardings` also
 * clears forwards given on the command line.
 */
const NO_FORWARDS = ["-o", "ClearAllForwardings=yes"] as const;

/**
 * @internal The SSH options of a share container's route: every one derived
 * from the profile's engine and share id and the World-owned known-hosts
 * file, with the person's SSH config left out and forwarding pinned off.
 * `StrictHostKeyChecking=yes` and `BatchMode=yes` come from the
 * non-interactive policy every World SSH command already carries.
 */
export function containerSshOptions(
  profile: ContainerCoreConnectionProfile,
  knownHostsFile: string,
): string[] {
  const proxy = shareLoginArgv(profile.container_engine, profile.share_id)
    .map(plainWord)
    .join(" ");
  return [
    ...ISOLATED_ROUTE,
    "-o",
    `ProxyCommand=${proxy}`,
    "-o",
    `HostKeyAlias=${shareContainerName(profile.share_id)}`,
    "-o",
    `UserKnownHostsFile=${plainWord(knownHostsFile)}`,
    "-o",
    "GlobalKnownHostsFile=/dev/null",
    "-o",
    "CheckHostIP=no",
    "-o",
    "UpdateHostKeys=no",
  ];
}

/** @internal The known-hosts line for a host key the engine printed, or a refusal. */
export function pinnedHostKeyLine(
  profile: ContainerCoreConnectionProfile,
  printed: string,
): string {
  const key = HOST_KEY.exec(printed)?.[1];
  if (!key)
    throw new CoreUnavailableError(
      "the shared container has no readable SSH host key",
    );
  return `${shareContainerName(profile.share_id)} ${key}\n`;
}

/** Reads the container's host key through its engine: the one trusted channel. */
async function readHostKey(
  profile: ContainerCoreConnectionProfile,
  run: EngineRun,
): Promise<string> {
  const engine = CONTAINER_ENGINE_LABELS[profile.container_engine];
  const outcome = await callEngine(
    run,
    shareHostKeyArgv(profile.container_engine, profile.share_id),
    HOST_KEY_TIMEOUT_MS,
  );
  if (outcome.kind === "ok") return outcome.stdout;
  if (outcome.kind === "missing")
    throw new CoreUnavailableError(`${engine} isn't installed here`);
  if (outcome.kind === "timeout")
    throw new CoreUnavailableError(`${engine} didn't answer in time`);
  throw new CoreUnavailableError(
    `the shared container ${shareContainerName(profile.share_id)} isn't running in ${engine}`,
  );
}

/** A share container's core: the SSH core flow over the route World derives. */
export function containerCoreTransport(
  profile: ContainerCoreConnectionProfile,
  options: {
    connectionId: string;
    onTunnelExit?: (error: SshTunnelError) => void;
  },
  dependencies: ContainerCoreTransportDependencies = {},
): CoreTransport<string> {
  const destination = containerSshDestination(profile);
  const config: SshTunnelConfig = {
    ...(
      dependencies.createConfig ??
      ((value: string, each: ContainerCoreConnectionProfile) =>
        sshRouteConfig(each.id, each.label, value, each.auto_connect))
    )(destination, profile),
    // A command master would carry none of the route's options.
    masterControlPath: undefined,
  };
  // Both reads print what the container wrote (its host key file, its
  // core lock through its own sshd), so both are capped.
  const run: EngineRun = dependencies.run ?? boundedEngineRun();
  const readRemote =
    dependencies.readRemote ??
    ((argv: string[]) =>
      runBounded(argv, {
        timeoutMs: LOCK_READ_TIMEOUT_MS,
        maxOutputBytes: LOCK_READ_LIMIT_BYTES,
      }));
  const writeKnownHosts =
    dependencies.writeKnownHosts ??
    ((path: string, text: string) =>
      writeFileSync(path, text, { mode: 0o600 }));
  const place = coreSessionPlace(profile);
  return forwardedCoreTransport(
    {
      destination,
      session: place.session,
      stateDir: place.stateDir,
      config,
      prepare: async (route) => {
        refuseRecipientContainer(profile);
        const directory = route.ownedRuntimeDirectory;
        if (!directory)
          throw new Error("a share container route needs its own directory");
        const knownHosts = join(directory, KNOWN_HOSTS_FILE);
        writeKnownHosts(
          knownHosts,
          pinnedHostKeyLine(profile, await readHostKey(profile, run)),
        );
        const tunnel = containerSshOptions(profile, knownHosts);
        return { tunnel, command: [...tunnel, ...NO_FORWARDS] };
      },
    },
    options,
    { ...dependencies, readRemote },
  );
}
