/**
 * Copy-in against a real Docker engine and the pair-box image: start a share
 * container, copy a synthetic repository (with a deleted key in its older history, which must not arrive) and file in, look inside, then
 * remove the container and its volume. Opt in with HERDR_WORLD_LIVE_DOCKER=1
 * and `bun run test --live server/src/share/copy-in.live.test.ts`; needs the
 * image built by scripts/containers/build-pair-box.ts. The test runner gives
 * the test a scratch home, so an engine found through a context in the real
 * home (Docker Desktop) needs DOCKER_HOST set to its socket.
 */
import { expect, test } from "bun:test";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createContainers } from "../features/containers/service";
import { runProcessWithCodeTimeout } from "../utils/process-utils";
import { spawnCopyProcess } from "./copy-process";

const liveTest = process.env.HERDR_WORLD_LIVE_DOCKER === "1" ? test : test.skip;

async function run(argv: string[], cwd?: string) {
  const result = await runProcessWithCodeTimeout(argv, 60_000, { cwd });
  if (result.code !== 0) throw new Error(`${argv.join(" ")}: ${result.stderr}`);
  return result.stdout;
}

liveTest(
  "a repository branch and a file are copied into a running share container",
  async () => {
    const scratch = await realpath(
      await mkdtemp(join(tmpdir(), "copy-in-live-")),
    );
    const shareId = `copyin-${scratch
      .slice(-6)
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "x")}`;
    const name = `herdr-world-share-${shareId}`;
    // While `cutOff`, World "dies" at the checkout: nothing runs after it.
    let cutOff = false;
    const containers = createContainers({
      homeDir: join(scratch, "home"),
      copyProcess: async (argv, options) => {
        if (cutOff && (argv.includes("reset") || argv.includes("rm")))
          throw new Error("cut off");
        return spawnCopyProcess(argv, options);
      },
    });
    try {
      await run([
        "ssh-keygen",
        "-q",
        "-t",
        "ed25519",
        "-N",
        "",
        "-f",
        join(scratch, "key"),
      ]);
      const login = (await readFile(join(scratch, "key.pub"), "utf8")).trim();
      const repo = join(scratch, "demo-repo");
      await mkdir(repo);
      const devA = [
        "-c",
        "user.name=Dev A",
        "-c",
        "user.email=dev-a@example.com",
      ];
      await run(["git", "init", "--quiet", "--initial-branch=main"], repo);
      // A synthetic key committed and then deleted: older history that must not be sent.
      const oldKey = ["xo", "xb-", "1234567890-abcdefghij"].join("");
      await writeFile(join(repo, "old.key"), `${oldKey}\n`);
      await run(["git", "add", "old.key"], repo);
      await run(["git", ...devA, "commit", "--quiet", "-m", "Add key"], repo);
      const keyBlob = (
        await run(["git", "rev-parse", "HEAD:old.key"], repo)
      ).trim();
      await run(["git", "rm", "--quiet", "old.key"], repo);
      await writeFile(join(repo, "README.md"), "# Demo\n");
      await run(["git", "add", "README.md"], repo);
      await run(["git", ...devA, "commit", "--quiet", "-m", "Start"], repo);
      const note = join(scratch, "note.txt");
      await writeFile(note, "hello from Dev A\n");
      const leaky = join(scratch, ".env");
      await writeFile(leaky, "PORT=1\n");

      await containers.handle("world.containers.start", {
        share_id: shareId,
        engine: "docker",
        access: "shared-account",
        logins: [login],
      });
      const items = [
        { kind: "repository", path: repo, branch: "main" },
        { kind: "file", path: note },
      ];
      const reply = await containers.handle("world.containers.copy_in", {
        engine: "docker",
        name,
        items: [...items, { kind: "file", path: leaky }],
      });
      expect(reply).toMatchObject({
        results: [
          { status: "copied", destination: "/workspace/demo-repo" },
          { status: "copied", destination: "/workspace/shared/note.txt" },
          { status: "refused" },
        ],
      });
      const inside = (command: string[]) =>
        run(["docker", "exec", "-u", "box", name, ...command]);
      expect(
        await inside([
          "git",
          "-C",
          "/workspace/demo-repo",
          "log",
          "--format=%s",
        ]),
      ).toBe("Start\n");
      expect(
        await inside(["git", "-C", "/workspace/demo-repo", "remote"]),
      ).toBe("");
      // Only the latest commit went in: the deleted key's blob is not there.
      const missing = await runProcessWithCodeTimeout(
        [
          "docker",
          "exec",
          "-u",
          "box",
          name,
          "git",
          "-C",
          "/workspace/demo-repo",
          "cat-file",
          "-e",
          keyBlob,
        ],
        60_000,
      );
      expect(missing.code).not.toBe(0);
      expect(await inside(["cat", "/workspace/demo-repo/README.md"])).toBe(
        "# Demo\n",
      );
      expect(await inside(["cat", "/workspace/shared/note.txt"])).toBe(
        "hello from Dev A\n",
      );
      expect(await inside(["ls", "-A", "/workspace/.herdr-copy-in"])).toBe("");
      // Copy once: the same items again are refused, not replaced.
      const again = await containers.handle("world.containers.copy_in", {
        engine: "docker",
        name,
        items,
      });
      expect(again).toMatchObject({
        results: [{ status: "refused" }, { status: "refused" }],
      });

      // Cut off half way, the name stays free and the same copy-in works; what
      // was left is cleared by a later one once it is old.
      const copyMore = async (folder: string) => {
        const path = join(scratch, folder);
        if (!(await readdir(scratch)).includes(folder))
          await run(["git", "clone", "--quiet", repo, path]);
        return containers.handle("world.containers.copy_in", {
          engine: "docker",
          name,
          items: [{ kind: "repository", path, branch: "main" }],
        });
      };
      const staged = () => inside(["ls", "-A", "/workspace/.herdr-copy-in"]);
      cutOff = true;
      expect(await copyMore("cut-repo")).toMatchObject({
        results: [{ status: "failed" }],
      });
      cutOff = false;
      const left = (await staged()).trim().split("\n");
      expect(left.some((entry) => entry.endsWith(".repo"))).toBe(true);
      expect(await inside(["ls", "/workspace"])).not.toContain("cut-repo");
      expect(await copyMore("cut-repo")).toMatchObject({
        results: [{ status: "copied", destination: "/workspace/cut-repo" }],
      });
      expect((await staged()).trim().split("\n")).toEqual(left);
      await inside([
        "touch",
        "-d",
        "2 hours ago",
        ...left.map((entry) => `/workspace/.herdr-copy-in/${entry}`),
      ]);

      // Two at once: one is copied whole, the other is refused.
      await run(["git", "clone", "--quiet", repo, join(scratch, "twice")]);
      const both = await Promise.all([copyMore("twice"), copyMore("twice")]);
      expect(
        both
          .map((each) => JSON.stringify(each).match(/"status":"(\w+)"/)?.[1])
          .sort(),
      ).toEqual(["copied", "refused"]);
      expect(
        await inside([
          "git",
          "-C",
          "/workspace/twice",
          "status",
          "--porcelain",
        ]),
      ).toBe("");
      expect(await staged()).toBe("");
    } finally {
      await containers
        .handle("world.containers.destroy", { engine: "docker", name })
        .catch(() => {});
      await runProcessWithCodeTimeout(["docker", "volume", "rm", name], 60_000);
      await rm(scratch, { recursive: true, force: true });
    }
  },
  300_000,
);
