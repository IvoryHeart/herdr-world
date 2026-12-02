import { expect, test } from "bun:test";
import { cp, mkdir, mkdtemp, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createHash } from "node:crypto";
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

test("one synthetic feature adds an API, CLI and Town panel through generated indexes only", async () => {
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
    for (const directory of ["server/src", "shared", "web/src"])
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
    await symlink(
      resolve("web/node_modules"),
      join(source, "web/node_modules"),
      "junction",
    );
    const files = new Bun.Glob("{server,web}/src/**/*.{ts,tsx}");
    const before = new Map(
      await Promise.all(
        [...files.scanSync({ cwd: source })].map(
          async (path) =>
            [
              path,
              createHash("sha256")
                .update(
                  new Uint8Array(
                    await Bun.file(join(source, path)).arrayBuffer(),
                  ),
                )
                .digest("hex"),
            ] as const,
        ),
      ),
    );
    await Bun.write(
      join(source, "server/src/features/compile-probe/register.ts"),
      `
      import { defineFeature, featureKey } from "../contract";
      import { declare, object, policies, result } from "../../verbs/declaration";
      export const key = featureKey<{ read(): string }>("compile-probe");
      export const feature = defineFeature({ id: key, capability: "probe", requires: [],
        verbs: [declare("cli", "feature probe", object(), result, "read", policies({ cli_verified: "allow", cli_unverified: "allow" }), [], [])],
        create: () => ({ api: { read: () => "server-feature" }, rpc: {} }) });
    `,
    );
    await Bun.write(
      join(source, "web/src/features/compile-probe/mount.tsx"),
      `
      import { createElement } from "react";
      export const id = "compile-probe", slot = "stage", order = 0;
      export const Host = ({ world }) => createElement("aside", { "data-feature": id }, world.label);
    `,
    );
    await Bun.write(
      join(source, "server/src/features/compile-probe/cli.ts"),
      `import { key } from "./register";
       export const cli = [{
        command: { name: "feature-probe", summary: "probe", help: () => "cli-feature", run: async (args, context) => { context.log(args.join(" ")); return 7; } },
        handlers: { "feature probe": ({ get }) => ({ value: get(key).read() }) }
      }];`,
    );
    await features(source);
    const changed = [];
    for (const [path, hash] of before) {
      if (
        createHash("sha256")
          .update(
            new Uint8Array(await Bun.file(join(source, path)).arrayBuffer()),
          )
          .digest("hex") !== hash
      )
        changed.push(path);
    }
    expect(changed.sort()).toEqual([
      "server/src/features/cli.gen.ts",
      "server/src/features/index.gen.ts",
      "web/src/features/index.gen.ts",
    ]);
    const entry = join(source, "web/probe.ts");
    await Bun.write(
      entry,
      `import { feature_testing_probe } from "../server/src/features/index.gen";
       import { composeFeatures } from "../server/src/features/compose";
       import { testFeatureKernel } from "../server/src/testing/features";
       import { createWorldCli } from "../server/src/world/world-cli";
       import { createTestCli } from "../server/src/cli/test-context";
       import { cliCommands, runCli } from "../server/src/cli/index";
       import { WORLD_CLI_COMMANDS } from "../server/src/world/world-cli-protocol";
       const cli = cliCommands().find((command) => command.name === "feature-probe");
       if (!cli || !WORLD_CLI_COMMANDS.includes("feature probe")) throw new Error("CLI discovery failed");
       const composed = composeFeatures(testFeatureKernel());
       const endpoint = createWorldCli({ now: () => 0, hosts: () => [], features: (key) => composed.get(key) });
       const reply = await endpoint.handle({ command: "feature probe" }, null);
       if (!reply.ok || reply.result.value !== "server-feature") throw new Error("API dispatch failed: " + JSON.stringify(reply));
       const context = createTestCli();
       try {
         if (await runCli(["feature-probe", "argument"], context.context) !== 7 || context.output[0] !== "argument") throw new Error("CLI dispatch failed");
       } finally { context.cleanup(); }
       console.log(feature_testing_probe.register() + ":" + cli.help());`,
    );
    expect(command([bun, "run", entry])).toBe("server-feature:cli-feature");
    const townEntry = join(source, "web/town-probe.ts");
    await Bun.write(
      townEntry,
      `
      import { createElement } from "react";
      import { renderToStaticMarkup } from "react-dom/server";
      import { FeatureHosts } from "./src/features/FeatureHosts";
      const world = { label: "town-feature", hosts: [] };
      const panel = renderToStaticMarkup(createElement(FeatureHosts, { slot: "stage", world, aggregate: world }));
      if (!panel.includes('<aside data-feature="compile-probe">town-feature</aside>')) throw new Error("Town discovery failed");
      console.log("town-feature");
    `,
    );
    expect(command([bun, "run", townEntry])).toBe("town-feature");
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
