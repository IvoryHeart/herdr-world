/**
 * What a shared container's core host cannot do yet (openspec share-world,
 * gap 2 of task 1.2). Code that builds its own `ssh` command from a core
 * host's `destination` would dial a host that does not exist: the container
 * is reached through its engine. Such code runs through the host's own `run`
 * where it can; where it cannot it refuses with this one plain sentence, and
 * never falls back to this computer.
 */
import type { CoreHost } from "./host";

/** The one sentence a person reads when a feature has no container route yet. */
export const CONTAINER_UNSUPPORTED_MESSAGE =
  "Not available in a shared container yet.";

/** @internal A feature that needs its own SSH route was asked of a shared container. */
export class ContainerUnsupportedError extends Error {
  constructor() {
    super(CONTAINER_UNSUPPORTED_MESSAGE);
    this.name = "ContainerUnsupportedError";
  }
}

/** Whether a command's argv is an `ssh` invocation built from a destination. */
function isSshArgv(argv: readonly string[]): boolean {
  return argv[0] === "ssh";
}

/**
 * The argv itself, or a refusal when the host is a shared container and the
 * argv would dial its login name over SSH.
 */
export function refuseSshToContainer(
  host: Pick<CoreHost, "sharedContainer"> | null | undefined,
  argv: string[],
): string[] {
  if (host?.sharedContainer && isSshArgv(argv))
    throw new ContainerUnsupportedError();
  return argv;
}
