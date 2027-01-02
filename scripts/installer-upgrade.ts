import { stableBefore } from "./release-baseline";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { rm } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { basename, delimiter, join, resolve } from "node:path";
import { contentKey } from "./ci-content-key";
import { VERIFIED_HERDR_VERSION } from "../server/src/herdr/release";
import {
  assertNoHighlightDeprecations,
  assertRangerCatalogue,
} from "./testing/ranger-catalogue";

const repository = "IvoryHeart/herdr-world";

/** @internal */
export function createInstallerFixtureRoot(parent = tmpdir()): string {
  return realpathSync.native(
    mkdtempSync(join(parent, "world installer upgrade ")),
  );
}

/** @internal */
export class InstallerCommandError extends Error {
  constructor(
    readonly argv: string[],
    readonly exitCode: number,
    readonly stdout: string,
    readonly stderr: string,
    readonly cwd: string,
  ) {
    let canonical: string | null = null;
    try {
      canonical = realpathSync.native(cwd);
    } catch {
      // A removed or inaccessible cwd must not replace the command failure.
    }
    super(
      `${basename(argv[0])} ${argv.slice(1).join(" ")} exited ${exitCode}\ncwd: ${JSON.stringify({ requested: cwd, canonical })}\n${stdout.slice(-2000)}\n${stderr.slice(-2000)}`,
    );
    // Keep complete output for classification without dumping it in failures.
    Object.defineProperties(this, {
      stdout: { enumerable: false },
      stderr: { enumerable: false },
      cwd: { enumerable: false },
    });
  }
}

/** @internal Only the old baseline's post-success staging sharing violation is tolerated. */
export function legacyBaselineStagingLock(
  error: unknown,
  tag: string,
  platform: NodeJS.Platform = process.platform,
): boolean {
  const version = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(tag);
  if (
    platform !== "win32" ||
    !version ||
    BigInt(version[1]!) !== 0n ||
    BigInt(version[2]!) > 2n ||
    (BigInt(version[2]!) === 2n && BigInt(version[3]!) > 6n) ||
    !(error instanceof InstallerCommandError) ||
    error.exitCode !== 1 ||
    !/^powershell(?:\.exe)?$/i.test(basename(error.argv[0]!)) ||
    !error.argv.some((arg) =>
      /(?:^|[\\/])scripts[\\/]install-plugin\.ps1$/i.test(arg),
    ) ||
    error.stdout.trim() !==
      `Installed Herdr World plugin binary ${tag.slice(1)}`
  )
    return false;
  // PowerShell wraps paths and aligns fields. Ignore only that whitespace,
  // then require the complete record and this command's own fixture paths.
  const normalized = (text: string) =>
    text.replaceAll("\\", "/").replace(/\s+/g, " ").trim();
  const root = normalized(error.cwd)
    .replace(/\/$/, "")
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const record = [
    String.raw`^Remove-Item : Cannot remove item ${root}/server/\.plugin-install-[a-z0-9]+\.[a-z0-9]+/herdr-world-windows-(?:arm64|x64)/herdr-world\.exe: `,
    String.raw`The process cannot access the file 'herdr-world\.exe' because it is being used by another process\. `,
    String.raw`At ${root}/scripts/install-plugin\.ps1:\d+ char:\d+ \+ Remove-Item -LiteralPath \$staging -Recurse -Force \+ ~+ `,
    String.raw`\+ CategoryInfo : WriteError: \(herdr-world\.exe:FileInfo\) \[Remove-Item\], IOException `,
    String.raw`\+ FullyQualifiedErrorId : RemoveFileSystemItemIOError,Microsoft\.PowerShell\.Commands\.RemoveItemCommand$`,
  ].join("");
  return new RegExp(record).test(normalized(error.stderr));
}

/** @internal */
export async function baselineBuild(
  run: () => Promise<string>,
  tag: string,
  platform: NodeJS.Platform = process.platform,
): Promise<boolean> {
  try {
    await run();
    return false;
  } catch (error) {
    if (!legacyBaselineStagingLock(error, tag, platform)) throw error;
    return true;
  }
}

