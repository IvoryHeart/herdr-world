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
 * - the login is the image's `box` account with World's own key in World's
 *   own agent (`share/keys/world-keys.ts`), which World writes into the
 *   container's login keys before every connect; the person's agent and key
 *   files are never offered, and World stores no key and no SSH option;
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
  recipientShare,
} from "../connections/container-profile";
import { boundedEngineRun, runBounded } from "../containers/bounded-run";
import type { EngineRun } from "../containers/engines";
import { parseHostKey } from "../containers/public-keys";
import {
  PAIR_BOX,
  shareContainerName,
  shareLoginArgv,
} from "../containers/share-container";
import {
  type KeyRun,
  readShareHostKey,
  setWorldLogin,
} from "../containers/share-keys";
import { type WorldKeys, worldLoginOptions } from "../share/keys/world-keys";
import type { SshTunnelConfig, SshTunnelError } from "../terminal/ssh-tunnel";
import { CoreUnavailableError } from "./errors";
import type { CoreTransport } from "./runtime";
import {
  KNOWN_HOSTS_FILE,
  knownHostLine,
  plainWord,
  SharedRouteSlot,
  type SharedRoutes,
  shareRouteOptions,
  withoutForwards,
} from "./share-route";
import {
  type ForwardedCoreDependencies,
  forwardedCoreTransport,
  sshRouteConfig,
} from "./ssh-forward";

const LOCK_READ_TIMEOUT_MS = 20_000;
/** A core lock names one socket path; anything longer is not one. */
const LOCK_READ_LIMIT_BYTES = 64 * 1024;

/** @internal */
export type ContainerCoreTransportDependencies = ForwardedCoreDependencies & {
  /** The ways into containers other people share with this World. */
  routes?: SharedRoutes;
  createConfig?: (
    destination: string,
    profile: ContainerCoreConnectionProfile,
  ) => SshTunnelConfig;
  run?: EngineRun;
  writeKnownHosts?: (path: string, text: string) => void;
  /** World's own SSH key and agent, the only login a share container gets. */
  keys?: WorldKeys;
  /** Runs one engine command with standard input (World's key goes in so). */
  keyRun?: KeyRun;
};

/** The login every share container takes: its `box` account at its own name. */
export function containerSshDestination(
  profile: ContainerCoreConnectionProfile,
): string {
  return `${PAIR_BOX.account}@${shareContainerName(profile.share_id)}`;
}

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
  login: readonly string[],
): readonly string[] {
  const proxy = shareLoginArgv(
    profile.container_engine,
    profile.share_id,
    profile.container_id,
  )
    .map(plainWord)
    .join(" ");
  return shareRouteOptions(
    profile.share_id,
    [`ProxyCommand=${proxy}`],
    knownHostsFile,
    login,
  ).tunnel;
}

/** @internal The known-hosts line for a host key the engine printed, or a refusal. */
export function pinnedHostKeyLine(
  profile: ContainerCoreConnectionProfile,
  printed: string,
): string {
  const key = parseHostKey(printed);
  if (!key)
    throw new CoreUnavailableError(
      "the shared container has no readable SSH host key",
    );
  return knownHostLine(profile.share_id, key);
}

/** Reads the container's host key through its engine: the one trusted channel. */
async function readHostKey(
  profile: ContainerCoreConnectionProfile,
  run: EngineRun,
): Promise<string> {
  const engine = CONTAINER_ENGINE_LABELS[profile.container_engine];
  const outcome = await readShareHostKey(run, {
    engine: profile.container_engine,
    shareId: profile.share_id,
  });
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
        // Another person's container is never this computer's engine's.
        const shared = recipientShare(profile);
        if (shared)
          return (dependencies.routes ?? new SharedRouteSlot()).open(shared);
        const directory = route.ownedRuntimeDirectory;
        if (!directory)
          throw new Error("a share container route needs its own directory");
        const knownHosts = join(directory, KNOWN_HOSTS_FILE);
        writeKnownHosts(
          knownHosts,
          pinnedHostKeyLine(profile, await readHostKey(profile, run)),
        );
        const keys = dependencies.keys;
        if (!keys)
          throw new CoreUnavailableError(
            "World has no SSH key of its own here",
          );
        // Every connect: a restarted World has a new key, and a restarted
        // container has forgotten the last one.
        const admitted = await setWorldLogin(
          dependencies.keyRun ?? runBounded,
          {
            engine: profile.container_engine,
            shareId: profile.share_id,
            containerId: profile.container_id,
          },
          await keys.publicKey(),
        );
        if (!admitted)
          throw new CoreUnavailableError(
            `World couldn't let its own key into ${shareContainerName(profile.share_id)}`,
          );
        const tunnel = containerSshOptions(
          profile,
          knownHosts,
          await worldLoginOptions(keys, directory),
        );
        return { tunnel, command: withoutForwards(tunnel) };
      },
    },
    options,
    { ...dependencies, readRemote },
  );
}
