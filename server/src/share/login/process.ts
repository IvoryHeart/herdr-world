/**
 * The engine command that opens one login in the container, as a stream's
 * end (openspec share-world, D14). Its output is read and its input written
 * only as fast as the other side takes and gives them, and ending it kills
 * the engine's client, which closes the container's sshd login with it.
 */
import type { ByteEnd } from "./stream";

/** Starts a fixed argv; it throws when the program can't start. */
export type StartLogin = (argv: readonly string[]) => ByteEnd;

export const startLoginProcess: StartLogin = (argv) => {
  const child = Bun.spawn([...argv], {
    stdin: "pipe",
    stdout: "pipe",
    stderr: "ignore",
  });
  const output = child.stdout.getReader();
  return {
    read: async () => (await output.read()).value ?? null,
    async write(bytes) {
      child.stdin.write(bytes);
      await child.stdin.flush();
    },
    stop: () => child.kill("SIGKILL"),
    gone: child.exited.then(() => undefined),
  };
};
