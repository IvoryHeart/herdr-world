/**
 * The Library's remote-route cases, shared by `remote.test.ts` (this computer
 * and herdr-core) and `remote-tui-*.test.ts` (Herdr-TUI-only hosts, one file
 * per existence message so each file stays inside the unit file budget).
 */
import { afterEach, expect } from "bun:test";
import {
  linkSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { coreTestHost, shTestHost } from "../host-access/testing/hosts";
import type { HostShell } from "../host-access/host";
import { remoteMemoryFiles } from "./files";
import { prepareLibraryCases, type LibraryHostFixture } from "./library.cases";
import { tuiProcess } from "./testing/tui-process";

const cleanup: string[] = [];
afterEach(() => {
  for (const root of cleanup.splice(0))
    rmSync(root, { recursive: true, force: true });
});

/** A synthetic host folder on this computer, set up with Node's own calls. */
export function hostFolder(): LibraryHostFixture {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "world-library-")));
  cleanup.push(root);
  const parent = (file: string) =>
    mkdirSync(dirname(file), { recursive: true });
  return {
    root,
    async write(file, text) {
      parent(file);
      writeFileSync(file, text);
    },
    async symlink(target, file) {
      parent(file);
      symlinkSync(target, file);
    },
    async hardlink(existing, file) {
      parent(file);
      linkSync(existing, file);
    },
    async text(file) {
      try {
        return readFileSync(file, "utf8");
      } catch {
        return null;
      }
    },
    async isLink(file) {
      return lstatSync(file).isSymbolicLink();
    },
    async mode(file) {
      return statSync(file).mode & 0o777;
    },
  };
}

// GNU/BSD and uutils use different C-locale messages for the same collision.
function existenceMessage(shell: HostShell, message: string): HostShell {
  return {
    ...shell,
    async exec(...args) {
      const result = await shell.exec(...args);
      return {
        ...result,
        stderr: result.stderr.replace(/(?:File|Already) exists/gi, message),
      };
    },
  };
}

// Each scenario starts from a fresh host folder, as the live host checks do
// (`host-access/*-library-*.live.test.ts`), so one slow spawn route cannot
// push the whole journey past the test limit.
export const scenarios = ["read", "update", "create", "remove"] as const;
export type Scenario = (typeof scenarios)[number];
/** GNU/BSD's and uutils' messages for the same collision. */
export const messages = ["File exists", "Already exists"] as const;

/** A Herdr-TUI-only host: one plain quoted command per fact. */
export async function tuiCase(scenario: Scenario, message: string) {
  const host = hostFolder();
  const env = { HOME: join(host.root, "home") };
  // The update journey checks the same facts hundreds of times. Keep its
  // process work in-memory; native shell coverage stays in the other scenarios
  // and host-access/tui-library-update.live.test.ts.
  const remote = shTestHost(
    env,
    scenario === "update" ? tuiProcess(env) : undefined,
  );
  const cases = await prepareLibraryCases(
    remoteMemoryFiles(existenceMessage(remote.shell, message)),
    host,
  );
  await cases[scenario]();
  if (scenario === "update") {
    expect(remote.spawned).toBe(0);
    expect(remote.lines.length).toBeLessThanOrEqual(600);
  }
  expect(remote.lines.length).toBeGreaterThan(0);
  for (const line of remote.lines) {
    expect(line).not.toContain("\n");
    expect(line).not.toMatch(/python|\bbun\b|\bnode\b/);
    expect(line).toStartWith("env LC_ALL=C ");
  }
  // Content goes on stdin, never in a command line.
  expect(remote.lines.join(" ")).not.toContain("synthetic decision");
}

/** A herdr-core host: file.read, file.write and argv machine.exec. */
export async function coreCase(scenario: Scenario, message: string) {
  const host = hostFolder();
  const remote = coreTestHost({ HOME: join(host.root, "home") });
  const cases = await prepareLibraryCases(
    remoteMemoryFiles(existenceMessage(remote.shell, message)),
    host,
  );
  await cases[scenario]();
  expect(remote.argvs.length).toBeGreaterThan(0);
  for (const argv of remote.argvs) {
    expect(["sh", "bash", "python3", "python"]).not.toContain(argv[0]);
    expect(argv.join(" ")).not.toContain("synthetic decision");
  }
}