/** @internal
 * Every full CI run installs the latest stable release as the upgrade baseline
 * on six platforms. Fetching it from the public release each time counted about
 * a dozen downloads per run, which drowned real usage in the release's download
 * counts. CI keeps one copy per tag and platform in its cache directory; this
 * loopback mirror serves it to the baseline's own installer (which still checks
 * the published checksum), and only a cache miss fetches from the release.
 */
export function releaseMirror(
  cacheDir: string,
  upstream: string,
  download: (url: string) => Promise<Response> = fetch,
) {
  mkdirSync(cacheDir, { recursive: true });
  return Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      const name = new URL(request.url).pathname.slice(1);
      if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name))
        return new Response("missing", { status: 404 });
      const path = join(cacheDir, name);
      if (!existsSync(path)) {
        const response = await download(`${upstream}/${name}`);
        if (!response.ok)
          return new Response("missing", { status: response.status });
        const staged = `${path}.${process.pid}.part`;
        writeFileSync(staged, new Uint8Array(await response.arrayBuffer()));
        renameSync(staged, path);
      }
      return new Response(Bun.file(path));
    },
  });
}

// Windows may retain executable/file handles briefly after child exit. Yield
// during bounded retries; a persistent lock still fails the required job.
export async function removeInstallerFixture(root: string): Promise<void> {
  for (let retry = 0; ; retry++) {
    try {
      await rm(root, { recursive: true, force: true });
      return;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException)?.code;
      if (
        retry >= 5 ||
        !["EBUSY", "EPERM", "EACCES", "ENOTEMPTY", "EMFILE", "ENFILE"].includes(
          code ?? "",
        )
      )
        throw error;
      await delay(100 * (retry + 1));
    }
  }
}

/** @internal */
export function candidateVersion(tag: string, run: string): string {
  const match = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(tag);
  assert(match, "The upgrade baseline must be a stable release tag");
  assert(/^[1-9]\d*$/.test(run), "A positive CI run ID is required");
  return `${match[1]}.${match[2]}.${BigInt(match[3]) + 1n}-rc.${run}`;
}

// v0.2.3 signed cookies with the password. The accepted independent-signing-key
// migration must reject those cookies, then retain new sessions across restarts.
/** @internal */
export const upgradeCookieStatus = (tag: string) =>
  tag === "v0.2.3" ? 401 : 200;

/** Shared stable baseline policy for native upgrades and container installs. */
export async function latestStableRelease(
  download: typeof fetch = fetch,
  beforeVersion?: string,
) {
  const api = async (path: string) => {
    const response = await download(
      `https://api.github.com/repos/${repository}/${path}`,
      {
        headers: process.env.GH_TOKEN
          ? { Authorization: `Bearer ${process.env.GH_TOKEN}` }
          : {},
        signal: AbortSignal.timeout(30_000),
      },
    );
    assert(response.ok, `GitHub baseline lookup failed: ${response.status}`);
    return response.json() as Promise<any>;
  };
  let release = await api("releases/latest");
  if (beforeVersion && !stableBefore(release.tag_name, beforeVersion)) {
    const releases = await api("releases?per_page=100");
    release = releases
      .filter(
        (item: { draft: boolean; prerelease: boolean; tag_name: string }) =>
          !item.draft &&
          !item.prerelease &&
          stableBefore(item.tag_name, beforeVersion),
      )
      .sort((a: { tag_name: string }, b: { tag_name: string }) =>
        stableBefore(a.tag_name, b.tag_name.replace(/^v/, "")) ? 1 : -1,
      )[0];
    assert(
      release,
      "No previous published stable release in the bounded release history",
    );
  }
  assert(
    !release.draft && !release.prerelease,
    "Baseline must be published and stable",
  );
  assert(
    /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(release.tag_name),
    "Baseline must have a stable version tag",
  );
  return { tag: release.tag_name as string, api };
}

async function plan() {
  const { tag, api } = await latestStableRelease(
    fetch,
    process.env.RELEASE_BASELINE_BEFORE,
  );
  const build = await contentKey(
    resolve(import.meta.dir, ".."),
    "installer",
    "native-package",
    process.versions.bun!,
  );
  const version = candidateVersion(tag, contentBuildNumber(build.hash));
  const commit = await api(`commits/${encodeURIComponent(tag)}`);
  assert(
    /^[0-9a-f]{40}$/.test(commit.sha),
    "Missing immutable baseline revision",
  );
  const values = {
    baseline_tag: tag,
    baseline_sha: commit.sha,
    candidate_version: version,
    build_hash: build.hash,
  };
  assert(process.env.GITHUB_OUTPUT, "GITHUB_OUTPUT is required");
  const { appendFileSync } = await import("node:fs");
  for (const [key, value] of Object.entries(values))
    appendFileSync(process.env.GITHUB_OUTPUT, `${key}=${value}\n`);
  console.info(JSON.stringify(values));
}

