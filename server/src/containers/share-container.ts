/**
 * What World derives from a share id (openspec share-world, D1 and D11): the
 * container's name, and how herdr-core inside the pair-box image is reached.
 * Nothing here is stored: a container host profile keeps only its engine and
 * share id, and every name, path and command comes from these functions, so
 * no person-supplied text reaches a container name or an SSH option.
 */
import type { ContainerEngineId } from "../../../shared/containerEngine";
import { SHARE_ID } from "../../../shared/containerShare";

/** Whether a value is a share id; the only check a share id gets. */
export function isShareId(value: unknown): value is string {
  return typeof value === "string" && SHARE_ID.test(value);
}

/** The container (and its workspace volume) a share runs in. */
export function shareContainerName(shareId: string): string {
  if (!isShareId(shareId)) throw new Error("invalid share id");
  return `herdr-world-share-${shareId}`;
}

/** What World says of another person's container when sharing isn't running. */
export const RECIPIENT_UNREACHABLE =
  "World can't open this container: another person shares it from their computer, and sharing isn't running here.";

/**
 * The pair-box image's fixed facts (containers/pair-box): the one account
 * every person logs in as in a shared-account share, where its herdr-core
 * session keeps its state, and how its sshd runs one login over stdin and
 * stdout with the config its entrypoint writes.
 */
export const PAIR_BOX = {
  account: "box",
  home: "/workspace/home",
  coreSession: "default",
  coreStateDir: "/workspace/state/herdr-core/default",
  hostPublicKey: "/workspace/ssh/ssh_host_ed25519_key.pub",
  /** The login keys sshd reads, on the in-memory `/run` (entrypoint.sh). */
  loginKeys: "/run/herdr-share/authorized_keys",
  sshdInetd: ["/usr/sbin/sshd", "-i", "-e", "-f", "/run/sshd_config"],
  /**
   * A search path of the image's root-owned folders only. The account's own
   * folders (`~/.local/bin`) are never on it: the other person writes them.
   */
  path: "/usr/local/bin:/usr/bin:/bin",
} as const;

/**
 * `argv` with a fixed, minimal environment and no shell rc file: what World
 * runs in a share container when the account's own files must not steer it
 * (a probe, the path a harness is found at). `/usr/bin/env -i` drops what
 * the session carried; `HOME` and `PATH` are the image's.
 */
export function pairBoxPlainArgv(argv: readonly string[]): string[] {
  return [
    "/usr/bin/env",
    "-i",
    `HOME=${PAIR_BOX.home}`,
    `PATH=${PAIR_BOX.path}`,
    ...argv,
  ];
}

/**
 * One command inside a running share container, as its `box` account: a
 * fixed argv, each element its own, with the container name derived from a
 * checked share id. `stdin` keeps standard input open (`exec -i`).
 */
export function shareExecArgv(
  engine: ContainerEngineId,
  shareId: string,
  command: readonly string[],
  stdin = false,
  containerId?: string,
): string[] {
  return [
    engine,
    "exec",
    ...(stdin ? ["-i"] : []),
    "-u",
    PAIR_BOX.account,
    // The engine's id, when the person chose that very container: a name
    // re-made since would not be reached.
    containerId ?? shareContainerName(shareId),
    ...command,
  ];
}

/** The engine command that opens one sshd login over its stdin and stdout. */
export function shareLoginArgv(
  engine: ContainerEngineId,
  shareId: string,
): string[] {
  return shareExecArgv(engine, shareId, PAIR_BOX.sshdInetd, true);
}

/** The engine command that prints the container's SSH host public key. */
export function shareHostKeyArgv(
  engine: ContainerEngineId,
  shareId: string,
): string[] {
  return shareExecArgv(engine, shareId, ["cat", "--", PAIR_BOX.hostPublicKey]);
}
