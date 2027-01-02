/**
 * Test hosts on this computer that stand in for another host's runtime:
 * a Herdr-TUI-only host whose "SSH" runs each line with `sh -c`, and a
 * herdr-core host whose `file.read`, `file.write` and argv `machine.exec`
 * behave as hc's do. Both take the host's own environment (its HOME).
 */
import { readFile, writeFile } from "node:fs/promises";
import { CoreRpcError } from "../../herdr-core/errors";
import { commandHostShell, coreHostShell, type HostShell } from "../host";

type Environment = Record<string, string>;

async function spawn(argv: string[], env: Environment, input?: Buffer) {
  let proc: ReturnType<typeof Bun.spawn>;
  try {
    proc = Bun.spawn(argv, {
      env: { PATH: process.env.PATH ?? "/usr/bin:/bin", ...env },
      stdin: input ?? "ignore",
      stdout: "pipe",
      stderr: "pipe",
    });
  } catch {
    return null;
  }
  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout as ReadableStream).arrayBuffer(),
    new Response(proc.stderr as ReadableStream).text(),
    proc.exited,
  ]);
  return { code, stdout: Buffer.from(stdout), stderr };
}

/** A Herdr-TUI-only host: every line it was sent is kept in `lines`. */
export function shTestHost(
  env: Environment,
  run?: (line: string, input?: Buffer) => ReturnType<typeof spawn>,
) {
  const lines: string[] = [];
  let spawned = 0;
  const shell = commandHostShell({
    windows: false,
    run: async (line, _timeoutMs, input) => {
      lines.push(line);
      if (run) return (await run(line, input))!;
      spawned++;
      return (await spawn(["sh", "-c", line], env, input))!;
    },
  });
  return {
    shell,
    lines,
    get spawned() {
      return spawned;
    },
  };
}

/**
 * World's own computer: its environment is the given one, and every program
 * it starts is kept in `programs`, so a read can be shown to start none.
 */
export function ownComputerTestHost(env: Environment) {
  const programs: string[][] = [];
  const shell: HostShell = {
    route: "command",
    windows: false,
    async exec(argv, _timeoutMs, input) {
      programs.push(argv);
      return (await spawn(argv, env, input))!;
    },
    variables: async (names) =>
      Object.fromEntries(names.map((name) => [name, env[name]])),
  };
  return { shell, programs };
}

/** hc's host-file methods, as World calls them through `hostFiles`. */
export function coreTestFiles(env: Environment) {
  const argvs: string[][] = [];
  return {
    argvs,
    async hostFiles(method: string, params: Record<string, unknown>) {
      if (method === "machine.exec") {
        const argv = params.argv as string[];
        argvs.push(argv);
        const input =
          typeof params.input === "string"
            ? Buffer.from(params.input, "base64")
            : undefined;
        const result = await spawn(
          argv,
          { ...env, ...(params.env as Environment) },
          input,
        );
        if (!result)
          throw new CoreRpcError("spawn failed", -32000, "spawn_failed");
        return {
          code: result.code,
          stdout: result.stdout.toString("base64"),
          stderr: Buffer.from(result.stderr).toString("base64"),
          timed_out: false,
          truncated: false,
        };
      }
      const path = params.path as string;
      if (method === "file.read") {
        let data: Buffer;
        try {
          data = await readFile(path);
        } catch (error) {
          if ((error as { code?: string }).code === "ENOENT")
            throw new CoreRpcError("not found", -32000, "not_found");
          throw new CoreRpcError("io", -32000, "io");
        }
        let text: string;
        try {
          text = new TextDecoder("utf-8", { fatal: true }).decode(data);
        } catch {
          throw new CoreRpcError("not text", -32000, "not_text");
        }
        const lines = text.split("\n").length;
        return { text, lines, last: lines };
      }
      if (method === "file.write") {
        await writeFile(path, Buffer.from(params.data as string, "base64"));
        return {};
      }
      throw new Error(`unexpected ${method}`);
    },
  };
}

export function coreTestHost(env: Environment): {
  shell: HostShell;
  argvs: string[][];
} {
  const core = coreTestFiles(env);
  return {
    shell: coreHostShell(core as Parameters<typeof coreHostShell>[0]),
    argvs: core.argvs,
  };
}
