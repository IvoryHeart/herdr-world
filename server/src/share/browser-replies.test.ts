/**
 * Every answer the container and repository verbs give is read by the
 * browser's own parsers (openspec share-world 1.1, 2.4, 2.4a). The browser's
 * client, World's admission and the real service run for real: git works in
 * temporary folders, the container is a local folder and Docker is a fake, so
 * an answer the browser would not understand fails here and not only in a
 * browser. `browser-commands.test.ts` does the same for requests.
 */
import { afterEach, beforeEach, expect, test } from "bun:test";
import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { containersClientOver } from "../../../web/src/world/sharing/containersClient";
import type { BuildProcess } from "../containers/image-build";
import { fakeDocker } from "../containers/testing/docker";
import { createContainers } from "../features/containers/service";
import { admitVerb } from "../verbs/admission";
import { registeredVerb } from "../verbs/registry";
import { spawnCopyProcess } from "./copy-process";
import { directoryContainer, workspaceIn } from "./testing/directory-container";
import { LOGIN_KEY } from "./testing/keys";

let root = "";
let top = "";
beforeEach(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), "browser-replies-")));
  top = join(root, "home", "src", "shop");
  await mkdir(top, { recursive: true });
  await mkdir(workspaceIn(join(root, "box")), { recursive: true });
  await mkdir(join(root, "temp"));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

/** The browser's client over the real service, each reply through JSON as on the socket. */
function browser() {
  const docker = fakeDocker();
  const recording = { works: true };
  const engineBuild: { run: BuildProcess } = {
    run: async () => ({ code: 0, timedOut: false }),
  };
  const record = async () => {
    if (!recording.works) throw new Error("disk full");
  };
  const service = createContainers({
    run: docker.run,
    homeDir: join(root, "home"),
    tempRoot: join(root, "temp"),
    copyProcess: directoryContainer(join(root, "box"), "docker"),
    buildProcess: (argv, options) => engineBuild.run(argv, options),
    buildHistory: { record },
    copyHistory: { record },
    updateHistory: { record },
  });
  const called = new Set<string>();
  const client = containersClientOver(async (method, params) => {
    const verb = registeredVerb("rpc", method);
    if (!verb) throw new Error(`${method} is not registered`);
    admitVerb(verb, params, {
      actor: "browser",
      authorized: () => true,
      capabilities: () => new Set(["world"]),
      preconditions: () => true,
    });
    called.add(method);
    return JSON.parse(JSON.stringify(await service.handle(method, params)));
  });
  /** What World publishes after the browser asked it to look, as every view shows it. */
  const look = async () => {
    await client.list();
    const published = service.inventory.published();
    if (!published) throw new Error("World published no inventory");
    return published;
  };
  return { docker, recording, engineBuild, client, called, look };
}

async function git(cwd: string, ...args: string[]) {
  const identity = ["-c", "user.name=Dev", "-c", "user.email=dev@example.com"];
  const result = await spawnCopyProcess(
    ["git", "-C", cwd, ...identity, "-c", "commit.gpgsign=false", ...args],
    { timeoutMs: 30_000 },
  );
  if (result.code !== 0) throw new Error(result.stderr);
}
async function commit(cwd: string, file: string, text: string) {
  await writeFile(join(cwd, file), text);
  await git(cwd, "add", "-A");
  await git(cwd, "commit", "--quiet", "-m", file);
}

const share = {
  engine: "docker" as const,
  shareId: "demo",
  logins: [LOGIN_KEY],
  limits: {},
  network: "none" as const,
};

test("list, start, stop and remove are understood, an unavailable engine included", async () => {
  const { client, docker, look } = browser();
  const words = await client.list();
  expect(words.hardening.length).toBeGreaterThan(0);
  const empty = await look();
  expect(empty.containers).toEqual([]);
  expect(empty.unavailable.map(({ engine }) => engine)).toEqual(["podman"]);
  const started = await client.start(share);
  expect(started).toMatchObject({ shareId: "demo", state: "running" });
  expect(started.id).toMatch(/^[0-9a-f]{64}$/);
  await client.stop(started);
  expect((await look()).containers).toMatchObject([
    { name: started.name, id: started.id, state: "stopped" },
  ]);
  expect(await client.startAgain(started)).toMatchObject({
    name: started.name,
    state: "running",
  });
  await client.remove(started);
  const removed = await look();
  expect(removed.containers).toEqual([]);
  // Its workspace stays, listed with how to remove it.
  expect(removed.retained).toEqual([
    {
      engine: "docker",
      share_id: "demo",
      volume: started.name,
      kind: "workspace",
    },
  ]);
  // A refusal reaches the person in the service's words.
  await expect(client.stop(started)).rejects.toThrow("isn't one of World's");
  await expect(client.startAgain(started)).rejects.toThrow(
    "isn't one of World's",
  );
  docker.world.image = false;
  await expect(client.start(share)).rejects.toThrow("isn't built yet");
  expect((await client.list()).image.note).toContain("node:22");
  expect(await look()).toMatchObject({
    images: [{ engine: "docker", built: false }],
    building: null,
  });
  docker.world.up = false;
  expect((await look()).unavailable).toHaveLength(2);
});