export function runtimeEnvironment(home: string): NodeJS.ProcessEnv {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([key]) => !/^(HERDR_|ROAMGATE_)/.test(key),
    ),
  );
  return {
    ...env,
    HOME: home,
    USERPROFILE: home,
    APPDATA: join(home, "AppData", "Roaming"),
    XDG_CONFIG_HOME: join(home, ".config"),
    PATH:
      process.platform === "win32"
        ? [
            join(process.env.SystemRoot!, "System32"),
            join(process.env.SystemRoot!, "System32/WindowsPowerShell/v1.0"),
          ].join(delimiter)
        : "/usr/bin:/bin:/usr/sbin:/sbin",
    HOST: "127.0.0.1",
    PORT: "0",
    OPEN_BROWSER: "0",
    HERDR_WORLD_PASSWORD: "installer-upgrade-fixture-password",
    // Storage creates this dedicated parent privately; HOME itself may be 0755.
    HERDR_WORLD_CONNECTIONS_PATH: join(home, "connections", "connections.json"),
    HERDR_CONNECTIONS_PATH: join(home, "connections", "connections.json"),
    HERDR_SOCKET_PATH: join(home, "absent-control.sock"),
    HERDR_CLIENT_SOCKET_PATH: join(home, "absent-render.sock"),
  };
}

/** @internal */
export async function command(
  argv: string[],
  cwd: string,
  env: NodeJS.ProcessEnv,
  success = true,
) {
  const child = Bun.spawn(argv, { cwd, env, stdout: "pipe", stderr: "pipe" });
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    child.kill();
  }, 120_000);
  try {
    const [code, out, err] = await Promise.all([
      child.exited,
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
    ]);
    assert(!timedOut, `${basename(argv[0])} exceeded its command deadline`);
    if (!(success ? code === 0 : code !== 0))
      throw new InstallerCommandError(argv, code, out, err, cwd);
    return success ? out.trim() : `${out}\n${err}`.trim();
  } finally {
    clearTimeout(timeout);
  }
}

