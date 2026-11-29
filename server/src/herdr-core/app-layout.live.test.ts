import { expect, test } from "bun:test";
import { rmSync } from "node:fs";
import { AppDocument } from "./app-layout-edit";
import { migrateCoreAppLayout } from "./app-layout-migration";
import { createCoreRoom, launchCore, renameCoreRoom } from "./operations";
import { connectedLive } from "./testing/live-world";
import { until } from "./testing/events";
import { ScratchCore, scratchCoreBinary } from "./testing/scratch-core";
import { coreRunParams } from "./run-params";

const binary = scratchCoreBinary();
test.skipIf(!binary)(
  "isolated core: two launched tabs, Crew adoption, real CAS conflict and restart readback",
  async () => {
    const core = new ScratchCore(binary!);
    let world: Awaited<ReturnType<typeof connectedLive>> | undefined;
    try {
      await core.start();
      world = await connectedLive(core.stateDir);
      const w = world;
      const room = await createCoreRoom(w.lease(), w.topology, "Review");
      const launched: string[] = [];
      for (const label of ["Builder", "Reviewer"]) {
        const result = await launchCore(
          w.lease(),
          {
            workspaceId: room.workspace_id,
            kind: "codex",
            label,
            args: ["-c", "exec sleep 600"],
            text: "",
          },
          { topology: w.topology, resolveExecutable: async () => "/bin/sh" },
        );
        expect(result).toMatchObject({
          status: "started",
          placed: true,
          workspace_id: room.workspace_id,
        });
        if (!("terminal_id" in result)) throw new Error("launch failed");
        launched.push(result.terminal_id);
      }
      for (const tab of ["crew-1", "crew-2"])
        await core.rpc(
          "terminal.run",
          coreRunParams({
            argv: ["/bin/sh", "-c", "exec sleep 600"],
            keep: false,
            name: tab,
            labels: {
              "herdr.space": "crew",
              "herdr.tab": tab,
              where: "must not name a space",
            },
          }),
        );
      await until(
        () =>
          w
            .lease()
            .runtime.core.mirror.terminals()
            .filter((t) => t.state === "live").length === 4,
      );
      await migrateCoreAppLayout(w.lease(), w.topology);
      const read = async () =>
        (await core.rpc("doc.get", { name: "herdr-app" })) as {
          value: unknown;
          version: number;
        };
      const first = await read();
      const document = new AppDocument(first.value, first.version);
      expect(
        document.layout.spaces
          .find((s) => s.name === "Review")!
          .tabs.map((t) => t.name),
      ).toEqual(["Builder", "Reviewer"]);
      expect(
        document.layout.spaces
          .find((s) => s.id === "crew")!
          .tabs.map((t) => t.id),
      ).toEqual(["crew-1", "crew-2"]);
      for (const space of document.layout.spaces)
        for (const tab of space.tabs)
          for (const address of tab.terminals) {
            const record = await core.rpc("terminal.get", {
              terminal: address,
            });
            expect(record).toMatchObject({
              keep: true,
              labels: { "herdr.space": space.id, "herdr.tab": tab.id },
            });
          }
      // Another client changes only unrelated content between World's read and set.
      const runtime = w.lease().runtime;
      const write = runtime.documentWrite.bind(runtime);
      let conflicts = 0;
      runtime.documentWrite = async (fence, value, version) => {
        if (!conflicts++) {
          const concurrent = new AppDocument((await read()).value, version);
          concurrent.raw.futureEditor = { kept: true };
          concurrent.raw.spaces.push({
            id: "foreign",
            name: "External",
            tabs: [],
          });
          await core.setDocument("herdr-app", concurrent.raw);
        }
        return write(fence, value, version);
      };
      await renameCoreRoom(
        w.lease(),
        w.topology,
        room.workspace_id,
        "Review committed",
      );
      expect(conflicts).toBe(2);
      const committed = await read();
      expect(
        (committed.value as { futureEditor: unknown }).futureEditor,
      ).toEqual({ kept: true });
      const beforeRestart = JSON.stringify(committed.value);
      const generation = w.lease().generation;
      core.killCore();
      await until(
        () =>
          w.core.manager.status("core").generation > generation &&
          w.core.manager.status("core").state === "ready",
        15000,
      );
      await w.lease().runtime.appLayout.refresh();
      await migrateCoreAppLayout(w.lease(), w.topology);
      expect(JSON.stringify((await read()).value)).toBe(beforeRestart);
      for (const address of launched)
        expect(
          await core.rpc("terminal.get", { terminal: address }),
        ).toMatchObject({ address, keep: true, state: "live" });
    } finally {
      if (world) {
        await world.stop();
        rmSync(world.root, { recursive: true, force: true });
      }
      await core.dispose();
    }
  },
  30000,
);
