import fs from "node:fs";
import path from "node:path";
import { CoreRpcError } from "../herdr-core/errors";
import type {
  RunProcessWithCodeTimeout,
  RunProcessWithInputTimeout,
} from "../workspace/file-types";
import { coreHarnessRunner } from "./harness-access";
import { tuiHarnessRunner } from "./host-harnesses";

/** The standard tools World's commands use; nothing else is on the PATH. */
const TOOLS = [
  "env",
  "head",
  "dd",
  "printenv",
  "id",
  "realpath",
  "readlink",
  "find",
  "uname",
  "mkdir",
  "chmod",
  "cp",
  "mv",
  "rm",
];

const write = (file: string, text: string) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};

const b64 = (text: string) => Buffer.from(text).toString("base64");
type Refusal = { kind: string; message: string };
const refuse = (kind: string, message = kind): Refusal => ({ kind, message });

/**
 * A host with neither Bun nor Node, in a scratch `home`: `/bin/sh` and the
 * standard tools only. `codex` is the stand-in Codex's server list (false:
 * no Codex); `uname` replaces the host's system name.
 *
 * - `runner`: a Herdr TUI host's plain commands (`run` and `runInput` take
 *   the SSH or `sh` argv and run its last element, the command line, here).
 *   `lines` records every command line.
 * - `hostFiles`: herdr-core's `file.read`, `file.write` and `machine.exec`
 *   on the same host, with core's refusals (`not_found`, `io`,
 *   `spawn_failed`), and `coreFiles` the core runtime's port over it (its
 *   refusals as CoreRpcError); `core` is World's runner, and `calls` records
 *   each call's method and argv or path.
 */
export function shHost(
  home: string,
  options: { codex?: unknown[] | false; uname?: string } = {},
) {
  const bin = path.join(home, ".host-bin");
  fs.mkdirSync(bin, { recursive: true });
  for (const tool of TOOLS) {
    if (tool === "uname" && options.uname) continue;
    const found = Bun.which(tool);
    if (!found) throw new Error(`${tool} is not installed`);
    fs.symlinkSync(found, path.join(bin, tool));
  }
  const script = (name: string, body: string) => {
    write(path.join(bin, name), `#!/bin/sh\n${body}`);
    fs.chmodSync(path.join(bin, name), 0o755);
  };
  if (options.uname) script("uname", `echo ${options.uname}\n`);
  if (options.codex)
    script(
      "codex",
      `printf '%s\\n' '${JSON.stringify(options.codex).replaceAll("'", "'\\''")}'\n`,
    );
  const env = { HOME: home, PATH: bin };
  const lines: string[] = [];
  const argvs: string[][] = [];
  const spawn = async (
    argv: string[],
    input?: string | Buffer,
    cwd?: string,
  ) => {
    const child = Bun.spawn(argv, {
      env,
      ...(cwd ? { cwd } : {}),
      stdin: input === undefined ? "ignore" : Buffer.from(input),
      stdout: "pipe",
      stderr: "pipe",
    });
    const [stdout, stderr] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
    ]);
    return { code: await child.exited, stdout, stderr };
  };
  /** An SSH or `sh` argv: its command line runs here under `sh`. */
  const run: RunProcessWithCodeTimeout = async (argv) => {
    argvs.push(argv);
    lines.push(argv.at(-1) ?? "");
    return spawn(["/bin/sh", "-c", argv.at(-1) ?? ""]);
  };
  const runInput: RunProcessWithInputTimeout = async (argv, input) => {
    argvs.push(argv);
    lines.push(argv.at(-1) ?? "");
    return spawn(["/bin/sh", "-c", argv.at(-1) ?? ""], input);
  };
  const calls: { method: string; target: string | string[] }[] = [];
  /** Core's own file API on this host (core 0.1.23's refusals). */
  const hostFiles = async (
    method: "file.read" | "file.write" | "machine.exec",
    params: Record<string, unknown>,
  ): Promise<unknown> => {
    if (method === "machine.exec") {
      const argv = params.argv;
      if (!Array.isArray(argv) || !argv.every((a) => typeof a === "string"))
        throw refuse("usage");
      calls.push({ method, target: argv });
      const program = argv[0]!.includes("/")
        ? argv[0]!
        : Bun.which(argv[0]!, { PATH: env.PATH });
      const cwd = typeof params.cwd === "string" ? params.cwd : home;
      if (!program || !fs.existsSync(program) || !fs.existsSync(cwd))
        throw refuse("spawn_failed", `cannot start ${argv[0]}`);
      const input =
        typeof params.input === "string"
          ? Buffer.from(params.input, "base64")
          : undefined;
      const result = await spawn([program, ...argv.slice(1)], input, cwd);
      return {
        code: result.code,
        signal: null,
        stdout: b64(result.stdout),
        stderr: b64(result.stderr),
        truncated: false,
        timed_out: false,
        ms: 1,
      };
    }
    const file = String(params.path);
    calls.push({ method, target: file });
    if (method === "file.write") {
      try {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, Buffer.from(String(params.data), "base64"));
      } catch (error) {
        throw refuse("io", String(error));
      }
      return { path: file };
    }
    let text: string;
    try {
      text = fs.readFileSync(file, "utf8");
    } catch (error) {
      const code = (error as { code?: string }).code;
      throw code === "ENOENT" || code === "ENOTDIR"
        ? refuse("not_found", `${file}: not found`)
        : refuse("io", `${file}: ${code}`);
    }
    const count = text.split("\n").length;
    return { text, first: 1, last: count, lines: count };
  };
  /** The core runtime's `hostFiles`: core's refusals as CoreRpcError. */
  const coreFiles = {
    hostFiles: (
      method: "file.read" | "file.write" | "machine.exec",
      params: Record<string, unknown>,
    ) =>
      hostFiles(method, params).catch((refusal: Refusal) => {
        throw new CoreRpcError(refusal.message, -32000, refusal.kind);
      }),
  };
  return {
    env,
    lines,
    argvs,
    calls,
    run,
    runInput,
    hostFiles,
    runner: tuiHarnessRunner({ windows: false, run, runInput }),
    coreFiles,
    core: coreHarnessRunner(coreFiles, false),
  };
}