export async function exerciseRuntime(
  binary: string,
  cwd: string,
  env: NodeJS.ProcessEnv,
  previousCookie?: string,
  cookieStatus = 200,
  args: string[] = ["service", "run"],
  rangerVersion?: string,
) {
  const emptyFile = join(cwd, "service-run-empty.env");
  writeFileSync(emptyFile, "", { mode: 0o600 });
  const launchArgs =
    args[0] === "service" && args[1] === "run" ? [...args, emptyFile] : args;
  const child = Bun.spawn([binary, ...launchArgs], {
    cwd,
    env,
    stdout: "pipe",
    stderr: "pipe",
  });
  const ready = Promise.withResolvers<string>();
  let stdout = "";
  const errors = new Response(child.stderr).text();
  const output = (async () => {
    for await (const chunk of child.stdout) {
      stdout += new TextDecoder().decode(chunk);
      const port = stdout.match(
        /\bINFO bridge listening\b[^\r\n]*:(\d+)\b/,
      )?.[1];
      if (port) ready.resolve(`http://127.0.0.1:${port}`);
    }
    ready.reject(
      new Error(
        `Runtime exited before listening: ${stdout.slice(-1500)}\n${(await errors).slice(-1500)}`,
      ),
    );
  })();
  const timeout = setTimeout(
    () => ready.reject(new Error("Runtime startup timed out")),
    30_000,
  );
  try {
    const base = await ready.promise;
    clearTimeout(timeout);
    const request = (path: string, init?: RequestInit) =>
      fetch(base + path, {
        ...init,
        redirect: "manual",
        signal: AbortSignal.timeout(10_000),
      });
    assert.equal((await request("/health")).status, 200);
    const unauthenticated = await request("/");
    assert.equal(
      unauthenticated.status,
      401,
      "The application must require login",
    );
    if (previousCookie)
      assert.equal(
        (await request("/", { headers: { Cookie: previousCookie } })).status,
        cookieStatus,
        "Upgrade/restart must enforce the documented session migration",
      );
    const login = await request("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: base },
      body: JSON.stringify({ password: env.HERDR_WORLD_PASSWORD }),
    });
    assert.equal(login.status, 200, "The configured password must survive");
    const cookie = login.headers.get("set-cookie")?.split(";", 1)[0];
    assert(cookie, "Login must issue a session cookie");
    const app = await request("/", { headers: { Cookie: cookie } });
    assert.equal(app.status, 200);
    const html = await app.text();
    const asset = html.match(
      /(?:src|href)="([^"?]*\/assets\/[^"?]+\.js)"/,
    )?.[1];
    assert(
      asset,
      "Packaged application must contain its embedded browser assets",
    );
    assert.equal(
      (await request(asset, { headers: { Cookie: cookie } })).status,
      200,
    );
    if (rangerVersion) {
      const health = await request("/api/health", {
        headers: { Cookie: cookie },
      });
      assert.equal(health.status, 200);
      assert.equal((await health.json()).version, rangerVersion);
      await assertRangerCatalogue(base, cookie);
    }
    return cookie;
  } finally {
    clearTimeout(timeout);
    if (process.platform === "win32" && args.length) {
      // The npm launcher owns a native child; Windows termination does not
      // deliver POSIX signals to Node's forwarding handlers.
      await Bun.spawn(["taskkill.exe", "/PID", String(child.pid), "/T", "/F"], {
        stdout: "ignore",
        stderr: "ignore",
      }).exited;
    } else child.kill();
    const deadline = setTimeout(() => child.kill(9), 10_000);
    await child.exited;
    clearTimeout(deadline);
    await output;
    const stderr = await errors;
    if (rangerVersion) assertNoHighlightDeprecations(`${stdout}\n${stderr}`);
  }
}

type Manifest = {
  version: string;
  build: { platforms?: string[]; command: string[] }[];
  actions: { id: string; command: string[] }[];
  panes: { id: string; command: string[] }[];
};
const manifestAt = (root: string) =>
  Bun.TOML.parse(
    readFileSync(join(root, "herdr-plugin.toml"), "utf8"),
  ) as Manifest;
const digest = (path: string) =>
  createHash("sha256").update(readFileSync(path)).digest("hex");

function contentBuildNumber(hash: string): string {
  assert(/^[0-9a-f]{64}$/.test(hash), "Invalid installer content hash");
  return (BigInt(`0x${hash.slice(0, 12)}`) + 1n).toString();
}

