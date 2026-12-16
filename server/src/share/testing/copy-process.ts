/**
 * A fake `CopyProcess` for copy-in tests: records every argv with its options
 * and answers through the test's own rule, so golden argv and failure paths
 * are checked without running git or a container engine.
 */
import { writeFile } from "node:fs/promises";
import type { CopyProcess, CopyProcessOptions } from "../copy-process";

type Answer = { code?: number; stdout?: string | Uint8Array; stderr?: string };

export type FakeCall = { argv: string[]; options: CopyProcessOptions };

export function fakeCopyProcess(
  answer: (
    argv: string[],
    options: CopyProcessOptions,
  ) => Answer | Promise<Answer> = () => ({}),
) {
  const calls: FakeCall[] = [];
  const process: CopyProcess = async (argv, options) => {
    const copy = [...argv];
    calls.push({ argv: copy, options });
    const reply = await answer(copy, options);
    const stdout = reply.stdout ?? "";
    const bytes =
      typeof stdout === "string" ? new TextEncoder().encode(stdout) : stdout;
    // Like the native port: output asked into a file goes there, created new.
    if (options.stdout)
      await writeFile(options.stdout.file, bytes, { flag: "wx", mode: 0o600 });
    return {
      code: reply.code ?? 0,
      stdout: options.stdout ? new Uint8Array() : bytes,
      stderr: reply.stderr ?? "",
    };
  };
  return { process, calls };
}

/**
 * The program and its first words after
 * `<engine> exec [-i] -u box <container> pair-box-exec`.
 */
export function insideCommand(argv: readonly string[]): string[] {
  const at = argv.indexOf("box");
  return at >= 0 ? argv.slice(at + 3) : [];
}
