import { expect, test } from "bun:test";
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { coreHarnessRunner } from "../agent/host-harnesses";
import { runtimeSessionFiles } from "../agent/runtime-session-files";
import { coreHostShell } from "../host-access/host";
import { createPublishedConversations } from "../service/world-agents";
import { createCoreUsageRuntime } from "../usage/core";
import { bindFolders } from "../world/harness-folders";
import { hostHarnessReader } from "../world/harness-watch";
import { readProcessClaim } from "../world/process-conversations";
import { coreFront } from "../world/runtime-fronts";
import { coreHarnessNames } from "./harness";
import { harnessSpec } from "../agent/harness-readiness";
import { launchCore, createCoreRoom } from "./operations";
import { deliverCore } from "./delivery";
import { coreRecipientToken } from "./recipient";
import { coreSpaceWorkspaceId } from "./room-identity";
import { connectedLive, until } from "./testing/live-world";
import { ScratchCore, scratchCoreBinary } from "./testing/scratch-core";

// A native, credential-free OSC 7501 stand-in, NOT a certification of the
// vendor harnesses. Each name exercises launch/status/foreground/delivery
// against the latest actual core. Transcript formats have separate fixtures.
const PROGRAM = `#include <stdio.h>
#include <string.h>
#include <unistd.h>
int main(int argc, char **argv) {
  const char *app = strrchr(argv[0], '/'); app = app ? app+1 : argv[0];
  setvbuf(stdout, NULL, _IONBF, 0);
  printf("\\033]7501;state=idle:app=%s\\033\\\\", app);
  char line[4096];
  while (fgets(line, sizeof(line), stdin)) {
    printf("\\033]7501;state=working:app=%s\\033\\\\", app);
    usleep(100000);
    // Claude/Codex report done for a result; idle means ready without one.
    const char *finished = strcmp(app,"claude")==0 || strcmp(app,"codex")==0 ? "done" : "idle";
    printf("\\033]7501;state=%s:app=%s\\033\\\\", strncmp(line,"question",8)==0 ? "blocked" : finished, app);
  }
  return 0;
}`;

function compileProbe(core: ScratchCore) {
  const source = join(core.root, "probe.c"),
    executable = join(core.root, "probe");
  writeFileSync(source, PROGRAM);
  const compile = Bun.spawnSync(["cc", source, "-o", executable]);
  expect(compile.exitCode).toBe(0);
  return executable;
}

const bin = scratchCoreBinary();
for (const name of coreHarnessNames())
  test.skipIf(!bin || !Bun.which("cc"))(
    `${name}: launch, native status and core delivery in isolation`,
    async () => {
      const core = new ScratchCore(bin!);
      let w: Awaited<ReturnType<typeof connectedLive>> | undefined;
      try {
        const executable = compileProbe(core);
        await core.start();
        w = await connectedLive(core.stateDir);
        const room = await createCoreRoom(
          w.lease(),
          w.topology,
          "Harnesses",
          core.root,
        );
        const elapsed: number[] = [];
        {
          const path = join(core.root, harnessSpec(name).binary);
          copyFileSync(executable, path);
          const result = await launchCore(
            w.lease(),
            {
              workspaceId: room.workspace_id,
              kind: name,
              label: name,
              text: "",
            },
            { topology: w.topology, resolveExecutable: async () => path },
          );
          expect({ harness: name, ...result }).toMatchObject({
            status: "started",
          });
          if (result.status !== "started") throw new Error("launch failed");
          const address = result.terminal_id;
          await until(
            () =>
              !!w!.record(address)?.foreground &&
              w!.record(address)?.reported === true,
          );
          const ready = (
            await w.lease().runtime.operations.listTerminals()
          ).panes?.find((pane) => pane.pane_id === address);
          expect(ready).toMatchObject({ agent: name, agent_status: "idle" });
          const nativeIdle = JSON.parse(
            await core.hc("get", "--json", address),
          );
          expect(nativeIdle.status.state).toBe("idle");
          const token = coreRecipientToken(
            w.lease().runtime.core.epoch!.coreId,
            w.record(address),
            w.lease().runtime.core.occupancy(address),
          )!;
          const start = performance.now();
          expect(
            await deliverCore(w.lease(), address, token, {
              kind: "message",
              text: "question",
            }),
          ).toMatchObject({ status: "sent" });
          await until(
            () =>
              (w!.record(address)?.status as { state?: string })?.state ===
              "blocked",
          );
          const nativeBlocked = JSON.parse(
            await core.hc("get", "--json", address),
          );
          expect(nativeBlocked.status.state).toBe("blocked");
          const rows = await w.lease().runtime.operations.listTerminals();
          expect(rows.panes).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                pane_id: address,
                agent: name,
                agent_status: "blocked",
              }),
            ]),
          );
          expect(
            await deliverCore(w.lease(), address, token, {
              kind: "answer",
              text: "finish",
            }),
          ).toMatchObject({ status: "sent" });
          const finished =
            name === "claude" || name === "codex" ? "done" : "idle";
          await until(
            () =>
              (w!.record(address)?.status as { state?: string })?.state ===
              finished,
          );
          const native = JSON.parse(await core.hc("get", "--json", address));
          expect(native.status.state).toBe(finished);
          expect(native.cwd).toBe(core.root);
          // A launch becomes a tab of the room's shared space, captioned.
          expect(native.labels).toEqual({
            "herdr.seen": "0",
            "herdr.space": expect.any(String),
            "herdr.tab": expect.any(String),
            where: `Harnesses / ${name}`,
          });
          expect(coreSpaceWorkspaceId(native.labels["herdr.space"])).toBe(
            room.workspace_id,
          );
          expect(
            (await w.lease().runtime.operations.listTerminals()).panes,
          ).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                pane_id: address,
                workspace_id: room.workspace_id,
                agent_status: "done",
              }),
            ]),
          );
          elapsed.push(performance.now() - start);
          await core.hc("kill", address);
        }
        elapsed.sort((a, b) => a - b);
        console.log(
          `${name} core message→blocked→answer→done: n=${elapsed.length}, median=${elapsed[Math.floor(elapsed.length / 2)]!.toFixed(0)}ms, max=${elapsed.at(-1)!.toFixed(0)}ms (includes core quiet/started waits)`,
        );
      } finally {
        if (w) {
          await w.stop();
          rmSync(w.root, { recursive: true, force: true });
        }
        await core.dispose();
      }
    },
    120_000,
  );

