import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CopyProcessOptions } from "./copy-process";
import { CopyInError } from "./copy-step";
import { QUIET_WRITE } from "./git-history";
import {
  bundleBranch,
  bundleTip,
  inspectRepository,
  MAX_SCAN_BYTES,
  MAX_SCAN_FILES,
  parseBatch,
  parseTree,
  type RepositorySource,
  scanBranch,
} from "./repository-source";
import { fakeCopyProcess } from "./testing/copy-process";

const HOME = "/home/example";
const TOP = "/home/example/src/checkout-api";
const COMMIT = "a".repeat(40);
const token = ["gh", "p_", "Q7w8E9r0".repeat(5)].join("");

const source: RepositorySource = {
  top: TOP,
  name: "checkout-api",
  branch: "main",
  commit: COMMIT,
};

let dir = "";
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "copy-in-repo-test-"));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

async function refusal(promise: Promise<unknown>): Promise<CopyInError> {
  const error = await promise.then(
    () => null,
    (caught: unknown) => caught,
  );
  if (!(error instanceof CopyInError)) throw new Error("expected a refusal");
  return error;
}

/** A git that answers rev-parse for a repository at TOP with branch main. */
function repository(
  overrides: { revParse?: string; branchCode?: number } = {},
) {
  return fakeCopyProcess((argv) => {
    if (argv.includes("--show-prefix"))
      return { stdout: overrides.revParse ?? `true\n\n${TOP}\n` };
    if (argv.includes("--verify"))
      return overrides.branchCode
        ? { code: overrides.branchCode }
        : { stdout: `${COMMIT}\n` };
    return { code: 2 };
  });
}

test("a repository is checked with fixed git argv: work tree, top folder, then the branch", async () => {
  const fake = repository();
  expect(
    await inspectRepository(fake.process, {
      path: TOP,
      branch: "main",
      homeDir: HOME,
    }),
  ).toEqual(source);
  expect(fake.calls.map((call) => call.argv)).toEqual([
    [
      "git",
      "--no-replace-objects",
      "-C",
      TOP,
      "rev-parse",
      "--is-inside-work-tree",
      "--show-prefix",
      "--show-toplevel",
    ],
    [
      "git",
      "--no-replace-objects",
      "-C",
      TOP,
      "rev-parse",
      "--verify",
      "--quiet",
      "--end-of-options",
      "refs/heads/main^{commit}",
    ],
  ]);
});

test("not a repository, a subfolder, a missing branch and a non-plain name are refused", async () => {
  const notRepo = fakeCopyProcess(() => ({ code: 128 }));
  expect(
    (
      await refusal(
        inspectRepository(notRepo.process, {
          path: TOP,
          branch: "main",
          homeDir: HOME,
        }),
      )
    ).message,
  ).toBe(`${TOP} isn't a git repository's working folder.`);
  const inner = repository({ revParse: `true\nsrc/\n${TOP}\n` });
  expect(
    (
      await refusal(
        inspectRepository(inner.process, {
          path: `${TOP}/src`,
          branch: "main",
          homeDir: HOME,
        }),
      )
    ).message,
  ).toContain("choose its top folder");
  const missing = repository({ branchCode: 1 });
  const error = await refusal(
    inspectRepository(missing.process, {
      path: TOP,
      branch: "feature/x",
      homeDir: HOME,
    }),
  );
  expect(error.status).toBe("refused");
  expect(error.message).toBe('checkout-api has no branch "feature/x".');
  const spaced = repository({
    revParse: "true\n\n/home/example/src/my repo\n",
  });
  expect(
    (
      await refusal(
        inspectRepository(spaced.process, {
          path: "/home/example/src/my repo",
          branch: "main",
          homeDir: HOME,
        }),
      )
    ).message,
  ).toContain("must be plain");
});

test("bad branch names, relative paths and the home folder's hidden folders are refused before git runs", async () => {
  for (const [path, branch] of [
    [TOP, "-c core.pager=x"],
    [TOP, "a..b"],
    [TOP, "main.lock"],
    [TOP, ".hidden"],
    ["src/checkout-api", "main"],
    [`${TOP}/../other`, "main"],
    ["/home/example/.config/dotfiles", "main"],
    ["/home", "main"],
  ] as const) {
    const fake = repository();
    await refusal(
      inspectRepository(fake.process, { path, branch, homeDir: HOME }),
    );
    expect(fake.calls).toEqual([]);
  }
});