test("an image build is understood however it ends, and while it runs", async () => {
  const { client, engineBuild, look } = browser();
  expect(await client.buildImage("docker")).toEqual({
    status: "built",
    output: [],
    historyRecorded: true,
  });
  engineBuild.run = async (_argv, { printed }) => {
    printed("E: Unable to fetch\n");
    return { code: 1, timedOut: false };
  };
  expect(await client.buildImage("docker")).toMatchObject({
    status: "failed",
    reason: expect.any(String),
    output: ["E: Unable to fetch"],
  });
  const began = Promise.withResolvers<void>();
  engineBuild.run = (_argv, { signal }) => {
    began.resolve();
    return new Promise((resolve) =>
      signal.addEventListener("abort", () =>
        resolve({ code: null, timedOut: false }),
      ),
    );
  };
  const building = client.buildImage("docker");
  await began.promise;
  expect((await look()).building).toBe("docker");
  await expect(client.buildImage("docker")).rejects.toThrow("already building");
  await client.cancelBuild();
  expect(await building).toMatchObject({ status: "cancelled" });
  await expect(client.cancelBuild()).rejects.toThrow("No image build");
  await expect(client.buildImage("podman")).rejects.toThrow(
    "Podman isn't installed",
  );
});

test("copy-in's outcomes are understood: copied, refused, and one history could not take", async () => {
  const { client, recording } = browser();
  const container = await client.start(share);
  await git(top, "init", "--quiet", "--initial-branch=main");
  await commit(top, "app.txt", "one\n");
  const note = join(root, "note.txt");
  await writeFile(note, "hello\n");
  const items = [
    { kind: "repository", path: top, branch: "main" },
    { kind: "file", path: note },
    { kind: "file", path: join(root, "missing.txt") },
  ] as const;
  const reply = await client.copyIn(container, [...items]);
  expect(reply).toMatchObject({
    container: container.name,
    historyRecorded: true,
    results: [
      { item: items[0], status: "copied", destination: "/workspace/shop" },
      { status: "copied", destination: "/workspace/shared/note.txt" },
      { status: "refused", reason: expect.any(String) },
    ],
  });
  recording.works = false;
  expect(await client.copyIn(container, [items[1]])).toMatchObject({
    historyRecorded: false,
    results: [{ status: "refused" }],
  });
  await client.stop(container);
  await expect(client.copyIn(container, [items[1]])).rejects.toThrow(
    "Start herdr-world-share-demo before copying into it.",
  );
});

test("push and pull, of a branch and of a file, are understood in every outcome", async () => {
  const { client, called } = browser();
  const container = await client.start(share);
  const box = join(workspaceIn(join(root, "box")), "shop");
  await git(top, "init", "--quiet", "--initial-branch=main");
  await commit(top, "app.txt", "one\n");
  const note = join(root, "note.txt");
  await writeFile(note, "hello\n");
  const branch = { kind: "repository", path: top, branch: "main" } as const;
  const file = { kind: "file", path: note } as const;
  await client.copyIn(container, [branch, file]);

  const move = async (request: Parameters<typeof client.previewUpdate>[1]) => {
    const preview = await client.previewUpdate(container, request);
    expect(preview).toMatchObject({ request, status: "ready" });
    if (!preview.expected) throw new Error("no expected values");
    const apply = () =>
      client.applyUpdate(container, request, preview.expected ?? {});
    expect((await apply()).outcome).toMatchObject({ request, status: "done" });
    // The same confirmation again: what it showed is no longer so.
    expect((await apply()).outcome).toMatchObject({ status: "refused" });
  };
  const same = async (request: Parameters<typeof client.previewUpdate>[1]) =>
    expect(await client.previewUpdate(container, request)).toMatchObject({
      status: "unchanged",
    });

  const inbox = join(root, "inbox");
  await mkdir(inbox);
  const pullBranch = {
    direction: "pull",
    item: { kind: "repository", folder: "shop", branch: "main", path: top },
  } as const;
  const pullFile = {
    direction: "pull",
    item: { kind: "file", name: "note.txt", folder: inbox },
  } as const;
  await same({ direction: "push", item: branch });
  await same({ direction: "push", item: file });
  await same(pullBranch);
  // What nobody committed in the container is said, and reaches the browser.
  await writeFile(join(box, "app.txt"), "half done\n");
  expect(await client.previewUpdate(container, pullBranch)).toMatchObject({
    status: "unchanged",
    note: expect.stringContaining("1 uncommitted change in /workspace/shop"),
  });
  await git(box, "checkout", "--quiet", "--", "app.txt");

  await commit(top, "app.txt", "two\n");
  await move({ direction: "push", item: branch });
  await writeFile(note, "hello again\n");
  await move({ direction: "push", item: file });
  await commit(box, "box.txt", "from the box\n");
  await move(pullBranch);
  await move(pullFile);
  expect(await readFile(join(inbox, "note.txt"), "utf8")).toBe("hello again\n");

  expect(
    await client.previewUpdate(container, {
      direction: "pull",
      item: { ...pullBranch.item, branch: "gone" },
    }),
  ).toMatchObject({ status: "refused", reason: expect.any(String) });
  expect([...called].sort()).toEqual([
    "world.containers.copy_in",
    "world.containers.pull",
    "world.containers.pull_preview",
    "world.containers.push",
    "world.containers.push_preview",
    "world.containers.start",
  ]);
});
