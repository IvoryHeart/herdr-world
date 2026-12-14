import { afterEach, beforeEach, expect, test } from "bun:test";
import {
  mkdir,
  mkdtemp,
  readdir,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { copyIn, type CopyInPorts } from "./copy-in";
import { QUIET_WRITE } from "./git-history";
import type { CopyProcessOptions } from "./copy-process";
import { fakeCopyProcess, insideCommand } from "./testing/copy-process";

const COMMIT = "c".repeat(40);
const BLOB = "d".repeat(40);
const target = { engine: "podman", shareId: "demo" } as const;
const token = ["xo", "xb-", "1234567890-abcdefghij"].join("");

let root = "";
let home = "";
let temp = "";
beforeEach(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), "copy-in-test-")));
  home = join(root, "home");
  temp = join(root, "temp");
  await mkdir(join(home, "src", "checkout-api"), { recursive: true });
  await mkdir(temp);
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

type Rule = (
  argv: string[],
  options: CopyProcessOptions,
) => { code?: number; stdout?: string | Uint8Array } | undefined;

/**
 * A git that knows one repository with a clean `main`, and a container
 * where nothing exists yet; `rule` answers first when it returns a reply.
 */
function world(rule: Rule = () => undefined) {
  const top = join(home, "src", "checkout-api");
  const content = new TextEncoder().encode("export const ok = 1;\n");
  return fakeCopyProcess(async (argv, options) => {
    const own = rule(argv, options);
    if (own) return own;
    if (argv[0] === "git") {
      if (argv.includes("--show-prefix")) return { stdout: `true\n\n${top}\n` };
      if (argv.includes("--verify")) return { stdout: `${COMMIT}\n` };
      if (argv.includes("ls-tree"))
        return { stdout: `100644 blob ${BLOB} ${content.length}\tsrc/ok.ts\0` };
      if (argv.includes("cat-file"))
        return {
          stdout: Buffer.concat([
            new TextEncoder().encode(`${BLOB} blob ${content.length}\n`),
            content,
            new Uint8Array([10]),
          ]),
        };
      if (argv.includes("create")) {
        await writeFile(argv[argv.length - 2] ?? "", "bundle");
        return {};
      }
      if (argv.includes("list-heads"))
        return { stdout: `${COMMIT} refs/heads/main\n` };
    }
    if (insideCommand(argv)[0] === "test") return { code: 0 };
    return {};
  });
}

const ports = (process: CopyInPorts["process"]): CopyInPorts => ({
  process,
  homeDir: home,
  tempRoot: temp,
  newId: () => "n1",
});

test("a repository goes in as a bundle cloned under /workspace, and a file under /workspace/shared", async () => {
  const plan = join(home, "plan.md");
  await writeFile(plan, "# Plan\n");
  const fake = world();
  const results = await copyIn(
    [
      {
        kind: "repository",
        path: join(home, "src", "checkout-api"),
        branch: "main",
      },
      { kind: "file", path: plan },
    ],
    target,
    ports(fake.process),
  );
  expect(results).toEqual([
    {
      item: {
        kind: "repository",
        path: join(home, "src", "checkout-api"),
        branch: "main",
      },
      status: "copied",
      destination: "/workspace/checkout-api",
    },
    {
      item: { kind: "file", path: plan },
      status: "copied",
      destination: "/workspace/shared/plan.md",
    },
  ]);
  const inside = fake.calls
    .filter((call) => call.argv[0] === "podman")
    .map((call) => insideCommand(call.argv).join(" "));
  expect(inside).toEqual([
    "find /workspace/.herdr-copy-in -mindepth 1 -maxdepth 1 -mmin +60 -exec rm -rf -- {} +",
    "test ! -e /workspace/checkout-api -a ! -L /workspace/checkout-api",
    "mkdir -p -- /workspace/.herdr-copy-in",
    "dd of=/workspace/.herdr-copy-in/n1.part bs=1M conv=excl status=none",
    "git --no-replace-objects init --quiet --template= -- /workspace/.herdr-copy-in/n1.repo",
    "git --no-replace-objects -C /workspace/.herdr-copy-in/n1.repo symbolic-ref HEAD refs/heads/main",
    "dd of=/workspace/.herdr-copy-in/n1.repo/.git/shallow conv=excl status=none",
    `git --no-replace-objects -C /workspace/.herdr-copy-in/n1.repo ${QUIET_WRITE.join(" ")} fetch --quiet --update-head-ok --no-tags --no-write-fetch-head --no-recurse-submodules -- /workspace/.herdr-copy-in/n1.part refs/heads/main:refs/heads/main`,
    `git --no-replace-objects -C /workspace/.herdr-copy-in/n1.repo ${QUIET_WRITE.join(" ")} reset --hard --quiet`,
    "mv -T -n -- /workspace/.herdr-copy-in/n1.repo /workspace/checkout-api",
    "test ! -e /workspace/.herdr-copy-in/n1.repo",
    "rm -f -- /workspace/.herdr-copy-in/n1.part",
    "test ! -e /workspace/shared/plan.md -a ! -L /workspace/shared/plan.md",
    "mkdir -p -- /workspace/.herdr-copy-in",
    "dd of=/workspace/.herdr-copy-in/n1.part bs=1M conv=excl status=none",
    "mkdir -p -- /workspace/shared",
    "ln -T -- /workspace/.herdr-copy-in/n1.part /workspace/shared/plan.md",
    "rm -f -- /workspace/.herdr-copy-in/n1.part",
  ]);
  // The bundle streamed in came from World's own temporary folder.
  const sent = fake.calls.find((call) => insideCommand(call.argv)[0] === "dd");
  expect(sent?.options.stdin).toMatchObject({
    file: expect.stringContaining(join(temp, "herdr-world-copy-in-")),
  });
  expect(await readdir(temp)).toEqual([]);
});

