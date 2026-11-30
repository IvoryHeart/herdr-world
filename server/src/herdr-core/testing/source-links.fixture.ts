import {
  mkdir,
  mkdtemp,
  realpath,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { coreWorld } from "./core-world";
import { createCoreHostRuntime } from "../host-runtime";
import { defaultGuiSettings } from "../../config/gui-settings";
import { callCoreHost } from "../../rpc/core-host";
import { runProcessWithCodeTimeout } from "../../utils/process-utils";

/** Isolated World/core read model, synthetic repos, no World server or real agents. */
export async function sourceLinksFixture() {
  const directory = await realpath(
    await mkdtemp(join(tmpdir(), "source-links-")),
  );
  const main = join(directory, "demo");
  const linked = join(main, ".agents/worktrees/topic");
  const sibling = join(directory, "reference");
  const run = async (...argv: string[]) => {
    const result = await runProcessWithCodeTimeout(argv, 8000);
    if (result.code) throw new Error(result.stderr);
  };
  const world = await coreWorld();
  let host: ReturnType<typeof createCoreHostRuntime> | undefined;
  try {
    await mkdir(main);
    await mkdir(sibling);
    await mkdir(join(sibling, "src"));
    await mkdir(join(main, "src"));
    await writeFile(
      join(main, "src/main.ts"),
      Array.from(
        { length: 40 },
        (_, i) => `const line${i + 1} = ${i + 1};`,
      ).join("\n"),
    );
    await writeFile(join(main, ".gitignore"), ".agents/\n");
    await writeFile(join(main, "main.ts"), "// main checkout\n");
    await run("git", "-C", main, "init", "-q", "-b", "main");
    await run("git", "-C", main, "add", ".");
    await run(
      "git",
      "-C",
      main,
      "-c",
      "user.name=Example",
      "-c",
      "user.email=dev@example.test",
      "commit",
      "-qm",
      "fixture",
    );
    await run("git", "-C", main, "worktree", "add", "-qb", "topic", linked);
    await run("git", "-C", sibling, "init", "-q", "-b", "main");
    const lines = (label: string) =>
      Array.from({ length: 40 }, (_, i) => `// ${label} line ${i + 1}`).join(
        "\n",
      );
    const paths = {
      linked: join(linked, "main.ts"),
      ignored: join(main, ".agents/notes.ts"),
      sibling: join(sibling, "src/main.ts"),
      missing: join(sibling, "missing.ts"),
    };
    for (const [kind, path] of Object.entries(paths))
      if (kind !== "missing") await writeFile(path, lines(kind));
    await symlink(sibling, join(main, "escape"));
    await world.connect();
    world.fake.create({
      name: "builder",
      argv: ["synthetic-agent"],
      cwd: main,
      keep: true,
    });
    await world.synchronize();
    const rows = await world.rows();
    const pane = rows.panes[0]!;
    const lease = world.lease();
    host = createCoreHostRuntime({
      lease,
      host: null,
      readSettings: async () => defaultGuiSettings(),
    });
    const call = (method: string, params: Record<string, unknown>) =>
      callCoreHost(host!, method, {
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
      linked,
      sibling,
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
