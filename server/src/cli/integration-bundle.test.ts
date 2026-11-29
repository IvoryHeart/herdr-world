import { afterEach, expect, test } from "bun:test";
import {
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { TOWN_MASTER_SKILL } from "./town-master-skill";
import { runCli } from "./index";
import {
  TOWN_MASTER_SKILL_VERSION,
  worldIntegrationStatus,
} from "./integration";
import { createTestCli, type TestCli } from "./test-context";

let cli: TestCli;
afterEach(() => cli?.cleanup());
const names = ["herdr-world", "town-master"] as const;
const file = (name: string) =>
  join(cli.home, ".agents/skills", name, "SKILL.md");

test("both skills round trip, including the Town master guide and shared readers", async () => {
  cli = createTestCli();
  mkdirSync(join(cli.home, ".codex"));
  expect(await runCli(["integration", "install", "codex"], cli.context)).toBe(
    0,
  );
  const guide = readFileSync(file("town-master"), "utf8");
  expect(guide).toStartWith("---\nname: town-master\n");
  for (const command of [
    "whoami",
    "runtime ls",
    "agent ls",
    "agent read",
    "agent send",
    "agent start",
    "agent wait",
    "task-summary",
    "result",
    "ask",
  ])
    expect(guide).toContain(`herdr-world ${command}`);
  expect(readdirSync(join(cli.home, ".agents/skills/town-master"))).toEqual([
    "SKILL.md",
  ]);
  for (const harness of ["codex", "pi", "kimi"] as const) {
    const status = worldIntegrationStatus(harness, cli.context.runtime);
    expect(status.state).toBe("current");
    expect(status.skills.map((s) => [s.name, s.state])).toEqual(
      names.map((name) => [name, "current"] as const),
    );
  }
  writeFileSync(
    join(cli.home, ".agents/skills/town-master/keep.txt"),
    "user content",
  );
  expect(await runCli(["integration", "uninstall", "kimi"], cli.context)).toBe(
    0,
  );
  expect(readdirSync(join(cli.home, ".agents/skills/town-master"))).toEqual([
    "keep.txt",
  ]);
  expect(worldIntegrationStatus("codex", cli.context.runtime).state).toBe(
    "not_installed",
  );
});

test("every two-skill presence/version combination is observable and repairable", async () => {
  cli = createTestCli();
  mkdirSync(join(cli.home, ".codex"));
  for (const world of ["not_installed", "outdated", "current"] as const)
    for (const master of ["not_installed", "outdated", "current"] as const) {
      expect(
        await runCli(["integration", "install", "codex"], cli.context),
      ).toBe(0);
      const texts = names.map((name) => readFileSync(file(name), "utf8"));
      for (const [i, state] of [world, master].entries()) {
        if (state === "not_installed") rmSync(file(names[i]!));
        if (state === "outdated")
          writeFileSync(
            file(names[i]!),
            texts[i]!.replace(
              /HERDR_WORLD_INTEGRATION_VERSION=\d+/,
              "HERDR_WORLD_INTEGRATION_VERSION=0",
            ),
          );
      }
      const status = worldIntegrationStatus("codex", cli.context.runtime);
      expect(status.skills.map((s) => s.state)).toEqual([world, master]);
      expect(status.state).toBe(
        world === master && world !== "outdated" ? world : "outdated",
      );
      expect(
        await runCli(["integration", "install", "codex"], cli.context),
      ).toBe(0);
      expect(names.map((name) => readFileSync(file(name), "utf8"))).toEqual(
        texts,
      );
      expect(worldIntegrationStatus("codex", cli.context.runtime).state).toBe(
        "current",
      );
    }
});

test("an unmanaged skill at either position refuses the whole operation before mutation", async () => {
  cli = createTestCli();
  const config = join(cli.home, ".claude");
  mkdirSync(config);
  for (const name of names) {
    expect(
      await runCli(["integration", "install", "claude"], cli.context),
    ).toBe(0);
    const files = names.map((skill) =>
      join(config, "skills", skill, "SKILL.md"),
    );
    const managed = readFileSync(files[names.indexOf(name)]!, "utf8");
    writeFileSync(files[names.indexOf(name)]!, "user-owned skill");
    const before = files.map((path) => readFileSync(path, "utf8"));
    const settings = readFileSync(join(config, "settings.json"), "utf8");
    for (const action of ["install", "uninstall"]) {
      expect(await runCli(["integration", action, "claude"], cli.context)).toBe(
        1,
      );
      expect(files.map((path) => readFileSync(path, "utf8"))).toEqual(before);
      expect(readFileSync(join(config, "settings.json"), "utf8")).toBe(
        settings,
      );
    }
    writeFileSync(files[names.indexOf(name)]!, managed);
  }
});

test("Town master markers and symlinks retain the existing ownership refusal", async () => {
  cli = createTestCli();
  mkdirSync(join(cli.home, ".codex"));
  await runCli(["integration", "install", "codex"], cli.context);
  const world = readFileSync(file("herdr-world"), "utf8");
  const managed = readFileSync(file("town-master"), "utf8");
  const foreign = join(cli.home, "foreign.md");
  writeFileSync(foreign, "keep");
  for (const marker of [
    "",
    "HERDR_WORLD_INTEGRATION_VERSION=nope",
    "HERDR_WORLD_INTEGRATION_ID=claude\nHERDR_WORLD_INTEGRATION_VERSION=1",
    "HERDR_WORLD_INTEGRATION_ID=shared\nHERDR_WORLD_INTEGRATION_VERSION=1\nHERDR_WORLD_INTEGRATION_VERSION=1",
  ]) {
    writeFileSync(file("town-master"), marker);
    expect(
      worldIntegrationStatus("codex", cli.context.runtime).skills[1]!.state,
    ).toBe("outdated");
    for (const action of ["install", "uninstall"]) {
      expect(await runCli(["integration", action, "codex"], cli.context)).toBe(
        1,
      );
      expect(readFileSync(file("herdr-world"), "utf8")).toBe(world);
      expect(readFileSync(file("town-master"), "utf8")).toBe(marker);
    }
  }
  rmSync(file("town-master"));
  symlinkSync(foreign, file("town-master"));
  for (const action of ["install", "uninstall"])
    expect(await runCli(["integration", action, "codex"], cli.context)).toBe(1);
  expect(readFileSync(foreign, "utf8")).toBe("keep");
  rmSync(file("town-master"));
  writeFileSync(
    file("town-master"),
    managed.replace(
      /HERDR_WORLD_INTEGRATION_VERSION=\d+/,
      "HERDR_WORLD_INTEGRATION_VERSION=99",
    ),
  );
  expect(
    worldIntegrationStatus("codex", cli.context.runtime).skills[1],
  ).toMatchObject({ state: "current", version: 99 });
});

test("Town master guide changes require an independent version bump", () => {
  const digests: Record<number, string> = {
    1: "5453ff419f550b713ef92239d725e41514ff2547d4ada518278f15a13c475f5f",
  };
  expect(createHash("sha256").update(TOWN_MASTER_SKILL).digest("hex")).toBe(
    digests[TOWN_MASTER_SKILL_VERSION]!,
  );
});
