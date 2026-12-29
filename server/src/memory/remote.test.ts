import { afterEach, describe, expect, test } from "bun:test";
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
import { localMemoryFiles, remoteMemoryFiles } from "./files";
import {
  libraryCases,
  prepareLibraryCases,
  type LibraryHostFixture,
} from "./library.cases";

const cleanup: string[] = [];
afterEach(() => {
  for (const root of cleanup.splice(0))
    rmSync(root, { recursive: true, force: true });
});

/** A synthetic host folder on this computer, set up with Node's own calls. */
function hostFolder(): LibraryHostFixture {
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

describe("the Library on every route", () => {
  test("this computer, through Bun", async () => {
    const host = hostFolder();
    await libraryCases(
      localMemoryFiles({ environment: { HOME: join(host.root, "home") } }),
      host,
    );
  });

  // Each scenario starts from a fresh host folder, as the live host checks do
  // (`host-access/*-library-*.live.test.ts`), so one slow spawn route cannot
  // push the whole journey past the test limit.
  const scenarios = ["read", "update", "create", "remove"] as const;
  const messages = ["File exists", "Already exists"];
  const matrix = scenarios.flatMap((scenario) =>
    messages.map((message) => [scenario, message] as const),
  );

  test.each(matrix)(
    "a Herdr-TUI-only host: one plain quoted command per fact (%s, %s)",
    async (scenario, message) => {
      const host = hostFolder();
      const remote = shTestHost({ HOME: join(host.root, "home") });
      const cases = await prepareLibraryCases(
        remoteMemoryFiles(existenceMessage(remote.shell, message)),
        host,
      );
      await cases[scenario]();
      expect(remote.lines.length).toBeGreaterThan(0);
      for (const line of remote.lines) {
        expect(line).not.toContain("\n");
        expect(line).not.toMatch(/python|\bbun\b|\bnode\b/);
        expect(line).toStartWith("env LC_ALL=C ");
      }
      // Content goes on stdin, never in a command line.
      expect(remote.lines.join(" ")).not.toContain("synthetic decision");
    },
  );

  test.each(matrix)(
    "a herdr-core host: file.read, file.write and argv machine.exec (%s, %s)",
    async (scenario, message) => {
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
    },
  );
});
