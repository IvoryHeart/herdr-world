import { afterEach, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createTestCli, type TestCli } from "../cli/test-context";
import { runCli } from "../cli";
import { CONTINUE_TO_SERVER } from "../cli/command";
import { createDoctorCommand } from "../cli/doctor";
import {
  renderLaunchdService,
  renderSystemdService,
  renderWindowsTaskDefinition,
  resolveServicePaths,
} from "./service-definitions";
import { runServiceCommand } from "./service-manager";
import { serviceStart } from "./service-start";

let cli: TestCli;
afterEach(() => cli?.cleanup());

function fixture(platform: string, edited = "", stopped = false) {
  cli = createTestCli({
    runtime: { platform },
    runCommand: (args) => (stopped && args.includes("is-active") ? 3 : 0),
    captureCommand: () => ({
      code: 0,
      stdout: stopped ? "\tstate = waiting\n" : "\tstate = running\n",
    }),
  });
  const kind =
    platform === "linux" ? ("systemd" as const) : ("launchd" as const);
  const paths = resolveServicePaths(kind, cli.home);
  const definition =
    (kind === "systemd"
      ? renderSystemdService(cli.context.runtime.execPath, paths.config)
      : renderLaunchdService(cli.context.runtime.execPath, paths)
    ).replace(" service run /dev/null", "") + edited;
  mkdirSync(dirname(paths.definition), { recursive: true });
  writeFileSync(paths.definition, definition);
  cli.writeConfig(
    "HOST=127.0.0.1\nPORT=45678\nHERDR_WORLD_PASSWORD=synthetic-fixture-password\n",
  );
  return { kind, paths, definition };
}

for (const platform of ["linux", "darwin"]) {
  test(`${platform} automatic install migrates a generated bare start and preserves access`, () => {
    const { kind, paths } = fixture(platform);
    const environment = readFileSync(paths.config, "utf8");
    expect(
      runServiceCommand(["service", "install", "--automatic"], {
        ...cli.context,
        runtime: cli.context.runtime,
      }),
    ).toBe(0);
    expect(
      serviceStart(readFileSync(paths.definition, "utf8"), kind).startMode,
    ).toBe("service-run");
    expect(readFileSync(paths.config, "utf8")).toBe(environment);
    expect(cli.output.join("\n")).toContain("http://localhost:45678");
    expect(
      cli.commands.some((args) =>
        args.includes(platform === "linux" ? "restart" : "bootstrap"),
      ),
    ).toBe(true);
  });

  test(`${platform} migrates an inactive service without starting it`, () => {
    const { kind, paths } = fixture(platform, "", true);
    expect(
      runServiceCommand(["service", "install", "--automatic"], {
        ...cli.context,
        checkListener: () => {
          throw new Error("foreground World holds the port");
        },
      }),
    ).toBe(0);
    expect(
      serviceStart(readFileSync(paths.definition, "utf8"), kind).startMode,
    ).toBe("service-run");
    expect(
      cli.commands.some(
        (args) => args.includes("restart") || args.includes("bootstrap"),
      ),
    ).toBe(false);
  });

  test(`${platform} preserves even marked hand edits, reports old start and its replacement`, async () => {
    const { paths, definition } = fixture(platform, "\n# operator setting\n");
    expect(
      runServiceCommand(["service", "install", "--automatic"], {
        ...cli.context,
      }),
    ).toBe(0);
    expect(readFileSync(paths.definition, "utf8")).toBe(definition);
    expect(
      cli.commands.some(
        (args) => args.includes("restart") || args.includes("bootstrap"),
      ),
    ).toBe(true);
    cli.output.length = 0;
    expect(await runCli(["service", "status", "--json"], cli.context)).toBe(0);
    expect(JSON.parse(cli.output.join(""))).toMatchObject({
      startMode: "bare",
      migrationHint: expect.stringContaining("service run /dev/null"),
    });
    cli.output.length = 0;
    await createDoctorCommand({
      probe: async () => true,
      portInUse: () => true,
      testSockets: async () => ({ ok: true, version: "0.9.4", protocol: 7 }),
      herdrService: () => ({ installed: false, active: false }),
      latestVersion: async () => null,
      lanIPs: () => [],
    }).run(["--json"], cli.context);
    const checks = JSON.parse(cli.output.join("\n")).checks;
    expect(
      checks.find((check: { name: string }) => check.name === "Service start"),
    ).toMatchObject({
      status: "warn",
      detail: expect.stringContaining("bare"),
      hint: expect.stringContaining("service run /dev/null"),
    });
  });

  test(`${platform} explicit install restarts an edited definition without rewriting it`, () => {
    const { paths, definition } = fixture(platform, "\n# operator setting\n");
    expect(runServiceCommand(["service", "install"], cli.context)).toBe(0);
    expect(readFileSync(paths.definition, "utf8")).toBe(definition);
    expect(
      cli.commands.some((args) =>
        args.includes(platform === "linux" ? "restart" : "bootstrap"),
      ),
    ).toBe(true);
    if (platform === "linux") {
      expect(cli.commands).toContainEqual([
        "systemctl",
        "--user",
        "daemon-reload",
      ]);
      expect(cli.commands).toContainEqual([
        "systemctl",
        "--user",
        "enable",
        "herdr-world.service",
      ]);
    }
  });
}

