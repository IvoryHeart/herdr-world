import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CoreClient } from "../client";
import { resolveLocalCoreEndpoint } from "../endpoint";
import { CORE_PROTOCOL_GENERATION } from "../hello";
import { connectUnixStream } from "../stream";

/**
 * A real herdr-core under scratch HOME/XDG directories, for live checks and
 * captures. Its identity is synthetic (seeded `core.json`), so recorded
 * traffic names no real host. Linux only: cleanup finds every process whose
 * environment names this scratch state directory.
 */
export function scratchCoreBinary(): string | null {
  const bin = process.env.HERDR_CORE_BIN;
  return bin && process.platform === "linux" ? bin : null;
}

export class ScratchCore {
  readonly root: string;
  readonly env: Record<string, string>;
  readonly stateDir: string;
  private serve: ReturnType<typeof Bun.spawn> | null = null;

  constructor(
    readonly bin: string,
    options: { heartbeatMs?: number; coreId?: string } = {},
  ) {
    // Short: holder sockets must fit the OS limit.
    this.root = mkdtempSync(join(tmpdir(), "hcw-"));
    for (const dir of ["home", "run", "state", "config"])
      mkdirSync(join(this.root, dir), { recursive: true, mode: 0o700 });
    this.stateDir = join(this.root, "state", "herdr-core", "default");
    mkdirSync(this.stateDir, { recursive: true, mode: 0o700 });
    writeFileSync(
      join(this.stateDir, "core.json"),
      JSON.stringify({
        id: options.coreId ?? "c0ffee0000000001",
        name: "example-host",
      }),
    );
    this.env = {
      PATH: "/usr/bin:/bin",
      HOME: join(this.root, "home"),
      XDG_RUNTIME_DIR: join(this.root, "run"),
      XDG_STATE_HOME: join(this.root, "state"),
      XDG_CONFIG_HOME: join(this.root, "config"),
      SHELL: "/bin/sh",
      LANG: "C.UTF-8",
      HC_HEARTBEAT_MS: String(options.heartbeatMs ?? 300),
    };
  }

  /** Runs `serve` in the foreground: no autostart path is involved. */
  async start(): Promise<void> {
    this.serve = Bun.spawn([this.bin, "serve"], {
      env: this.env,
      cwd: this.env.HOME,
      stdout: "ignore",
      stderr: "ignore",
    });
    // Ready when core answers a hello on its socket.
    const startupDeadline = Date.now() + 5000;
    while (Date.now() < startupDeadline) {
      if (this.serve.exitCode !== null || this.serve.signalCode !== null)
        throw new Error("scratch core exited before hello");
      try {
        const client = await CoreClient.open(
          await connectUnixStream(resolveLocalCoreEndpoint(this.stateDir)),
        );
        client.close();
        return;
      } catch {
        await new Promise<void>((resolve) => setImmediate(resolve));
      }
    }
    throw new Error("scratch core did not start");
  }

  /** CLI calls run with this core's environment, in its scratch home. */
  async hc(...args: string[]): Promise<string> {
    const proc = Bun.spawn([this.bin, ...args], {
      env: this.env,
      cwd: this.env.HOME,
      stdout: "pipe",
      stderr: "pipe",
    });
    const [out, err, code] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);
    if (code !== 0) throw new Error(`hc ${args.join(" ")}: ${err || out}`);
    return out;
  }

  /**
   * One plain-mode JSON-RPC call on this core's socket, as another Herdr
   * client would make it. World itself never writes shared documents.
   */
  async rpc(method: string, params: unknown): Promise<unknown> {
    const path = readFileSync(join(this.stateDir, "core.lock"), "utf8").trim();
    let buffered = "";
    const { promise, resolve, reject } = Promise.withResolvers<unknown>();
    const socket = await Bun.connect({
      unix: path,
      socket: {
        data(_socket, chunk) {
          buffered += new TextDecoder().decode(chunk);
          for (const line of buffered.split("\n").slice(0, -1)) {
            const reply = JSON.parse(line) as {
              id?: number;
              result?: unknown;
              error?: { message?: string };
            };
            if (reply.id !== 1) continue;
            if (reply.error) reject(new Error(String(reply.error.message)));
            else resolve(reply.result);
          }
          buffered = buffered.slice(buffered.lastIndexOf("\n") + 1);
        },
        close: () => reject(new Error(`${method}: core closed`)),
        error: (_socket, error) => reject(error),
      },
    });
    const send = (id: number, m: string, p: unknown) =>
      socket.write(
        `${JSON.stringify({ jsonrpc: "2.0", id, method: m, params: p })}\n`,
      );
    send(0, "hello", { generation: CORE_PROTOCOL_GENERATION });
    send(1, method, params);
    try {
      return await promise;
    } finally {
      socket.end();
    }
  }

  /** Writes Herdr's shared document `name` at its current version. */
  async setDocument(name: string, value: unknown): Promise<number> {
    const current = (await this.rpc("doc.get", { name })) as {
      version: number;
    };
    const written = (await this.rpc("doc.set", {
      name,
      value,
      version: current.version,
    })) as { version: number };
    return written.version;
  }

  /** Every process carrying this scratch state in its environment. */
  pids(): number[] {
    const marker = `XDG_STATE_HOME=${this.env.XDG_STATE_HOME}`;
    const found: number[] = [];
    for (const entry of readdirSync("/proc")) {
      if (!/^\d+$/.test(entry) || Number(entry) === process.pid) continue;
      try {
        const env = readFileSync(`/proc/${entry}/environ`, "latin1").split(
          "\0",
        );
        if (env.includes(marker)) found.push(Number(entry));
      } catch {}
    }
    return found;
  }

  /** The serving core process (holders respawn one after a crash). */
  corePid(): number | null {
    for (const pid of this.pids()) {
      try {
        const argv = readFileSync(`/proc/${pid}/cmdline`, "latin1").split("\0");
        if (argv[1] === "serve") return pid;
      } catch {}
    }
    return null;
  }

  /** `kill -9` of the core only: holders keep programs and start a new core. */
  killCore(): number {
    const pid = this.corePid();
    if (!pid) throw new Error("no scratch core is serving");
    process.kill(pid, "SIGKILL");
    return pid;
  }

  /** Ends everything this scratch core started and removes its files. */
  async dispose(): Promise<void> {
    const cleanupDeadline = Date.now() + 5000;
    while (Date.now() < cleanupDeadline) {
      const pids = this.pids();
      if (pids.length === 0) break;
      for (const pid of pids) {
        try {
          process.kill(pid, "SIGKILL");
        } catch {}
      }
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
    this.serve = null;
    rmSync(this.root, { recursive: true, force: true });
  }
}