type LiveWorld = Awaited<ReturnType<typeof connectedLive>>;

function integration(core: ScratchCore, ...args: string[]) {
  // Fresh CLI processes must agree on the removal preference across syncs.
  const result = Bun.spawnSync(
    [
      process.execPath,
      join(import.meta.dir, "../index.ts"),
      "integration",
      ...args,
    ],
    { env: core.env, cwd: core.env.HOME },
  );
  expect(result.exitCode, result.stderr.toString()).toBe(0);
}

async function inventory(world: LiveWorld, kind: string) {
  const { runtime, connectionId, generation } = world.lease();
  // Run even the readiness script in the scratch home, through this core.
  const runner = coreHarnessRunner(runtime, false);
  const read = hostHarnessReader({
    tui: { has: () => false, readyRuntimeLease: () => null },
    core: () => ({
      manager: world.core.manager,
      host: () => ({
        windows: false,
        run: (script, timeout) => runner.exec(["sh", "-c", script], timeout),
      }),
    }),
  });
  const listed = (
    await read({ connection_id: connectionId, generation })
  )?.find((row) => row.harness === kind);
  if (!listed?.folders) throw new Error(`No configuration folders for ${kind}`);
  return { folders: listed.folders, skills: listed.skills };
}

async function dispose(core: ScratchCore, world?: LiveWorld) {
  try {
    if (world) {
      await world.stop();
      rmSync(world.root, { recursive: true, force: true });
    }
  } finally {
    await core.dispose();
  }
}

test.skipIf(!bin)(
  "configuration folders: sync respects removal even for a later sibling, then restores only the selected folder",
  async () => {
    const core = new ScratchCore(bin!);
    let world: LiveWorld | undefined;
    try {
      const config = (name: string) => {
        const root = join(core.env.HOME!, name);
        mkdirSync(join(root, "projects"), { recursive: true });
        writeFileSync(join(root, "settings.json"), "{}");
      };
      config(".claude");
      integration(core, "sync");
      await core.start();
      world = await connectedLive(core.stateDir);
      const skills = async () =>
        (await inventory(world!, "claude")).folders.map(
          ({ display, skill }) => [display, skill],
        );
      expect(await skills()).toEqual([["~/.claude", "installed"]]);
      integration(core, "uninstall", "claude");
      config(".claude_work");
      config(".claude_bak");
      integration(core, "sync");
      expect(await skills()).toEqual([
        ["~/.claude", "missing"],
        ["~/.claude_work", "missing"],
      ]);
      integration(core, "install", "claude", "--folder", "~/.claude_work");
      integration(core, "sync");
      expect(await skills()).toEqual([
        ["~/.claude", "missing"],
        ["~/.claude_work", "installed"],
      ]);
    } finally {
      await dispose(core, world);
    }
  },
  120_000,
);

