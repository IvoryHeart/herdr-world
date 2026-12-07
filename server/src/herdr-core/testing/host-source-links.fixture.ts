import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { coreWorld } from "./core-world";
import { createCoreHostRuntime } from "../host-runtime";
import { defaultGuiSettings } from "../../config/gui-settings";
import { callCoreHost } from "../../rpc/core-host";

/**
 * An agent with no worktree: its working folder is a plain folder, not a git
 * checkout. Isolated World/core read model, synthetic files, no World server
 * or real agents (#1790).
 */
export async function hostSourceLinksFixture() {
  const directory = await realpath(
    await mkdtemp(join(tmpdir(), "host-source-links-")),
  );
  const main = join(directory, "scratch");
  const world = await coreWorld();
  try {
    await mkdir(main);
    const paths = {
      report: join(main, "report.ts"),
      clip: join(main, "clip.mp4"),
      data: join(main, "data.bin"),
      missing: join(main, "missing.ts"),
    };
    await writeFile(
      paths.report,
      Array.from({ length: 40 }, (_, i) => `// report line ${i + 1}`).join(
        "\n",
      ),
    );
    // Not a playable video: the viewer must explain and offer Download.
    await writeFile(paths.clip, new Uint8Array(4096).fill(7));
    await writeFile(paths.data, new Uint8Array([0, 1, 2, 0, 255, 0, 3, 0]));
    await world.connect();
    world.fake.create({
      name: "scratcher",
      argv: ["synthetic-agent"],
      cwd: main,
      keep: true,
    });
    await world.synchronize();
    const pane = (await world.rows()).panes[0]!;
    const lease = world.lease();
    const host = createCoreHostRuntime({
      lease,
      host: null,
      readSettings: async () => defaultGuiSettings(),
    });
    const call = (method: string, params: Record<string, unknown>) =>
      callCoreHost(host, method, {
        ...params,
        workspace_id: pane.workspace_id,
      });
    const observation = await call("agent_worktree.get", {
      subject: {
        connectionId: "box",
        generation: lease.generation,
        paneId: pane.pane_id,
        terminalId: pane.terminal_id,
        sessionFingerprint: null,
      },
    });
    return {
      main,
      paths,
      pane,
      observation,
      generation: lease.generation,
      call,
      async dispose() {
        await world.dispose();
        await rm(directory, { recursive: true, force: true });
      },
    };
  } catch (error) {
    await world.dispose();
    await rm(directory, { recursive: true, force: true });
    throw error;
  }
}
