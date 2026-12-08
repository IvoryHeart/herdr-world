/**
 * Commands whose output a share container writes (openspec share-world,
 * D11). The container is the other person's: anything it prints, through
 * its engine or its SSH login, is read with a byte cap, so a `yes` in a
 * file it controls ends that one call instead of filling World's memory.
 * The cap and the kill come from copy-in's process port
 * (`share/copy-process.ts`); this module only turns its bytes into text.
 */
import { type CopyProcess, spawnCopyProcess } from "../share/copy-process";
import type { EngineRun } from "./engines";

/** @internal The most World reads of one command's standard output from a container. */
export const SHARE_OUTPUT_LIMIT_BYTES = 1024 * 1024;

export type BoundedRunOptions = {
  timeoutMs: number;
  /** Standard input; closed when absent. */
  input?: string;
  /** Defaults to `SHARE_OUTPUT_LIMIT_BYTES`. */
  maxOutputBytes?: number;
};

export type BoundedRunResult = { code: number; stdout: string; stderr: string };

/**
 * Runs one fixed argv and returns its output as text. Past the cap the
 * process is killed and the call throws ("… printed more than N bytes");
 * at its timeout it throws the way `callEngine` recognizes a timeout.
 */
export async function runBounded(
  argv: readonly string[],
  options: BoundedRunOptions,
  process: CopyProcess = spawnCopyProcess,
): Promise<BoundedRunResult> {
  const result = await process(argv, {
    timeoutMs: options.timeoutMs,
    maxOutputBytes: options.maxOutputBytes ?? SHARE_OUTPUT_LIMIT_BYTES,
    ...(options.input !== undefined ? { stdin: { text: options.input } } : {}),
  });
  return {
    code: result.code,
    stdout: new TextDecoder().decode(result.stdout),
    stderr: result.stderr,
  };
}

/** An `EngineRun` for engine commands that print what a container wrote. */
export function boundedEngineRun(
  process: CopyProcess = spawnCopyProcess,
): EngineRun {
  return (argv, timeoutMs) => runBounded(argv, { timeoutMs }, process);
}