async function verify() {
  const source = resolve(import.meta.dir, "..");
  const baseline = resolve(process.env.INSTALLER_BASELINE_DIR!);
  const tag = process.env.INSTALLER_BASELINE_TAG!;
  const version = process.env.HERDR_WORLD_BUILD_VERSION!;
  if (process.env.INSTALLER_RELEASE_CANDIDATE !== "1") {
    assert.equal(
      version,
      candidateVersion(
        tag,
        contentBuildNumber(process.env.INSTALLER_BUILD_HASH!),
      ),
    );
  } else if (process.env.INSTALLER_NIGHTLY !== "true") {
    assert.equal(version, manifestAt(source).version);
  }
  assert.equal(manifestAt(baseline).version, tag.slice(1));
  const platform = `${process.platform === "win32" ? "windows" : process.platform === "darwin" ? "darwin" : "linux"}-${process.arch}`;
  const archiveName = `herdr-world-v${version}-${platform}.tar.xz`;
  const archive = join(source, "dist", archiveName);
  assert(
    existsSync(archive),
    "Build the native release package before verification",
  );
  assert.equal(
    readFileSync(`${archive}.sha256`, "utf8").trim(),
    `${digest(archive)}  ${archiveName}`,
  );
  const root = createInstallerFixtureRoot();
  const reportDir = resolve(
    process.env.INSTALLER_REPORT_DIR ??
      join(source, ".agents/installer-report"),
  );
  mkdirSync(reportDir, { recursive: true });
  const report = {
    platform,
    baseline: tag,
    baselineSha: process.env.INSTALLER_BASELINE_SHA,
    candidate: version,
    candidateSha: process.env.INSTALLER_CANDIDATE_SHA,
    archiveSha256: digest(archive),
    cases: [] as string[],
    status: "failed",
  };
  let corruptChecksum = false;
  const host = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      const name = new URL(request.url).pathname.slice(1);
      if (![archiveName, `${archiveName}.sha256`].includes(name))
        return new Response("missing", { status: 404 });
      if (corruptChecksum && name.endsWith(".sha256"))
        return new Response(`${"0".repeat(64)}  ${archiveName}\n`);
      return new Response(Bun.file(join(source, "dist", name)));
    },
  });
  const executable =
    process.platform === "win32" ? "herdr-world.exe" : "herdr-world";
  const prepare = (directory: string) => {
    mkdirSync(join(directory, "scripts"), { recursive: true });
    for (const name of [
      "install-plugin.sh",
      "install-plugin.ps1",
      "install-herdr-world.sh",
    ])
      copyFileSync(
        join(source, "scripts", name),
        join(directory, "scripts", name),
      );
    writeFileSync(
      join(directory, "herdr-plugin.toml"),
      readFileSync(join(source, "herdr-plugin.toml"), "utf8").replace(
        /^version = ".*"/m,
        `version = "${version}"`,
      ),
    );
  };
  const installer = (directory: string) =>
    process.platform === "win32"
      ? [
          join(
            process.env.SystemRoot!,
            "System32/WindowsPowerShell/v1.0/powershell.exe",
          ),
          "-NoProfile",
          "-NonInteractive",
          "-ExecutionPolicy",
          "Bypass",
          "-File",
          join(directory, "scripts/install-plugin.ps1"),
        ]
      : ["sh", join(directory, "scripts/install-plugin.sh")];
  const environment = (directory: string) => {
    const env = runtimeEnvironment(join(directory, "home"));
    const config =
      process.platform === "win32"
        ? join(env.APPDATA!, "herdr-world")
        : join(env.HOME!, ".config/herdr-world");
    mkdirSync(config, { recursive: true });
    writeFileSync(
      join(config, "herdr-world.env"),
      `HOST=127.0.0.1\nPORT=8799\nHERDR_WORLD_PASSWORD=${env.HERDR_WORLD_PASSWORD}\n`,
    );
    writeFileSync(
      join(config, "settings.json"),
      JSON.stringify({
        version: 1,
        title_suffix: "Upgrade fixture",
        repositories: {},
        workspace_auto_sync: {},
        custom: { installerFixture: true },
      }),
    );
    assert.equal(
      Bun.which("bun", { PATH: env.PATH }),
      null,
      "Installer environment must not resolve Bun",
    );
    return {
      env: { ...env, HERDR_WORLD_RELEASE_BASE_URL: host.url.origin },
      config,
    };
  };
  try {
    const fresh = join(root, "fresh");
    prepare(fresh);
    const freshState = environment(fresh);
    await command(installer(fresh), fresh, freshState.env);
    assert.equal(
      await command(
        [join(fresh, "server", executable), "--version"],
        fresh,
        freshState.env,
      ),
      `herdr-world ${version}`,
    );
    await exerciseRuntime(
      join(fresh, "server", executable),
      fresh,
      freshState.env,
      undefined,
      200,
      [],
      version,
    );
    report.cases.push(
      "fresh plugin install, authenticated runtime, embedded assets and real Ranger catalogue without highlight.js deprecations or Bun",
    );

    const upgrade = join(root, "upgrade");
    cpSync(baseline, upgrade, {
      recursive: true,
      filter: (path) =>
        ![".git", ".agents", "node_modules", "dist"].includes(basename(path)),
    });
    const state = environment(upgrade);
    const previousManifest = manifestAt(upgrade);
    const os =
      process.platform === "win32"
        ? "windows"
        : process.platform === "darwin"
          ? "macos"
          : "linux";
    const build = previousManifest.build.filter(
      (entry) => !entry.platforms || entry.platforms.includes(os),
    );
    assert(
      build.length > 0,
      "Baseline must have an applicable plugin installer",
    );
    const mirror = releaseMirror(
      process.env.INSTALLER_BASELINE_ASSETS ?? join(root, "baseline-assets"),
      `https://github.com/${repository}/releases/download/${tag}`,
    );
    try {
      for (const entry of build) {
        const legacyCleanup = await baselineBuild(
          () =>
            command(entry.command, upgrade, {
              ...state.env,
              PATH: process.env.PATH,
              HERDR_WORLD_RELEASE_BASE_URL: mirror.url.origin,
            }),
          tag,
        );
        if (legacyCleanup) {
          console.warn(
            `[installer] ${tag} baseline installed; tolerating its known Windows staging cleanup lock. Installed binaries and runtime still require verification.`,
          );
          report.cases.push(
            "legacy Windows baseline post-install staging lock recognized; installation validation remains required",
          );
        }
      }
    } finally {
      mirror.stop(true);
    }
    const binary = join(upgrade, "server", executable);
    const launcher = join(upgrade, "server/herdr-world-plugin.exe");
    assert.equal(
      await command([binary, "--version"], upgrade, state.env),
      `herdr-world ${tag.slice(1)}`,
    );
    assert.equal(
      await command([launcher, "version"], upgrade, state.env),
      `herdr-world ${tag.slice(1)}`,
    );
    const previousBinary = join(root, executable);
    copyFileSync(binary, previousBinary);
    const oldCookie = await exerciseRuntime(binary, upgrade, state.env);
    const retained = [
      join(state.config, "herdr-world.env"),
      join(state.config, "settings.json"),
    ];
    const before = retained.map(digest);
    prepare(upgrade);
    const nextManifest = manifestAt(upgrade);
    for (const kind of ["actions", "panes"] as const)
      for (const action of previousManifest[kind])
        assert.deepEqual(
          nextManifest[kind].find((entry) => entry.id === action.id)?.command,
          action.command,
          `Cached ${kind} ${action.id} must remain compatible`,
        );
    await command(installer(upgrade), upgrade, state.env);
    assert.equal(
      await command([launcher, "version"], upgrade, state.env),
      `herdr-world ${version}`,
    );
    assert.equal(
      await command([launcher, "url"], upgrade, state.env),
      "http://localhost:8799",
    );
    assert(
      (await command([launcher, "panel"], upgrade, state.env)).includes(
        `herdr-world ${version}`,
      ),
    );
    const newCookie = await exerciseRuntime(
      binary,
      upgrade,
      state.env,
      oldCookie,
      upgradeCookieStatus(tag),
    );
    await exerciseRuntime(binary, upgrade, state.env, newCookie);
    assert.deepEqual(
      retained.map(digest),
      before,
      "Configuration must survive upgrade/restart unchanged",
    );
    report.cases.push(
      "latest stable plugin upgrade, cached actions, password and settings preservation, runtime restart",
    );
    report.cases.push(
      upgradeCookieStatus(tag) === 401
        ? "legacy password-signed cookie rejected; re-login and new-session persistence verified"
        : "existing session retained across upgrade and restart",
    );

    const installed = [binary, launcher].map(digest);
    corruptChecksum = true;
    assert.match(
      await command(installer(upgrade), upgrade, state.env, false),
      /checksum mismatch/i,
    );
    corruptChecksum = false;
    assert.deepEqual(
      [binary, launcher].map(digest),
      installed,
      "Rejected download must not replace either executable",
    );
    assert.deepEqual(retained.map(digest), before);
    await exerciseRuntime(binary, upgrade, state.env, newCookie);
    report.cases.push(
      "checksum rejection leaves installation and authenticated runtime usable",
    );

    if (process.platform !== "win32") {
      const directory = join(root, "standalone");
      mkdirSync(directory);
      const env = {
        ...state.env,
        HERDR_WORLD_VERSION: version,
        HERDR_WORLD_INSTALL_DIR: directory,
        // The Herdr step is covered by fakes in unit tests; this job proves
        // the World replacement without downloading a real Herdr.
        HERDR_WORLD_SKIP_HERDR: "1",
      };
      copyFileSync(previousBinary, join(directory, executable));
      assert.equal(
        await command(
          [join(directory, executable), "--version"],
          directory,
          env,
        ),
        `herdr-world ${tag.slice(1)}`,
      );
      await command(
        ["sh", join(source, "scripts/install-herdr-world.sh")],
        directory,
        env,
      );
      assert.equal(
        await command(
          [join(directory, executable), "--version"],
          directory,
          env,
        ),
        `herdr-world ${version}`,
      );
      assert.equal(digest(join(directory, executable)), digest(binary));
      report.cases.push("standalone shell installer replacement without Bun");
    }
    await exerciseHerdrStep(root, binary, version, tag, environment);
    report.cases.push(
      "candidate herdr upgrade pins the World plugin and installs harness integrations through a fake Herdr",
    );
    report.status = "passed";
  } finally {
    host.stop(true);
    writeFileSync(
      join(reportDir, `${platform}.json`),
      JSON.stringify(report, null, 2) + "\n",
    );
    await removeInstallerFixture(root);
  }
  console.info(JSON.stringify(report, null, 2));
}