test("a work tree whose real top is in a hidden folder is refused", async () => {
  const fake = repository({ revParse: "true\n\n/home/example/.dotfiles\n" });
  expect(
    (
      await refusal(
        inspectRepository(fake.process, {
          path: "/home/example/dots",
          branch: "main",
          homeDir: HOME,
        }),
      )
    ).message,
  ).toContain("hidden folders");
});

const blob = (n: number) => n.toString(16).padStart(40, "0");

function tree(
  entries: [mode: string, oid: string, size: number, path: string][],
) {
  return entries
    .map(
      ([mode, oid, size, path]) =>
        `${mode} ${mode === "160000" ? "commit" : "blob"} ${oid} ${String(size).padStart(7)}\t${path}\0`,
    )
    .join("");
}

function batch(objects: [oid: string, bytes: Uint8Array][]): Uint8Array {
  const parts: Uint8Array[] = [];
  for (const [oid, bytes] of objects) {
    parts.push(new TextEncoder().encode(`${oid} blob ${bytes.length}\n`));
    parts.push(bytes, new Uint8Array([10]));
  }
  return Buffer.concat(parts);
}

const text = (value: string) => new TextEncoder().encode(value);

/** The commit object `COMMIT` with `message`, as `cat-file --batch` prints it. */
function commitObject(message = "Add the service") {
  const body = text(
    `tree ${"e".repeat(40)}\nauthor Dev <dev@example.test> 0 +0000\ncommitter Dev <dev@example.test> 0 +0000\n\n${message}\n`,
  );
  return Buffer.concat([
    text(`${COMMIT} commit ${body.length}\n`),
    body,
    new Uint8Array([10]),
  ]);
}

/** Whether a call reads the commit itself, as the scan does first. */
const readsCommit = (options: CopyProcessOptions) =>
  options.stdin !== undefined &&
  "text" in options.stdin &&
  options.stdin.text === `${COMMIT}\n`;

test("the scan reads the branch's tracked files at the commit, binaries and symlink targets too, skips only submodules, and names path and kind", async () => {
  const files: [string, string, Uint8Array][] = [
    ["100644", blob(1), text("export const ok = 1;\n")],
    ["100644", blob(2), text(`const auth = "${token}";\n`)],
    ["100755", blob(3), Buffer.concat([new Uint8Array([0, 1]), text(token)])],
    ["100644", blob(4), text("PORT=8080\n")],
    ["120000", blob(5), text(`../${token}`)],
  ];
  const fake = fakeCopyProcess((argv, options: CopyProcessOptions) => {
    if (argv.includes("ls-tree"))
      return {
        stdout: tree([
          ["100644", blob(1), files[0][2].length, "src/ok.ts"],
          ["100644", blob(2), files[1][2].length, "src/auth.ts"],
          ["100755", blob(3), files[2][2].length, "assets/logo.bin"],
          ["100644", blob(4), files[3][2].length, ".env"],
          ["120000", blob(5), files[4][2].length, "link"],
          ["160000", blob(6), 0, "vendor/lib"],
        ]),
      };
    if (argv.includes("cat-file") && readsCommit(options))
      return { stdout: commitObject() };
    if (argv.includes("cat-file")) {
      expect(options.stdin).toEqual({
        text: `${blob(1)}\n${blob(2)}\n${blob(3)}\n${blob(4)}\n${blob(5)}\n`,
      });
      return { stdout: batch(files.map(([, oid, bytes]) => [oid, bytes])) };
    }
    return { code: 2 };
  });
  const findings = await scanBranch(fake.process, source);
  expect(findings).toEqual([
    ".env: environment file",
    "src/auth.ts: GitHub token",
    "assets/logo.bin: GitHub token",
    "link: GitHub token",
  ]);
  expect(findings.join(" ")).not.toContain(token);
  expect(fake.calls.map((call) => call.argv)).toEqual([
    [
      "git",
      "--no-replace-objects",
      "-C",
      TOP,
      "ls-tree",
      "-r",
      "-z",
      "-l",
      "--full-tree",
      COMMIT,
    ],
    ["git", "--no-replace-objects", "-C", TOP, "cat-file", "--batch"],
    ["git", "--no-replace-objects", "-C", TOP, "cat-file", "--batch"],
  ]);
});

