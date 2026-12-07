/**
 * What World derives from a share id (openspec share-world, D1 and D11): the
 * container's name, and how herdr-core inside the pair-box image is reached.
 * Nothing here is stored: a container host profile keeps only its engine and
 * share id, and every name, path and command comes from these functions, so
 * no person-supplied text reaches a container name or an SSH option.
 */
import type { ContainerEngineId } from "../../../shared/containerEngine";

/** A share id is a short lowercase slug, safe in a container and volume name. */
export const SHARE_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;

/** Whether a value is a share id; the only check a share id gets. */
export function isShareId(value: unknown): value is string {
  return typeof value === "string" && SHARE_ID.test(value);
}

/** The container (and its workspace volume) a share runs in. */
export function shareContainerName(shareId: string): string {
  if (!isShareId(shareId)) throw new Error("invalid share id");
  return `herdr-world-share-${shareId}`;
}

/**
 * The pair-box image's fixed facts (containers/pair-box): the one account
 * every person logs in as in a shared-account share, where its herdr-core
 * session keeps its state, and how its sshd runs one login over stdin and
 * stdout with the config its entrypoint writes.
 */
export const PAIR_BOX = {
  account: "box",
  coreSession: "default",
  coreStateDir: "/workspace/state/herdr-core/default",
  hostPublicKey: "/workspace/ssh/ssh_host_ed25519_key.pub",
  sshdInetd: ["/usr/sbin/sshd", "-i", "-e", "-f", "/run/sshd_config"],
} as const;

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
): string[] {
  return [
    engine,
    "exec",
    ...(stdin ? ["-i"] : []),
    "-u",
    PAIR_BOX.account,
    shareContainerName(shareId),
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