/**
 * A fake `herdr` for the Herdr step: it reports the verified version (so no
 * real Herdr is downloaded), records every call, and answers `integration
 * status` and `plugin list --json` from the fixture environment. Compiled with
 * the harness's Bun so it is a native executable on every runner, including
 * Windows.
 */
const FAKE_HERDR_SOURCE = `
import { appendFileSync } from "node:fs";
const args = process.argv.slice(2);
appendFileSync(process.env.FAKE_HERDR_LOG, JSON.stringify(args) + "\\n");
const verb = args.join(" ");
if (verb === "--version") console.log("herdr " + process.env.FAKE_HERDR_VERSION);
else if (verb === "integration status")
  console.log(["codex: current (v8) (fake)", "claude: outdated (v9 < v10) (fake)", "pi: not installed (fake)"].join("\\n"));
else if (verb === "plugin list --json")
  console.log(JSON.stringify({ result: { plugins: [{ plugin_id: "ivoryheart.herdr-world", version: process.env.FAKE_HERDR_PLUGIN_VERSION, source: { kind: "github" } }] } }));
`;

/**
 * Real: the candidate herdr-world executable, its CLI, configuration, process
 * spawning and report on this native platform. Faked: the Herdr binary, the
 * harness commands (codex and claude present, pi absent) and the plugin
 * registry, so nothing is installed into a real Herdr or fetched from GitHub.
 */