test("an archive the scan can't look inside is a finding of its own kind, so it is refused, not passed; an ordinary image is scanned as bytes and passes", async () => {
  const zip = Buffer.concat([text("PK\u0003\u0004"), new Uint8Array(20)]);
  const png = Buffer.concat([
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 1, 2, 3]),
    new Uint8Array(40).fill(7),
  ]);
  // A RAR archive (with a synthetic, compressed-looking body), and an
  // ordinary binary of no archive format: the first is refused before
  // anything travels, the second is read as bytes and passes.
  const rar = Buffer.concat([
    new Uint8Array([0x52, 0x61, 0x72, 0x21, 0x1a, 0x07, 0x01, 0x00]),
    new Uint8Array(40).fill(9),
  ]);
  const elf = Buffer.concat([
    new Uint8Array([0x7f, 0x45, 0x4c, 0x46, 2, 1, 1, 0]),
    new Uint8Array(40).fill(3),
  ]);
  const files: [string, Uint8Array][] = [
    [blob(1), zip],
    [blob(2), png],
    [blob(3), rar],
    [blob(4), elf],
  ];
  const fake = fakeCopyProcess((argv, options) => {
    if (argv.includes("ls-tree"))
      return {
        stdout: tree([
          ["100644", blob(1), zip.length, "fixtures/data.zip"],
          ["100644", blob(2), png.length, "assets/logo.png"],
          ["100644", blob(3), rar.length, "fixtures/config.rar"],
          ["100755", blob(4), elf.length, "bin/tool"],
        ]),
      };
    if (argv.includes("cat-file") && readsCommit(options))
      return { stdout: commitObject() };
    if (argv.includes("cat-file")) return { stdout: batch(files) };
    return { code: 2 };
  });
  expect(await scanBranch(fake.process, source)).toEqual([
    "fixtures/data.zip: compressed archive World can't look inside",
    "fixtures/config.rar: compressed archive World can't look inside",
  ]);
});

test("a secret in the commit's own text (its message) is found, by commit and kind, though every file is clean", async () => {
  const clean = text("export const ok = 1;\n");
  const fake = fakeCopyProcess((argv, options) => {
    if (argv.includes("ls-tree"))
      return { stdout: tree([["100644", blob(1), clean.length, "src/ok.ts"]]) };
    if (argv.includes("cat-file") && readsCommit(options))
      return { stdout: commitObject(`Deploy with ${token}`) };
    if (argv.includes("cat-file")) return { stdout: batch([[blob(1), clean]]) };
    return { code: 2 };
  });
  const findings = await scanBranch(fake.process, source);
  expect(findings).toEqual([`commit ${COMMIT.slice(0, 12)}: GitHub token`]);
  expect(findings.join(" ")).not.toContain(token);
});

test("a commit the scan can't read fails the copy rather than passing it unread", async () => {
  const fake = fakeCopyProcess((argv) => {
    if (argv.includes("ls-tree")) return { stdout: "" };
    if (argv.includes("cat-file")) return { stdout: `${COMMIT} missing\n` };
    return { code: 2 };
  });
  expect(await refusal(scanBranch(fake.process, source))).toMatchObject({
    status: "failed",
  });
});

test("a path whose own name holds a secret is found, and never shown", async () => {
  const clean = text("x\n");
  const named = `notes/${token}.txt`;
  const fake = fakeCopyProcess((argv, options) => {
    if (argv.includes("ls-tree"))
      return { stdout: tree([["100644", blob(1), clean.length, named]]) };
    if (argv.includes("cat-file") && readsCommit(options))
      return { stdout: commitObject() };
    if (argv.includes("cat-file")) return { stdout: batch([[blob(1), clean]]) };
    return { code: 2 };
  });
  const findings = await scanBranch(fake.process, source);
  expect(findings).toEqual([
    "a path whose name looks like a secret: GitHub token in its name",
  ]);
  expect(findings.join(" ")).not.toContain(token);
});

test("a branch past the scan's file count or size is refused, and nothing is read", async () => {
  const many = Array.from(
    { length: MAX_SCAN_FILES + 1 },
    (_, i) => `100644 blob ${blob(i)} 1\tf${i}\0`,
  ).join("");
  const big = `100644 blob ${blob(1)} ${MAX_SCAN_BYTES + 1}\tbig.txt\0`;
  for (const listing of [many, big]) {
    const fake = fakeCopyProcess((argv) =>
      argv.includes("ls-tree") ? { stdout: listing } : { code: 2 },
    );
    const error = await refusal(scanBranch(fake.process, source));
    expect(error.status).toBe("refused");
    expect(error.message).toContain("World scans at most");
    expect(fake.calls).toHaveLength(1);
  }
});

