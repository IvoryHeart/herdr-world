import { afterEach, describe, expect, test } from "bun:test";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { Database } from "bun:sqlite";
import { dirname, join } from "node:path";
import { EXIT_FAILURE, EXIT_OK } from "./command";
import { createUpdateCommand, rollbackCommand } from "./update";
import { createTestCli, type TestCli } from "./test-context";

let cli: TestCli;
afterEach(() => cli?.cleanup());

const manifest = (version: string) =>
  JSON.stringify({
    schema: 1,
    name: "herdr-world",
    version,
    platform: "linux-x64",
    archive: "herdr-world-linux-x64.tar.xz",
    sha256: "a".repeat(64),
  });

function fakeProcess(version: string, installCode = 0) {
  const calls: string[][] = [];
  return {
    calls,
    runProcess: async (argv: string[]) => {
      calls.push(argv);
      return argv[0] === "curl"
        ? { code: 0, stdout: manifest(version), stderr: "" }
        : {
            code: installCode,
            stdout: "",
            stderr: installCode ? "checksum mismatch" : "",
          };
    },
  };
}

describe("herdr-world update", () => {
  test("--check compares against the latest manifest", async () => {
    cli = createTestCli();
    mkdirSync(join(cli.home, ".claude"));
    const fake = fakeProcess("1.3.0");
    const code = await createUpdateCommand(fake).run(
      ["--check", "--json"],
      cli.context,
    );
    expect(code).toBe(EXIT_OK);
    expect(JSON.parse(cli.output.join("\n"))).toEqual({
      current_version: "1.2.3",
      latest_version: "1.3.0",
      update_available: true,
      platform: "linux-x64",
    });
    expect(fake.calls[0]).toContain(
      "https://github.com/IvoryHeart/herdr-world/releases/latest/download/herdr-world-linux-x64.update.json",
    );
    expect(existsSync(join(cli.home, ".claude/settings.json"))).toBe(false);
  });

  test("uses a mirror from the service config", async () => {
    cli = createTestCli();
    cli.writeConfig(
      "HERDR_WORLD_UPDATE_BASE_URL=https://mirror.example/herdr-world/\n",
    );
    const fake = fakeProcess("1.2.3");
    await createUpdateCommand(fake).run(["--check"], cli.context);
    expect(fake.calls[0].at(-1)).toBe(
      "https://mirror.example/herdr-world/herdr-world-linux-x64.update.json",
    );
    expect(cli.output.at(-1)).toBe("Up to date.");
  });

  test("installs over the running executable with the shared verifier", async () => {
    cli = createTestCli();
    const fake = fakeProcess("1.3.0");
    expect(await createUpdateCommand(fake).run([], cli.context)).toBe(EXIT_OK);
    const [shell, flag, script] = fake.calls[1];
    expect([shell, flag]).toEqual(["sh", "-c"]);
    expect(script).toContain(`target='${cli.context.runtime.execPath}'`);
    expect(script).toContain(`expected_sha256='${"a".repeat(64)}'`);
    expect(script).toContain('backup="$target.previous"');
    expect(cli.output).toContain(
      `Installed herdr-world 1.3.0 at ${cli.context.runtime.execPath}.`,
    );
    // The new release brings Herdr up to the version it declares.
    expect(fake.calls[2]).toEqual([
      cli.context.runtime.execPath,
      "herdr",
      "upgrade",
    ]);
    expect(fake.calls[3]).toEqual([
      cli.context.runtime.execPath,
      "integration",
      "sync",
    ]);
  });

  test("an already current update discovers integrations and honors removal and opt-out", async () => {
    cli = createTestCli();
    mkdirSync(join(cli.home, ".codex"));
    const file = join(cli.home, ".agents/skills/herdr-world/SKILL.md");
    const command = createUpdateCommand(fakeProcess("1.2.3"));
    cli.context.runtime.env.HERDR_WORLD_SKIP_INTEGRATIONS = "1";
    expect(await command.run([], cli.context)).toBe(0);
    expect(existsSync(file)).toBe(false);
    delete cli.context.runtime.env.HERDR_WORLD_SKIP_INTEGRATIONS;
    expect(await command.run([], cli.context)).toBe(0);
    expect(existsSync(file)).toBe(true);
    const { uninstallWorldIntegration } = await import("./integration");
    uninstallWorldIntegration("codex", cli.context.runtime);
    expect(await command.run([], cli.context)).toBe(0);
    expect(existsSync(file)).toBe(false);
  });

  test("a Herdr upgrade problem leaves the World update in place", async () => {
    cli = createTestCli();
    const fake = fakeProcess("1.3.0");
    const runProcess = async (argv: string[]) =>
      argv[1] === "herdr"
        ? {
            code: 1,
            stdout: "Upgraded Herdr 0.9.3 -> 0.9.5 at /example/herdr.",
            stderr: "Integration codex: failed",
          }
        : fake.runProcess(argv);
    expect(await createUpdateCommand({ runProcess }).run([], cli.context)).toBe(
      EXIT_OK,
    );
    expect(cli.output).toEqual(
      expect.arrayContaining([
        "Upgraded Herdr 0.9.3 -> 0.9.5 at /example/herdr.",
        "Integration codex: failed",
        "Herdr was not fully upgraded; run `herdr-world herdr upgrade` to retry.",
      ]),
    );
  });

  test("reports installer failures and refuses source checkouts", async () => {
    cli = createTestCli();
    expect(
      await createUpdateCommand(fakeProcess("1.3.0", 1)).run([], cli.context),
    ).toBe(EXIT_FAILURE);
    expect(cli.errors[0]).toBe("herdr-world update: checksum mismatch");
    cli.context.runtime.argv = ["bun", "/repo/server/src/index.ts"];
    expect(
      await createUpdateCommand(fakeProcess("1.3.0")).run([], cli.context),
    ).toBe(EXIT_FAILURE);
  });

  test.each(["VERSION", "package.json", "preview"])(
    "refuses replacement for %s without invoking the installer",
    async (ownership) => {
      cli = createTestCli();
      if (ownership === "preview") cli.context.version = "0.0.0-rc.193";
      else {
        const directory = dirname(cli.context.runtime.execPath);
        mkdirSync(directory, { recursive: true });
        writeFileSync(
          join(
            ownership === "VERSION" ? directory : dirname(directory),
            ownership,
          ),
          "managed",
        );
      }
      const fake = fakeProcess("1.3.0");
      expect(await createUpdateCommand(fake).run([], cli.context)).toBe(
        EXIT_FAILURE,
      );
      expect(fake.calls.some((argv) => argv[0] === "sh")).toBe(false);
      expect(cli.errors.join("\n")).toContain(
        ownership === "preview"
          ? "Pre-merge previews have no update channel"
          : "installation channel",
      );
    },
  );

  test("explains platforms without update packages", async () => {
    cli = createTestCli({ runtime: { platform: "win32" } });
    expect(
      await createUpdateCommand(fakeProcess("1.3.0")).run([], cli.context),
    ).toBe(EXIT_FAILURE);
    expect(cli.errors[0]).toContain("no update package for win32-x64");
  });
});

