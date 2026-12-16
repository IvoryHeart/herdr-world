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

/**
 * The volume only a share's SSH host key is on. The dot keeps it apart from
 * every container and workspace: a share id holds none.
 */
export const shareHostKeyVolume = (shareId: string): string =>
  `${shareContainerName(shareId)}.key`;

/** What World says of another person's container when sharing isn't running. */
export const RECIPIENT_UNREACHABLE =
  "World can't open this container: another person shares it from their computer, and sharing isn't running here.";

/**
 * The pair-box image's fixed facts (containers/pair-box): the one account
 * every person logs in as in a shared-account share, where its herdr-core
 * session keeps its state, and how its sshd runs one login over stdin and
 * stdout. The sshd config is a file of the read-only image; the host key is
 * on a volume only the container's root may open, and the login keys on its
 * root-owned in-memory `/run`, so `box` can change none of them (D11).
 */
export const PAIR_BOX = {
  /** The account both people share: herdr-core, terminals and logins. */
  account: "box",
  /**
   * The accounts a person's own paid run goes on under (D17): the sharer's
   * through the engine, the other person's through their own login. Neither
   * is box, so the other person's programs can't reach the run's relay.
   */
  runAccounts: { owner: "sharer", recipient: "guest" },
  /**
   * Every ordinary command goes through it: it drops and checks every Linux
   * privilege before it becomes the command (R3-11).
   */
  exec: "/usr/local/bin/pair-box-exec",
  home: "/workspace/home",
  coreSession: "default",
  coreStateDir: "/workspace/state/herdr-core/default",
  /** Where the host key's own volume is mounted: root's alone. */
  hostKeyDir: "/etc/herdr-share/login",
  hostPublicKey: "/etc/herdr-share/login/ssh_host_ed25519_key.pub",
  /** The login keys sshd reads, on the in-memory `/run`. */
  loginKeys: "/run/herdr-share/authorized_keys",
  /**
   * The image's own root-owned program every command run as root goes
   * through: it makes the host key and the login key file where they are
   * missing, then becomes the command given.
   */
  login: "/usr/local/sbin/pair-box-login",
  sshdInetd: [
    "/usr/sbin/sshd",
    "-i",
    "-e",
    "-f",
    "/etc/herdr-share/sshd_config",
  ],
  /** Carries a run's model calls to World (containers/pair-box/model-relay.mjs.txt). */
  modelRelay: [
    "/usr/local/bin/node",
    "/usr/local/lib/pair-box/model-relay.mjs",
  ],
  /** What a run's terminal in herdr-core shows: the run's output. */
  runView: ["/usr/local/bin/node", "/usr/local/lib/pair-box/run-view.mjs"],
  /** Where a run's view socket is: the relay makes it, World checks it. */
  runViewPath: /^\/tmp\/pair-box-view-[A-Za-z0-9]{6}\/view\.sock$/,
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

/** The accounts an ordinary command may run as; never root. */
export type PairBoxAccount =
  | typeof PAIR_BOX.account
  | (typeof PAIR_BOX.runAccounts)[keyof typeof PAIR_BOX.runAccounts];

/**
 * One command inside a running share container, as its `box` account (or
 * the sharer's run account): a fixed argv, each element its own, with the
 * container name derived from a checked share id, through the image's
 * `pair-box-exec`, which refuses to start it while it would hold a Linux
 * privilege. `stdin` keeps standard input open (`exec -i`).
 */
export function shareExecArgv(
  engine: ContainerEngineId,
  shareId: string,
  command: readonly string[],
  stdin = false,
  containerId?: string,
  account: PairBoxAccount = PAIR_BOX.account,
): string[] {
  return [
    engine,
    "exec",
    ...(stdin ? ["-i"] : []),
    "-u",
    account,
    // The engine's id, when the person chose that very container: a name
    // re-made since would not be reached.
    containerId ?? shareContainerName(shareId),
    PAIR_BOX.exec,
    ...command,
  ];
}

/**
 * One command in a running share container as its root, through the image's
 * `pair-box-login`. Only for what `box` must not be able to change: the
 * login server, its host key and its login keys. The command is always fixed
 * here; nothing a person or the container says becomes part of it.
 */
export function shareRootArgv(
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
    // Not the workspace, which box could shut root out of.
    "-w",
    "/",
    "-u",
    "0",
    containerId ?? shareContainerName(shareId),
    PAIR_BOX.login,
    ...command,
  ];
}

/** The engine command that opens one sshd login over its stdin and stdout. */
export function shareLoginArgv(
  engine: ContainerEngineId,
  shareId: string,
  containerId?: string,
): string[] {
  return shareRootArgv(engine, shareId, PAIR_BOX.sshdInetd, true, containerId);
}

/** The engine command that prints the container's SSH host public key. */
export function shareHostKeyArgv(
  engine: ContainerEngineId,
  shareId: string,
): string[] {
  return shareRootArgv(engine, shareId, [
    "/bin/cat",
    "--",
    PAIR_BOX.hostPublicKey,
  ]);
}
