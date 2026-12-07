/**
 * The one process port copy-in runs through (openspec share-world, D3): a
 * fixed argv, never a shell string, bounded by a timeout and by how much
 * output it may print, with standard input from a file (a bundle streamed
 * into the container) or a short text (object ids for `git cat-file`).
 * Output is kept as bytes so blob sizes from git can be honoured exactly.
 */

export type CopyProcessOptions = {
  timeoutMs: number;
  /** Standard input: a local file's bytes or a text; closed when absent. */
  stdin?: { file: string } | { text: string };
  /** Output beyond this stops the process and fails the call. */
  maxOutputBytes?: number;
};

export type CopyProcessResult = {
  code: number;
  stdout: Uint8Array;
  stderr: string;
};

export type CopyProcess = (
  argv: readonly string[],
  options: CopyProcessOptions,
) => Promise<CopyProcessResult>;

const DEFAULT_MAX_OUTPUT_BYTES = 4 * 1024 * 1024;
const MAX_STDERR_BYTES = 64 * 1024;

/**
 * Its message ends the way `callEngine` recognizes a timeout, so an engine
 * call through this port is classified like any other.
 */
export class CopyProcessTimeout extends Error {
  constructor(command: string, timeoutMs: number) {
    super(`${command} timed out after ${timeoutMs}ms`);
    this.name = "CopyProcessTimeout";
  }
}

/**
 * Read a stream to its end, keeping at most `limit` bytes; past that the
 * rest is drained unkept (so the writer never blocks) and `onOverflow` runs
 * once.
 */
async function readBounded(
  stream: ReadableStream<Uint8Array>,
  limit: number,
  onOverflow: () => void = () => {},
): Promise<{ bytes: Uint8Array; overflow: boolean }> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  let overflow = false;
  for await (const chunk of stream) {
    size += chunk.byteLength;
    if (overflow) continue;
    if (size > limit) {
      overflow = true;
      chunks.length = 0;
      onOverflow();
      continue;
    }
    chunks.push(chunk);
  }
  return { bytes: Buffer.concat(chunks), overflow };
}

/** The native port: Bun's own spawn, killed at its timeout. */
export const spawnCopyProcess: CopyProcess = async (argv, options) => {
  const [command] = argv;
  if (!command) throw new Error("A copy-in command needs a program.");
  const stdin = !options.stdin
    ? "ignore"
    : "file" in options.stdin
      ? Bun.file(options.stdin.file)
      : Buffer.from(options.stdin.text);
  const proc = Bun.spawn([...argv], {
    stdin,
    stdout: "pipe",
    stderr: "pipe",
    timeout: options.timeoutMs,
    killSignal: "SIGKILL",
  });
  const limit = options.maxOutputBytes ?? DEFAULT_MAX_OUTPUT_BYTES;
  const [out, err, code] = await Promise.all([
    readBounded(proc.stdout, limit, () => proc.kill("SIGKILL")),
    readBounded(proc.stderr, MAX_STDERR_BYTES),
    proc.exited,
  ]);
  if (out.overflow)
    throw new Error(`${command} printed more than ${limit} bytes`);
  if (proc.signalCode !== null)
    throw new CopyProcessTimeout(command, options.timeoutMs);
  return {
    code,
    stdout: out.bytes,
    stderr: new TextDecoder().decode(err.bytes),
  };
};