describe("herdr-world rollback", () => {
  function executable(path: string, version: string) {
    writeFileSync(path, `#!/bin/sh\necho 'herdr-world ${version}'\n`);
    chmodSync(path, 0o755);
  }

  test("swaps the executable with herdr-world.previous and back", async () => {
    cli = createTestCli();
    const current = cli.context.runtime.execPath;
    mkdirSync(join(cli.home, "bin"));
    executable(current, "1.2.3");
    executable(`${current}.previous`, "1.1.0");
    expect(await rollbackCommand.run([], cli.context)).toBe(EXIT_OK);
    expect(readFileSync(current, "utf8")).toContain("herdr-world 1.1.0");
    expect(readFileSync(`${current}.previous`, "utf8")).toContain(
      "herdr-world 1.2.3",
    );
    expect(cli.output[0]).toBe("Rolled back herdr-world 1.2.3 -> 1.1.0.");
    expect(await rollbackCommand.run([], cli.context)).toBe(EXIT_OK);
    expect(readFileSync(current, "utf8")).toContain("herdr-world 1.2.3");
  });

  test("leaves files alone when the previous executable is unusable", async () => {
    cli = createTestCli();
    const current = cli.context.runtime.execPath;
    mkdirSync(join(cli.home, "bin"));
    executable(current, "1.2.3");
    expect(await rollbackCommand.run([], cli.context)).toBe(EXIT_FAILURE);
    writeFileSync(`${current}.previous`, "#!/bin/sh\nexit 3\n");
    chmodSync(`${current}.previous`, 0o755);
    expect(await rollbackCommand.run([], cli.context)).toBe(EXIT_FAILURE);
    expect(readFileSync(current, "utf8")).toContain("herdr-world 1.2.3");
  });

  function worldData(schema: number) {
    const folder = join(cli.home, ".config", "herdr-world");
    mkdirSync(folder, { recursive: true });
    const db = new Database(join(folder, "world.sqlite"));
    db.exec(`PRAGMA user_version=${schema}`);
    db.close();
    return folder;
  }

  test("refuses, changing nothing, when the previous release cannot read World's data", async () => {
    cli = createTestCli();
    const current = cli.context.runtime.execPath;
    mkdirSync(join(cli.home, "bin"));
    executable(current, "0.4.1");
    // 0.4.0 predates --world-schema; it answers every argument with its version.
    executable(`${current}.previous`, "0.4.0");
    const folder = worldData(20);
    writeFileSync(join(folder, "world.sqlite.v19.abcdefgh.bak"), "");
    expect(await rollbackCommand.run([], cli.context)).toBe(EXIT_FAILURE);
    expect(readFileSync(current, "utf8")).toContain("herdr-world 0.4.1");
    expect(readFileSync(`${current}.previous`, "utf8")).toContain(
      "herdr-world 0.4.0",
    );
    const message = cli.errors.join("\n");
    expect(message).toContain(
      "schema 20) is newer than herdr-world 0.4.0 can read (schema 19)",
    );
    expect(message).toContain("Nothing changed.");
    expect(message).toContain("copy world.sqlite.v19.abcdefgh.bak");
    expect(cli.output).toEqual([]);
  });

  test("checks the managed service's data even when the shell names another folder", async () => {
    // The service restarts on its own data; the shell's override is not it.
    cli = createTestCli();
    const shellFolder = join(cli.home, "shell-data");
    cli.context.runtime.env.HERDR_WORLD_DATA_DIR = shellFolder;
    const current = cli.context.runtime.execPath;
    mkdirSync(join(cli.home, "bin"));
    executable(current, "0.4.1");
    executable(`${current}.previous`, "0.4.0");
    const serviceFolder = join(cli.home, "service-data");
    mkdirSync(dirname(cli.configPath), { recursive: true });
    writeFileSync(cli.configPath, `HERDR_WORLD_DATA_DIR=${serviceFolder}\n`);
    for (const [folder, schema] of [
      [serviceFolder, 20],
      [shellFolder, 19],
    ] as const) {
      mkdirSync(folder, { recursive: true });
      const db = new Database(join(folder, "world.sqlite"));
      db.exec(`PRAGMA user_version=${schema}`);
      db.close();
    }
    expect(await rollbackCommand.run([], cli.context)).toBe(EXIT_FAILURE);
    expect(readFileSync(current, "utf8")).toContain("herdr-world 0.4.1");
    expect(cli.errors.join("\n")).toContain(
      `${join(serviceFolder, "world.sqlite")}, schema 20) is newer than herdr-world 0.4.0`,
    );
    expect(cli.output).toEqual([]);
  });

  test("rolls back when the previous executable reads the current schema", async () => {
    cli = createTestCli();
    const current = cli.context.runtime.execPath;
    mkdirSync(join(cli.home, "bin"));
    executable(current, "1.2.3");
    writeFileSync(
      `${current}.previous`,
      `#!/bin/sh\n[ "$1" = --world-schema ] && { echo 30; exit 0; }\necho 'herdr-world 1.1.0'\n`,
    );
    chmodSync(`${current}.previous`, 0o755);
    worldData(30);
    expect(await rollbackCommand.run([], cli.context)).toBe(EXIT_OK);
    expect(cli.output[0]).toBe("Rolled back herdr-world 1.2.3 -> 1.1.0.");
  });

  test("stops before a release that predates World's vault until told yes", async () => {
    cli = createTestCli();
    const current = cli.context.runtime.execPath;
    mkdirSync(join(cli.home, "bin"));
    executable(current, "0.4.3");
    // 0.4.2 answers --world-schema (20) but predates --world-vault.
    writeFileSync(
      `${current}.previous`,
      `#!/bin/sh\n[ "$1" = --world-schema ] && { echo 20; exit 0; }\necho 'herdr-world 0.4.2'\n`,
    );
    chmodSync(`${current}.previous`, 0o755);
    const folder = worldData(20);
    writeFileSync(join(folder, "vault.json"), "{}");
    expect(await rollbackCommand.run([], cli.context)).toBe(EXIT_FAILURE);
    expect(readFileSync(current, "utf8")).toContain("herdr-world 0.4.3");
    const message = cli.errors.join("\n");
    expect(message).toContain(
      `herdr-world 0.4.2 predates World's vault (${join(folder, "vault.json")})`,
    );
    expect(message).toContain("signs every browser out");
    expect(message).toContain("Jira and Web Push stay off");
    expect(message).toContain("herdr-world rollback --yes");
    expect(cli.output).toEqual([]);
    expect(await rollbackCommand.run(["--yes"], cli.context)).toBe(EXIT_OK);
    expect(readFileSync(current, "utf8")).toContain("herdr-world 0.4.2");
    // Going back never touches the vault.
    expect(readFileSync(join(folder, "vault.json"), "utf8")).toBe("{}");
  });

  test("goes back without asking to a release that reads World's vault", async () => {
    cli = createTestCli();
    const current = cli.context.runtime.execPath;
    mkdirSync(join(cli.home, "bin"));
    executable(current, "1.2.3");
    writeFileSync(
      `${current}.previous`,
      `#!/bin/sh\n[ "$1" = --world-schema ] && { echo 20; exit 0; }\n[ "$1" = --world-vault ] && { echo 4; exit 0; }\necho 'herdr-world 1.1.0'\n`,
    );
    chmodSync(`${current}.previous`, 0o755);
    const folder = worldData(20);
    writeFileSync(join(folder, "vault.json"), "{}");
    expect(await rollbackCommand.run([], cli.context)).toBe(EXIT_OK);
    expect(cli.output[0]).toBe("Rolled back herdr-world 1.2.3 -> 1.1.0.");
  });

  test("a release reading an older schema with no snapshot is refused plainly", async () => {
    cli = createTestCli();
    const current = cli.context.runtime.execPath;
    mkdirSync(join(cli.home, "bin"));
    executable(current, "1.2.3");
    writeFileSync(
      `${current}.previous`,
      `#!/bin/sh\n[ "$1" = --world-schema ] && { echo 29; exit 0; }\necho 'herdr-world 1.1.0'\n`,
    );
    chmodSync(`${current}.previous`, 0o755);
    worldData(30);
    expect(await rollbackCommand.run([], cli.context)).toBe(EXIT_FAILURE);
    expect(cli.errors.join("\n")).toContain(
      "No schema 29 snapshot was found beside it",
    );
  });
});
