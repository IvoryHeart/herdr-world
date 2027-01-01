import { afterEach, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { shQuote } from "../server/src/utils/process-utils";
import { WORLD_SKILL_VERSION } from "../server/src/cli/integration";
import { renderStandaloneBootstrap } from "./herdr-bootstrap";
import {
  FIXTURE_CORE_VERSION,
  isolatedPath,
  loginEntry,
  writeCoreRelease,
} from "./herdr-core-fixture";

const temporaryRoots: string[] = [];

function currentReleasePlatform(): string {
  if (process.platform === "darwin" && process.arch === "arm64") {
    return "darwin-arm64";
  }
  if (process.platform === "darwin" && process.arch === "x64") {
    return "darwin-x64";
  }
  if (process.platform === "linux" && process.arch === "arm64") {
    return "linux-arm64";
  }
  if (process.platform === "linux" && process.arch === "x64") {
    return "linux-x64";
  }
  throw new Error(
    `unsupported test platform: ${process.platform}-${process.arch}`,
  );
}

function createInstallerFixture(checksumName?: string, version = "9.8.7") {
  const root = mkdtempSync(join(tmpdir(), "herdr-world-installer-test-"));
  temporaryRoots.push(root);
  const assets = join(root, "assets");
  const fakeBin = join(root, "bin");
  const installDir = join(root, "install");
  const platform = currentReleasePlatform();
  const product = "herdr-world";
  const packageDir = `${product}-${platform}`;
  const archiveName = `${packageDir}.tar.xz`;
  const packagePath = join(assets, packageDir);
  mkdirSync(packagePath, { recursive: true });
  mkdirSync(fakeBin, { recursive: true });

  const binary = join(packagePath, product);
  writeFileSync(
    binary,
    `#!/bin/sh
[ "\${1:-}" = "--version" ] && { echo "${product} ${version}"; exit 0; }
if [ -n "\${WORLD_INTEGRATION_FIXTURE:-}" ]; then
  exec ${shQuote(process.execPath)} "$WORLD_INTEGRATION_FIXTURE" "$@"
fi
if [ "$*" = "integration --help" ]; then
  if [ "${version}" != 0.2.7 ]; then echo 'integration sync'; fi
  exit 0
fi
if [ "$*" = "integration sync" ]; then
  echo "$* skip=\${HERDR_WORLD_SKIP_INTEGRATIONS:-}" >> "$WORLD_INTEGRATION_LOG"
  exit "\${INTEGRATION_STEP_CODE:-0}"
fi
if [ "$*" = "update --help" ]; then
  if [ "${version}" = 0.2.7 ]; then echo 'update [--check]'; else echo 'update --finish-install'; fi
  exit 0
fi
if [ "$*" = "update --finish-install" ]; then
  echo "$* skip=\${HERDR_WORLD_SKIP_HERDR:-}" >> "$HERDR_STEP_LOG"
  exit "\${FINISH_STEP_CODE:-0}"
fi
if [ "\${1:-}" = herdr ] && [ -n "\${HERDR_CALL_LOG:-}" ]; then echo "$*" >> "$HERDR_CALL_LOG"; fi
if [ "\${1:-}" = connections ]; then
  [ -z "\${HERDR_CALL_LOG:-}" ] || echo "$*" >> "$HERDR_CALL_LOG"
  [ "${version}" != 0.2.7 ] || exit 2
  exit 0
fi
if [ "$*" = "service install --automatic" ]; then
  echo "$*" >> "$WORLD_SERVICE_LOG"
  exit "\${SERVICE_STEP_CODE:-0}"
fi
if [ "$*" = "pair --help" ]; then
  [ "${version}" != 0.2.7 ] || exit 2
  exit 0
fi
if [ "$*" = "open" ]; then
  echo "$*" >> "$WORLD_SERVICE_LOG"
  if [ -n "\${OPEN_FAILS:-}" ]; then
    opened=$(cat "$OPEN_COUNT" 2>/dev/null || echo 0)
    echo $((opened + 1)) > "$OPEN_COUNT"
    if [ "$opened" -lt "$OPEN_FAILS" ]; then
      echo "Starting World…" >&2
      echo "World isn't running: it did not answer within 30 seconds." >&2
      exit 1
    fi
  fi
  echo "World is open in your browser."
  exit 0
fi
if [ "$*" = "herdr status" ]; then
  if [ "\${HERDR_FIXTURE_STATE:-missing}" = missing ]; then echo 'Herdr is not installed.';
  elif [ "$HERDR_FIXTURE_STATE" = running ]; then echo 'Herdr is running (version 0.9.5, protocol 22).';
  else echo "Herdr is installed but not running: $HERDR_INSTALL_DIR/herdr"; fi
  exit 0
fi
exit 1
`,
    { mode: 0o755 },
  );
  writeFileSync(
    join(packagePath, "VERSION"),
    `${product} ${version} ${platform}\n`,
  );

  const archive = join(assets, archiveName);
  const packaged = Bun.spawnSync(
    ["tar", "-C", assets, "-cJf", archive, packageDir],
    {
      env: { ...process.env, COPYFILE_DISABLE: "1" },
      stderr: "pipe",
    },
  );
  if (packaged.exitCode !== 0) {
    throw new Error(packaged.stderr.toString());
  }
  const digest = createHash("sha256")
    .update(readFileSync(archive))
    .digest("hex");
  writeFileSync(
    `${archive}.sha256`,
    `${digest}  ${checksumName ?? archiveName}\n`,
  );

  const versionedArchive = `${product}-v${version}-${platform}.tar.xz`;
  copyFileSync(archive, join(assets, versionedArchive));
  writeFileSync(
    join(assets, `${versionedArchive}.sha256`),
    `${digest}  ${versionedArchive}\n`,
  );
  writeCoreRelease(assets, fakeBin);
  const installerScript = join(root, "install-herdr-world.sh");
  writeFileSync(
    installerScript,
    readFileSync(new URL("./install-herdr-world.sh", import.meta.url), "utf8"),
  );
  const fakeCurl = join(fakeBin, "curl");
  writeFileSync(
    fakeCurl,
    `#!/bin/sh
set -eu
out=""
url=""
while [ "$#" -gt 0 ]; do
  case "$1" in
    -o) out="$2"; shift 2 ;;
    -*) shift ;;
    *) url="$1"; shift ;;
  esac
done
cp "$FIXTURE_DIR/\${url##*/}" "$out"
`,
    { mode: 0o755 },
  );
  chmodSync(fakeCurl, 0o755);

  return {
    root,
    assets,
    fakeBin,
    installDir,
    product,
    herdrStepLog: join(root, "herdr-step.log"),
    coreLog: join(root, "core.log"),
    core: join(root, ".local", "bin", "herdr-core"),
    installerScript,
    binary,
    runtimeDir: join(root, "runtime"),
    calls: join(root, "calls"),
    integrationLog: join(root, "world-integrations.log"),
    serviceLog: join(root, "world-service.log"),
  };
}

function runInstaller(
  fixture: ReturnType<typeof createInstallerFixture>,
  releaseBaseUrl = "http://127.0.0.1/releases",
  environment: Record<string, string | undefined> = {},
) {
  const state = environment.HERDR_FIXTURE_STATE ?? "missing";
  if (state !== "missing" && state !== "running") {
    mkdirSync(fixture.runtimeDir, { recursive: true });
    writeFileSync(
      join(fixture.runtimeDir, "herdr"),
      "#!/bin/sh\necho herdr 0.9.5\n",
      { mode: 0o755 },
    );
  }
  return Bun.spawnSync(["sh", fixture.installerScript], {
    env: {
      ...process.env,
      HOME: fixture.root,
      HERDR_INSTALL_DIR: fixture.runtimeDir,
      PATH: isolatedPath(fixture.fakeBin),
      XDG_CONFIG_HOME: undefined,
      HC_INSTALL_DIR: undefined,
      HC_FIXTURE_LOG: fixture.coreLog,
      FIXTURE_DIR: fixture.assets,
      HERDR_WORLD_RELEASE_BASE_URL: releaseBaseUrl,
      HERDR_WORLD_INSTALL_DIR: fixture.installDir,
      HERDR_WORLD_VERSION: "",
      HERDR_WORLD_SKIP_HERDR: undefined,
      HERDR_WORLD_SKIP_INTEGRATIONS: undefined,
      HERDR_WORLD_NO_SERVICE: undefined,
      WORLD_SERVICE_LOG: fixture.serviceLog,
      WORLD_INTEGRATION_LOG: fixture.integrationLog,
      HERDR_STEP_LOG: fixture.herdrStepLog,
      HERDR_CALL_LOG: fixture.calls,
      ...environment,
    },
    stdout: "pipe",
    stderr: "pipe",
  });
}

afterEach(() => {
  for (const root of temporaryRoots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

test("standalone compatibility code stays identical to the canonical verified bootstrap", () => {
  const source = readFileSync(
    new URL("./install-herdr-world.sh", import.meta.url),
    "utf8",
  );
  expect(renderStandaloneBootstrap(source)).toBe(source);
});

describe("release installer", () => {
  test.each(["", "1"])(
    "fresh install automatically registers World independently of runtime opt-out (service opt-out=%s)",
    (skip) => {
      const fixture = createInstallerFixture();
      const result = runInstaller(fixture, undefined, {
        HERDR_WORLD_SKIP_HERDR: "1",
        HERDR_WORLD_NO_SERVICE: skip,
      });
      expect(result.exitCode).toBe(0);
      expect(existsSync(fixture.serviceLog)).toBe(skip !== "1");
      if (!skip)
        // The installer ends by signing this computer's browser in.
        expect(readFileSync(fixture.serviceLog, "utf8")).toBe(
          "service install --automatic\nopen\n",
        );
    },
  );

  test("a fresh install ends by saying how to run herdr-world open from this terminal", () => {
    const fixture = createInstallerFixture();
    const result = runInstaller(fixture, undefined, {
      HERDR_WORLD_SKIP_HERDR: "1",
    });
    expect(result.exitCode).toBe(0);
    const lines = result.stdout.toString().trimEnd().split("\n");
    // The install folder is not on this terminal's PATH, as for a new account.
    const ending = lines.slice(-12).join("\n");
    expect(ending).toContain(`  ${fixture.installDir}/herdr-world open`);
    expect(ending).toContain('  export PATH="$HOME/install:$PATH"');
    expect(lines.at(-1)).toBe(
      "shell startup file (~/.profile, ~/.bashrc or ~/.zshrc).",
    );
  });

  test("with the install folder on PATH, it ends with the short command", () => {
    const fixture = createInstallerFixture();
    const result = runInstaller(fixture, undefined, {
      HERDR_WORLD_SKIP_HERDR: "1",
      PATH: `${fixture.installDir}:${isolatedPath(fixture.fakeBin)}`,
    });
    expect(result.exitCode).toBe(0);
    const lines = result.stdout.toString().trimEnd().split("\n");
    expect(lines.slice(-2)).toEqual([
      "Open World any time: herdr-world open",
      "Add your phone:      herdr-world pair",
    ]);
  });

  /** `sleep` and `date +%s` on a counter, so the 30 s wait takes no time. */
  function fakeClock(fixture: ReturnType<typeof createInstallerFixture>) {
    const clock = join(fixture.root, "clock");
    const realDate = Bun.which("date") ?? "/bin/date";
    writeFileSync(
      join(fixture.fakeBin, "sleep"),
      `#!/bin/sh\nn=$(cat "${clock}" 2>/dev/null || echo 0)\necho $((n + $1)) > "${clock}"\n`,
      { mode: 0o755 },
    );
    writeFileSync(
      join(fixture.fakeBin, "date"),
      `#!/bin/sh\nif [ "$*" = "+%s" ]; then echo $((1000 + $(cat "${clock}" 2>/dev/null || echo 0))); else exec ${realDate} "$@"; fi\n`,
      { mode: 0o755 },
    );
  }

  test("World still starting is waited for, not reported as stopped", () => {
    const fixture = createInstallerFixture();
    fakeClock(fixture);
    const result = runInstaller(fixture, undefined, {
      HERDR_WORLD_SKIP_HERDR: "1",
      OPEN_FAILS: "8",
      OPEN_COUNT: join(fixture.root, "open-count"),
    });
    expect(result.exitCode).toBe(0);
    expect(result.stdout.toString()).toContain("Starting World...");
    expect(result.stdout.toString()).toContain(
      "World is open in your browser.",
    );
    expect(result.stderr.toString()).not.toContain("isn't running");
    expect(readFileSync(fixture.serviceLog, "utf8")).toBe(
      `service install --automatic\n${"open\n".repeat(9)}`,
    );
  });

  test("a World that never answers is reported after 30 seconds, once", () => {
    const fixture = createInstallerFixture();
    fakeClock(fixture);
    const result = runInstaller(fixture, undefined, {
      HERDR_WORLD_SKIP_HERDR: "1",
      OPEN_FAILS: "1000",
      OPEN_COUNT: join(fixture.root, "open-count"),
    });
    expect(result.exitCode).toBe(0);
    const errors = result.stderr.toString();
    expect(errors).toContain("World did not answer within 30 seconds.");
    expect(errors.match(/isn't running/g)).toHaveLength(1);
    expect(errors).not.toContain("Starting World");
    expect(readFileSync(join(fixture.root, "open-count"), "utf8").trim()).toBe(
      "31",
    );
    // It still ends by saying how to run World from this terminal.
    expect(result.stdout.toString()).toContain(
      `  ${fixture.installDir}/herdr-world open`,
    );
  });

  test("a release without sign-in links ends after its service starts", () => {
    const fixture = createInstallerFixture(undefined, "0.2.7");
    const result = runInstaller(fixture, undefined, {
      HERDR_WORLD_SKIP_HERDR: "1",
    });
    expect(result.exitCode).toBe(0);
    expect(readFileSync(fixture.serviceLog, "utf8")).toBe(
      "service install --automatic\n",
    );
    expect(result.stdout.toString()).not.toContain("Starting World");
  });

  test("service setup failure preserves the install and reports the exact retry", () => {
    const fixture = createInstallerFixture();
    const result = runInstaller(fixture, undefined, {
      HERDR_WORLD_SKIP_HERDR: "1",
      SERVICE_STEP_CODE: "1",
    });
    expect(result.exitCode).toBe(0);
    expect(result.stderr.toString()).toContain(
      `${fixture.installDir}/herdr-world service install`,
    );
    expect(existsSync(join(fixture.installDir, "herdr-world"))).toBe(true);
  });
  test.each(["", "1"])(
    "fresh install delegates World discovery even when Herdr is skipped (integration opt-out=%s)",
    (skip) => {
      const fixture = createInstallerFixture();
      const result = runInstaller(fixture, undefined, {
        HERDR_WORLD_SKIP_HERDR: "1",
        HERDR_WORLD_SKIP_INTEGRATIONS: skip,
      });
      expect(result.exitCode).toBe(0);
      expect(readFileSync(fixture.integrationLog, "utf8")).toBe(
        `integration sync skip=${skip}\n`,
      );
      expect(existsSync(fixture.herdrStepLog)).toBe(false);
    },
  );

  test("reports a World integration failure without undoing World installation", () => {
    const fixture = createInstallerFixture();
    const result = runInstaller(fixture, undefined, {
      HERDR_WORLD_SKIP_HERDR: "1",
      INTEGRATION_STEP_CODE: "1",
    });
    expect(result.exitCode).toBe(0);
    expect(result.stderr.toString()).toContain(
      "World integrations were not fully installed",
    );
    expect(existsSync(join(fixture.installDir, "herdr-world"))).toBe(true);
  });

  test("throwaway HOME: installer discovers Claude/Codex/Pi, refreshes skills and update preserves uninstall", async () => {
    const fixture = createInstallerFixture();
    const entry = join(fixture.root, "world-cli.ts");
    writeFileSync(
      entry,
      `
import { runCli } from ${JSON.stringify(fileURLToPath(new URL("../server/src/cli/index.ts", import.meta.url)))};
import { defaultCliContext } from ${JSON.stringify(fileURLToPath(new URL("../server/src/cli/command.ts", import.meta.url)))};
const context = defaultCliContext("9.8.7");
context.runtime.execPath = process.env.HERDR_WORLD_INSTALL_DIR + "/herdr-world";
context.runtime.env = { HOME: process.env.HOME, HERDR_WORLD_SKIP_HERDR: "1" };
context.runCommand = () => { throw new Error("fixture must not operate services"); };
context.captureCommand = () => { throw new Error("fixture must not query services"); };
process.exit(await runCli(process.argv.slice(2), context));
`,
    );
    for (const folder of [".claude", ".codex", ".pi/agent"])
      mkdirSync(join(fixture.root, folder), { recursive: true });
    const settings = join(fixture.root, ".claude/settings.json");
    const before =
      '{ "statusLine": {"type":"command","command":"cat"}, "hooks":{"keep":true} }\n';
    writeFileSync(settings, before);
    const environment = {
      HERDR_WORLD_SKIP_HERDR: "1",
      HERDR_WORLD_NO_SERVICE: "1",
      WORLD_INTEGRATION_FIXTURE: entry,
    };
    const installed = runInstaller(fixture, undefined, environment);
    expect(installed.exitCode).toBe(0);
    for (const name of ["claude", "codex", "pi"])
      expect(installed.stdout.toString()).toContain(
        `${name}: installed World's integration`,
      );
    const shared = join(fixture.root, ".agents/skills/herdr-world/SKILL.md");
    const claude = join(fixture.root, ".claude/skills/herdr-world/SKILL.md");
    for (const file of [shared, claude])
      writeFileSync(
        file,
        readFileSync(file, "utf8").replace(
          `VERSION=${WORLD_SKILL_VERSION}`,
          "VERSION=1",
        ),
      );
    const upgraded = runInstaller(fixture, undefined, environment);
    expect(upgraded.exitCode).toBe(0);
    for (const name of ["claude", "codex", "pi"])
      expect(upgraded.stdout.toString()).toContain(
        `${name}: updated World's integration`,
      );
    const command = (args: string[]) =>
      Bun.spawn([join(fixture.installDir, "herdr-world"), ...args], {
        env: {
          ...process.env,
          HOME: fixture.root,
          HERDR_WORLD_INSTALL_DIR: fixture.installDir,
          ...environment,
        },
        stdout: "pipe",
        stderr: "pipe",
      });
    for (const name of ["claude", "codex"]) {
      const removed = command(["integration", "uninstall", name]);
      expect(await removed.exited).toBe(0);
    }
    const updated = command(["update", "--finish-install"]);
    const output = await new Response(updated.stdout).text();
    expect(await updated.exited).toBe(0);
    for (const name of ["claude", "codex", "pi"])
      expect(output).toContain(`${name}: skipped (previously uninstalled`);
    expect(existsSync(shared)).toBe(false);
    expect(existsSync(claude)).toBe(false);
    expect(readFileSync(settings, "utf8")).toBe(before);
  });

  test.each(["", "1"])(
    "an existing World installation finishes through the new binary (skip Herdr=%s)",
    (skip) => {
      const fixture = createInstallerFixture(undefined, "0.3.0-rc.2");
      mkdirSync(fixture.installDir, { recursive: true });
      writeFileSync(
        join(fixture.installDir, "herdr-world"),
        "old 0.2.7 binary\n",
      );
      const result = runInstaller(fixture, undefined, {
        HERDR_WORLD_VERSION: "0.3.0-rc.2",
        HERDR_FIXTURE_STATE: "current",
        HERDR_WORLD_SKIP_HERDR: skip,
      });
      expect(result.exitCode).toBe(0);
      expect(readFileSync(fixture.herdrStepLog, "utf8")).toBe(
        `update --finish-install skip=${skip}\n`,
      );
      expect(existsSync(fixture.calls)).toBe(false);
    },
  );

  test("reports finalization failure without undoing the installed World", () => {
    const fixture = createInstallerFixture();
    mkdirSync(fixture.installDir, { recursive: true });
    writeFileSync(join(fixture.installDir, "herdr-world"), "old binary\n");
    const result = runInstaller(fixture, undefined, { FINISH_STEP_CODE: "1" });
    expect(result.exitCode).not.toBe(0);
    expect(
      readFileSync(join(fixture.installDir, "herdr-world.previous"), "utf8"),
    ).toBe("old binary\n");
    expect(result.stderr.toString()).toContain("update --finish-install");
  });

  test("an older pinned replacement keeps safe bootstrap and prints manual upgrade guidance", () => {
    const fixture = createInstallerFixture(undefined, "0.2.7");
    mkdirSync(fixture.installDir, { recursive: true });
    writeFileSync(join(fixture.installDir, "herdr-world"), "old binary\n");
    const result = runInstaller(fixture, undefined, {
      HERDR_WORLD_VERSION: "0.2.7",
      HERDR_FIXTURE_STATE: "current",
    });
    expect(result.exitCode).toBe(0);
    expect(result.stdout.toString()).toContain(
      "cannot finish installer upgrades automatically",
    );
    expect(result.stdout.toString()).toContain(
      "Restart any running herdr-world process",
    );
    expect(result.stdout.toString()).toContain("herdr upgrade");
    expect(existsSync(fixture.herdrStepLog)).toBe(false);
  });

  test("accepts World variables, including empty VERSION for latest", () => {
    const fixture = createInstallerFixture();
    const installDir = join(fixture.root, "new-install");
    const result = runInstaller(fixture, "https://invalid.example/?rejected", {
      HERDR_WORLD_RELEASE_BASE_URL: "http://127.0.0.1/releases",
      HERDR_WORLD_INSTALL_DIR: installDir,
      HERDR_WORLD_VERSION: "",
    });
    expect(result.exitCode).toBe(0);
    expect(existsSync(join(installDir, "herdr-world"))).toBe(true);
    expect(existsSync(fixture.installDir)).toBe(false);
  });

  test("rejects an explicitly empty Herdr World installation directory", () => {
    const fixture = createInstallerFixture();
    const result = runInstaller(fixture, undefined, {
      HERDR_WORLD_INSTALL_DIR: "",
    });
    expect(result.exitCode).not.toBe(0);
    expect(result.stderr.toString()).toContain(
      "install directory must not be empty",
    );
    expect(existsSync(fixture.installDir)).toBe(false);
  });

  test("verifies, backs up, and installs the expected platform package", () => {
    const fixture = createInstallerFixture();
    mkdirSync(fixture.installDir, { recursive: true });
    writeFileSync(
      join(fixture.installDir, "herdr-world"),
      "previous binary\n",
      {
        mode: 0o755,
      },
    );
    writeFileSync(join(fixture.installDir, "herdr-gui"), "legacy GUI binary\n");
    writeFileSync(
      join(fixture.installDir, "herdr-studio"),
      "legacy Studio binary\n",
    );
    const result = runInstaller(fixture);
    expect(result.exitCode).toBe(0);
    expect(result.stderr.toString()).toBe("");

    const installed = Bun.spawnSync(
      [join(fixture.installDir, "herdr-world"), "--version"],
      { stdout: "pipe" },
    );
    expect(installed.exitCode).toBe(0);
    expect(installed.stdout.toString().trim()).toBe("herdr-world 9.8.7");
    expect(readFileSync(fixture.herdrStepLog, "utf8")).toBe(
      "update --finish-install skip=\n",
    );
    expect(
      readFileSync(join(fixture.installDir, "herdr-world.previous"), "utf8"),
    ).toBe("previous binary\n");
    expect(readFileSync(join(fixture.installDir, "herdr-gui"), "utf8")).toBe(
      "legacy GUI binary\n",
    );
    expect(readFileSync(join(fixture.installDir, "herdr-studio"), "utf8")).toBe(
      "legacy Studio binary\n",
    );
  });

  test("rejects filenames supplied by an untrusted checksum file", () => {
    const fixture = createInstallerFixture("../../unrelated-file");
    const result = runInstaller(fixture);
    expect(result.exitCode).not.toBe(0);
    expect(result.stderr.toString()).toContain("invalid package checksum file");
  });

  test("refuses to replace a symlinked install target", () => {
    const fixture = createInstallerFixture();
    mkdirSync(fixture.installDir, { recursive: true });
    const outside = join(fixture.root, "outside-binary");
    writeFileSync(outside, "outside\n", { mode: 0o755 });
    symlinkSync(outside, join(fixture.installDir, "herdr-world"));

    const result = runInstaller(fixture);
    expect(result.exitCode).not.toBe(0);
    expect(result.stderr.toString()).toContain(
      "install target exists but is not a regular file",
    );
    expect(readFileSync(outside, "utf8")).toBe("outside\n");
  });

  test("replaces the recognized pre-foundation launcher symlink", () => {
    const fixture = createInstallerFixture();
    const home = join(fixture.root, "home");
    const installDir = join(home, ".local", "bin");
    const legacyBinary = join(
      home,
      ".local",
      "share",
      "herdr-world",
      "v0.1.1",
      "bin",
      "herdr-world",
    );
    mkdirSync(join(legacyBinary, ".."), { recursive: true });
    mkdirSync(installDir, { recursive: true });
    writeFileSync(legacyBinary, "legacy launcher target\n", { mode: 0o755 });
    symlinkSync(legacyBinary, join(installDir, "herdr-world"));

    const result = runInstaller(fixture, undefined, {
      HOME: home,
      XDG_DATA_HOME: join(home, ".local", "share"),
      HERDR_WORLD_INSTALL_DIR: installDir,
    });

    expect(result.exitCode).toBe(0);
    expect(readFileSync(legacyBinary, "utf8")).toBe("legacy launcher target\n");
    const installed = Bun.spawnSync(
      [join(installDir, "herdr-world"), "--version"],
      {
        stdout: "pipe",
      },
    );
    expect(installed.stdout.toString().trim()).toBe("herdr-world 9.8.7");
  });

  test("rejects unauthenticated non-loopback release mirrors", () => {
    const fixture = createInstallerFixture();
    const result = runInstaller(
      fixture,
      "http://downloads.example.com/herdr-world",
    );
    expect(result.exitCode).not.toBe(0);
    expect(result.stderr.toString()).toContain(
      "release base URL must use HTTPS unless the mirror is loopback",
    );
  });

  const REGISTER =
    "connections add core-local --core --default --auto-connect --label herdr-core on this computer";
  const coreStarted = (fixture: ReturnType<typeof createInstallerFixture>) =>
    existsSync(fixture.coreLog) &&
    readFileSync(fixture.coreLog, "utf8").includes("core server start");

  test("with no runtime, installs herdr-core and starts it now and at login", () => {
    const fixture = createInstallerFixture();
    const result = runInstaller(fixture);
    expect(result.exitCode).toBe(0);
    expect(result.stderr.toString()).toBe("");
    expect(result.stdout.toString()).toContain(
      `Installed herdr-core ${FIXTURE_CORE_VERSION}`,
    );
    expect(result.stdout.toString()).toContain("herdr-core is running.");
    expect(existsSync(fixture.core)).toBe(true);
    expect(readFileSync(loginEntry(fixture.root), "utf8")).toContain(
      fixture.core,
    );
    expect(coreStarted(fixture)).toBe(true);
    // World connects to it when it starts; it never starts core itself.
    expect(readFileSync(fixture.calls, "utf8")).toBe(
      `herdr status\n${REGISTER}\n`,
    );
    expect(result.stdout.toString()).toContain(
      "World will connect to herdr-core when it starts.",
    );
    // The Herdr TUI is never installed by the installer any more.
    expect(existsSync(join(fixture.runtimeDir, "herdr"))).toBe(false);
    expect(existsSync(fixture.herdrStepLog)).toBe(false);
  });

  test("an older pinned World release still gets herdr-core first", () => {
    const fixture = createInstallerFixture(undefined, "0.2.7");
    const result = runInstaller(fixture, undefined, {
      HERDR_WORLD_VERSION: "0.2.7",
    });
    expect(result.exitCode).toBe(0);
    expect(result.stderr.toString()).toBe("");
    expect(existsSync(fixture.core)).toBe(true);
    // That release cannot save a core connection; the person adds it.
    expect(readFileSync(fixture.calls, "utf8")).toBe(
      `herdr status\n${REGISTER}\n`,
    );
    expect(result.stdout.toString()).toContain(
      "If World does not list herdr-core, add it under Hosts > Manage connections.",
    );
  });

  test.each(["older", "current", "newer", "package-managed", "running"])(
    "with only the Herdr TUI (%s), installs and starts nothing",
    (state) => {
      const fixture = createInstallerFixture();
      const result = runInstaller(fixture, undefined, {
        HERDR_FIXTURE_STATE: state,
      });
      expect(result.exitCode).toBe(0);
      expect(result.stderr.toString()).toBe("");
      expect(existsSync(fixture.core)).toBe(false);
      expect(existsSync(loginEntry(fixture.root))).toBe(false);
      expect(existsSync(fixture.coreLog)).toBe(false);
      expect(existsSync(fixture.herdrStepLog)).toBe(false);
    },
  );

  test.each(["missing", "current"])(
    "with herdr-core installed (Herdr TUI %s), changes nothing",
    (state) => {
      const fixture = createInstallerFixture();
      mkdirSync(join(fixture.core, ".."), { recursive: true });
      writeFileSync(fixture.core, "#!/bin/sh\necho 'hc 0.0.1'\n", {
        mode: 0o755,
      });
      const result = runInstaller(fixture, undefined, {
        HERDR_FIXTURE_STATE: state,
      });
      expect(result.exitCode).toBe(0);
      expect(result.stderr.toString()).toBe("");
      expect(readFileSync(fixture.core, "utf8")).toContain("0.0.1");
      expect(existsSync(loginEntry(fixture.root))).toBe(false);
      expect(existsSync(fixture.coreLog)).toBe(false);
    },
  );

  test("HERDR_WORLD_SKIP_HERDR=1 leaves every runtime alone", () => {
    const fixture = createInstallerFixture();
    const result = runInstaller(fixture, undefined, {
      HERDR_WORLD_SKIP_HERDR: "1",
    });
    expect(result.exitCode).toBe(0);
    expect(existsSync(join(fixture.installDir, "herdr-world"))).toBe(true);
    expect(existsSync(fixture.calls)).toBe(false);
    expect(existsSync(fixture.core)).toBe(false);
    expect(existsSync(fixture.coreLog)).toBe(false);
  });

  test("a herdr-core failure is reported without undoing the World install", () => {
    const fixture = createInstallerFixture();
    const result = runInstaller(fixture, undefined, {
      HC_FIXTURE_START_EXIT: "1",
    });
    expect(result.exitCode).toBe(0);
    expect(existsSync(join(fixture.installDir, "herdr-world"))).toBe(true);
    expect(result.stderr.toString()).toContain("herdr-core did not start");
    expect(result.stderr.toString()).toContain("herdr upgrade --install");
  });
});