async function exerciseHerdrStep(
  root: string,
  world: string,
  version: string,
  tag: string,
  environment: (directory: string) => { env: NodeJS.ProcessEnv },
) {
  const directory = join(root, "herdr-step");
  const harnesses = join(directory, "harnesses");
  mkdirSync(harnesses, { recursive: true });
  const fakeSource = join(directory, "fake-herdr.ts");
  writeFileSync(fakeSource, FAKE_HERDR_SOURCE);
  const herdr = join(
    directory,
    process.platform === "win32" ? "herdr.exe" : "herdr",
  );
  await command(
    [process.execPath, "build", "--compile", fakeSource, "--outfile", herdr],
    directory,
    process.env,
  );
  for (const harness of ["codex", "claude"])
    writeFileSync(
      join(
        harnesses,
        process.platform === "win32" ? `${harness}.cmd` : harness,
      ),
      "",
      { mode: 0o755 },
    );
  const log = join(directory, "herdr-calls.jsonl");
  const { env } = environment(directory);
  const output = await command(
    [world, "herdr", "upgrade", "--json"],
    directory,
    {
      ...env,
      PATH: `${harnesses}${delimiter}${env.PATH}`,
      HERDR_BIN_PATH: herdr,
      FAKE_HERDR_LOG: log,
      FAKE_HERDR_VERSION: VERIFIED_HERDR_VERSION,
      FAKE_HERDR_PLUGIN_VERSION: tag.slice(1),
    },
  );
  const result = JSON.parse(output.split("\n").at(-1)!);
  assert.deepEqual(result.integrations, [
    { target: "codex", action: "current" },
    { target: "claude", action: "updated" },
  ]);
  assert.deepEqual(result.plugin, {
    target: "ivoryheart.herdr-world",
    action: "updated",
    detail: `v${version}`,
  });
  const calls = readFileSync(log, "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as string[])
    .filter((args) => args[0] !== "--version");
  assert.deepEqual(calls, [
    ["integration", "status"],
    ["integration", "install", "claude"],
    ["plugin", "list", "--json"],
    ["plugin", "install", repository, "--ref", `v${version}`, "--yes"],
  ]);
}

if (import.meta.main) {
  try {
    await (process.argv[2] === "plan" ? plan() : verify());
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  }
}