test.skipIf(!bin || !Bun.which("cc"))(
  "configuration folders: a running Codex adds its own folder, shares one skill and keeps distinct limits",
  async () => {
    const core = new ScratchCore(bin!);
    let world: LiveWorld | undefined;
    try {
      const home = core.env.HOME!;
      const now = Date.parse("2026-11-01T12:00:00Z");
      const readings = [
        [".codex", 12],
        [".codex_work", 34],
        ["custom", 56],
      ] as const;
      for (const [dir, used] of readings) {
        const file = join(home, dir, "sessions/rollout-example.jsonl");
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(
          file,
          [
            JSON.stringify({
              type: "session_meta",
              payload: { id: "example-" + dir },
            }),
            JSON.stringify({
              timestamp: new Date(now - 1000).toISOString(),
              type: "event_msg",
              payload: {
                type: "token_count",
                info: null,
                rate_limits: {
                  limit_id: "codex",
                  primary: { used_percent: used, window_minutes: 300 },
                },
              },
            }),
          ].join("\n") + "\n",
        );
      }
      integration(core, "sync");
      // Only the foreground executable gets this override. The core and
      // World cannot find "custom" from a sibling scan or a login variable.
      const executable = join(home, "codex");
      copyFileSync(compileProbe(core), executable);
      const launcher = join(home, "bin/codex");
      mkdirSync(dirname(launcher));
      writeFileSync(
        launcher,
        `#!/bin/sh
case "$1" in
  login)
    if [ "$CODEX_HOME" = "$HOME/custom" ]; then echo 'Logged in using ChatGPT'
    else echo 'Not logged in'; exit 1; fi ;;
  mcp) echo '[]' ;;
  *) export CODEX_HOME="$HOME/custom"; exec "$HOME/codex" "$@" ;;
esac
`,
        { mode: 0o700 },
      );
      core.env.PATH = dirname(launcher) + ":" + core.env.PATH;
      await core.start();
      world = await connectedLive(core.stateDir);
      const before = await inventory(world, "codex");
      expect(before.folders.map((f) => [f.display, f.found_by])).toEqual([
        ["~/.codex", ["default"]],
        ["~/.codex_work", ["marker"]],
      ]);
      const lease = world.lease();
      const room = await createCoreRoom(
        lease,
        world.topology,
        "Folders",
        core.root,
      );
      const launched = await launchCore(
        lease,
        {
          workspaceId: room.workspace_id,
          kind: "codex",
          label: "codex",
          text: "",
        },
        { topology: world.topology, resolveExecutable: async () => launcher },
      );
      if (launched.status !== "started") throw new Error("launch failed");
      const address = launched.terminal_id;
      await until(() => {
        const record = world!.record(address);
        const foreground = record?.foreground as { argv?: string[] } | null;
        return (
          record?.reported === true && foreground?.argv?.[0] === executable
        );
      });
      const { runtime, connectionId, generation, isCurrent } = lease;
      const files = runtimeSessionFiles({
        shell: coreHostShell(runtime),
        now: () => now,
      });
      files.folderCache = bindFolders(
        runtime,
        connectionId,
        generation,
        () => now,
        isCurrent,
      );
      const claim = await readProcessClaim(
        coreFront(runtime.core, address),
        files,
        "codex",
        undefined,
        address,
      );
      const after = await inventory(world, "codex");
      expect(after.folders).toHaveLength(3);
      const custom = after.folders.find((f) => f.display === "~/custom");
      expect(custom).toMatchObject({ found_by: ["agent"], signed_in: "yes" });
      expect(claim.harness_folder).toBe(custom!.key);
      expect(after.folders.filter((f) => f.signed_in === "no")).toEqual(
        before.folders,
      );
      expect(after.skills.filter((s) => s.name === "herdr-world")).toEqual([
        { name: "herdr-world", source: "shared" },
      ]);
      const { usage } = createCoreUsageRuntime(
        lease,
        createPublishedConversations().port,
        true,
      );
      try {
        const { limits } = await usage([], now, isCurrent);
        expect(limits).toHaveLength(3);
        for (const [dir, used] of readings) {
          const folder = after.folders.find((f) => f.display === "~/" + dir);
          if (!folder) throw new Error(`Missing folder ${dir}`);
          expect(
            limits?.find((row) => row.folder?.key === folder.key),
          ).toMatchObject({
            harness: "codex",
            folder: { label: folder.label },
            windows: [{ used_percent: used }],
          });
        }
      } finally {
        await usage.close();
      }
    } finally {
      await dispose(core, world);
    }
  },
  120_000,
);