test("a secret refuses only its own item, by path and kind, and the next item still copies", async () => {
  const leaky = join(home, "settings.yml");
  await writeFile(leaky, `slack: ${token}\n`);
  const fine = join(home, "readme.txt");
  await writeFile(fine, "hello\n");
  const fake = world();
  const [refused, copied] = await copyIn(
    [
      { kind: "file", path: leaky },
      { kind: "file", path: fine },
    ],
    target,
    ports(fake.process),
  );
  expect(refused).toMatchObject({ status: "refused" });
  expect(refused?.reason).toBe(
    `World found what looks like a secret, so this wasn't copied: ${leaky}: Slack token.`,
  );
  expect(refused?.reason).not.toContain(token);
  expect(copied).toMatchObject({ status: "copied" });
  // Nothing of the refused file reached the container.
  const sends = fake.calls.filter(
    (call) => insideCommand(call.argv)[0] === "dd",
  );
  expect(sends).toHaveLength(1);
  expect(await readdir(temp)).toEqual([]);
});

test("an existing destination is refused before anything is scanned or sent", async () => {
  const fake = world((argv) =>
    insideCommand(argv)[0] === "test" ? { code: 1 } : undefined,
  );
  const [result] = await copyIn(
    [
      {
        kind: "repository",
        path: join(home, "src", "checkout-api"),
        branch: "main",
      },
    ],
    target,
    ports(fake.process),
  );
  expect(result).toMatchObject({ status: "refused" });
  expect(result?.reason).toContain("copies once");
  expect(fake.calls.some((call) => call.argv.includes("ls-tree"))).toBe(false);
  expect(await readdir(temp)).toEqual([]);
});

test("a failed clone fails the item, still removes the staged bundle there and World's folder here", async () => {
  const fake = world((argv) =>
    argv[0] === "podman" && argv.includes("fetch") ? { code: 128 } : undefined,
  );
  const [result] = await copyIn(
    [
      {
        kind: "repository",
        path: join(home, "src", "checkout-api"),
        branch: "main",
      },
    ],
    target,
    ports(fake.process),
  );
  expect(result).toMatchObject({
    status: "failed",
    reason: "Podman couldn't clone the repository in the container.",
  });
  expect(insideCommand(fake.calls.at(-1)?.argv ?? [])).toEqual([
    "rm",
    "-f",
    "--",
    "/workspace/.herdr-copy-in/n1.part",
  ]);
  expect(await readdir(temp)).toEqual([]);
});

test("an unexpected error fails the item with a general sentence and still removes World's folder", async () => {
  const fake = world((argv) => {
    if (argv.includes("ls-tree")) throw new TypeError("boom /home/example/raw");
    return undefined;
  });
  const [result] = await copyIn(
    [
      {
        kind: "repository",
        path: join(home, "src", "checkout-api"),
        branch: "main",
      },
    ],
    target,
    ports(fake.process),
  );
  expect(result).toMatchObject({ status: "failed" });
  expect(result?.reason).not.toContain("boom");
  expect(await readdir(temp)).toEqual([]);
});
