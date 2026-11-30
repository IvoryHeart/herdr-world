import { expect, test } from "bun:test";
import { cp, mkdir, mkdtemp, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { features } from "./features";
import { feature_testing_probe } from "../server/src/features/index.gen";
import { feature_testing_probe as cli } from "../server/src/features/cli.gen";

test("discovery is sorted, order-insensitive, and rejects drift", async () => {
  const root = await mkdtemp(join(tmpdir(), "features-"));
  try {
    for (const [directory, file] of [
      ["server/src/features", "register.ts"],
      ["server/src/features", "cli.ts"],
      ["web/src/features", "mount.tsx"],
    ]) {
      for (const name of ["zebra", "nested/alpha"])
        await Bun.write(join(root, directory, name, file), "export {};\n");
      await Bun.write(join(root, directory, "ignored.ts"), "export {};\n");
    }
    await features(root);
    const cliIndex = Bun.file(join(root, "server/src/features/cli.gen.ts"));
    expect(await cliIndex.text()).toContain("nested/alpha/cli");
    expect(await cliIndex.text()).toContain("zebra/cli");
    const index = Bun.file(join(root, "server/src/features/index.gen.ts"));
    const lines = (await index.text()).trim().split("\n");
    expect(lines[1]).toContain("nested/alpha/register");
    expect(lines).toHaveLength(3);
    await Bun.write(index, lines.reverse().join("\n") + "\n");
    await features(root, true);
    await Bun.write(index, lines.slice(1).join("\n") + "\n");
    await expect(features(root, true)).rejects.toThrow("features:generate");
    await features(root);
    await Bun.write(
      join(root, "server/src/features/new/cli.ts"),
      "export {};\n",
    );
    await expect(features(root, true)).rejects.toThrow("cli.gen.ts is stale");
    await features(root);
    await Bun.write(
      join(root, "web/src/features/new/mount.tsx"),
      "export {};\n",
    );
    await expect(features(root, true)).rejects.toThrow("features:generate");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("committed index runs in Bun test, dev, and a binary without sources", async () => {
  expect(feature_testing_probe.register()).toBe("server-feature");
  expect(cli.cliProbe()).toBe("cli-feature");
  console.info("PASS bun test: server-feature");
  const root = await mkdtemp(join(tmpdir(), "feature-compile-"));
  const source = join(root, "source");
  const bun = process.execPath;
  const command = (args: string[]) => {
    const result = Bun.spawnSync(args, { cwd: root });
    expect(result.exitCode, result.stderr.toString()).toBe(0);
    return result.stdout.toString().trim();
  };
  try {
    // Production features can import service code and shared dependencies.
    for (const directory of ["server/src", "shared"])
      await cp(resolve(directory), join(source, directory), {
        recursive: true,
      });
    await mkdir(join(source, "scripts"), { recursive: true });
    for (const extension of ["sh", "ps1"])
      await cp(
        resolve(`scripts/herdr-core-install.${extension}`),
        join(source, `scripts/herdr-core-install.${extension}`),
      );
    await symlink(
      resolve("node_modules"),
      join(source, "node_modules"),
      "junction",
    );
    await symlink(
      resolve("server/node_modules"),
      join(source, "server/node_modules"),
      "junction",
    );
    await Bun.write(
      join(source, "server/src/features/compile-probe/cli.ts"),
      `export const cli = [{
        command: { name: "feature-probe", summary: "probe", help: () => "cli-feature", run: async () => 0 },
        handlers: { "feature probe": async () => ({}) }
      }];`,
    );
    await mkdir(join(source, "web/src/features"), { recursive: true });
    await features(source);
    const entry = join(source, "probe.ts");
    await Bun.write(
      entry,
      `import { feature_testing_probe } from "./server/src/features/index.gen";
       import { cliCommands } from "./server/src/cli/index";
       import { WORLD_CLI_COMMANDS } from "./server/src/world/world-cli-protocol";
       const cli = cliCommands().find((command) => command.name === "feature-probe");
       if (!cli || !WORLD_CLI_COMMANDS.includes("feature probe")) throw new Error("CLI discovery failed");
       console.log(feature_testing_probe.register() + ":" + cli.help());`,
    );
    expect(command([bun, "run", entry])).toBe("server-feature:cli-feature");
    console.info("PASS bun run: server-feature");
    const binary = join(
      root,
      process.platform === "win32" ? "probe.exe" : "probe",
    );
    const compile = [bun, "build", "--compile", "--minify", entry];
    command([...compile, "--outfile", binary]);
    await rm(source, { recursive: true });
    expect(command([binary])).toBe("server-feature:cli-feature");
    console.info("PASS compiled binary without sources: server-feature");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 60_000);
