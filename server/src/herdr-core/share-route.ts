/**
 * The SSH options every login to a share container carries (openspec
 * share-world, D11 and D14), whichever way its bytes travel: through this
 * computer's engine (`container-transport.ts`) or through the sharer's World
 * (`share/login/routes.ts`). World derives all of them; none is stored and
 * none comes from a person.
 */
import {
  RECIPIENT_UNREACHABLE,
  shareContainerName,
} from "../containers/share-container";
import type { RouteSshOptions } from "./ssh-forward";

/** What may stand in an option World builds: no space, quote, `%` or `~`. */
const PLAIN_WORD = /^[A-Za-z0-9._/-]+$/;

export const KNOWN_HOSTS_FILE = "known_hosts";

/** A word that can't end its option or be read as more than one. */
export function plainWord(value: string): string {
  if (!PLAIN_WORD.test(value))
    throw new Error("a share container route holds only plain words");
  return value;
}

/** The known-hosts line that pins one container's host key. */
export const knownHostLine = (shareId: string, key: string): string =>
  `${shareContainerName(shareId)} ${key}\n`;

/**
 * A route's options with every forward cleared, for a command that needs
 * none. Never on the socket forward: `ClearAllForwardings` also clears
 * forwards given on the command line.
 */
export const withoutForwards = (options: readonly string[]): string[] => [
  ...options,
  "-o",
  "ClearAllForwardings=yes",
];

/**
 * The client-side pins that keep a share container's route to what World
 * asks for, whatever the container's sshd allows: no config file of the
 * person's (no `Host *` forwarding, `RemoteForward`, `ProxyJump` or
 * `SendEnv` from it), no agent or X11 forwarding, and the host key checked
 * strictly against World's own known-hosts file.
 * `StrictHostKeyChecking=yes`, `BatchMode=yes` and `PermitLocalCommand=no`
 * come from the non-interactive policy every World SSH command carries.
 * `PermitRemoteOpen` is not set: it needs OpenSSH 8.2 or later, and with no
 * config read there is no remote forward for it to restrict. The login is
 * World's own key in World's own agent and nothing else (`login`): the
 * person's agent and key files are never offered to a share container.
 */
export function shareRouteOptions(
  shareId: string,
  /** How the bytes reach the container's sshd, as `Option=value`. */
  way: readonly string[],
  knownHostsFile: string,
  /** World's own agent and key, alone (`worldLoginOptions`). */
  login: readonly string[],
): RouteSshOptions {
  const tunnel = [
    "-F",
    "/dev/null",
    ...[
      "ForwardAgent=no",
      "ForwardX11=no",
      ...way,
      `HostKeyAlias=${shareContainerName(shareId)}`,
      `UserKnownHostsFile=${plainWord(knownHostsFile)}`,
      "GlobalKnownHostsFile=/dev/null",
      "CheckHostIP=no",
      "UpdateHostKeys=no",
      ...login,
    ].flatMap((option) => ["-o", option]),
  ];
  return { tunnel, command: withoutForwards(tunnel) };
}

/** The ways into containers other people share with this World. */
export type SharedRoutes = {
  /** The options that reach one, or a plain reason why it can't be reached. */
  open(uid: string): Promise<RouteSshOptions>;
};

/**
 * Where the transports find the shared routes: the sharing feature is
 * composed after them and fills it. Until then, and in a World without
 * sharing, another person's container can't be opened.
 */
export class SharedRouteSlot implements SharedRoutes {
  private routes: SharedRoutes | null = null;

  fill(routes: SharedRoutes): void {
    this.routes = routes;
  }

  open(uid: string): Promise<RouteSshOptions> {
    return this.routes
      ? this.routes.open(uid)
      : Promise.reject(new Error(RECIPIENT_UNREACHABLE));
  }
}