test("the bundle packs only the branch, and a branch that moved since the scan is refused", async () => {
  const file = join(dir, "checkout-api.bundle");
  const pack = (head: string) =>
    fakeCopyProcess(async (argv) => {
      if (argv.includes("create")) {
        await writeFile(file, "bundle");
        return {};
      }
      if (argv.includes("list-heads"))
        return { stdout: `${head} refs/heads/main\n` };
      return { code: 2 };
    });
  const fake = pack(COMMIT);
  const since = "a".repeat(40);
  expect(await bundleBranch(fake.process, source, dir, since)).toBe(file);
  expect(fake.calls.map((call) => call.argv)).toEqual([
    [
      "git",
      "--no-replace-objects",
      "-C",
      TOP,
      "bundle",
      "create",
      "--quiet",
      file,
      `${since}..refs/heads/main`,
    ],
    ["git", "--no-replace-objects", "-C", TOP, "bundle", "list-heads", file],
  ]);
  const moved = pack("b".repeat(40));
  expect(
    (await refusal(bundleBranch(moved.process, source, dir, since))).message,
  ).toContain("changed while World was copying it");
});

test("the copy-in bundle is made from a depth-1 fetch into a throwaway repository and checked against the scanned commit", async () => {
  const file = join(dir, "checkout-api.bundle");
  const tip = join(dir, "tip.git");
  const pack = (head: string) =>
    fakeCopyProcess(async (argv) => {
      if (argv.includes("create")) {
        await writeFile(file, "bundle");
        return {};
      }
      if (argv.includes("list-heads"))
        return { stdout: `${head} refs/heads/main\n` };
      return {};
    });
  const fake = pack(COMMIT);
  expect(await bundleTip(fake.process, source, dir)).toBe(file);
  expect(fake.calls.map((call) => call.argv)).toEqual([
    [
      "git",
      "--no-replace-objects",
      "init",
      "--quiet",
      "--bare",
      "--template=",
      "--",
      tip,
    ],
    [
      "git",
      "--no-replace-objects",
      "-C",
      tip,
      ...QUIET_WRITE,
      "fetch",
      "--quiet",
      "--no-tags",
      "--no-write-fetch-head",
      "--no-recurse-submodules",
      "--depth=1",
      "--",
      TOP,
      "refs/heads/main:refs/heads/main",
    ],
    [
      "git",
      "--no-replace-objects",
      "-C",
      tip,
      "bundle",
      "create",
      "--quiet",
      file,
      "refs/heads/main",
    ],
    ["git", "--no-replace-objects", "-C", TOP, "bundle", "list-heads", file],
  ]);
  const moved = pack("b".repeat(40));
  expect(
    (await refusal(bundleTip(moved.process, source, dir))).message,
  ).toContain("changed while World was copying it");
  const broken = fakeCopyProcess((argv) =>
    argv.includes("--depth=1") ? { code: 128 } : {},
  );
  expect(await refusal(bundleTip(broken.process, source, dir))).toMatchObject({
    status: "failed",
    message: "Git couldn't pack the branch's latest commit.",
  });
});

test("git missing or too slow fails the item with a plain sentence", async () => {
  const missing = fakeCopyProcess(() => {
    throw Object.assign(new Error("spawn git"), { code: "ENOENT" });
  });
  const error = await refusal(scanBranch(missing.process, source));
  expect(error.status).toBe("failed");
  expect(error.message).toBe("Git isn't installed on this computer.");
});

test("parsers keep exact bytes, keep symlinks and leave out submodules", () => {
  const bytes = new Uint8Array([0, 10, 255]);
  expect(parseBatch(batch([[blob(1), bytes]])).get(blob(1))).toEqual(bytes);
  expect(parseBatch(text(`${blob(2)} missing\n`)).has(blob(2))).toBe(false);
  expect(
    parseTree(
      tree([
        ["100644", blob(1), 3, "a b/c.txt"],
        ["120000", blob(2), 1, "l"],
        ["160000", blob(3), 0, "vendor/lib"],
      ]),
    ),
  ).toEqual([
    { mode: "100644", oid: blob(1), size: 3, path: "a b/c.txt" },
    { mode: "120000", oid: blob(2), size: 1, path: "l" },
  ]);
});