test("explicit systemd install preserves a custom ExecStart wrapper and still enables and restarts", () => {
  const { paths, definition } = fixture("linux", "", true);
  const custom = definition.replace(
    /^ExecStart=.+$/m,
    "ExecStart=/opt/example-wrapper /opt/herdr-world/bin/herdr-world",
  );
  writeFileSync(paths.definition, custom);
  expect(runServiceCommand(["service", "install"], cli.context)).toBe(0);
  expect(readFileSync(paths.definition, "utf8")).toBe(custom);
  expect(cli.commands).toContainEqual([
    "systemctl",
    "--user",
    "enable",
    "herdr-world.service",
  ]);
  expect(cli.commands).toContainEqual([
    "systemctl",
    "--user",
    "restart",
    "herdr-world.service",
  ]);
});

test("foreground run without a file preserves inherited settings and bare startup stays silent", async () => {
  cli = createTestCli();
  const saved = process.env.HERDR_WORLD_RESTART_SUPERVISOR;
  try {
    expect(await runCli([], cli.context)).toBeNull();
    expect(cli.output).toEqual([]);
    expect(await runCli(["service", "run"], cli.context)).toBe(
      CONTINUE_TO_SERVER,
    );
    expect(cli.output).toEqual([]);
    expect(cli.errors).toEqual([]);
    expect(
      runServiceCommand(["service", "run", "extra", "extra"], {
        ...cli.context,
      }),
    ).toBe(1);
  } finally {
    if (saved === undefined) delete process.env.HERDR_WORLD_RESTART_SUPERVISOR;
    else process.env.HERDR_WORLD_RESTART_SUPERVISOR = saved;
  }
});

test.skipIf(process.platform === "win32")(
  "last release rejects no file; new definitions execute its real parser with an empty file",
  () => {
    cli = createTestCli();
    const legacy = join(
      import.meta.dir,
      "testing/legacy-service-run.fixture.ts",
    );
    const env = {
      ...process.env,
      HOST: "127.0.0.1",
      PORT: "45678",
      HERDR_WORLD_PASSWORD: "test-password",
    };
    const missing = Bun.spawnSync(
      [process.execPath, legacy, "service", "run"],
      { env },
    );
    expect(missing.exitCode).not.toBe(0);
    expect(missing.stderr.toString()).toContain(
      "requires one environment file",
    );
    const result = Bun.spawnSync(
      [process.execPath, legacy, "service", "run", "/dev/null"],
      { env },
    );
    expect(result.exitCode).toBe(0);
    expect(JSON.parse(result.stdout.toString())).toEqual({
      HOST: env.HOST,
      PORT: env.PORT,
      password: "test-password",
    });
    // Execute launchd's actual shell, including expansion the generic env loader
    // cannot perform. A second load of the real file would change these values.
    const paths = resolveServicePaths("launchd", cli.home);
    mkdirSync(dirname(paths.config), { recursive: true });
    writeFileSync(
      paths.config,
      'HOST=127.0.0.1\nPORT=45678\nHERDR_WORLD_PASSWORD="synthetic-$PORT-password"\n',
    );
    const binary = join(cli.home, "probe");
    writeFileSync(
      binary,
      `#!/bin/sh\nexec "${process.execPath}" "${legacy}" "$@"\n`,
      { mode: 0o755 },
    );
    const xml = renderLaunchdService(binary, paths);
    const args = [...xml.matchAll(/<string>([^<]*)<\/string>/g)].map((match) =>
      match[1]!
        .replaceAll("&quot;", '"')
        .replaceAll("&apos;", "'")
        .replaceAll("&amp;", "&"),
    );
    const shellIndex = args.indexOf("/bin/sh");
    const launch = Bun.spawnSync(args.slice(shellIndex, shellIndex + 6), {
      env,
    });
    expect(launch.exitCode).toBe(0);
    expect(JSON.parse(launch.stdout.toString())).toEqual({
      HOST: env.HOST,
      PORT: env.PORT,
      password: "synthetic-45678-password",
    });
  },
);

test("renderer migrates a preserved direct bare start and status recognizes the Windows arguments", () => {
  const binary = "/opt/World Tools/herdr-world";
  expect(
    renderSystemdService(binary, "/synthetic/world.env", `"${binary}"`),
  ).toContain("herdr-world service run /dev/null");
  const windows = renderWindowsTaskDefinition(
    "C:\\World\\herdr-world.exe",
    resolveServicePaths("windows-task", "C:\\Synthetic"),
  );
  expect(serviceStart(windows, "windows-task")).toMatchObject({
    startMode: "service-run",
  });
});
