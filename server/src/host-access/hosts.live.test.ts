import { expect, test } from "bun:test";
import { watch } from "node:fs";
import {
  mkdir,
  mkdtemp,
  writeFile,
  readFile,
  lstat,
  stat,
  symlink,
  link,
  rm,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { randomUUID } from "node:crypto";
import { coreHostShell, commandHostShell } from "./host";
import { CoreClient } from "../herdr-core/client";
import { connectUnixStream } from "../herdr-core/stream";
import { HerdrClient } from "../terminal/herdr-client";
import { remoteMemoryFiles } from "../memory/files";
import { libraryCases, type LibraryHostFixture } from "../memory/library.cases";
import { runtimeSessionFiles } from "../agent/runtime-session-files";
import { mutateRemoteFile } from "../workspace/remote-files";
import { createAgentTabTitleReader } from "../connections/agent-tab-title";

/** A filesystem event, registered before starting the isolated runtime. */
function socketCreated(path: string) {
  const done = Promise.withResolvers<void>();
  const watcher = watch(dirname(path), (_event, name) => {
    if (name === path.slice(path.lastIndexOf("/") + 1)) {
      watcher.close();
      done.resolve();
    }
  });
  return { promise: done.promise, close: () => watcher.close() };
}

for (const runtime of ["herdr-core", "herdr"] as const)
  test(`${runtime} alone, plain sh, no interpreter: Library, Chat, moves and titles`, async () => {
    const root = await mkdtemp(join(tmpdir(), "wh-"));
    const name = `world-host-${randomUUID()}`;
    let core: CoreClient | undefined;
    let tui: HerdrClient | undefined;
    let waiting: ReturnType<typeof socketCreated> | undefined;
    const exec = async (argv: string[], input?: Buffer) => {
      const proc = Bun.spawn(
        ["docker", "exec", ...(input ? ["-i"] : []), name, ...argv],
        { stdin: input ?? "ignore", stdout: "pipe", stderr: "pipe" },
      );
      const [code, stdout, stderr] = await Promise.all([
        proc.exited,
        new Response(proc.stdout).arrayBuffer(),
        new Response(proc.stderr).text(),
      ]);
      return { code, stdout: Buffer.from(stdout), stderr };
    };
    const host: LibraryHostFixture = {
      root,
      async write(file, text) {
        await mkdir(dirname(file), { recursive: true });
        await writeFile(file, text);
      },
      async symlink(target, file) {
        await mkdir(dirname(file), { recursive: true });
        await symlink(target, file);
      },
      async hardlink(existing, file) {
        await mkdir(dirname(file), { recursive: true });
        await link(existing, file);
      },
      async text(file) {
        return readFile(file, "utf8").catch(() => null);
      },
      async isLink(file) {
        return (await lstat(file)).isSymbolicLink();
      },
      async mode(file) {
        return (await stat(file)).mode & 0o777;
      },
    };
    try {
      for (const folder of ["home", "run", "state", "config"])
        await mkdir(join(root, folder), { mode: 0o700 });
      const state = join(root, "state/herdr-core/crew-1765");
      await mkdir(state, { recursive: true, mode: 0o700 });
      await writeFile(
        join(state, "core.json"),
        JSON.stringify({ id: "c0ffee0000001765", name: "example-host" }),
      );
      const launch = Bun.spawn(
        [
          "docker",
          "run",
          "--detach",
          "--name",
          name,
          "--label",
          `world-host-run=${process.env.HERDR_LIVE_HOST_RUN ?? name}`,
          "--network",
          "none",
          "--user",
          `${process.getuid!()}:${process.getgid!()}`,
          "--volume",
          `${root}:${root}`,
          ...Object.entries({
            HOME: `${root}/home`,
            XDG_RUNTIME_DIR: `${root}/run`,
            XDG_STATE_HOME: `${root}/state`,
            XDG_CONFIG_HOME: `${root}/config`,
            HC_SESSION: "crew-1765",
            HERDR_SOCKET_PATH: `${root}/run/tui.sock`,
            HERDR_CLIENT_SOCKET_PATH: `${root}/run/tui-client.sock`,
          }).flatMap(([key, value]) => ["--env", `${key}=${value}`]),
          `world-test-host:${runtime}`,
        ],
        { stdout: "ignore", stderr: "pipe" },
      );
      const [code, stderr] = await Promise.all([
        launch.exited,
        new Response(launch.stderr).text(),
      ]);
      expect(code, stderr).toBe(0);
      const binaries = (await exec(["ls", "/usr/local/bin"])).stdout
        .toString()
        .trim()
        .split("\n");
      expect(binaries).toEqual([runtime]);
      for (const binary of [
        "bun",
        "node",
        "python",
        "python3",
        "herdr-world",
        runtime === "herdr" ? "herdr-core" : "herdr",
      ])
        expect((await exec(["which", binary])).code).not.toBe(0);
      if (runtime === "herdr-core") {
        const started = await exec([runtime, "server", "start"]);
        expect(started.code).toBe(0);
        const socket = (
          await readFile(join(state, "core.lock"), "utf8")
        ).trim();
        core = await CoreClient.open(await connectUnixStream(socket));
        expect(core.hello.core.id).toBe("c0ffee0000001765");
      } else {
        const folder = `${root}/config/herdr/sessions/crew-1765`;
        await mkdir(folder, { recursive: true });
        waiting = socketCreated(`${folder}/herdr.sock`);
        expect(
          (
            await exec([
              "sh",
              "-c",
              "herdr --session crew-1765 server >/dev/null 2>&1 &",
            ])
          ).code,
        ).toBe(0);
        await waiting.promise;
        tui = new HerdrClient(`${folder}/herdr.sock`);
        expect(await tui.call("ping")).toBeDefined();
      }
      const lines: string[] = [];
      const shell = core
        ? coreHostShell(core)
        : commandHostShell({
            windows: false,
            run: (line, _timeout, input) => {
              lines.push(line);
              return exec(["sh", "-c", line], input);
            },
          });
      await libraryCases(remoteMemoryFiles(shell), host);
      const transcript = join(root, "project/session.jsonl");
      await host.write(transcript, '{"type":"message","text":"hello"}\n');
      const files = runtimeSessionFiles({ shell, now: () => 0 });
      expect(await files.readText(transcript)).toContain("hello");
      expect((await files.statFile(transcript))?.size).toBeGreaterThan(0);
      await mkdir(join(root, "project/destination"));
      await mutateRemoteFile({
        shell,
        host: "example.invalid",
        rootPath: join(root, "project"),
        directory: "destination",
        name: "session.jsonl",
        path: "session.jsonl",
        runProcessWithCodeTimeout: async () => {
          throw new Error("unexpected SSH");
        },
      });
      expect(
        await host.text(join(root, "project/destination/session.jsonl")),
      ).toContain("hello");
      await host.write(
        join(root, "home/.gemini/antigravity-cli/annotations/example.pbtxt"),
        'title: "Runtime title"\n',
      );
      const title = createAgentTabTitleReader({
        shell,
        sshHost: "example.invalid",
        herdrCall: async () => ({
          agent: {
            agent: "agy",
            agent_session: { agent: "agy", kind: "id", value: "example" },
          },
        }),
        readSummary: async () => null,
        run: async () => {
          throw new Error("unexpected SSH");
        },
      });
      expect(await title("p1")).toBe("Runtime title");
      for (const line of lines) {
        expect(line).not.toContain("\n");
        expect(line).not.toMatch(/\b(?:python3?|bun|node|bash)\b/);
      }
    } finally {
      waiting?.close();
      core?.close();
      tui?.close();
      const stop = Bun.spawn(["docker", "rm", "--force", name], {
        stdout: "ignore",
        stderr: "ignore",
      });
      await stop.exited;
      await rm(root, { recursive: true, force: true });
    }
  }, 60_000);
