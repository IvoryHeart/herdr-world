import { readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";

/** The launcher written beside a local Chrome that needs the `chrome` profile. */
export const CHROME_LAUNCHER = "world-chrome";

const RESTRICTION = "/proc/sys/kernel/apparmor_restrict_unprivileged_userns";

/** Whether this machine restricts user namespaces to profiled programs. */
export function userNamespacesRestricted(read = readFileSync) {
  try {
    return String(read(RESTRICTION, "utf8")).trim() === "1";
  } catch {
    return false;
  }
}

/** Keep the sandbox on using an already-loaded OS profile; never change host policy. @internal */
export function chromeProfileLauncher(chrome: string, aaExec: string) {
  const quote = (value: string) => `'${value.replace(/'/g, "'\\''")}'`;
  return `#!/bin/sh\nexec ${quote(aaExec)} -p chrome -- ${quote(chrome)} "$@"\n`;
}

/** @internal Host seams for tests; production uses the real machine. */
export type ChromeSandboxHost = {
  restricted(): boolean;
  which(name: string): string | null;
  exitCode(argv: string[]): number | null;
  write(path: string, contents: string): void;
};

const machine: ChromeSandboxHost = {
  restricted: () => userNamespacesRestricted(),
  which: (name) => Bun.which(name),
  exitCode: (argv) => Bun.spawnSync(argv).exitCode,
  write: (path, contents) => writeFileSync(path, contents, { mode: 0o755 }),
};

/**
 * How a local test Chrome starts. Ubuntu 24.04 and later deny unprivileged
 * user namespaces unless an AppArmor profile allows them, so Chrome's sandbox
 * aborts ("No usable sandbox!") outside the packaged /opt/google/chrome path.
 * Where the packaged `chrome` profile admits the binary, a launcher starts it
 * through `aa-exec -p chrome` and the sandbox stays on. Without that profile
 * (or aa-exec, or a writable launcher folder) the browser starts with
 * `--no-sandbox`, as other local browser suites already do (#1407). CI loads
 * its own profile for the pinned binary, so CI's launch and pixels never change.
 */
export function localChromeLaunch(
  chrome: string,
  env: Record<string, string | undefined> = process.env,
  host: ChromeSandboxHost = machine,
): { chrome: string; args: string[] } {
  const unchanged = { chrome, args: [] };
  if (env.CI === "true") return unchanged;
  // A nested `bun run test` (the golden negative control) inherits the launcher.
  if (basename(chrome) === CHROME_LAUNCHER) return unchanged;
  if (!host.restricted()) return unchanged;
  const unsandboxed = { chrome, args: ["--no-sandbox"] };
  const aaExec = host.which("aa-exec");
  if (!aaExec) return unsandboxed;
  // Reuse the packaged profile only when the OS admits the transition; this
  // needs no sudo or profile reload.
  if (host.exitCode([aaExec, "-p", "chrome", "--", chrome, "--version"]) !== 0)
    return unsandboxed;
  const launcher = join(dirname(chrome), CHROME_LAUNCHER);
  try {
    host.write(launcher, chromeProfileLauncher(chrome, aaExec));
  } catch {
    return unsandboxed; // A read-only Chrome folder cannot hold the launcher.
  }
  return { chrome: launcher, args: [] };
}
